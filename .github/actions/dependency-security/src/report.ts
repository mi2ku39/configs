import type { Origin } from "./dependencyPaths.ts";
import type { Finding, Findings } from "./pnpm.ts";
import type { auditDiff } from "./auditDiff.ts";
import type { runChanges } from "./transaction.ts";
export type Result = ReturnType<typeof auditDiff> | Awaited<ReturnType<typeof runChanges>>;
const SEVERITY_ORDER = ["critical", "high", "moderate", "low", "info"];

export function severityRank(severity: string) {
  const index = SEVERITY_ORDER.indexOf(severity);
  return index === -1 ? SEVERITY_ORDER.length : index;
}

/**
 * a にあって b に無い finding を返す。
 */
export function subtractFindings(a: Findings, b: Findings) {
  return [...a].filter(([key]) => !b.has(key)).map(([, finding]) => finding);
}

function escapeCell(text: string) {
  return String(text).replaceAll("|", "\\|").replaceAll("\n", " ");
}

/**
 * finding を advisory ごとにまとめた Markdown の表にする。
 */
export function renderFindingsTable(findings: Finding[]) {
  if (findings.length === 0) {
    return "_なし_";
  }
  const grouped = new Map<string, { finding: Finding; versions: Set<string> }>();
  for (const finding of findings) {
    const key = `${finding.advisoryId}|${finding.module}`;
    const entry = grouped.get(key) ?? { finding, versions: new Set() };
    entry.versions.add(finding.version);
    grouped.set(key, entry);
  }
  const rows = [...grouped.values()]
    .toSorted(
      (a, b) =>
        severityRank(a.finding.severity) - severityRank(b.finding.severity) ||
        a.finding.module.localeCompare(b.finding.module),
    )
    .map(({ finding, versions }) =>
      [
        finding.severity,
        `\`${finding.module}\``,
        [...versions].map((version) => `\`${version}\``).join(", "),
        `\`${escapeCell(finding.patchedVersions)}\``,
        `[${finding.advisoryId}](${finding.url}) ${escapeCell(finding.title)}`,
      ].join(" | "),
    )
    .map((row) => `| ${row} |`);
  return [
    "| 重大度 | パッケージ | 検出バージョン | 修正バージョン | Advisory |",
    "| --- | --- | --- | --- | --- |",
    ...rows,
  ].join("\n");
}

export function renderCodeList(items: string[]) {
  return items.length === 0 ? "_なし_" : items.map((item) => `- \`${item}\``).join("\n");
}

export function renderOrigins(origins: Origin[]) {
  if (!origins.length) return "修正前の依存元を特定できませんでした。";
  const limit = 10;
  const rows = origins.map(({ workspace, kind, path }) =>
    [workspace, kind, path[0]]
      .map((value) => "`" + escapeCell(value.replaceAll("`", "ʼ")) + "`")
      .join(" | "),
  );
  const paths = origins
    .slice(0, limit)
    .map(({ workspace, kind, path }) =>
      `${workspace} (${kind})\n${path.join(" → ")}`.replaceAll("`", "ʼ"),
    );
  return [
    "| Workspace | 種別 | 修正前の直接依存 |",
    "| --- | --- | --- |",
    ...rows.map((row) => "| " + row + " |"),
    "",
    "<details>",
    `<summary>修正前の依存経路（直接依存ごとに最短の1件${origins.length > limit ? `、ほか${origins.length - limit}件省略` : ""}）</summary>`,
    "",
    "```text",
    paths.join("\n\n"),
    "```",
    "",
    "</details>",
  ].join("\n");
}

export function markdown(result: Result) {
  if (result.command === "audit-diff")
    return [
      "## 新たに検出した脆弱性",
      `失敗の閾値は ${result.failLevel} 以上です。`,
      renderFindingsTable(result.introduced),
    ].join("\n\n");
  const { overrides, exclusions } = result;
  return [
    `## ${result.command === "cleanup" ? "脆弱性対応の例外の整理" : "依存パッケージの脆弱性修正"}${result.dryRun ? " (dry-run)" : ""}`,
    "### 変更ファイル",
    renderCodeList(result.files),
    ...result.reviewReasons,
    "### overrides",
    [
      ...overrides.added.map(({ key, value }) => ({ key, text: `+ ${key}: ${value}` })),
      ...overrides.changed.map(({ key, from, to }) => ({ key, text: `${key}: ${from} → ${to}` })),
      ...overrides.removed.map(({ key, value }) => ({
        key: undefined,
        text: `- ${key}: ${value}`,
      })),
    ]
      .map(({ key, text }) => {
        const line = renderCodeList([text]);
        return key && result.origins
          ? line + "\n\n" + renderOrigins(result.origins[key] ?? [])
          : line;
      })
      .join(result.origins ? "\n\n" : "\n") || "_なし_",
    "### minimumReleaseAgeExclude",
    renderCodeList([
      ...exclusions.added.map((key) => "+ " + key),
      ...exclusions.removed.map((key) => "- " + key),
    ]),
    ...result.kept,
    "### 修正済み",
    renderFindingsTable(result.fixed),
    "### 新規",
    renderFindingsTable(result.introduced),
    "### 修正後の検出結果",
    renderFindingsTable(result.remaining),
  ].join("\n\n");
}
