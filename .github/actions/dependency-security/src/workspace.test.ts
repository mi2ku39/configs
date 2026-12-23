import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { parseDocument } from "yaml";
import {
  readWorkspace,
  writeWorkspace,
  snapshotFiles,
  isSecurityOverrideKey,
  listOverrideKeys,
  listReleaseAgeExclusions,
  parseVersionedExclusion,
  removeOverride,
  removeReleaseAgeExclusion,
} from "./workspace.ts";

const source = `packages:
  - apps/*

# 互換性のための設定
packageExtensions:
  "@sapphire/framework":
    dependencies:
      discord.js: ^14.26.4

minimumReleaseAgeExclude:
  - renovate
  - undici@7.30.1

overrides:
  undici@>=7.0.0 <7.30.1: ^7.30.1
  glob@<=14.0.5: ^14.0.6
`;

describe("isSecurityOverrideKey", () => {
  it("pnpm audit --fix override が追加する形式を対象にする", () => {
    assert.equal(isSecurityOverrideKey("undici@>=7.0.0 <7.30.1"), true);
    assert.equal(isSecurityOverrideKey("glob@<=14.0.5"), true);
    assert.equal(isSecurityOverrideKey("@scope/pkg@<1.0.0-beta.2"), true);
    assert.equal(isSecurityOverrideKey("minimatch@>=11.0.6 <=11.0.9"), true);
  });

  it("手動で追加した override は対象にしない", () => {
    assert.equal(isSecurityOverrideKey("foo"), false);
    assert.equal(isSecurityOverrideKey("@scope/pkg"), false);
    assert.equal(isSecurityOverrideKey("foo@^2.1.0"), false);
    assert.equal(isSecurityOverrideKey("foo@2"), false);
    assert.equal(isSecurityOverrideKey("qar@1>zoo"), false);
    assert.equal(isSecurityOverrideKey("qar@<1>zoo"), false);
    assert.equal(isSecurityOverrideKey("parent>child@<1.0.0"), false);
  });
});

describe("parseVersionedExclusion", () => {
  it("パッケージ名@完全なバージョンを分解する", () => {
    assert.deepEqual(parseVersionedExclusion("undici@7.30.1"), {
      name: "undici",
      version: "7.30.1",
    });
    assert.deepEqual(parseVersionedExclusion("@scope/pkg@1.0.0-rc.1"), {
      name: "@scope/pkg",
      version: "1.0.0-rc.1",
    });
  });

  it("名前だけ・範囲・ワイルドカードは null", () => {
    assert.equal(parseVersionedExclusion("renovate"), null);
    assert.equal(parseVersionedExclusion("@scope/pkg"), null);
    assert.equal(parseVersionedExclusion("foo@^1.0.0"), null);
    assert.equal(parseVersionedExclusion("@scope/*@1.0.0"), null);
    assert.equal(parseVersionedExclusion("foo@1.0.0 || 1.0.1"), null);
  });
});

