#!/usr/bin/env node
import { parseArgs } from "node:util";
import { resolve } from "node:path";
import { auditDiff } from "./auditDiff.ts";
import { runChanges } from "./transaction.ts";
import { markdown, type Result } from "./report.ts";

/** 引数を解釈してコマンドを実行する。引数や実行のエラーは例外で返す。 */
export async function execute(args: string[]): Promise<{ result: Result; json: boolean }> {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      cwd: { type: "string", default: "." },
      base: { type: "string" },
      "fail-level": { type: "string" },
      "dry-run": { type: "boolean", default: false },
      json: { type: "boolean", default: false },
    },
  });
  const [command] = positionals;
  const cwd = resolve(values.cwd);
  if (
    positionals.length !== 1 ||
    (command !== "audit-diff" && command !== "remediate" && command !== "cleanup") ||
    (command === "audit-diff"
      ? values["dry-run"]
      : values.base !== undefined || values["fail-level"] !== undefined)
  ) {
    throw new Error(
      "Usage: dependency-security (audit-diff --base <dir> [--fail-level high] | remediate [--dry-run] | cleanup [--dry-run]) [--cwd <dir>] [--json]",
    );
  }
  const result =
    command === "audit-diff"
      ? auditDiff(cwd, values.base, values["fail-level"] ?? "high")
      : await runChanges(command, cwd, values["dry-run"]);
  return { result, json: values.json };
}

/** 閾値以上の新たな検出があれば 1、それ以外は 0 を返す。 */
export function exitCodeFor(result: Result) {
  return result.command === "audit-diff" && result.blocking ? 1 : 0;
}

export function errorCodeOf(error: unknown) {
  return error instanceof Error && "code" in error ? error.code : "EXECUTION_FAILED";
}

/** CLI の処理。終了コードを返す。 */
export async function main(args: string[]) {
  try {
    const { result, json } = await execute(args);
    console.log(json ? JSON.stringify(result) : markdown(result));
    return exitCodeFor(result);
  } catch (error) {
    if (args.includes("--json")) console.log(JSON.stringify({ error: errorCodeOf(error) }));
    console.error(error instanceof Error ? error.message : error);
    return 2;
  }
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
