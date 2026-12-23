import { dependencyPaths } from "./dependencyPaths.ts";
import { copyFile, glob, lstat, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { audit } from "./pnpm.ts";
import { cleanup } from "./cleanup.ts";
import { remediate } from "./remediate.ts";
import { subtractFindings } from "./report.ts";
import {
  isSecurityOverrideKey,
  listOverrideKeys,
  listReleaseAgeExclusions,
  readWorkspace,
} from "./workspace.ts";

const workspace = "pnpm-workspace.yaml";
const lock = "pnpm-lock.yaml";
const state = ".dependency-security.json";

interface Files {
  [lock]: string;
  [workspace]: string;
  [state]?: string;
}
export interface Settings {
  overrides: Record<string, string>;
  minimumReleaseAgeExclude: string[];
}
const tracked = [lock, workspace, state] as const;
async function inputs(root: string): Promise<Files> {
  async function read(name: keyof Files) {
    const file = join(root, name);
    try {
      if (!(await lstat(file)).isFile()) throw new Error(`Expected regular file: ${file}`);
      return await readFile(file, "utf8");
    } catch (error) {
      if (name !== state || !(error instanceof Error && "code" in error && error.code === "ENOENT"))
        throw error;
    }
  }
  const [lockfile, config, record] = await Promise.all(tracked.map(read));
  if (lockfile === undefined || config === undefined) throw new Error("Missing workspace inputs");
  return { [lock]: lockfile, [workspace]: config, [state]: record };
}

async function prepare(root: string, temp: string, original: Files) {
  for (const name of [workspace, lock] as const) await writeFile(join(temp, name), original[name]);
  // workspace の深さやディレクトリ名を固定しない。
  for await (const name of glob(["**/package.json", "**/*.patch", ".npmrc"], {
    cwd: root,
    exclude: ["**/node_modules", "**/.git"],
  })) {
    if (!(await lstat(join(root, name))).isFile())
      throw new Error(`Expected regular file: ${name}`);
    const target = join(temp, name);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(join(root, name), target);
  }
  await readFile(join(temp, "package.json"));
}

async function settings(root: string): Promise<Settings> {
  const doc = await readWorkspace(join(root, workspace));
  return {
    overrides: Object.fromEntries(
      listOverrideKeys(doc).map((key) => [key, String(doc.getIn(["overrides", key]))]),
    ),
    minimumReleaseAgeExclude: listReleaseAgeExclusions(doc),
  };
}

// 手動で値が変わった項目は管理対象から外す。
function owned(current: Settings, record: Settings) {
  return {
    overrides: Object.fromEntries(
      Object.entries(current.overrides).filter(
        ([key, value]) => isSecurityOverrideKey(key) && record.overrides[key] === value,
      ),
    ),
    minimumReleaseAgeExclude: current.minimumReleaseAgeExclude.filter((key) =>
      record.minimumReleaseAgeExclude.includes(key),
    ),
  };
}

function diff(before: Record<string, string>, after: Record<string, string>) {
  const added = [],
    removed = [],
    changed = [];
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (!Object.hasOwn(before, key)) added.push({ key, value: after[key] });
    else if (!Object.hasOwn(after, key)) removed.push({ key, value: before[key] });
    else if (before[key] !== after[key]) changed.push({ key, from: before[key], to: after[key] });
  }
  return { added, removed, changed };
}

async function apply(root: string, original: Files, next: Files, files: (keyof Files)[]) {
  const current = await inputs(root);
  for (const name of tracked) {
    if (current[name] !== original[name]) throw new Error(`Concurrent change: ${name}`);
  }
  const written: (keyof Files)[] = [];
  try {
    for (const name of files) {
      const content = next[name];
      if (content === undefined) throw new Error(`Missing output: ${name}`);
      written.push(name);
      await writeFile(join(root, name), content);
    }
  } catch (error) {
    for (const name of written.reverse()) {
      if (original[name] === undefined) await rm(join(root, name), { force: true });
      else await writeFile(join(root, name), original[name]);
    }
    throw error;
  }
}

export async function runChanges(command: "cleanup" | "remediate", root: string, dryRun: boolean) {
  const original = await inputs(root);
  const temp = await mkdtemp(join(tmpdir(), "dependency-security-"));
  try {
    await prepare(root, temp, original);
    const before = audit({ cwd: temp });
    const initial = await settings(temp);
    const empty = { overrides: {}, minimumReleaseAgeExclude: [] };
    const record: Settings = original[state] === undefined ? empty : JSON.parse(original[state]);
    if (
      Array.isArray(record.overrides) ||
      !Array.isArray(record.minimumReleaseAgeExclude) ||
      !record.overrides ||
      typeof record.overrides !== "object"
    )
      throw new Error("Invalid management file");
    const managed = owned(initial, record);
    let kept: string[] = [];
    if (command === "cleanup") kept = await cleanup(temp, before, managed);
    else remediate(temp, before);
    const next = await inputs(temp);
    const after =
      next[lock] === original[lock] && next[workspace] === original[workspace]
        ? before
        : audit({ cwd: temp });
    const final = await settings(temp);
    const overrides = diff(initial.overrides, final.overrides);
    const exclusions = {
      added: final.minimumReleaseAgeExclude.filter(
        (item) => !initial.minimumReleaseAgeExclude.includes(item),
      ),
      removed: initial.minimumReleaseAgeExclude.filter(
        (item) => !final.minimumReleaseAgeExclude.includes(item),
      ),
    };
    for (const { key } of [...overrides.changed, ...overrides.removed]) {
      if (!Object.hasOwn(managed.overrides, key))
        throw new Error(`Manual override would change: ${key}`);
    }
    for (const key of exclusions.removed) {
      if (!managed.minimumReleaseAgeExclude.includes(key))
        throw new Error(`Manual exclusion would change: ${key}`);
    }
    const updated = owned(final, managed);
    for (const { key, value } of overrides.added) {
      if (isSecurityOverrideKey(key)) updated.overrides[key] = value;
    }
    for (const { key, to } of overrides.changed) updated.overrides[key] = to;
    updated.minimumReleaseAgeExclude.push(...exclusions.added);
    if (JSON.stringify(updated) !== JSON.stringify(record))
      next[state] = JSON.stringify(updated, null, 2) + "\n";
    else next[state] = original[state];
    const files = tracked.filter((name) => next[name] !== original[name]);
    const fixed = subtractFindings(before, after);
    const introduced = subtractFindings(after, before);
    const reviewReasons = [];
    if (command === "cleanup") reviewReasons.push("例外の削除は動作確認が必要です");
    if (files.some((name) => name !== lock)) reviewReasons.push("lockfile 以外の設定が変わります");
    if (!fixed.length) reviewReasons.push("修正を確認できた脆弱性がありません");
    if (introduced.length) reviewReasons.push("新たな脆弱性があります");
    if (!dryRun && files.length) await apply(root, original, next, files);
    return {
      command,
      dryRun,
      files,
      overrides,
      origins:
        command === "remediate"
          ? dependencyPaths(
              original[lock],
              before,
              [...overrides.added, ...overrides.changed].map((item) => item.key),
            )
          : undefined,
      exclusions,
      kept,
      fixed,
      remaining: [...after.values()],
      introduced,
      reviewReasons,
    };
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
