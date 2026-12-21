/**
 * UUIDv7 (RFC 9562): 48-bit Unix time in ms, then random bits. Ids made later
 * sort later as plain strings, which keeps the outbox in write order.
 *
 * Within one millisecond, a 12-bit counter in `rand_a` keeps ids increasing; if
 * it runs out (4096 ids in 1 ms) we borrow the next millisecond.
 */
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function isUuidV7(value: string): boolean {
  return UUID_V7.test(value);
}

export interface UuidV7Source {
  now: () => number;
  random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array;
}

const defaultSource: UuidV7Source = {
  now: () => Date.now(),
  random: (bytes) => crypto.getRandomValues(bytes),
};

/** Makes a generator; tests pass a fixed clock and randomness. */
export function createUuidV7(source: UuidV7Source = defaultSource): () => string {
  let lastMs = -1;
  let counter = 0;
  return () => {
    let ms = source.now();
    if (ms <= lastMs) {
      ms = lastMs;
      counter += 1;
      if (counter > 0xfff) {
        ms += 1;
        counter = 0;
      }
    } else {
      counter = 0;
    }
    lastMs = ms;

    const b = source.random(new Uint8Array(16));
    // 48-bit timestamp, big-endian. (Division, not bit shifts: JS shifts are 32-bit.)
    for (let i = 5; i >= 0; i--) {
      b[i] = ms % 256;
      ms = Math.floor(ms / 256);
    }
    b[6] = 0x70 | (counter >> 8); // version 7 + top 4 counter bits
    b[7] = counter & 0xff;
    b[8] = 0x80 | (b[8]! & 0x3f); // RFC 4122 variant
    const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  };
}

/** The app's shared generator. */
export const uuidv7 = createUuidV7();
