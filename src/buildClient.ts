// The client's build, as a process of its own (src/assets.ts `buildClient` runs it at start-up and
// reads what it leaves): `bun src/buildClient.ts <folder>`.

import { bundleInto } from "./assets";

const dir = process.argv[2];
if (!dir) throw new Error("usage: bun src/buildClient.ts <folder>");
await bundleInto(dir);
