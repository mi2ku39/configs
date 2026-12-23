# Dependency security

Detects vulnerabilities in a pnpm workspace with `pnpm audit`, then opens a pull request that fixes them, removes overrides that are no longer needed, or reports the vulnerabilities a pull request adds.

It complements Renovate, which cannot fix vulnerable transitive dependencies in pnpm. Reports and pull requests are written in Japanese.

## Usage

Check out the repository and set up pnpm and Node.js 24.2 or later first.

### Fix vulnerabilities

```yaml
steps:
  - uses: actions/checkout@v7
    with:
      persist-credentials: false

  - uses: owner/repo/.github/actions/setup-pnpm@v2

  - uses: owner/repo/.github/actions/dependency-security@v2
    with:
      command: remediate
      token: ${{ secrets.GH_PAT }}
      format-command: pnpm format
```

Fixes within the existing dependency ranges come first. Overrides are added to `pnpm-workspace.yaml` only for what remains. Auto-merge is enabled when only the lockfile changed, at least one vulnerability was fixed and none was added.

### Clean up

`command: cleanup` removes the overrides and `minimumReleaseAgeExclude` entries this action added, one at a time, and keeps those whose removal brings a vulnerability back. The pull request is never auto-merged.

`remediate` and `cleanup` edit the same files, so run them in the same `concurrency` group.

### Check a pull request

```yaml
steps:
  - uses: actions/checkout@v7
    with:
      fetch-depth: 2

  - uses: owner/repo/.github/actions/setup-pnpm@v2

  - uses: owner/repo/.github/actions/dependency-security@v2
    with:
      command: audit-diff
```

Only vulnerabilities that the base commit does not have are reported. If the audit registry is unreachable, the action prints a warning and succeeds.

## Inputs

| Name             | Default  | Description                                                                                                                                                                                         |
| ---------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `command`        | Required | `remediate`, `cleanup` or `audit-diff`.                                                                                                                                                             |
| `token`          | (empty)  | Token used to create the pull request. Required for `remediate` and `cleanup`. Use a PAT that can write contents and pull requests: CI does not start on pull requests created with `GITHUB_TOKEN`. |
| `format-command` | (empty)  | Command run after files changed, before the pull request is created.                                                                                                                                |
| `base-ref`       | `HEAD^1` | Commit `audit-diff` compares with. The checked-out history must contain it.                                                                                                                         |
| `fail-level`     | `high`   | Lowest severity that fails `audit-diff`: `critical`, `high`, `moderate`, `low` or `info`.                                                                                                           |

## Outputs

| Name                  | Description                                     |
| --------------------- | ----------------------------------------------- |
| `changed`             | Whether `remediate` or `cleanup` changed files. |
| `automerge`           | Whether the change is eligible for auto-merge.  |
| `pull-request-number` | Number of the created or updated pull request.  |

## Managed settings

Settings added by the action are recorded in `.dependency-security.json`, committed in the same pull request. `cleanup` only touches recorded settings whose value has not been changed by hand.

## Development

```sh
cd .github/actions/dependency-security
pnpm install
node src/cli.ts remediate --cwd ../../../../project --dry-run
pnpm test
```

See [README.ja.md](README.ja.md) for limitations and CLI details.
