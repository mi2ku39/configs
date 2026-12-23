# mi2ku39/configs
renovate config, GitHub Actionsがまとめられています。

## Renovate config
- `"platformAutomerge": true` を追加すると良い

### global config
```json
{
    "$schema": "https://docs.renovatebot.com/renovate-global-schema.json",
    "onboarding": false,
    "platform": "github",
    "repositories": [
        "foo/bar"
    ],
    "username": "renovate"
}
```

### config
```json
{
  "$schema": "https://docs.renovatebot.com/renovate-schema.json",
  "extends": ["github>mi2ku39/configs:renovate"],
  "platformAutomerge": true
}
```

#### ブランチ名の接頭辞を変える

ブランチ名の接頭辞は、既定で `test-renovate/` です。変えたいリポジトリでは、`renovate.json` に `branchPrefix` を書いて上書きします。

```json
{
  "extends": ["github>mi2ku39/configs:renovate"],
  "branchPrefix": "renovate/"
}
```

運用中に変えると、開いている PR は新しいブランチ名で作り直されることがあります。

## workflow

### renovate

### release
Actions の `Release` を main で手動実行し、`patch` / `minor` / `major` を選ぶと、次のタグと GitHub Release を作ります。初回は `v1.0.0` になります。

利用側は、次のどちらかで参照します。

- `@v1`: 同じメジャーバージョンの最新のリリースがすぐに反映されます。
- `@v1.0.0`: バージョンを固定し、Renovate の PR で更新します。
