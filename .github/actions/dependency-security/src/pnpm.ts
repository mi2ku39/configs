import { spawnSync } from "node:child_process";

interface Advisory {
  id: number;
  github_advisory_id?: string;
  module_name: string;
  severity: string;
  title: string;
  url: string;
  vulnerable_versions: string;
  patched_versions: string;
  findings: { version: string }[];
}
export interface Finding {
  advisoryId: string;
  module: string;
  version: string;
  severity: string;
  title: string;
  url: string;
  vulnerableVersions: string;
  patchedVersions: string;
}
export type Findings = Map<string, Finding>;

const DEFAULT_MINIMUM_RELEASE_AGE_MINUTES = 1440;

/**
 * pnpm を実行する。
 * capture が false のときは出力をそのままログへ流す。
 */
export function runPnpm(
  args: string[],
  { cwd = process.cwd(), allowFailure = false, capture = false } = {},
) {
  console.error(`$ pnpm ${args.join(" ")}`);
  const result = spawnSync("pnpm", args, {
    cwd,
    env: { ...process.env, pnpm_config_ignore_scripts: "true", npm_config_ignore_scripts: "true" },
    encoding: "utf8",
    maxBuffer: 512 * 1024 * 1024,
    stdio: capture ? ["ignore", "pipe", "pipe"] : ["ignore", 2, 2],
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status === null || (result.status !== 0 && !allowFailure)) {
    const output = capture ? `\n${result.stdout}\n${result.stderr}` : "";
    throw new Error(`pnpm ${args.join(" ")} が終了コード ${result.status} で失敗しました${output}`);
  }
  return { ...result, status: result.status };
}

/**
 * `pnpm audit --json` の結果を「advisory × パッケージ × バージョン」単位の Map にする。
 */
export function collectFindings(report: { advisories?: Record<string, Advisory> }) {
  const findings = new Map<string, Finding>();
  for (const advisory of Object.values(report.advisories ?? {})) {
    const advisoryId = String(advisory.github_advisory_id ?? advisory.id);
    for (const finding of advisory.findings ?? []) {
      const key = `${advisoryId}|${advisory.module_name}@${finding.version}`;
      findings.set(key, {
        advisoryId,
        module: advisory.module_name,
        version: finding.version,
        severity: advisory.severity,
        title: advisory.title,
        url: advisory.url,
        vulnerableVersions: advisory.vulnerable_versions,
        patchedVersions: advisory.patched_versions,
      });
    }
  }
  return findings;
}

/**
 * 監査レジストリに接続できない、または一時的なエラー（429 / 5xx）が返った失敗かを判定する。
 * 403 や不正な JSON は設定の誤りの可能性があるため含めない。
 */
export function isAuditUnavailable(stdout: string, stderr: string) {
  if (
    /\b(?:EAI_AGAIN|ENOTFOUND|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ERR_PNPM_FETCH_5\d\d)\b/.test(
      stderr + stdout,
    )
  ) {
    return true;
  }
  // devEngines で指定した pnpm 自体を取得できない場合。stderr は端末幅で折り返される。
  const log = stderr.replace(/\s+/g, " ");
  if (
    /failed to prepare pnpm@/.test(log) &&
    /error sending request|error decoding response body| - (?:429|5\d\d)\b/.test(log)
  ) {
    return true;
  }
  let error;
  try {
    error = JSON.parse(stdout)?.error;
  } catch {
    return false;
  }
  // message の末尾にはレスポンス本文が入るため、先頭の定型文だけを見る
  return (
    error?.code === "ERR_PNPM_AUDIT_BAD_RESPONSE" &&
    /^(?:Failed to request the audit endpoint |The audit endpoint \(at [^)]*\) responded with (?:429|5\d\d)\b)/.test(
      error.message,
    )
  );
}

/**
 * lockfile を対象に pnpm audit を実行する。node_modules は不要。
 */
export function audit({ cwd = process.cwd() } = {}) {
  const result = runPnpm(["audit", "--json"], { cwd, allowFailure: true, capture: true });
  if (
    result.status !== 0 &&
    !result.stdout.includes('"advisories"') &&
    isAuditUnavailable(result.stdout, result.stderr)
  ) {
    throw Object.assign(
      new Error(`監査レジストリに接続できません\n${result.stdout}\n${result.stderr}`),
      {
        code: "AUDIT_UNAVAILABLE",
      },
    );
  }
  let report;
  try {
    report = JSON.parse(result.stdout);
  } catch {
    throw new Error(
      `pnpm audit の結果を JSON として解析できません (exit ${result.status})\n${result.stdout}\n${result.stderr}`,
    );
  }
  if (
    !report ||
    typeof report !== "object" ||
    !report.advisories ||
    typeof report.advisories !== "object" ||
    Array.isArray(report.advisories) ||
    result.status > 1 ||
    (result.status !== 0 && !Object.keys(report.advisories).length)
  ) {
    throw new Error(`pnpm audit が advisories を返しませんでした: ${result.stdout}`);
  }
  return collectFindings(report);
}

/**
 * pnpm の minimumReleaseAge（分）。未設定なら pnpm の既定値を返す。
 */
export function readMinimumReleaseAgeMinutes(cwd: string) {
  const result = runPnpm(["config", "get", "minimumReleaseAge"], {
    cwd,
    capture: true,
  });
  const value = Number.parseInt(result.stdout.trim(), 10);
  return Number.isFinite(value) ? value : DEFAULT_MINIMUM_RELEASE_AGE_MINUTES;
}

/**
 * レジストリに記録された、そのバージョンの公開日時。取得できなければ null。
 */
export function readPublishTime(name: string, version: string, cwd: string) {
  const result = runPnpm(["view", name, "time", "--json"], {
    cwd,
    capture: true,
    allowFailure: true,
  });
  if (result.status !== 0) {
    return null;
  }
  try {
    const time = JSON.parse(result.stdout)?.[version];
    return time ? new Date(time) : null;
  } catch {
    return null;
  }
}
