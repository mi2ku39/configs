import type { Findings } from "./pnpm.ts";
import { audit, runPnpm } from "./pnpm.ts";

export function remediate(cwd: string, before: Findings) {
  if (!before.size) return;
  for (const mode of ["update", "override"]) {
    // 修正できない advisory が残ると終了コード 1 になることがある。成否は再監査で確認する。
    const result = runPnpm(["audit", "--fix", mode, "--yes"], { cwd, allowFailure: true });
    if (result.status > 1) throw new Error(`pnpm audit --fix ${mode} failed`);
    runPnpm(["install", "--lockfile-only", "--ignore-scripts"], { cwd });
    if (mode === "update" && !audit({ cwd }).size) break;
  }
}
