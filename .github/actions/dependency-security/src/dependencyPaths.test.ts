import assert from "node:assert/strict";
import { test } from "vitest";
import { dependencyPaths } from "./dependencyPaths.ts";
import { collectFindings } from "./pnpm.ts";

const before = collectFindings({
  advisories: {
    a: {
      id: 1,
      module_name: "@lib/a",
      severity: "high",
      title: "",
      url: "",
      vulnerable_versions: "<3",
      patched_versions: ">=3",
      findings: [{ version: "1.0.0" }, { version: "2.0.0" }],
    },
  },
});
const key = "@lib/a@>=1 <2";
const source = `
---
importers:
  .:
    packageManagerDependencies:
      pnpm: {version: 12.0.0}
snapshots: {}
---
importers:
  .:
    devDependencies:
      tool: {version: 3.0.0(peer@1.0.0)}
      other: {version: 2.0.0}
      clean: {version: 1.1.0}
  apps/bot:
    dependencies:
      lib: {version: 'link:../../lib'}
  lib:
    dependencies:
      '@lib/a': {version: 1.0.0}
    devDependencies:
      other: {version: 2.0.0}
snapshots:
  tool@3.0.0(peer@1.0.0):
    dependencies:
      loop: 1.0.0
    optionalDependencies:
      '@lib/a': 1.0.0
  loop@1.0.0:
    dependencies:
      tool: 3.0.0(peer@1.0.0)
      '@lib/a': 1.0.0
  other@2.0.0:
    dependencies:
      '@lib/a': 2.0.0
  clean@1.1.0:
    dependencies:
      '@lib/a': 1.1.0
  '@lib/a@1.0.0': {}
  '@lib/a@2.0.0': {}
`;

test("監査と範囲の両方に該当する最短経路を peer・循環・リンクを含めて特定する", () => {
  const second = "@lib/a@>=2 <3";
  const paths = dependencyPaths(source, before, [key, second]);
  assert.deepEqual(paths[key], [
    { workspace: ".", kind: "devDependencies", path: ["tool@3.0.0", "@lib/a@1.0.0"] },
    { workspace: "apps/bot", kind: "dependencies", path: ["lib@link:lib", "@lib/a@1.0.0"] },
    { workspace: "lib", kind: "dependencies", path: ["@lib/a@1.0.0"] },
  ]);
  assert.deepEqual(
    paths[second].map((item) => item.workspace),
    [".", "lib"],
  );
});
