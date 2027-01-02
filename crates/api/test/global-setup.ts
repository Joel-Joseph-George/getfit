import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { generateKeyPairSync, type webcrypto } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer as createHttpServer, type IncomingHttpHeaders } from "node:http";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestProject } from "vitest/node";
import { pushKey } from "../scripts/push-key.mjs";

interface Answer {
  status: number;
  body: string;
}

declare module "vitest" {
  export interface ProvidedContext {
    apiUrl: string;
    /** What /health said while the database had no tables. */
    beforeMigrations: Answer;
    /** Signs ID tokens the way Google does. */
    googleKey: webcrypto.JsonWebKey;
    /** Stands in for a push service; GET / lists what it got. */
    pushUrl: string;
    /** Where the Worker keeps its database. */
    state: string;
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

/** Serves the public key that the Worker checks Google's tokens with. */
async function startGoogle() {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const key = { ...publicKey.export({ format: "jwk" }), kid: "test-key", alg: "RS256", use: "sig" };
  const server = createHttpServer((_req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ keys: [key] }));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/certs`,
    privateKey: privateKey.export({ format: "jwk" }),
    stop: () => server.close(),
  };
}

/** A push service: `/gone` no longer exists, `/broken` fails, everything else is taken. */
async function startPushService() {
  const got: { path: string; headers: IncomingHttpHeaders; body: string }[] = [];
  const server = createHttpServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      if (req.method === "GET") return res.end(JSON.stringify(got));
      got.push({ path: req.url!, headers: req.headers, body });
      const status = req.url!.startsWith("/gone")
        ? 410
        : req.url!.startsWith("/broken")
          ? 500
          : 201;
      res.writeHead(status).end();
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    stop: () => server.close(),
  };
}

/** Starts the Worker on its own port, keeping its database in `state`. */
async function start(state: string, settings: string) {
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const args = ["dev", "--port", String(port), "--ip", "127.0.0.1"];
  // Not through pnpm: its standalone program reads `--env-file` as its own.
  const proc = spawn(
    "node_modules/.bin/wrangler",
    [...args, "--persist-to", state, "--env-file", settings],
    {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
      env,
      detached: true,
    },
  );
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
  // The app's folder has to exist, but these tests don't need the app in it.
  mkdirSync(new URL("site", cwd), { recursive: true });
  const google = await startGoogle();
  const push = await startPushService();
  const clean = () => {
    google.stop();
    push.stop();
    rmSync(state, { recursive: true, force: true });
  };
  try {
    // Used in place of .dev.vars, so a developer's own settings never matter here.
    const settings = join(state, "test.env");
    const values = {
      GOOGLE_CLIENT_ID: "test-client",
      GOOGLE_KEYS_URL: google.url,
      SESSION_SECRET: "only for tests, at least 32 letters",
      PUSH_SERVICES: push.url,
      PUSH_CONTACT: "https://gritleaf.example",
      PUSH_KEY: pushKey(),
      ALLOWED_EMAILS: "asha@gmail.com,biju@gmail.com,invited@example.com",
    };
    writeFileSync(
      settings,
      Object.entries(values)
        .map(([k, v]) => `${k}='${v}'\n`)
        .join(""),
    );
    project.provide("googleKey", google.privateKey);
    project.provide("pushUrl", push.url);
    project.provide("state", state);

    const empty = await start(state, settings);
    await stop(empty.proc);
    project.provide("beforeMigrations", empty.health);

    const migrate = ["exec", "wrangler", "d1", "migrations", "apply", "DB", "--local"];
    execFileSync("pnpm", [...migrate, "--persist-to", state], { cwd, env, stdio: "pipe" });

    const ready = await start(state, settings);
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
