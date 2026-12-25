import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestProject } from "vitest/node";

interface Answer {
  status: number;
  body: string;
}

declare module "vitest" {
  export interface ProvidedContext {
    apiUrl: string;
    /** What /health said while the database had no tables. */
    beforeMigrations: Answer;
  }
}

const cwd = new URL("..", import.meta.url);
const env = { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "true" };

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, () => {
      const { port } = srv.address() as { port: number };
      srv.close(() => resolve(port));
    });
  });
}

/** The first answer from /health, whatever its status. */
async function firstAnswer(url: string, proc: ChildProcess, timeoutMs: number): Promise<Answer> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) throw new Error(`wrangler dev exited early (${proc.exitCode})`);
    try {
      const res = await fetch(`${url}/health`);
      return { status: res.status, body: await res.text() };
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Worker did not answer within ${timeoutMs / 1000}s`);
}

/** Starts the Worker on its own port, keeping its database in `state`. */
async function start(state: string) {
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const args = ["exec", "wrangler", "dev", "--port", String(port), "--ip", "127.0.0.1"];
  const proc = spawn("pnpm", [...args, "--persist-to", state], {
    cwd,
    stdio: ["ignore", "pipe", "pipe"],
    env,
    detached: true,
  });
  let log = "";
  proc.stdout?.on("data", (d) => (log += d));
  proc.stderr?.on("data", (d) => (log += d));
  try {
    return { url, proc, health: await firstAnswer(url, proc, 240_000) };
  } catch (err) {
    await stop(proc);
    throw new Error(`${(err as Error).message}\n--- wrangler output ---\n${log}`, { cause: err });
  }
}

/**
 * Runs the real Rust Worker with `wrangler dev` (workerd, same runtime as
 * production) for the whole test run, on a new, empty database: once before the
 * migrations, to see it refuse, then with them for every test.
 */
export default async function setup(project: TestProject) {
  const state = mkdtempSync(join(tmpdir(), "getfit-api-"));
  const clean = () => rmSync(state, { recursive: true, force: true });
  try {
    const empty = await start(state);
    await stop(empty.proc);
    project.provide("beforeMigrations", empty.health);

    const migrate = ["exec", "wrangler", "d1", "migrations", "apply", "DB", "--local"];
    execFileSync("pnpm", [...migrate, "--persist-to", state], { cwd, env, stdio: "pipe" });

    const ready = await start(state);
    if (ready.health.status !== 200) {
      await stop(ready.proc);
      throw new Error(`Worker is unhealthy after migrating: ${ready.health.body}`);
    }
    project.provide("apiUrl", ready.url);
    return async () => {
      await stop(ready.proc);
      clean();
    };
  } catch (err) {
    clean();
    throw err;
  }
}

/** Stops the whole process group (pnpm → wrangler → workerd) and waits for it to end. */
async function stop(proc: ChildProcess): Promise<void> {
  if (!proc.pid || proc.exitCode !== null) return;
  const ended = new Promise((resolve) => proc.once("exit", resolve));
  try {
    process.kill(-proc.pid, "SIGTERM");
  } catch {
    proc.kill("SIGTERM");
  }
  await ended;
}
