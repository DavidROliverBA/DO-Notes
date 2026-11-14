// Typing in the iPhone app on the simulator, with the on-screen keyboard: a scratch server with
// its own database, the app signed in to it, a note opened and typed in (ios/Tests/UI/
// KeyboardTests.swift). Screenshots go to the folder given. Needs Xcode, XcodeGen and the docker
// database, as scripts/ios-e2e.ts does.
//
//   bun scripts/ios-keyboard.ts [screenshot folder] [simulator name]

import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { SQL } from "bun";

const PORT = 3297;
const BASE = `http://localhost:${PORT}`;
const ADMIN = "postgres://commonplace:commonplace@localhost:5434/commonplace";
const DB_NAME = "commonplace_ios_keyboard";
const DB = `postgres://commonplace:commonplace@localhost:5434/${DB_NAME}`;
const SHOTS = resolve(process.argv[2] ?? "screens/ios-keyboard");
const SIM = process.argv[3] ?? "iPhone 18 Pro";
const BUNDLE = "com.davidroliver.commonplace";
const DEVELOPER_DIR = process.env.DEVELOPER_DIR ?? "/Applications/Xcode.app/Contents/Developer";
const EMAIL = "phone@example.com";
const PASSWORD = "a-long-test-password";

function run(cmd: string[], opts: { env?: Record<string, string>; mayFail?: boolean; cwd?: string } = {}) {
  console.log(`$ ${cmd.join(" ")}`);
  const p = Bun.spawnSync(cmd, { cwd: opts.cwd ?? "ios", env: { ...process.env, DEVELOPER_DIR, ...opts.env }, stdout: "pipe", stderr: "pipe" });
  const out = p.stdout.toString() + p.stderr.toString();
  if (process.env.IOS_E2E_LOG) Bun.write(`${process.env.IOS_E2E_LOG}/${Date.now()}.log`, out);
  for (const line of out.split("\n")) if (/error:|Test Case .*(passed|failed|skipped)|\*\* (TEST|BUILD)|XCTAssert/.test(line)) console.log("  " + line.trim());
  if (p.exitCode !== 0 && !opts.mayFail) throw new Error(`${cmd[0]} failed (exit ${p.exitCode})`);
}

mkdirSync(SHOTS, { recursive: true });
const admin = new SQL(ADMIN);
await admin.unsafe(`drop database if exists ${DB_NAME} with (force)`);
await admin.unsafe(`create database ${DB_NAME}`);
await admin.close();

const server = Bun.spawn(["bun", "src/server.ts"], {
  env: { ...process.env, DATABASE_URL: DB, PORT: String(PORT), SETUP_TOKEN: "", AIXF_IDS: "false", EMBEDDING_PROVIDER: "hash", NODE_ENV: "production" },
  stdout: "ignore",
  stderr: "inherit",
});

let failed = false;
try {
  for (let i = 0; ; i++) {
    if (await fetch(`${BASE}/health`).then((r) => r.ok, () => false)) break;
    if (i > 100) throw new Error("the scratch server didn't start");
    await Bun.sleep(200);
  }
  const reg = await fetch(`${BASE}/api/register`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: EMAIL, password: PASSWORD, name: "Phone" }) });
  if (!reg.ok) throw new Error(`register: ${reg.status} ${await reg.text()}`);
  const cookie = reg.headers.get("set-cookie")!.split(";")[0]!;
  const api = (path: string, body?: unknown) =>
    fetch(`${BASE}/api${path}`, { method: body ? "POST" : "GET", headers: { Cookie: cookie, Origin: BASE, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }).then((r) => r.json() as Promise<any>);
  const vaults: { id: number }[] = await api("/vaults");
  const note = await api(`/vaults/${vaults[0]!.id}/notes`, { path: "Keyboard.md", content: `# Keyboard\n\nA line to tap into.\n\n- first\n- second\n\n${"More words to fill the page.\n\n".repeat(30)}` });
  if (!note?.id) throw new Error(`no note: ${JSON.stringify(note)}`);

  const xcode = ["xcodebuild", "-project", "Commonplace.xcodeproj", "-scheme", "Commonplace", "-destination", `platform=iOS Simulator,name=${SIM}`, "-derivedDataPath", "build/e2e", `SERVER_HOST=localhost:${PORT}`];
  run(["xcodegen", "-q"]);
  run(["xcrun", "simctl", "boot", SIM], { mayFail: true });
  run(["xcrun", "simctl", "uninstall", SIM, BUNDLE], { mayFail: true });
  run([...xcode, "test", "-only-testing:CommonplaceUITests/SignInTests"], { env: { TEST_RUNNER_CP_EMAIL: EMAIL, TEST_RUNNER_CP_PASSWORD: PASSWORD } });
  run([...xcode, "test", "-only-testing:CommonplaceUITests/KeyboardTests"], { env: { TEST_RUNNER_CP_NOTE_LINK: `commonplace://open/v/${vaults[0]!.id}/n/${note.id}`, TEST_RUNNER_CP_SHOT_DIR: SHOTS } });
  console.log(`✓ the keyboard test ran (it skips its keyboard checks when the simulator shows no on-screen keyboard); screenshots in ${SHOTS}`);
} catch (e) {
  failed = true;
  console.error(String(e));
} finally {
  server.kill();
}
process.exit(failed ? 1 : 0);
