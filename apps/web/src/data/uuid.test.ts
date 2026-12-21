import { describe, expect, it } from "vitest";
import { createUuidV7, isUuidV7, uuidv7 } from "./uuid.ts";

const zeros = (b: Uint8Array) => b.fill(0);
const ones = (b: Uint8Array) => b.fill(0xff);

describe("uuidv7", () => {
  it("makes valid, unique version-7 ids", () => {
    const ids = Array.from({ length: 100 }, () => uuidv7());
    expect(ids.every(isUuidV7)).toBe(true);
    expect(new Set(ids).size).toBe(100);
  });

  it("puts the timestamp first, big-endian", () => {
    const next = createUuidV7({ now: () => 0x0123456789ab, random: zeros });
    expect(next()).toBe("01234567-89ab-7000-8000-000000000000");
  });

  it("sets version and variant bits whatever the random bytes", () => {
    const id = createUuidV7({ now: () => 1, random: ones })();
    expect(id).toBe("00000000-0001-7000-bfff-ffffffffffff");
    expect(isUuidV7(id)).toBe(true);
  });

  it("keeps increasing within one millisecond and when the clock goes back", () => {
    let t = 1000;
    const next = createUuidV7({ now: () => t, random: ones });
    const a = next();
    const b = next();
    t = 999;
    const c = next();
    expect([a, b, c]).toEqual([a, b, c].toSorted());
    expect(new Set([a, b, c]).size).toBe(3);
    expect(b.slice(14, 18)).toBe("7001");
  });

  it("borrows the next millisecond after 4096 ids in one", () => {
    const next = createUuidV7({ now: () => 5, random: zeros });
    let last = "";
    for (let i = 0; i < 4097; i++) last = next();
    expect(last).toBe("00000000-0006-7000-8000-000000000000");
  });

  it("rejects other strings", () => {
    expect(isUuidV7("00000000-0000-4000-8000-000000000000")).toBe(false);
    expect(isUuidV7("nope")).toBe(false);
  });
});
