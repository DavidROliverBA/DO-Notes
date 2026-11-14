// Find a Chrome for the browser tests: CHROME_PATH, a Playwright download, or Google Chrome.

import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export function chromePath(): string {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const cache = join(homedir(), "Library/Caches/ms-playwright");
  if (existsSync(cache)) {
    for (const d of readdirSync(cache).filter((d) => d.startsWith("chromium-")).sort().reverse()) {
      for (const p of [
        "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
        "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
        "chrome-linux/chrome",
      ]) {
        if (existsSync(join(cache, d, p))) return join(cache, d, p);
      }
    }
  }
  const mac = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  if (existsSync(mac)) return mac;
  for (const linux of ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium"]) if (existsSync(linux)) return linux;
  throw new Error("No Chrome found: set CHROME_PATH");
}

/** Launch flags for every suite. Off a Mac, headless Chrome finds no mouse and reports
 *  `hover: none`, which hides the app's hover-only parts (block handles, link previews, the
 *  selection bar): say there's a fine pointer that hovers, as on a laptop. Touch emulation in the
 *  phone tests still overrides it. */
export const CHROME_ARGS = ["--no-sandbox", ...(process.platform === "darwin" ? [] : ["--blink-settings=primaryPointerType=4,availablePointerTypes=4,primaryHoverType=2,availableHoverTypes=2"])];
