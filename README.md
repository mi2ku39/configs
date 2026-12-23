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

## workflow

### renovate

### release
Actions の `Release` を main で手動実行し、`patch` / `minor` / `major` を選ぶと、次のタグと GitHub Release を作ります。初回は `v1.0.0` になります。

利用側は、次のどちらかで参照します。

- `@v1`: 同じメジャーバージョンの最新のリリースがすぐに反映されます。
- `@v1.0.0`: バージョンを固定し、Renovate の PR で更新します。
