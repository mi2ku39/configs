import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, vi, type TestContext } from "vitest";
import { main as cliMain } from "./cli.ts";
import { main as actionsMain } from "./github/actions.ts";

const cli = join(import.meta.dirname, "cli.ts");
const adapter = join(import.meta.dirname, "github/actions.ts");
const lock = "pnpm-lock.yaml",
  workspace = "pnpm-workspace.yaml",
  state = ".dependency-security.json";

// 実レジストリに依存せず、別プロセスの pnpm がファイルを書き換える状況を再現する。
const fake = `#!/usr/bin/env node
const fs=require("node:fs");
const read=name=>fs.readFileSync(name,"utf8");
const lock="pnpm-lock.yaml", ws="pnpm-workspace.yaml";
const mode=process.env.SCENARIO;
const [cmd,arg,fix]=process.argv.slice(2);
if(cmd==="audit" && arg==="--json"){
  if(mode==="offline"){console.error("ECONNRESET");process.exit(1);}
  if(mode==="unavailable"){console.log(JSON.stringify({error:{code:"ERR_PNPM_AUDIT_BAD_RESPONSE",message:"The audit endpoint (at https://registry.npmjs.org/-/npm/v1/security/advisories/bulk) responded with 503: "}}));process.exit(1);}
  if(mode==="forbidden"){console.log(JSON.stringify({error:{code:"ERR_PNPM_AUDIT_BAD_RESPONSE",message:"The audit endpoint (at https://registry.npmjs.org/-/npm/v1/security/advisories/bulk) responded with 403: "}}));process.exit(1);}
  if(mode==="error" && read(lock)==="fixed") process.exit(1);
  const vulnerable=read(lock)==="old" || read(lock).startsWith("importers:");
  console.log(JSON.stringify({advisories:vulnerable?{a:{id:1,module_name:"a",severity:"high",findings:[{version:"1.0.0"}]}}:{}}));
  process.exit(vulnerable?1:0);
}
if(cmd==="audit" && fix==="update" && ["update","error","fail"].includes(mode)){
  if(!fs.existsSync("nested/lib/package.json")) process.exit(2);
  fs.writeFileSync(lock,"fixed");
}
if(cmd==="audit" && fix==="override" && mode==="override"){
  fs.appendFileSync(ws,"overrides:\\n  a@<2: ^2.0.0\\nminimumReleaseAgeExclude:\\n  - a@2.0.0\\n");
  fs.writeFileSync(lock,"fixed");
}
if(cmd==="install" && mode==="fail") process.exit(1);
if(cmd==="install" && mode==="regression" && !read(ws).includes("a@<2")) fs.writeFileSync(lock,"old");
if(cmd==="config") console.log("1440");
if(cmd==="view") console.log(JSON.stringify({"2.0.0":"2020-01-01"}));
`;

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "cli-test-"));
  t.onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const write = (name: string, value: string) => writeFileSync(join(dir, name), value);
  const read = (name: string) => readFileSync(join(dir, name), "utf8");
  mkdirSync(join(dir, "nested/lib"), { recursive: true });
  write("nested/lib/package.json", "{}");
  write("package.json", "{}");
  write(lock, "old");
  write(workspace, "packages: [nested/*]\n");
  writeFileSync(join(dir, "pnpm"), fake, { mode: 0o755 });
  // 偽の pnpm と GitHub Actions の出力先を使う環境変数
  const env = (mode: string) => ({
    PATH: dir + ":" + process.env.PATH,
    SCENARIO: mode,
    GITHUB_STEP_SUMMARY: join(dir, "summary"),
    GITHUB_OUTPUT: join(dir, "output"),
    REPORT_FILE: join(dir, "report"),
  });
  // カバレッジを計測できるよう、CLI の処理はテストと同じプロセスで呼び出す。
  async function run(mode: string, args: string[], code = 0, github = false) {
    for (const [name, value] of Object.entries(env(mode))) vi.stubEnv(name, value);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const status = github
        ? await actionsMain([...args, "--cwd", dir])
        : await cliMain([...args, "--cwd", dir, "--json"]);
      assert.equal(status, code, error.mock.calls.flat().join("\n"));
      const stdout = log.mock.calls.flat().join("\n");
      return github ? stdout : JSON.parse(stdout);
    } finally {
      log.mockRestore();
      error.mockRestore();
      vi.unstubAllEnvs();
    }
  }
  function launch(script: string, mode: string, args: string[]) {
    return spawnSync(process.execPath, [script, ...args, "--cwd", dir], {
      cwd: dir,
      encoding: "utf8",
      env: { ...process.env, ...env(mode) },
    });
  }
  return { dir, run, launch, write, read };
}

