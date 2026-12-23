import { posix } from "node:path";
import { satisfies } from "semver";
import { parseAllDocuments } from "yaml";
import type { Findings } from "./pnpm.ts";

const kinds = ["dependencies", "devDependencies", "optionalDependencies"] as const;
type Kind = (typeof kinds)[number];
type Importer = Partial<Record<Kind, Record<string, { version: string }>>>;
interface Lockfile {
  importers: Record<string, Importer>;
  snapshots: Record<
    string,
    { dependencies?: Record<string, string>; optionalDependencies?: Record<string, string> }
  >;
}
export interface Origin {
  workspace: string;
  kind: Kind;
  path: string[];
}

function children(lock: Lockfile, id: string): Record<string, string> {
  if (id.startsWith("link:")) {
    const workspace = id.slice(5);
    const importer = lock.importers[workspace];
    // リンク先の開発依存は利用側に伝播しない。
    const deps = { ...importer?.dependencies, ...importer?.optionalDependencies };
    return Object.fromEntries(
      Object.entries(deps).map(([name, ref]) => [name, resolveLink(workspace, ref.version)]),
    );
  }
  const snapshot = lock.snapshots[id];
  return { ...snapshot?.dependencies, ...snapshot?.optionalDependencies };
}

function resolveLink(workspace: string, ref: string) {
  return ref.startsWith("link:") ? "link:" + posix.join(workspace, ref.slice(5)) : ref;
}

function trace(lock: Lockfile, targets: Map<string, string[]>, result: Record<string, Origin[]>) {
  for (const [workspace, importer] of Object.entries(lock.importers)) {
    for (const kind of kinds) {
      for (const [direct, ref] of Object.entries(importer[kind] ?? {})) {
        // 直接依存ごとに幅優先で探索し、override ごとに代表の最短経路を残す。
        const queue = [
          { name: direct, version: resolveLink(workspace, ref.version), path: [] as string[] },
        ];
        const seen = new Set<string>();
        const found = new Set<string>();
        for (const { name, version, path } of queue) {
          const linked = version.startsWith("link:");
          const candidate = name + "@" + version;
          const id = linked || Object.hasOwn(lock.snapshots, version) ? version : candidate;
          if (seen.has(id)) continue;
          seen.add(id);
          // peer 情報は探索には必要だが、監査結果との照合には含めない。
          const label = id.split("(", 1)[0];
          const next = [
            ...path,
            linked ? candidate : id === candidate ? label : name + " → " + label,
          ];
          for (const key of targets.get(label) ?? []) {
            if (found.has(key)) continue;
            found.add(key);
            result[key].push({ workspace, kind, path: next });
          }
          for (const [child, ref] of Object.entries(children(lock, id))) {
            queue.push({ name: child, version: ref, path: next });
          }
        }
      }
    }
  }
}

export function dependencyPaths(
  source: string,
  before: Findings,
  keys: string[],
): Record<string, Origin[]> {
  const result: Record<string, Origin[]> = Object.fromEntries(keys.map((key) => [key, []]));
  const targets = new Map<string, string[]>();
  for (const { module, version } of before.values()) {
    const matching = keys.filter(
      (key) => key.startsWith(module + "@") && satisfies(version, key.slice(module.length + 1)),
    );
    if (matching.length) targets.set(module + "@" + version, matching);
  }
  if (!targets.size) return result;
  try {
    // pnpm 自身の依存を記録する文書と workspace の文書を分けて扱う。
    for (const doc of parseAllDocuments(source)) {
      if (doc.errors.length) throw doc.errors[0];
      const lock: Lockfile = doc.toJS();
      if (lock?.importers && lock.snapshots) trace(lock, targets, result);
    }
    return result;
  } catch (error) {
    console.error("修正前の依存経路を解析できませんでした", error);
    return {};
  }
}
