// Prints a new value for the secret PUSH_KEY (reminders, #48). A new key ends every
// device's reminders until its app is opened again, so make it once.
//   node crates/api/scripts/push-key.mjs | pnpm --filter @getfit/api exec wrangler secret put PUSH_KEY
import { Buffer } from "node:buffer";
import process from "node:process";
import { generateKeyPairSync } from "node:crypto";

export function pushKey() {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = privateKey.export({ format: "jwk" });
  const point = [
    Buffer.from([4]),
    Buffer.from(jwk.x, "base64url"),
    Buffer.from(jwk.y, "base64url"),
  ];
  return JSON.stringify({ public: Buffer.concat(point).toString("base64url"), private: jwk });
}

if (import.meta.main) process.stdout.write(pushKey());
