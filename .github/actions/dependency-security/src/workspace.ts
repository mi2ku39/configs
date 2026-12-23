import type { Document } from "yaml";
import { readFile, writeFile } from "node:fs/promises";
import { isMap, isScalar, isSeq, parseDocument } from "yaml";
export async function readWorkspace(file: string) {
  const doc = parseDocument(await readFile(file, "utf8"));
  if (doc.errors.length) throw doc.errors[0];
  return doc;
}

export async function writeWorkspace(doc: Document, file: string) {
  await writeFile(file, doc.toString({ lineWidth: 0 }));
}

function scalarValue(node: unknown) {
  return String(isScalar(node) ? node.value : node);
}

export function listOverrideKeys(doc: Document) {
  const overrides = doc.get("overrides");
  return isMap(overrides) ? overrides.items.map((pair) => scalarValue(pair.key)) : [];
}

export function removeOverride(doc: Document, key: string) {
  const overrides = doc.get("overrides");
  if (!isMap(overrides)) {
    return false;
  }
  const index = overrides.items.findIndex((pair) => scalarValue(pair.key) === key);
  if (index === -1) {
    return false;
  }
  overrides.items.splice(index, 1);
  if (overrides.items.length === 0) {
    doc.delete("overrides");
  }
  return true;
}

/**
 * `pnpm audit --fix override` が追加する形式の override か判定する。
 * 例: `undici@>=7.0.0 <7.30.1`, `glob@<=14.0.5`
 *
 * 脆弱なバージョン範囲（比較演算子で始まる範囲）を selector に持つものだけを自動管理の対象とし、
 * 名前だけの override や `foo@^2` のような互換性目的の override、`a>b` の親 selector は対象外にする。
 */
export function isSecurityOverrideKey(key: string) {
  const at = key.indexOf("@", 1);
  if (at === -1) {
    return false;
  }
  const name = key.slice(0, at);
  const selector = key.slice(at + 1);
  if (name.includes(">")) {
    return false;
  }
  return /^[<>=][0-9A-Za-z.+\-<>=| ]*$/.test(selector) && !/>\s*[A-Za-z@]/.test(selector);
}

export function listReleaseAgeExclusions(doc: Document) {
  const exclusions = doc.get("minimumReleaseAgeExclude");
  return isSeq(exclusions) ? exclusions.items.map((item) => scalarValue(item)) : [];
}

export function removeReleaseAgeExclusion(doc: Document, entry: string) {
  const exclusions = doc.get("minimumReleaseAgeExclude");
  if (!isSeq(exclusions)) {
    return false;
  }
  const index = exclusions.items.findIndex((item) => scalarValue(item) === entry);
  if (index === -1) {
    return false;
  }
  exclusions.items.splice(index, 1);
  if (exclusions.items.length === 0) {
    doc.delete("minimumReleaseAgeExclude");
  }
  return true;
}

/**
 * `minimumReleaseAgeExclude` の「パッケージ名@完全なバージョン」形式の entry を分解する。
 * 名前だけ・ワイルドカード・複数バージョンの entry は手動管理とみなして null を返す。
 */
export function parseVersionedExclusion(entry: string) {
  const match = /^(@?[^@\s*]+)@(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.+-]*)?)$/.exec(entry);
  return match ? { name: match[1], version: match[2] } : null;
}

/**
 * ファイルの内容を退避し、元に戻す関数を返す。
 */
export async function snapshotFiles(files: string[]) {
  const contents = await Promise.all(files.map((file) => readFile(file, "utf8")));
  return async () => {
    await Promise.all(files.map((file, index) => writeFile(file, contents[index])));
  };
}
