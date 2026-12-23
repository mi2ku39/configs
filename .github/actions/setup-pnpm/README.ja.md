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

## 入力

| 名前 | デフォルト | 説明 |
| --- | --- | --- |
| `cache` | `true` | pnpm store を GitHub Actions でキャッシュするかどうか。store を手元に残すセルフホストランナーでは `false` を指定します。 |
| `filter` | （空） | `pnpm install` に渡す `--filter`。空の場合はワークスペース全体をインストールします。 |
