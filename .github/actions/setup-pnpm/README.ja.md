# pnpm ワークスペースのセットアップ

`package.json` に書かれたバージョンの pnpm と Node.js をセットアップし、`pnpm install --frozen-lockfile` で依存関係をインストールします。

## 使い方

先にリポジトリをチェックアウトしてください。

```yaml
steps:
  - uses: actions/checkout@v7

  - uses: owner/repo/.github/actions/setup-pnpm@v2
    with:
      filter: "@scope/app"
```

## バージョンの指定

どちらのバージョンも、ルートの `package.json` に書きます。

```json
{
  "devEngines": {
    "packageManager": { "name": "pnpm", "version": "12.30.1", "onFail": "download" },
    "runtime": { "name": "node", "version": "26.15.1", "onFail": "download" }
  }
}
```

- pnpm: `devEngines.packageManager` または `packageManager`
- Node.js: `devEngines.runtime` または `engines.node`

`devEngines.runtime` に `onFail: download` を指定すると、Node.js 本体も `pnpm-lock.yaml` に記録されます。追加や変更のあとは `pnpm install` を実行し、lockfile も一緒にコミットしてください。更新しないと、CI の `--frozen-lockfile` で失敗します。

## GitHub Packages の private パッケージ

このアクションはレジストリの認証を設定しません。必要なリポジトリでは、先に `~/.npmrc` を作り、トークンを `env` で渡します。

```yaml
- name: Create ~/.npmrc
  run: |
    echo -e "//npm.pkg.github.com/:_authToken=\${TOKEN}\n@scope:registry=https://npm.pkg.github.com" > ~/.npmrc

- uses: owner/repo/.github/actions/setup-pnpm@v2
  env:
    TOKEN: ${{ secrets.GH_PAT }}
```

トークンの値は `~/.npmrc` に書かず、環境変数として参照します。そのため、後続のステップで pnpm を実行するとき（`dependency-security` を含む）も、同じ `env` を渡してください。

## 入力

| 名前 | デフォルト | 説明 |
| --- | --- | --- |
| `cache` | `true` | pnpm store を GitHub Actions でキャッシュするかどうか。store を手元に残すセルフホストランナーでは `false` を指定します。 |
| `filter` | （空） | `pnpm install` に渡す `--filter`。空の場合はワークスペース全体をインストールします。 |
