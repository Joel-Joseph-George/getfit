import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "../auth/session.ts";
import { STARTER_REMINDERS, utcMinutes, type Reminders } from "../push/reminders.ts";
import { fakePush, removeFakePush } from "../test/fake-push.ts";
import { getDb } from "./db.ts";
import {
  BlockedError,
  endReminders,
  forgetReminders,
  pushSupport,
  readReminders,
  refreshReminders,
  saveReminders,
} from "./reminders.ts";

const NOW = new Date("2026-12-30T08:00:00Z");
const ON: Reminders = {
  ...STARTER_REMINDERS,
  weight: { on: true, times: ["07:30"], days: [0] },
};
let userId: string;
const session = {
  getUser: () => ({ id: userId, name: "Asha", email: "" }),
  accessToken: async () => "t",
  dropAccessToken: vi.fn(),
} as unknown as Session;

let push: ReturnType<typeof fakePush>;
const methods = () => push.asked.map((a) => a.method);
const save = (reminders: Reminders) => saveReminders(getDb(), session, reminders, NOW);
const refresh = (now = NOW) => refreshReminders(getDb(), session, now);

beforeEach(() => {
  userId = "u1";
  push = fakePush();
});
afterEach(async () => {
  removeFakePush();
  await getDb().meta.clear();
});

describe("saving", () => {
  it("asks for permission, then gives the server an address and the times", async () => {
    await save(ON);
    expect(push.asked).toEqual([
      { method: "GET" },
      {
        method: "PUT",
        body: { endpoint: "https://push.example/1", minutes: utcMinutes(ON, NOW) },
      },
    ]);
    expect(await readReminders(getDb())).toEqual(ON);
  });

  it("changes nothing when notifications aren't allowed", async () => {
    push.answer = "denied";
    await expect(save(ON)).rejects.toBeInstanceOf(BlockedError);
    expect(push.asked).toEqual([]);
    expect(await readReminders(getDb())).toEqual(STARTER_REMINDERS);
  });

  it("keeps the old choices when the server doesn't answer well", async () => {
    push.status = 401;
    await expect(save(ON)).rejects.toThrow("401");
    expect(session.dropAccessToken).toHaveBeenCalled();
    expect(await readReminders(getDb())).toEqual(STARTER_REMINDERS);
  });

  it("with everything off, tells the server and gives the address up", async () => {
    await save(ON);
    await save(STARTER_REMINDERS);
    expect(push.asked.at(-1)).toEqual({
      method: "DELETE",
      body: { endpoint: "https://push.example/1" },
    });
    expect(push.subscription).toBeUndefined();
  });

  it("with everything off from the start, asks nobody", async () => {
    await save(STARTER_REMINDERS);
    expect(push.asked).toEqual([]);
    expect(push.permission).toBe("default");
  });
});

describe("when the app starts", () => {
  it("does nothing unless reminders are on and allowed", async () => {
    await refresh();
    await save(ON);
    push.asked.length = 0;
    push.permission = "default";
    await refresh();
    expect(push.asked).toEqual([]);
  });

  it("tells the server only what changed", async () => {
    await save(ON);
    push.asked.length = 0;
    await refresh();
    expect(methods()).toEqual(["GET"]);
    // The browser replaced its address.
    push.subscription = undefined;
    await refresh();
    expect(push.asked.at(-1)).toMatchObject({
      method: "PUT",
      body: { endpoint: "https://push.example/2" },
    });
  });

  it("gets a new address when the server has a new key", async () => {
    await save(ON);
    push.key = "BAUG";
    await refresh();
    expect(push.subscription).toEqual({ endpoint: "https://push.example/2", key: "BAUG" });
  });

  it("doesn't turn one person's reminders on for the next", async () => {
    await save(ON);
    userId = "u2";
    push.asked.length = 0;
    await refresh();
    expect(push.asked).toEqual([]);
    expect(push.subscription).toBeUndefined();
    expect(await readReminders(getDb())).toEqual(STARTER_REMINDERS);
  });
});

it("signing out ends them, and asks nobody if there were none", async () => {
  await endReminders(getDb(), session);
  expect(push.asked).toEqual([]);
  await save(ON);
  await endReminders(getDb(), session);
  expect(methods().at(-1)).toBe("DELETE");
  expect(await readReminders(getDb())).toEqual(STARTER_REMINDERS);
});

it("deleting the account leaves nothing here", async () => {
  await save(ON);
  push.asked.length = 0;
  await forgetReminders(getDb());
  expect(push.asked).toEqual([]);
  expect(push.subscription).toBeUndefined();
});

it("knows where reminders can work", async () => {
  expect(await pushSupport()).toBe("ready");
  push.permission = "denied";
  expect(await pushSupport()).toBe("blocked");
  removeFakePush();
  expect(await pushSupport()).toBe("unsupported");
});
