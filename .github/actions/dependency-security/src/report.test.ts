import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { collectFindings } from "./pnpm.ts";
import { renderOrigins, renderFindingsTable, severityRank, subtractFindings } from "./report.ts";

function advisory(id: string, module: string, severity: string, versions: string[]) {
  return {
    id: 1,
    github_advisory_id: id,
    module_name: module,
    severity,
    title: `${module} | issue`,
    url: `https://github.com/advisories/${id}`,
    vulnerable_versions: "<2.0.0",
    patched_versions: ">=2.0.0",
    findings: versions.map((version) => ({ version, paths: [] })),
  };
}

describe("collectFindings", () => {
  it("advisory × パッケージ × バージョン単位に展開する", () => {
    const findings = collectFindings({
      advisories: {
        1: advisory("GHSA-aaaa", "foo", "high", ["1.0.0", "1.1.0"]),
        2: advisory("GHSA-bbbb", "bar", "low", ["0.1.0"]),
      },
    });
    assert.deepEqual(
      [...findings.keys()],
      ["GHSA-aaaa|foo@1.0.0", "GHSA-aaaa|foo@1.1.0", "GHSA-bbbb|bar@0.1.0"],
    );
  });

  it("advisories が空なら空の Map", () => {
    assert.equal(collectFindings({ advisories: {} }).size, 0);
  });
});

describe("subtractFindings", () => {
  it("片方にだけある finding を返す", () => {
    const before = collectFindings({
      advisories: { 1: advisory("GHSA-aaaa", "foo", "high", ["1.0.0", "1.1.0"]) },
    });
    const after = collectFindings({
      advisories: { 1: advisory("GHSA-aaaa", "foo", "high", ["1.1.0"]) },
    });
    assert.deepEqual(
      subtractFindings(before, after).map((finding) => finding.version),
      ["1.0.0"],
    );
    assert.deepEqual(subtractFindings(after, before), []);
  });
});

describe("severityRank", () => {
  it("重大度が高いほど小さい", () => {
    assert.ok(severityRank("critical") < severityRank("high"));
    assert.ok(severityRank("high") < severityRank("moderate"));
    assert.ok(severityRank("low") < severityRank("unknown"));
  });
});

describe("renderFindingsTable", () => {
  it("advisory ごとにバージョンをまとめ、重大度順に並べる", () => {
    const findings = collectFindings({
      advisories: {
        1: advisory("GHSA-bbbb", "bar", "low", ["0.1.0"]),
        2: advisory("GHSA-aaaa", "foo", "high", ["1.0.0", "1.1.0"]),
      },
    });
    const lines = renderFindingsTable([...findings.values()]).split("\n");
    assert.equal(lines.length, 4);
    assert.match(lines[2], /^\| high \| `foo` \| `1\.0\.0`, `1\.1\.0` \|/);
    assert.match(lines[2], /foo \\\| issue/);
    assert.match(lines[3], /^\| low \| `bar` \|/);
  });

  it("空なら「なし」", () => {
    assert.equal(renderFindingsTable([]), "_なし_");
  });
});

it("直接依存は全件表示し、詳細の省略件数を示す", () => {
  const report = renderOrigins(
    Array.from({ length: 12 }, (_, i) => ({
      workspace: ".",
      kind: "dependencies",
      path: ["direct" + i, "target"],
    })),
  );
  assert.match(report, /`direct11`/);
  assert.match(report, /ほか2件省略/);
  assert.equal(report.match(/→ target/g)?.length, 10);
  assert.match(renderOrigins([]), /特定できません/);
});
