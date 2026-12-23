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

