// The browser client in production. In development Bun's HTML-import route bundles web/ on the fly
// (hot reload); in production that route would send one 4 MB script with no compression and no
// caching, so the server builds the client itself, once, at start-up (`buildClient`):
//   - the code is split, so the two rarely used libraries (the map's layout engine, the emoji
//     table) only download when they're needed;
//   - every file's name carries a hash of its contents, so each can be cached for a year;
//   - each is compressed once (brotli and gzip) and kept in memory; a request picks by
//     Accept-Encoding and costs nothing to compress.
// Nothing is written inside the app (the Docker image runs as a user that can't): the build runs in
// a short-lived process of its own, into a temporary folder that is read once and removed.

import { brotliCompress, constants, gzip } from "node:zlib";
import { promisify } from "node:util";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtemp, rm } from "node:fs/promises";

const brotli = promisify(brotliCompress);
const gz = promisify(gzip);

/** Where the built files are served from. Their names are hashed, so a path never changes meaning. */
export const ASSET_PREFIX = "/assets/";

/** One built file, with its compressed forms ready. */
interface Asset {
  type: string;
  etag: string;
  raw: Uint8Array;
  br?: Uint8Array;
  gzip?: Uint8Array;
}

export interface Client {
  /** The app's page, its script and style addresses pointing into ASSET_PREFIX. */
  shell: { body: ArrayBuffer; type: string };
  /** The built file called `name` (as in ASSET_PREFIX + name), or a 404. */
  serve(req: Request, name: string): Response;
  /** What was built, for the start-up log and the tests. */
  files: { name: string; size: number; br: number; gzip: number }[];
}

// Only text compresses: images are already compressed.
const compressible = (type: string) => /^(text\/|application\/(javascript|json|manifest\+json))|svg/.test(type);

