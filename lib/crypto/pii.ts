/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import "server-only";

// The key never reaches the browser: this guard fails the build if a client
// component imports the helpers. See pii-core.ts for how values are stored.
export { decryptPii, encryptPii, last4, normalizePii } from "./pii-core";
