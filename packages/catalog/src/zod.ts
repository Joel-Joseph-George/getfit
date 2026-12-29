/**
 * Zod, set up for the app's security policy: it would otherwise try to run code it
 * generates, which the policy blocks. Import `z` from here, so this always runs first.
 */
import { z } from "zod";

z.config({ jitless: true });

export { z };
