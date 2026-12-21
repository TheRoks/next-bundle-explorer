# Improvement roadmap

[Project home](../README.md) · [Usage guide](usage.md) · [CI integration](ci.md)

This backlog records consumer feedback and the proposed order of work. Each
implementation should land in its own PR with tests and updated documentation.
Priorities reflect correctness, developer impact and implementation risk.

## Prioritized work

| Order | Priority | Item                                       | Assessment                                                                                                                                                                                                                                         |
| ----- | -------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | P1       | Build freshness and measurement provenance | Valid. `doctor` checks for `BUILD_ID` and static output, and `analyze` warns about missing sizes. Neither establishes that the files match the analyzed source. `next analyze` does not produce an application build.                              |
| 2     | P1       | Independent CI budget failure policies     | Valid. `fail-on-budget: false` permits both exceeded and unavailable results. The action already exposes a status, but a successful job can conceal missing checks.                                                                                |
| 3     | P1       | Selective provenance checks                | Valid. The current fingerprint includes package manifests and lockfiles, so ordinary dependency changes can suppress useful growth comparisons. Preserve the evidence while distinguishing incompatible measurement semantics from changed inputs. |
| 4     | P2       | Stable route IDs in trusted PR comments    | Partly covered. Local summaries support `--include-routes`; trusted comments use numeric IDs and currently derive them from result order. Make IDs consistent across reports and budget rules, with optional disclosure for trusted environments.  |
| 5     | P2       | Baseline artifact diagnostics              | Valid. The current fetch verifies a specified run and commit, but failures do not consistently distinguish a missing run, expired artifact, wrong identity or denied access. Improve recovery messages.                                            |
| 6     | P2       | CI setup generator                         | Valid after the policy and reporting contracts settle. Example workflows exist, but setup still requires manual copying and configuration. Generate a reviewed, least-privilege starting point.                                                    |
| 7     | P2       | Growth budgets in initialization           | Implemented in [PR #86](https://github.com/TheRoks/next-bundle-explorer/pull/86). `budget init --max-increase 20000` adds a byte cap per route. Track the baseline-derived and human-readable size options separately as follow-ups.               |

## Acceptance criteria

### 1. Build freshness and measurement provenance

- Record which output was measured and how it was linked to the capture. A
  `BUILD_ID` or file timestamp alone cannot prove that source and output match.
- Warn when build output is missing or its relationship to the analyzed source
  is unverified. Consider a strict opt-in mode that refuses file-based
  measurements when a matching build cannot be established.
- Explain the rebuild command and custom `--dist-dir` handling. Preserve
  analyzer-provided sizes and distinguish unknown values from measured zero.
- Test missing, stale, matching and custom-directory output. Validate against
  real supported Next.js builds before claiming a match is verified.

### 2. Independent CI budget policies

- Introduce separate controls for exceeded and unavailable checks while
  retaining the existing `fail-on-budget` behavior for existing callers.
- Always report passed, exceeded and unavailable counts in the job summary.
  A report with no evaluated checks must never be labelled passed.
- Test all combinations, including mixed failures and unavailable checks.
  Keep machine-readable status and exit behavior documented.

### 3. Selective provenance

- Keep application identity, analyzer format, Next.js version and measurement
  basis/coverage checks explicit. Record configuration and dependency changes
  as evidence, with actionable warnings for differences that may affect results.
- Define which differences block comparisons and which only inform them.
  Retain a strict policy for teams that require identical configuration.
- Version the provenance contract and define behavior for older captures.
  Test dependency-only changes, incompatible versions, missing metadata and
  strict overrides. Avoid collecting environment values.

### 4. Stable PR route identifiers

- Derive IDs consistently from the budget configuration and use the same
  mapping in the local report, JSON artifact and trusted comment renderer.
  Document how to find a rule and when IDs change after edits.
- Keep route names private by default. Allow an explicit, reviewed opt-in for
  disclosure; validate and escape any text consumed by the trusted publisher.
- Test reordered results, added routes and malicious route strings. Keep the
  publisher isolated from PR-controlled code.

### 5. Baseline artifact diagnostics

- Distinguish no matching successful run, missing or expired artifact, identity
  mismatch and access failure where the API exposes that information.
- Report the expected workflow, branch and commit, with a specific recovery
  step. Never substitute an unrelated baseline silently.
- Test each failure using mocked GitHub responses. Explain that absolute
  checks can still run when a baseline is unavailable, subject to CI policy.

### 6. CI setup generator

- Generate baseline, PR capture and trusted comment workflows from reviewed
  templates. Require explicit explorer revision and project/budget paths.
- Use read-only capture jobs and a separate trusted publisher with narrowly
  scoped permissions. Validate run and PR identity before posting.
- Refuse to overwrite existing files by default. Include a dry-run preview,
  setup instructions and tests for generated YAML.
- Document artifact retention, fork restrictions and repository permission
  requirements. Keep publication of captures and source paths opt-in.

### 7. Budget initialization follow-ups

The existing `--max-increase` accepts integer bytes. Consider accepting explicit
units such as `10kb` with documented decimal/binary semantics, and an opt-in
baseline-derived allowance. A derived limit needs a comparable baseline,
clear rounding and a policy for missing or zero measurements. Test these cases
before changing the default output.

## Delivery notes

Start with build provenance and CI outcomes, then refine compatibility rules.
The remaining work can follow independently once the contracts are stable.
Update the usage guide and CI examples with each implementation PR. Keep
consumer captures and application paths out of public fixtures and reports.
