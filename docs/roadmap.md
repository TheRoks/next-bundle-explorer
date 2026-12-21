# Delivery roadmap

[Project home](../README.md) · [Usage guide](usage.md) · [CI integration](ci.md)

The consumer feedback is delivered in focused pull requests. The following
changes are available on the main branch.

| Area              | Delivered change                                                                                | Pull request                                                   |
| ----------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Build provenance  | Link emitted-file sizes to an analyzed production build and optionally require matching output. | [#89](https://github.com/TheRoks/next-bundle-explorer/pull/89) |
| CI budgets        | Evaluate exceeded and unavailable checks independently.                                         | [#90](https://github.com/TheRoks/next-bundle-explorer/pull/90) |
| Provenance        | Compare compatible captures while warning about dependency and configuration changes.           | [#91](https://github.com/TheRoks/next-bundle-explorer/pull/91) |
| Route identifiers | Use stable budget identifiers and optional reviewed route disclosure.                           | [#92](https://github.com/TheRoks/next-bundle-explorer/pull/92) |
| Baselines         | Diagnose artifact retrieval and retain absolute checks without a baseline.                      | [#93](https://github.com/TheRoks/next-bundle-explorer/pull/93) |
| CI setup          | Generate pinned baseline, capture and trusted publishing workflows.                             | [#94](https://github.com/TheRoks/next-bundle-explorer/pull/94) |
| Growth budgets    | Accept size units and derive allowances from a baseline.                                        | [#95](https://github.com/TheRoks/next-bundle-explorer/pull/95) |
| Dashboard         | Improve visual hierarchy, spacing and investigation navigation.                                 | [#96](https://github.com/TheRoks/next-bundle-explorer/pull/96) |
| 3D landscape      | Add spatial detail, pointer and keyboard controls, reset and fallback.                          | [#97](https://github.com/TheRoks/next-bundle-explorer/pull/97) |

The package also ships two AI agent skills for operating the CLI and
investigating bundles. See the [skill installation guide](agent-skills.md)
for pnpm and Microsoft APM instructions.

## Follow-up priorities

- Collect real-world feedback on build provenance and incomplete measurements
  before tightening the default capture policy.
- Measure dashboard responsiveness on larger capture collections before
  introducing on-demand loading.
- Keep Next.js compatibility changes backed by analyzer and production-build
  integration tests.
