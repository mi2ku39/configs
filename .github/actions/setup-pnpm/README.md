# Setup pnpm workspace

Sets up pnpm and Node.js with the versions declared in `package.json`, then installs dependencies with `pnpm install --frozen-lockfile`.

## Usage

Check out the repository first.

```yaml
steps:
  - uses: actions/checkout@v7

  - uses: owner/repo/.github/actions/setup-pnpm@v2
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

With `onFail: download`, `devEngines.runtime` also records Node.js itself in `pnpm-lock.yaml`. Run `pnpm install` after adding or changing it and commit the lockfile, or `--frozen-lockfile` fails in CI.

## Private packages on GitHub Packages

This action does not configure registry authentication. If the repository needs it, create `~/.npmrc` first and pass the token through `env`.

```yaml
- name: Create ~/.npmrc
  run: |
    echo -e "//npm.pkg.github.com/:_authToken=\${TOKEN}\n@scope:registry=https://npm.pkg.github.com" > ~/.npmrc

- uses: owner/repo/.github/actions/setup-pnpm@v2
  env:
    TOKEN: ${{ secrets.GH_PAT }}
```

`~/.npmrc` refers to the environment variable instead of containing the token, so pass the same `env` to later steps that run pnpm, including `dependency-security`.

## Inputs

| Name | Default | Description |
| --- | --- | --- |
| `cache` | `true` | Whether to cache the pnpm store with GitHub Actions. Set to `false` on self-hosted runners that keep the store locally. |
| `filter` | (empty) | pnpm `--filter` selector passed to `pnpm install`. The whole workspace is installed when empty. |
