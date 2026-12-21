# GitHub Action

[Project home](../README.md) · [Advanced CI integration](ci.md)

Run Next Bundle Explorer on pull requests to capture a Next.js build and check
route budgets. The composite action produces a redacted Markdown summary and
machine-readable budget results. It builds the CLI from the action revision
and runs the application's Next.js analyzer.

## Quick start

The example assumes a pnpm application at the repository root with a
`packageManager` field, Node.js 24 and Next.js 16.5.x. For a monorepo, set
`project` to the app directory and put the budget file inside that directory.

1. Install the CLI and create a budget from a production build.

   ```sh
   pnpm add -D next-bundle-explorer
   pnpm exec next-bundle-explorer analyze --build --require-matching-build --capture-only
   pnpm exec next-bundle-explorer budget init --output bundle-budgets.json
   ```

2. Review the generated limits and commit `bundle-budgets.json` with your
   dependency changes. The default headroom and metric can be adjusted with
   `budget init --help`.
3. Add `.github/workflows/bundle-budget.yml` to the application repository.

   ```yaml
   name: Bundle budget
   on:
     pull_request:
   permissions:
     contents: read
   jobs:
     budget:
       runs-on: ubuntu-24.04
       steps:
         - uses: actions/checkout@v7
         - uses: pnpm/action-setup@v6
         - uses: actions/setup-node@v7
           with:
             node-version: 24
             cache: pnpm
         - run: pnpm install --frozen-lockfile
         - name: Check bundle budget
           id: bundle
           uses: TheRoks/next-bundle-explorer@bb30636e9949fb0a1a6f7a585a7eaabc51a57a64
           with:
             project: .
             budget: bundle-budgets.json
             build: 'true'
         - name: Upload bundle results
           if: always() && steps.bundle.outputs.budget-path != ''
           uses: actions/upload-artifact@v4
           with:
             name: bundle-results
             path: |
               ${{ steps.bundle.outputs.report-path }}
               ${{ steps.bundle.outputs.budget-path }}
             retention-days: 7
   ```

The example pins the explorer to the v0.7.0 release commit. Review and pin
all third-party actions to full commit SHAs in production. The workflow
executes application build code, so keep secrets and write permissions out
of the capture job, including for same-repository pull requests.

## Inputs and outputs

| Input                 | Default                   | Purpose                                                                |
| --------------------- | ------------------------- | ---------------------------------------------------------------------- |
| `project`             | `.`                       | Path to the Next.js app from the workflow workspace.                   |
| `budget`              | Required                  | Budget file relative to the app.                                       |
| `build`               | `false`                   | Run an analyzed production build for linked emitted-file measurements. |
| `baseline-run`        | None                      | Successful baseline workflow run ID. Supply with `baseline-commit`.    |
| `baseline-commit`     | None                      | Full SHA of the baseline commit.                                       |
| `baseline-workflow`   | `bundle-baseline.yml`     | Baseline workflow filename.                                            |
| `baseline-branch`     | `main`                    | Branch used for the baseline run.                                      |
| `fail-on-budget`      | `true`                    | Default failure policy for exceeded and unavailable checks.            |
| `fail-on-exceeded`    | Inherits `fail-on-budget` | Override the policy for confirmed breaches.                            |
| `fail-on-unavailable` | Inherits `fail-on-budget` | Override the policy for missing measurements.                          |

Outputs include `report-path`, `budget-path`, `status`, `passed-count`,
`exceeded-count` and `unavailable-count`. The status can be `passed`,
`exceeded`, `unavailable` or `mixed`.

## Compare with main

For growth budgets, set up a trusted baseline workflow and provide the exact
base commit and successful run ID. The capture job needs `actions: read` to
download the baseline. Use `ci init` to generate the baseline, PR capture and
separate trusted comment workflows. See the [CI guide](ci.md#generate-a-ci-starting-point)
for setup, permissions and recovery details.

Use `fail-on-exceeded: 'true'` and `fail-on-unavailable: 'false'` to fail
confirmed breaches while reporting missing measurements as advisory. A
missing baseline leaves growth checks unavailable. Absolute checks still run.

## Marketplace publishing

Repository maintainers can follow the
[GitHub Marketplace publishing guide](https://docs.github.com/en/actions/how-tos/create-and-publish-actions/publish-in-github-marketplace).
Publish a versioned release containing the desired action metadata and select
**Publish this Action to the GitHub Marketplace**. GitHub requires the owner
to accept the Marketplace Developer Agreement and requires two-factor
authentication for publication.
