import { handlePush, type WorkerScope } from "./worker.ts";

handlePush(self as unknown as WorkerScope);
