import { audit } from "./pnpm.ts";
import { severityRank, subtractFindings } from "./report.ts";

export function auditDiff(cwd: string, base: string | undefined, failLevel: string) {
  if (!base || severityRank(failLevel) > severityRank("info")) {
    throw new Error("audit-diff requires --base <dir> and a valid --fail-level");
  }
  const introduced = subtractFindings(audit({ cwd }), audit({ cwd: base }));
  return {
    command: "audit-diff" as const,
    introduced,
    failLevel,
    blocking: introduced.some((item) => severityRank(item.severity) <= severityRank(failLevel)),
  };
}
