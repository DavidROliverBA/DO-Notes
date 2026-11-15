// Folders on this iPhone, on the simulator: builds the standalone client, then the app with it
// inside, and runs ios/Tests/UI/FoldersTests.swift (a folder opened, followed as files change,
// typed into). Screenshots go to the folder given. Needs Xcode and XcodeGen; no server or database.
//
//   bun scripts/ios-folders.ts [screenshot folder] [simulator name]

import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const SHOTS = resolve(process.argv[2] ?? "screens/ios-folders");
const SIM = process.argv[3] ?? "iPhone 18 Pro";
const BUNDLE = "com.davidroliver.commonplace";
const DEVELOPER_DIR = process.env.DEVELOPER_DIR ?? "/Applications/Xcode.app/Contents/Developer";

function run(cmd: string[], opts: { env?: Record<string, string>; mayFail?: boolean; cwd?: string } = {}) {
  console.log(`$ ${cmd.join(" ")}`);
  const p = Bun.spawnSync(cmd, { cwd: opts.cwd ?? "ios", env: { ...process.env, DEVELOPER_DIR, ...opts.env }, stdout: "pipe", stderr: "pipe" });
  const out = p.stdout.toString() + p.stderr.toString();
  if (process.env.IOS_E2E_LOG) Bun.write(`${process.env.IOS_E2E_LOG}/${Date.now()}.log`, out);
  for (const line of out.split("\n")) if (/error:|Test Case .*(passed|failed|skipped)|\*\* (TEST|BUILD)|XCTAssert/.test(line)) console.log("  " + line.trim());
  if (p.exitCode !== 0 && !opts.mayFail) throw new Error(`${cmd[0]} failed (exit ${p.exitCode})`);
}

mkdirSync(SHOTS, { recursive: true });
let failed = false;
try {
  run(["bun", "standalone/build.ts"], { cwd: "." });
  const xcode = ["xcodebuild", "-project", "Commonplace.xcodeproj", "-scheme", "Commonplace", "-destination", `platform=iOS Simulator,name=${SIM}`, "-derivedDataPath", "build/e2e"];
  run(["xcodegen", "-q"]);
  run(["xcrun", "simctl", "boot", SIM], { mayFail: true });
  run(["xcrun", "simctl", "uninstall", SIM, BUNDLE], { mayFail: true });
  run([...xcode, "test", "-only-testing:CommonplaceUITests/FoldersTests"], { env: { TEST_RUNNER_CP_FOLDERS: "1", TEST_RUNNER_CP_SHOT_DIR: SHOTS } });
  console.log(`✓ folders on the iPhone: screenshots in ${SHOTS}`);
} catch (e) {
  failed = true;
  console.error(String(e));
}
process.exit(failed ? 1 : 0);