describe("pnpm-workspace.yaml の編集", () => {
  it("override を削除し、他の設定とコメントを保つ", () => {
    const doc = parseDocument(source);
    assert.deepEqual(listOverrideKeys(doc), ["undici@>=7.0.0 <7.30.1", "glob@<=14.0.5"]);
    assert.equal(removeOverride(doc, "undici@>=7.0.0 <7.30.1"), true);
    assert.equal(removeOverride(doc, "missing"), false);
    const text = doc.toString({ lineWidth: 0 });
    assert.match(text, /# 互換性のための設定/);
    assert.match(text, /"@sapphire\/framework":/);
    assert.doesNotMatch(text, /undici@>=7/);
    assert.match(text, /glob@<=14\.0\.5: \^14\.0\.6/);
  });

  it("最後の override を削除したら overrides キーごと消す", () => {
    const doc = parseDocument(source);
    removeOverride(doc, "undici@>=7.0.0 <7.30.1");
    removeOverride(doc, "glob@<=14.0.5");
    assert.deepEqual(listOverrideKeys(doc), []);
    assert.doesNotMatch(doc.toString(), /overrides:/);
  });

  it("minimumReleaseAgeExclude の entry を削除する", () => {
    const doc = parseDocument(source);
    assert.deepEqual(listReleaseAgeExclusions(doc), ["renovate", "undici@7.30.1"]);
    assert.equal(removeReleaseAgeExclusion(doc, "undici@7.30.1"), true);
    assert.deepEqual(listReleaseAgeExclusions(doc), ["renovate"]);
  });

  it("変更しなければ元の文字列を保つ", () => {
    assert.equal(parseDocument(source).toString({ lineWidth: 0 }), source);
  });
});

describe("管理対象の境界", () => {
  it("比較演算子の前後に別の指定がある selector を管理しない", () => {
    for (const key of ["foo@1 <2", "foo@<2*", "foo@<2> child", "<2"]) {
      assert.equal(isSecurityOverrideKey(key), false, key);
    }
    assert.equal(isSecurityOverrideKey("a@>=1.0.0 <2.0.0"), true);
  });
  it("複数桁のバージョンと不正な接頭辞を区別する", () => {
    assert.deepEqual(parseVersionedExclusion("foo@12.34.56"), { name: "foo", version: "12.34.56" });
    assert.equal(parseVersionedExclusion("bad foo@12.34.56"), null);
  });
  it("存在しない項目は削除せず、最後の項目を削除したらキーも消す", () => {
    const doc = parseDocument("minimumReleaseAgeExclude: [foo@1.0.0]\n");
    assert.equal(removeOverride(doc, "missing"), false);
    assert.equal(removeReleaseAgeExclusion(doc, "missing"), false);
    assert.deepEqual(listReleaseAgeExclusions(doc), ["foo@1.0.0"]);
    assert.equal(removeReleaseAgeExclusion(doc, "foo@1.0.0"), true);
    assert.equal(doc.has("minimumReleaseAgeExclude"), false);
    assert.deepEqual(listReleaseAgeExclusions(doc), []);
    assert.equal(removeReleaseAgeExclusion(doc, "foo@1.0.0"), false);
  });
});

describe("workspace ファイル", () => {
  it("設定変更後も長い行を維持し、設定と lockfile の両方を復元する", async ({ onTestFinished }) => {
    const dir = await mkdtemp(join(tmpdir(), "workspace-test-"));
    onTestFinished(() => rm(dir, { recursive: true, force: true }));
    const file = join(dir, "pnpm-workspace.yaml");
    const lock = join(dir, "pnpm-lock.yaml");
    const line = "description: " + "long value ".repeat(12).trim() + "\n";
    await writeFile(file, line + source);
    await writeFile(lock, "before");
    const restore = await snapshotFiles([file, lock]);
    const doc = await readWorkspace(file);
    removeOverride(doc, "glob@<=14.0.5");
    await writeWorkspace(doc, file);
    const written = await readFile(file, "utf8");
    assert.ok(written.startsWith(line));
    assert.doesNotMatch(written, /glob@/);
    await writeFile(lock, "after");
    await restore();
    assert.equal(await readFile(file, "utf8"), line + source);
    assert.equal(await readFile(lock, "utf8"), "before");
    await writeFile(file, "overrides: [");
    await assert.rejects(readWorkspace(file), /flow sequence/i);
  });
});

it("保存と復元で出力先が失われたときは呼び出し元に失敗を返す", async ({ onTestFinished }) => {
  const dir = await mkdtemp(join(tmpdir(), "workspace-error-"));
  const cleanup = () => rm(dir, { recursive: true, force: true });
  onTestFinished(cleanup);
  const file = join(dir, "pnpm-workspace.yaml");
  await writeFile(file, source);
  const restore = await snapshotFiles([file]);
  await cleanup();
  await assert.rejects(writeWorkspace(parseDocument(source), file), { code: "ENOENT" });
  await assert.rejects(restore(), { code: "ENOENT" });
});
