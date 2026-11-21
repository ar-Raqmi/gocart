import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** The app/ directory, wherever a script is started from. */
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
