import assert from "node:assert/strict";
import { test } from "vitest";
import { isAuditUnavailable } from "./pnpm.ts";

// 文言は pnpm 12.29.0 の実際の出力に合わせている。
const endpoint = "(at https://registry.npmjs.org/-/npm/v1/security/advisories/bulk)";
const badResponse = (message: string) =>
  JSON.stringify({ error: { code: "ERR_PNPM_AUDIT_BAD_RESPONSE", message } });
const prepareFailure = (detail: string) =>
  `pnpm: failed to prepare pnpm@12.29.0:   × resolve pnpm@12.29.0\n  ╰─▶ ${detail}\n`;

test.each([
  ["429", badResponse(`The audit endpoint ${endpoint} responded with 429: {}`), ""],
  ["503", badResponse(`The audit endpoint ${endpoint} responded with 503: {}`), ""],
  [
    "接続の切断",
    badResponse(`Failed to request the audit endpoint ${endpoint}: error sending request for url`),
    "",
  ],
  [
    "応答の中断",
    badResponse(`Failed to request the audit endpoint ${endpoint}: error decoding response body`),
    "",
  ],
  [
    "pnpm の取得時の接続エラー",
    "",
    prepareFailure(
      "Failed to fetch metadata from https://registry.npmjs.org/pnpm: error sending\n      request for url (https://registry.npmjs.org/pnpm)",
    ),
  ],
  [
    "pnpm の取得時の 5xx",
    "",
    prepareFailure("GET https://registry.npmjs.org/pnpm: Bad Gateway - 502"),
  ],
  ["Node.js 形式のエラーコード", "", "getaddrinfo EAI_AGAIN registry.npmjs.org"],
])("一時的な通信障害と判定する: %s", (_, stdout, stderr) => {
  assert.equal(isAuditUnavailable(stdout, stderr), true);
});

test.each([
  ["403", badResponse(`The audit endpoint ${endpoint} responded with 403: {}`), ""],
  [
    "本文に 5xx の文言を含む 403",
    badResponse(`The audit endpoint ${endpoint} responded with 403: responded with 503`),
    "",
  ],
  [
    "不正な JSON",
    badResponse(`The audit endpoint ${endpoint} returned invalid JSON: expected value`),
    "",
  ],
  [
    "pnpm の取得時の 403",
    "",
    prepareFailure("GET https://registry.npmjs.org/pnpm: Forbidden - 403"),
  ],
  ["別のエラーコード", JSON.stringify({ error: { code: "ERR_PNPM_AUDIT_NO_LOCKFILE" } }), ""],
  ["空の出力", "", ""],
])("通信障害と判定しない: %s", (_, stdout, stderr) => {
  assert.equal(isAuditUnavailable(stdout, stderr), false);
});
