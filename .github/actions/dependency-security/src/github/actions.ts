import { appendFile, writeFile } from "node:fs/promises";
import { errorCodeOf, execute, exitCodeFor } from "../cli.ts";
import { markdown, type Result } from "../report.ts";

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

/** CLI の処理を実行し、結果を GitHub Actions の出力に変換する。終了コードを返す。 */
export async function main(args: string[]) {
  let result: Result;
  try {
    ({ result } = await execute(args));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    if (args[0] === "audit-diff" && errorCodeOf(error) === "AUDIT_UNAVAILABLE") {
      console.log("::warning::監査レジストリに接続できないため、脆弱性の比較を省略しました");
      return 0;
    }
    return 2;
  }
  const report = markdown(result) + "\n";
  await appendFile(required("GITHUB_STEP_SUMMARY"), report);
  if (result.command === "audit-diff") {
    if (result.introduced.length)
      console.log(
        `::${result.blocking ? "error" : "warning"}::新たな脆弱性を ${result.introduced.length} 件検出しました。詳細はジョブの概要を確認してください。`,
      );
  } else {
    const changed = result.files.length > 0;
    const automerge =
      changed && result.command === "remediate" && result.reviewReasons.length === 0;
    await writeFile(required("REPORT_FILE"), report);
    await appendFile(required("GITHUB_OUTPUT"), `changed=${changed}\nautomerge=${automerge}\n`);
  }
  return exitCodeFor(result);
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
