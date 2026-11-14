// The production client (src/assets.ts): split, hashed, cached for a year and compressed. Starts the
// server in production mode on its own port and its own database (commonplace_build), so it can run
// beside the other suites. Needs Postgres (docker compose up -d db).

import { afterAll, beforeAll, expect, test } from "bun:test";
import postgres from "postgres";

const PORT = 3491;
const BASE = `http://localhost:${PORT}`;
const ADMIN_DB = process.env.UI_ADMIN_DATABASE_URL ?? "postgres://commonplace:commonplace@localhost:5434/commonplace";
const DB = ADMIN_DB.replace(/\/[^/]*$/, "/commonplace_build");

let server: ReturnType<typeof Bun.spawn>;
let entry = ""; // the page's script, e.g. /assets/chunk-abc.js
let shell: Response;

// Fetch without letting Bun decode the body, so the encoding the server chose can be read.
const get = (path: string, headers: Record<string, string> = {}) => fetch(`${BASE}${path}`, { headers: { "accept-encoding": "identity", ...headers }, decompress: false } as RequestInit);

beforeAll(async () => {
  const admin = postgres(ADMIN_DB, { onnotice: () => {} });
  await admin.unsafe("drop database if exists commonplace_build with (force)");
  await admin.unsafe("create database commonplace_build");
  await admin.end();
  server = Bun.spawn(["bun", "src/server.ts"], {
    env: { ...process.env, DATABASE_URL: DB, PORT: String(PORT), SETUP_TOKEN: "", EMBEDDING_PROVIDER: "hash", SECRETS_KEY: "build-test-key", NODE_ENV: "production" },
    stdout: "ignore",
    stderr: "inherit",
  });
  for (let i = 0; i < 300; i++) {
    if ((await fetch(`${BASE}/health`).catch(() => null))?.ok) break;
    await Bun.sleep(100);
  }
  shell = await get("/");
  entry = (await shell.clone().text()).match(/<script[^>]*src="(\/assets\/[^"]+\.js)"/)?.[1] ?? "";
}, 60000);

afterAll(async () => {
  server?.kill();
  await server?.exited;
});

test("the page is not cached, keeps its security headers and names the built files by absolute address", async () => {
  expect(shell.status).toBe(200);
  expect(shell.headers.get("cache-control")).toBe("no-cache");
  expect(shell.headers.get("content-security-policy")).toContain("script-src 'self';");
  expect(shell.headers.get("x-frame-options")).toBe("DENY");
  expect(entry).toMatch(/^\/assets\/chunk-[a-z0-9]+\.js$/);
  const html = await shell.text();
  expect(html).not.toContain('"./');
  expect(html).toMatch(/href="\/assets\/chunk-[a-z0-9]+\.css"/);
});

test("the entry script is immutable, comes brotli or gzip when asked, and answers 304 to its tag", async () => {
  const raw = await get(entry);
  expect(raw.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
  expect(raw.headers.get("content-type")).toContain("javascript");
  expect(raw.headers.get("vary")).toBe("Accept-Encoding");
  expect(raw.headers.get("content-encoding")).toBeNull();
  // Splitting worked: the two lazy libraries are not in it.
  const size = (await raw.arrayBuffer()).byteLength;
  expect(size).toBeLessThan(3 * 1024 * 1024);

  const br = await get(entry, { "accept-encoding": "gzip, br" });
  expect(br.headers.get("content-encoding")).toBe("br");
  const brSize = (await br.arrayBuffer()).byteLength;
  const gz = await get(entry, { "accept-encoding": "gzip" });
  expect(gz.headers.get("content-encoding")).toBe("gzip");
  const gzSize = (await gz.arrayBuffer()).byteLength;
  expect(brSize).toBeLessThan(gzSize);
  expect(gzSize).toBeLessThan(size / 2);

  const tag = br.headers.get("etag")!;
  expect(tag).toBeTruthy();
  expect(gz.headers.get("etag")).not.toBe(tag);
  const again = await get(entry, { "accept-encoding": "gzip, br", "if-none-match": tag });
  expect(again.status).toBe(304);
  expect(again.headers.get("cache-control")).toContain("immutable");
});

test("an unknown file is a 404, and large JSON answers are compressed", async () => {
  expect((await get("/assets/chunk-nothere.js")).status).toBe(404);
  // /api/session is small: left alone. A big answer needs an account, so the helper is tested directly.
  const { compressJson } = await import("../src/assets");
  const body = JSON.stringify({ notes: Array.from({ length: 200 }, (_, i) => ({ id: i, title: `Note number ${i}` })) });
  const send = (enc: string, res = Response.json(JSON.parse(body))) => compressJson(new Request(BASE, { headers: { "accept-encoding": enc } }), res);
  const gz = await send("gzip");
  expect(gz.headers.get("content-encoding")).toBe("gzip");
  expect(Bun.gunzipSync(new Uint8Array(await gz.arrayBuffer()))).toEqual(new TextEncoder().encode(body));
  expect((await send("identity")).headers.get("content-encoding")).toBeNull();
  expect((await send("gzip", Response.json({ a: 1 }))).headers.get("content-encoding")).toBeNull();
  const sse = new Response("x".repeat(5000), { headers: { "Content-Type": "text/event-stream" } });
  expect((await send("gzip", sse)).headers.get("content-encoding")).toBeNull();
});
