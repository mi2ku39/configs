# 依存パッケージの脆弱性対応

pnpm ワークスペースの脆弱性を `pnpm audit` で検出し、修正する PR の作成、不要になった例外の掃除、PR で増えた脆弱性の検出を行います。

Renovate は pnpm の推移的依存の脆弱性を修正できないため、それを補う目的で使います。

## 使い方

先にリポジトリをチェックアウトし、pnpm と Node.js 24.2 以上をセットアップしてください。

### 脆弱性を修正する

```yaml
steps:
  - uses: actions/checkout@v7
    with:
      persist-credentials: false

  - uses: owner/repo/.github/actions/setup-pnpm@v1

  - uses: owner/repo/.github/actions/dependency-security@v1
    with:
      command: remediate
      token: ${{ secrets.GH_PAT }}
      format-command: pnpm format
```

既存の依存範囲で解決できる修正を優先し、検出が残る場合だけ `pnpm-workspace.yaml` に override を追加します。lockfile だけの変更で脆弱性が減り、新たな検出がなければ、PR の auto-merge を有効にします。それ以外はレビュー待ちにします。

### 不要になった例外を掃除する

`command: cleanup` を指定します。この action が追加した override と `minimumReleaseAgeExclude` を1件ずつ外して再解決し、検出が増えないものだけを削除する PR を作ります。auto-merge はしません。

`remediate` と `cleanup` は同じファイルを書き換えるため、同じ `concurrency` グループで直列に実行してください。

### PR で増えた脆弱性を検出する

```yaml
steps:
  - uses: actions/checkout@v7
    with:
      fetch-depth: 2

  - uses: owner/repo/.github/actions/setup-pnpm@v1

  - uses: owner/repo/.github/actions/dependency-security@v1
    with:
      command: audit-diff
```

base と PR の lockfile をそれぞれ監査し、増えた検出だけを報告します。監査レジストリに接続できない場合は、警告を出して成功扱いにします。

## 入力

| 名前             | デフォルト | 説明                                                                                                                                                                           |
| ---------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `command`        | 必須       | `remediate`、`cleanup`、`audit-diff` のいずれか。                                                                                                                              |
| `token`          | （空）     | PR の作成に使うトークン。`remediate` と `cleanup` では必須です。`GITHUB_TOKEN` で作った PR では CI が起動しないため、Contents と Pull requests に書き込める PAT を指定します。 |
| `format-command` | （空）     | ファイルを変更したあと、PR を作る前に実行するコマンド。                                                                                                                        |
| `base-ref`       | `HEAD^1`   | `audit-diff` で比較するコミット。チェックアウトした履歴に含まれている必要があります。                                                                                          |
| `fail-level`     | `high`     | `audit-diff` を失敗させる重大度の下限。`critical`、`high`、`moderate`、`low`、`info` から選びます。                                                                            |

## 出力

| 名前                  | 説明                                                  |
| --------------------- | ----------------------------------------------------- |
| `changed`             | `remediate` または `cleanup` がファイルを変更したか。 |
| `automerge`           | lockfile だけの変更で、auto-merge の対象になるか。    |
| `pull-request-number` | 作成または更新した PR の番号。                        |

## 管理ファイル

追加した設定を `.dependency-security.json` に記録し、同じ PR でコミットします。`cleanup` は、ここに記録された設定だけを対象にします。手動で追加した設定や、記録から値が変わった設定は削除しません。

既存の設定を管理に移すには、次の形式で登録します。

```json
{
  "overrides": { "foo@<2.0.0": "^2.0.0" },
  "minimumReleaseAgeExclude": ["foo@2.0.0"]
}
```

対象は、比較演算子で始まる範囲の override と、完全なバージョン付きの公開待ち例外だけです。

## 制限

ルートの `pnpm-lock.yaml`、`pnpm-workspace.yaml`、`.npmrc` と、各 `package.json`、パッチ（`*.patch`）だけを一時ディレクトリに複製して再解決します。独自フックなど、ほかのファイルが必要な構成には対応していません。対象は信頼できるワークスペースに限ります。

## 開発

CLI として直接実行することもできます。`--dry-run` は対象のファイルを変更しません。

```sh
cd .github/actions/dependency-security
pnpm install
node src/cli.ts remediate --cwd ../../../../project --dry-run
pnpm test
pnpm test:mutation
```

`--json` を付けると、標準出力に JSON だけを出します。終了コードは、正常完了が 0、`audit-diff` で閾値以上の検出があれば 1、引数や実行のエラーが 2 です。

`test:mutation` は [@mizchi/mutator](https://github.com/mizchi/mutator) で `src/workspace.ts` のテストの検出力を確認します。CI では実行しません。
