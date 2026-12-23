---
name: install-pnpm-actions
description: Install or update the shared setup-pnpm and dependency-security GitHub Actions from mi2ku39/configs in a pnpm repository. Use when asked to share or simplify pnpm / Node.js setup in workflows, add vulnerability remediation or pull request audits, migrate from audit-overrides, or follow a new mi2ku39/configs release.
---

# Install pnpm Actions

Read the action READMEs for inputs and behavior:

- `.github/actions/setup-pnpm/README.md`
- `.github/actions/dependency-security/README.md`

For Renovate itself, use the `install-renovate-action` skill.

## 1. Inspect the target repository

- Find every workflow and local composite action that runs `pnpm/action-setup`,
  `actions/setup-node` or `pnpm install`, and every reference to `mi2ku39/configs`.
- Check the latest release with `gh release list -R mi2ku39/configs`. Use the exact
  version (`@v2.0.0`) if the repository pins its other actions, so that Renovate
  updates it. Otherwise use `@v2`. Replace `@main`.
- Look for private packages (`npm.pkg.github.com` in `pnpm-lock.yaml` or `.npmrc`)
  and note the secret the workflows already use for them.
- Read the required status checks (`gh api repos/OWNER/REPO/rulesets` and branch
  protection). Keep the names of those jobs.

## 2. Install setup-pnpm

1. Declare the Node.js version the workflows use now in `devEngines.runtime` of the
   root `package.json`. Keep an existing `packageManager` field.
2. If a root dependency such as `renovate` restricts Node.js in `engines`, check that
   it supports that version: `pnpm exec` uses the declared runtime.
3. Run `pnpm install` and keep the `pnpm-lock.yaml` change. It now contains Node.js.
4. Replace the pnpm, Node.js and install steps with the action. For private packages,
   keep the step that creates `~/.npmrc` before it and pass the token through `env`.
5. Delete local setup actions that nothing references any more.

## 3. Install dependency-security

Create these only when requested or when migrating from `audit-overrides`:

| Workflow | Trigger | Command |
| --- | --- | --- |
| `dependency-audit.yaml` | `pull_request` | `audit-diff` |
| `dependency-security-remediate.yaml` | weekly, `workflow_dispatch` | `remediate` |
| `dependency-security-cleanup.yaml` | monthly, `workflow_dispatch` | `cleanup` |

- `audit-diff` needs `fetch-depth: 2`.
- `remediate` and `cleanup` need the same `concurrency` group, `persist-credentials: false`
  and a PAT as `token`. Reuse the Renovate PAT if there is one.
- Set the `setup-pnpm` `filter` to a package with few dependencies. The action reads
  only the lockfile and manifests, plus whatever `format-command` needs.
- For private packages, pass the registry token through `env` to this action too.
- `remediate` enables auto-merge for lockfile-only fixes. Confirm that auto-merge is
  allowed and that the default branch has a required status check. Tell the user if not.

## 4. Validate

- Run `pnpm install --frozen-lockfile` and the repository's usual checks.
- Preview the result from a clone of `mi2ku39/configs`, at the version being installed:

  ```sh
  cd configs/.github/actions/dependency-security
  pnpm install --ignore-workspace --frozen-lockfile --prod --ignore-scripts
  node src/cli.ts remediate --cwd /path/to/target --dry-run
  ```

  Node.js 24.2 or later is required. `--dry-run` does not change the target.

## Final response

Tell the user which workflows changed, which secrets they expect, what the dry run
would fix, and that authentication and pull request creation are only proven once the
workflows run on GitHub.
