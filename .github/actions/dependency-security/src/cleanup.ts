import type { Findings } from "./pnpm.ts";
import type { Settings } from "./transaction.ts";
import { join } from "node:path";
import { audit, readMinimumReleaseAgeMinutes, readPublishTime, runPnpm } from "./pnpm.ts";
import { subtractFindings } from "./report.ts";
import {
  parseVersionedExclusion,
  readWorkspace,
  removeOverride,
  removeReleaseAgeExclusion,
  snapshotFiles,
  writeWorkspace,
} from "./workspace.ts";

export async function cleanup(cwd: string, baseline: Findings, managed: Settings) {
  const file = join(cwd, "pnpm-workspace.yaml");
  const kept: string[] = [];
  async function attempt(key: string, remove: typeof removeOverride) {
    const restore = await snapshotFiles([file, join(cwd, "pnpm-lock.yaml")]);
    const doc = await readWorkspace(file);
    remove(doc, key);
    await writeWorkspace(doc, file);
    const install = runPnpm(["install", "--lockfile-only", "--ignore-scripts"], {
      cwd,
      allowFailure: true,
    });
    if (install.status === 0) {
      const current = audit({ cwd });
      const added = subtractFindings(current, baseline);
      if (!added.length) {
        baseline = current;
        return;
      }
      kept.push(`${key} を外すと ${added.map((item) => item.advisoryId).join(", ")} が発生`);
    } else {
      kept.push(`${key} を外すと再解決に失敗`);
    }
    await restore();
  }
  for (const key of Object.keys(managed.overrides)) await attempt(key, removeOverride);
  if (managed.minimumReleaseAgeExclude.length) {
    const threshold = (readMinimumReleaseAgeMinutes(cwd) + 1440) * 60000;
    for (const entry of managed.minimumReleaseAgeExclude) {
      const parsed = parseVersionedExclusion(entry);
      if (!parsed) continue;
      const time = readPublishTime(parsed.name, parsed.version, cwd);
      if (time && Date.now() - time.getTime() > threshold)
        await attempt(entry, removeReleaseAgeExclusion);
      else kept.push(`${entry} は公開待ち期間内または公開日不明`);
    }
  }
  return kept;
}
