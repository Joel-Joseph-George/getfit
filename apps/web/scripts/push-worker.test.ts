import { expect, it, vi } from "vitest";
import { pushWorker } from "./push-worker.ts";

it("makes one small plain script that listens for pushes", async () => {
  const { file, plugin } = await pushWorker();
  expect(file).toMatch(/^assets\/push-[0-9a-f]{8}\.js$/);
  const emitFile = vi.fn();
  (plugin.generateBundle as unknown as () => void).call({ emitFile });
  const { fileName, source } = emitFile.mock.calls[0]![0] as { fileName: string; source: string };
  expect(fileName).toBe(file);
  // Dexie or React in here would make it far bigger.
  expect(source.length).toBeLessThan(10_000);
  const heard: string[] = [];
  new Function("self", source)({ addEventListener: (type: string) => heard.push(type) });
  expect(heard).toEqual(["push", "notificationclick"]);
});
