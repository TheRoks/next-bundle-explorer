# GitHub Actions integration

For a copy-ready workflow and action input reference, see the
[GitHub Action guide](github-action.md).

The composite action builds the CLI from the selected action revision, captures
the application and generates a redacted Markdown report and JSON budget results.
Pin the action to a reviewed commit SHA in production. Install Node 24, pnpm
and the application's dependencies before invoking it.

```yaml
- uses: TheRoks/next-bundle-explorer@<reviewed-commit-sha>
  id: bundle
  with:
    project: apps/web
    budget: bundle-budgets.json
    fail-on-budget: 'true'
```

Generate the budget with `budget init` first. The action fails on exceeded or
unavailable checks by default. Set `fail-on-budget: 'false'` for advisory
reports. Outputs are `report-path`, `budget-path` and `status`.

## Compare with main

On a trusted push to main, install dependencies, capture and export the clean
commit. Upload the archive with `actions/upload-artifact` under the name
`bundle-baseline`. The workflow filename in this example is
`bundle-baseline.yml`.

```yaml
- run: pnpm exec next-bundle-explorer analyze --project apps/web --capture-only
- run: |
    ID=$(pnpm exec next-bundle-explorer history --project apps/web --json | jq -r '.captures[0].id')
    pnpm exec next-bundle-explorer capture export "$ID" --project apps/web --output "$RUNNER_TEMP/baseline.json"
- uses: actions/upload-artifact@v4
  with:
    name: bundle-baseline
    path: ${{ runner.temp }}/baseline.json
```

Pass the PR's exact base SHA as `baseline-commit`. The action resolves the successful push run automatically. Optionally supply `baseline-run` to select a run explicitly.
Set `baseline-workflow` if the filename differs. The job needs `actions: read`
to download the artifact. The baseline must exist and match the requested clean
commit. Configuration or Next.js version differences can make regression
checks unavailable.

## PR comments and security

Upload the report with `if: always()` when a budget can fail. The Markdown
contains a stable `<!-- next-bundle-explorer:report -->` marker for updating
one comment. Use a separate trusted publisher with `pull-requests: write`.
Run application installation and analysis in a read-only job without secrets.
Never execute PR-controlled code or scripts in a job with write credentials.
For forks, use a trusted `workflow_run` publisher that validates the originating
run, PR head and artifact before posting. Treat downloaded reports as untrusted
content, sanitize them and impose size limits. See GitHub's
[security guidance](https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target).

Full capture archives can contain proprietary module paths. Restrict access to
baseline artifacts and choose a suitable retention period. The default Markdown
report anonymizes routes and omits source paths.

### Publish a sticky comment

Use the [read-only capture and trusted publisher examples](../examples/github-actions/).
Copy both workflows into `.github/workflows/` in the consuming repository and
replace the explorer revision with a reviewed full SHA. Name the capture
workflow `bundle-pr.yml` and the publisher `bundle-comment.yml`. The publisher
uses a trusted copy of the explorer script, validates the originating run and
current PR head, and renders only numeric budget fields. Configure
`EXPLORER_REVISION` as a repository variable containing the reviewed full SHA.
The capture job has read-only permissions. The publisher alone receives
`pull-requests: write`. Fork runs without an unambiguous PR association are
rejected. For full route and lead details, download the redacted Markdown
report from the capture workflow's artifacts and review it locally.

The baseline example expects the CLI to be installed in the application.
The action may execute application build scripts. Keep secrets and write
permissions out of capture jobs, including for same-repository PRs.

For budgets that depend on emitted file sizes, run
`analyze --build --require-matching-build --capture-only` in the application.
This executes a production build and its configuration. Ordinary analysis may
read stale local output and labels it unverified.

## Independent budget policies

`fail-on-exceeded` and `fail-on-unavailable` each override the legacy
`fail-on-budget` default. For example, fail confirmed regressions while
surfacing missing baselines as advisory checks.

```yaml
with:
  project: apps/web
  budget: bundle-budgets.json
  fail-on-exceeded: 'true'
  fail-on-unavailable: 'false'
```

The action reports counts in the job summary and exposes `passed-count`,
`exceeded-count`, and `unavailable-count`. A run with both exceeded and
unavailable checks has status `mixed`. No checks is reported as unavailable.
The CLI report exits 1 for any confirmed breach, 2 for unavailable checks
without a breach, and 0 when all checks pass. The action evaluates the
individual checks independently of that exit code.

## Provenance and regression checks

Regression checks require matching application identity, Next.js version,
analyzer format, analyzer options, and complete matching measurement bases.
Versioned captures also record separate hashes of configuration and dependency
files. Changes to these files produce review warnings and allow comparisons.
Use `report --strict-provenance` to require identical hashes. Older captures
without versioned provenance retain the conservative fingerprint check.
`--allow-incompatible-baseline` explicitly overrides provenance checks and
should be used only after reviewing the differences. No environment values are
recorded. Measurement basis and coverage must still agree.