/** The names in an If-None-Match header, without quotes or the weak marker. */
const etagsOf = (header: string | null) => (header ?? "").split(",").map((s) => s.trim().replace(/^W\//, ""));

/** One built file as the builder leaves it on disk for the server to pick up. */
interface Built {
  name: string;
  type: string;
  br: boolean;
  gzip: boolean;
}

/** Bundles and compresses the client into `dir`, with a `built.json` naming what's there. Run in
 *  a process of its own (src/buildClient.ts): the bundler keeps about 90 MB once it has run, which
 *  a server that lives for weeks shouldn't carry for a second of work at start-up. */
export async function bundleInto(dir: string): Promise<void> {
  const entry = join(import.meta.dir, "..", "web", "index.html");
  const result = await Bun.build({
    entrypoints: [entry],
    splitting: true,
    minify: true,
    target: "browser",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  if (!result.success) throw new Error(`building the client failed:\n${result.logs.join("\n")}`);
  // Compressing is the slow part (brotli especially), so all the files go at once.
  const built: Built[] = await Promise.all(
    result.outputs.map(async (o) => {
      const name = o.path.replace(/^\.\//, "");
      const raw = new Uint8Array(await o.arrayBuffer());
      await Bun.write(join(dir, name), raw);
      const squash = name !== "index.html" && compressible(o.type) && raw.length > 1024;
      if (squash) {
        const [b, g] = await Promise.all([
          brotli(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } }),
          gz(raw, { level: 9 }),
        ]);
        await Promise.all([Bun.write(join(dir, `${name}.br`), b), Bun.write(join(dir, `${name}.gz`), g)]);
      }
      return { name, type: o.type, br: squash, gzip: squash };
    }),
  );
  await Bun.write(join(dir, "built.json"), JSON.stringify(built));
}

/** Builds the client. Throws if the build fails: better to refuse to start than to serve nothing. */
export async function buildClient(): Promise<Client> {
  const dir = await mkdtemp(join(tmpdir(), "do-notes-client-"));
  const assets = new Map<string, Asset>();
  let html = "";
  try {
    const child = Bun.spawn([process.execPath, join(import.meta.dir, "buildClient.ts"), dir], { stdout: "inherit", stderr: "inherit" });
    if ((await child.exited) !== 0) throw new Error("building the client failed");
    const bytes = async (file: string) => new Uint8Array(await Bun.file(join(dir, file)).arrayBuffer());
    for (const f of (await Bun.file(join(dir, "built.json")).json()) as Built[]) {
      const raw = await bytes(f.name);
      if (f.name === "index.html") {
        html = new TextDecoder().decode(raw);
        continue;
      }
      // The manifest and icons keep their own routes (server.ts), which the manifest itself names.
      if (/^(manifest|icon|apple-touch-icon)-/.test(f.name)) continue;
      const asset: Asset = { type: f.type, etag: `"${Bun.hash(raw).toString(36)}"`, raw };
      if (f.br) asset.br = await bytes(`${f.name}.br`);
      if (f.gzip) asset.gzip = await bytes(`${f.name}.gz`);
      assets.set(f.name, asset);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  if (!html) throw new Error("building the client gave no page");

  // The page names its files relative to itself ("./chunk-x.js"), which breaks on any path below
  // the root; point them at ASSET_PREFIX, and the manifest and icons at their fixed routes.
  const shellHtml = html.replace(/(href|src)="\.\/([^"]+)"/g, (_m, attr: string, file: string) => {
    if (assets.has(file)) return `${attr}="${ASSET_PREFIX}${file}"`;
    const fixed = file.match(/^(manifest|icon|apple-touch-icon)-[a-z0-9]+(\.[a-z]+)$/);
    return fixed ? `${attr}="/${fixed[1]}${fixed[2]}"` : _m;
  });
  if (/(?:href|src)="\.\//.test(shellHtml)) throw new Error("the built page still names a file by a relative address");

  return {
    shell: { body: new TextEncoder().encode(shellHtml).buffer as ArrayBuffer, type: "text/html;charset=utf-8" },
    files: [...assets].map(([name, a]) => ({ name, size: a.raw.length, br: a.br?.length ?? 0, gzip: a.gzip?.length ?? 0 })),
    serve(req, name) {
      const a = assets.get(name);
      if (!a) return new Response("Not found", { status: 404 });
      const accepts = req.headers.get("accept-encoding") ?? "";
      const encoding = a.br && /\bbr\b/.test(accepts) ? "br" : a.gzip && /\bgzip\b/.test(accepts) ? "gzip" : null;
      // One tag per encoding, since the bytes differ.
      const etag = encoding ? `${a.etag.slice(0, -1)}-${encoding}"` : a.etag;
      const headers: Record<string, string> = {
        "Content-Type": a.type,
        "Cache-Control": "public, max-age=31536000, immutable",
        ETag: etag,
        Vary: "Accept-Encoding",
      };
      if (etagsOf(req.headers.get("if-none-match")).includes(etag)) return new Response(null, { status: 304, headers });
      if (encoding) headers["Content-Encoding"] = encoding;
      return new Response((encoding === "br" ? a.br : encoding === "gzip" ? a.gzip : a.raw) as BodyInit, { headers });
    },
  };
}

/** Compresses a large JSON answer if the client accepts it (the API's central place: server.ts
 *  `guard`). Streams, downloads and anything already encoded pass through untouched. */
export async function compressJson(req: Request, res: Response): Promise<Response> {
  if (res.status !== 200 || res.headers.has("Content-Encoding") || res.headers.has("Content-Disposition") || !res.body) return res;
  if (!(res.headers.get("Content-Type") ?? "").startsWith("application/json")) return res;
  const accepts = req.headers.get("accept-encoding") ?? "";
  const encoding = /\bbr\b/.test(accepts) ? "br" : /\bgzip\b/.test(accepts) ? "gzip" : null;
  if (!encoding) return res;
  const raw = new Uint8Array(await res.arrayBuffer());
  const headers = new Headers(res.headers);
  headers.append("Vary", "Accept-Encoding");
  // Small answers cost more to compress than they save.
  if (raw.length <= 1024) return new Response(raw, { status: res.status, headers });
  // A strong tag on the plain body would be wrong for the compressed one.
  const tag = headers.get("ETag");
  if (tag) headers.set("ETag", `${tag.replace(/"$/, "")}-${encoding}"`);
  headers.set("Content-Encoding", encoding);
  const body = encoding === "br" ? await brotli(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }) : await gz(raw, { level: 5 });
  return new Response(body, { status: res.status, headers });
}