test("dry-run と再実行で元の内容を維持する", { timeout: 30_000 }, async (t) => {
  const { run, read, dir } = fixture(t);
  const preview = await run("override", ["remediate", "--dry-run"]);
  assert.deepEqual(preview.files, [lock, workspace, state]);
  assert.equal(read(lock), "old");
  assert.ok(!existsSync(join(dir, state)));
  const result = await run("override", ["remediate"]);
  assert.equal(result.fixed.length, 1);
  assert.equal(result.overrides.added[0].key, "a@<2");
  assert.ok(result.reviewReasons.length);
  assert.deepEqual((await run("override", ["remediate"])).files, []);
  const cleanup = await run("regression", ["cleanup"]);
  assert.equal(cleanup.kept.length, 1);
  assert.deepEqual(cleanup.exclusions.removed, ["a@2.0.0"]);
  assert.equal(read(lock), "fixed");
  assert.equal((await run("safe", ["cleanup"])).overrides.removed.length, 1);
  assert.deepEqual((await run("safe", ["cleanup"])).files, []);
});
test("手動追加と変更済みの override は残す", { timeout: 30_000 }, async (t) => {
  const { run, read, write } = fixture(t);
  await run("override", ["remediate"]);
  write(workspace, read(workspace).replace("^2.0.0", "^3.0.0\n  b@<2: ^2.0.0"));
  await run("safe", ["cleanup"]);
  assert.match(read(workspace), /a@<2: \^3.0.0/);
  assert.match(read(workspace), /b@<2/);
  assert.deepEqual(JSON.parse(read(state)).overrides, {});
});
test("修正版なし、監査不能、再解決失敗を区別する", { timeout: 30_000 }, async (t) => {
  const { run, read } = fixture(t);
  assert.equal((await run("none", ["remediate"])).remaining.length, 1);
  for (const mode of ["fail", "error"]) {
    await run(mode, ["remediate"], 2);
    assert.equal(read(lock), "old");
  }
});
test("差分監査の閾値とエラーを区別する", { timeout: 30_000 }, async (t) => {
  const { run, dir, read } = fixture(t);
  const base = fixture(t);
  const args = ["audit-diff", "--base", base.dir];
  assert.deepEqual((await run("safe", args)).introduced, []);
  base.write(lock, "fixed");
  assert.equal((await run("safe", args, 1)).blocking, true);
  assert.equal((await run("safe", [...args, "--fail-level", "critical"])).blocking, false);
  await run("error", args, 2);
  for (const mode of ["offline", "unavailable"]) {
    assert.equal((await run(mode, args, 2)).error, "AUDIT_UNAVAILABLE");
    assert.match(await run(mode, args, 0, true), /^::warning::監査レジストリに接続できない/);
  }
  assert.equal((await run("forbidden", args, 2)).error, "EXECUTION_FAILED");
  await run("forbidden", args, 2, true);
  await run("error", args, 2, true);
  assert.equal(read(lock), "old");
  assert.ok(!existsSync(join(dir, "summary")));
});
test("Actions は lockfile のみの修正を自動マージ候補にする", { timeout: 30_000 }, async (t) => {
  for (const scenario of ["update", "none", "override"]) {
    const { run, read } = fixture(t);
    await run(scenario, ["remediate"], 0, true);
    assert.equal(
      read("output"),
      `changed=${scenario !== "none"}\nautomerge=${scenario === "update"}\n`,
    );
    assert.equal(read("summary"), read("report"));
  }
});

test("Actions の PR 本文には修正前の直接依存と経路を記載する", { timeout: 30_000 }, async (t) => {
  const { write, run, read } = fixture(t);
  write(
    lock,
    `importers:
  nested/lib:
    devDependencies:
      tool: {version: 3.0.0}
snapshots:
  tool@3.0.0:
    dependencies:
      a: 1.0.0
  a@1.0.0: {}
`,
  );
  await run("override", ["remediate"], 0, true);
  assert.match(read("report"), /\| `nested\/lib` \| `devDependencies` \| `tool@3\.0\.0` \|/);
  assert.match(read("report"), /tool@3\.0\.0 → a@1\.0\.0/);
});

test("CLI を直接起動すると結果を標準出力に、判定を終了コードに返す", { timeout: 30_000 }, (t) => {
  const { launch } = fixture(t);
  const base = fixture(t);
  base.write(lock, "fixed");
  const result = launch(cli, "safe", ["audit-diff", "--base", base.dir, "--json"]);
  assert.equal(result.status, 1, result.stderr);
  assert.equal(JSON.parse(result.stdout).introduced.length, 1);
});
test("Actions を直接起動すると概要を書き込み、判定を終了コードに返す", { timeout: 30_000 }, (t) => {
  const { launch, read } = fixture(t);
  const base = fixture(t);
  base.write(lock, "fixed");
  const result = launch(adapter, "safe", ["audit-diff", "--base", base.dir]);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /^::error::新たな脆弱性を 1 件検出しました/);
  assert.match(read("summary"), /\| high \|/);
});
