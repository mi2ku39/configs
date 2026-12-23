# Setup pnpm workspace

Sets up pnpm and Node.js with the versions declared in `package.json`, then installs dependencies with `pnpm install --frozen-lockfile`.

## Usage

Check out the repository first.

```yaml
steps:
  - uses: actions/checkout@v7

  - uses: owner/repo/.github/actions/setup-pnpm@v1
    with:
      filter: "@scope/app"
```

## Versions

Declare both versions in the root `package.json`.

```json
{
  "devEngines": {
    "packageManager": { "name": "pnpm", "version": "12.30.1", "onFail": "download" },
    "runtime": { "name": "node", "version": "26.15.1", "onFail": "download" }
  }
}
```

- pnpm: `devEngines.packageManager` or `packageManager`
- Node.js: `devEngines.runtime` or `engines.node`

## Inputs

| Name | Default | Description |
| --- | --- | --- |
| `cache` | `true` | Whether to cache the pnpm store with GitHub Actions. Set to `false` on self-hosted runners that keep the store locally. |
| `filter` | (empty) | pnpm `--filter` selector passed to `pnpm install`. The whole workspace is installed when empty. |
