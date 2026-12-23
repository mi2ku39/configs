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

## GitHub Actions

| action | 用途 |
| --- | --- |
| [`setup-pnpm`](.github/actions/setup-pnpm/README.ja.md) | pnpm と Node.js をセットアップし、依存関係をインストールする |
| [`renovate`](.github/actions/renovate/README.ja.md) | Renovate を実行する |
| [`dependency-security`](.github/actions/dependency-security/README.ja.md) | 脆弱性の修正、不要になった例外の掃除、PR で増えた脆弱性の検出 |

## Skills

コーディングエージェントに導入や更新を任せるための手順です。

| skill | 用途 |
| --- | --- |
| [`install-renovate-action`](skills/install-renovate-action/SKILL.md) | `renovate` の導入と更新 |
| [`install-pnpm-actions`](skills/install-pnpm-actions/SKILL.md) | `setup-pnpm` と `dependency-security` の導入と更新 |

## メジャーバージョンの移行

- v1 → v2: `audit-overrides` を削除しました。代わりに `dependency-security` を使います。ほかの action の入力は変わりません。

## リリース
Actions の `Release` を main で手動実行し、`patch` / `minor` / `major` を選ぶと、次のタグと GitHub Release を作ります。初回は `v1.0.0` になります。

利用側は、次のどちらかで参照します。

- `@v2`: 同じメジャーバージョンの最新のリリースがすぐに反映されます。
- `@v2.0.0`: バージョンを固定し、Renovate の PR で更新します。