## Route identifiers in pull requests

Budget results use `B001`-style identifiers, assigned by sorting the distinct
paths in the budget file. The same IDs appear in the summary, JSON and trusted
comment. Reordering rules leaves IDs unchanged. Adding or removing a path can
renumber subsequent paths. Use the local budget file to resolve an ID.

The trusted publisher hides route names by default. In a private repository,
review the disclosure risk before setting the repository variable
`EXPLORER_DISCLOSE_ROUTES=true`. The publisher accepts only bounded, safe
route characters and omits invalid paths. Source module names remain excluded.

## Missing baseline recovery

Baseline fetch checks the requested run identity and lists its artifacts before
download. Missing or expired artifacts require rerunning the matching baseline
workflow. Check `actions: read` and the repository token when access is denied.
GitHub can return 404 for inaccessible resources, so a 404 alone cannot establish
whether a run exists.

The action continues with absolute checks when a requested baseline cannot be
fetched. Growth checks become unavailable and follow `fail-on-unavailable`.
The job summary explains the fetch failure. Use `--no-reference` with
`report` or `summary` to explicitly ignore a locally pinned reference.

## Generate a CI starting point

From the repository root, preview the three workflows using a reviewed full
commit SHA of the explorer and paths relative to the repository and app.

```sh
pnpm exec next-bundle-explorer ci init --app apps/web --budget bundle-budgets.json --revision <40-character-sha> --dry-run
```

Remove `--dry-run` to create the files in `.github/workflows/`. Existing
files are never overwritten. Review the generated workflows, configure the
application's package manager and budget file, then commit them. The baseline
job expects the explorer in the app's development dependencies. The PR job
looks up the exact base commit and requires `actions: read`. Only the separate
trusted publisher receives pull-request write access. Forks may lack a usable
PR association and are rejected by the publisher. Review artifact retention and
repository permissions before enabling the workflows.

The generated PR workflow enables the action's `build: 'true'` option to link
file measurements to the analyzed production build. This runs the app's build
in the read-only capture job.

## Versioned CI artifact contract

The action writes a budget report with `schemaVersion: 1` and
`ciContract: { version: 1, producerVersion: "<npm version>" }`. The
[published JSON schema](../schemas/ci-budget-v1.schema.json) describes the
artifact. The trusted publisher validates the contract and requires its own
package version to match the producer. Pin both workflows to the same reviewed
explorer commit. Missing or unsupported contracts fail with an upgrade
message. Older v0.7.0 artifacts must be regenerated with the upgraded action.

The JSON artifact remains untrusted. Only the publisher's bounded, validated
fields are rendered in comments. Never execute code from a downloaded artifact.

## Reuse a production build

Run the QA build through the explorer to create a local receipt and reuse its
analyzer snapshot and emitted files in the same workspace.

```sh
pnpm exec next-bundle-explorer build run --profile production-ci
pnpm exec next-bundle-explorer analyze --from-build --capture-only
```

Replace the existing `next build` step with `build run`. It runs
`next build --analyze` once. In the action, set `from-build: 'true'` instead
of `build: 'true'`. Install the CLI in the app first. The checkout must be
clean and the output and receipt must remain in the same workspace. Use
`--dist-dir` on both commands for a custom Next output directory.

The receipt records the commit, Next version, selected snapshot, configuration
fingerprint, optional non-secret profile, completion time and a digest of the
snapshot and emitted static files. Capture rechecks them before and after
export. Missing, changed or newer output is rejected. This local receipt detects
accidental staleness and mutation. It is not a signed attestation and cannot
prove equivalence of unrecorded environment inputs. Do not copy it between
untrusted jobs. Use the same build environment for comparable runs.

## Automatic baseline resolution

Set `baseline-commit` to `${{ github.event.pull_request.base.sha }}` and
`baseline-wait` to a number of seconds from 0 to 300. The default is 0.
The action queries the configured workflow and branch for a successful push
with that exact SHA. It verifies the artifact identity before importing it.
The job requires `actions: read`. No other commit is substituted.

If the run or artifact is unavailable, absolute checks still run and growth
checks become unavailable. Rerun the PR workflow after the base workflow
finishes. Use `fail-on-unavailable` to choose whether the missing evidence
fails the job. The generated PR workflow uses this lookup automatically.

### Build profiles and provenance

Use `build run --profile production-ci` before `analyze --from-build` to
record a non-secret profile in the receipt. For a native capture use
`analyze --profile production-ci`. Different declared profiles make regression
checks unavailable. A missing profile on one side is a warning. Profiles
describe the intended build environment and do not attest its values.

For repeatable browser evidence, see the [trace scenario guide](usage.md#repeat-browser-observations-across-captures).
Browser measurements describe observed script response bodies and remain separate
from build-based budget measurements.
