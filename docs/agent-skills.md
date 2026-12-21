# AI agent skills

[Project home](../README.md) · [Usage guide](usage.md)

The package ships agent instructions in `skills/`. Review them before
approval. They guide agents through local CLI operations and keep captures
private by default.

## Included skills

| Skill                  | Purpose                                                        |
| ---------------------- | -------------------------------------------------------------- |
| `next-bundle-explorer` | Operate the CLI, captures, dashboard and budgets.              |
| `next-bundle-analysis` | Investigate route regressions and eager imports with evidence. |

## pnpm

Native dependency skill discovery requires pnpm 12.11 or newer. Install the
package as a direct development dependency, then run

```sh
pnpm add -D next-bundle-explorer
pnpm approve
```

Select the skills you trust. pnpm records the decision in the
`permissions` setting in `pnpm-workspace.yaml` and links approved skills into
detected agent directories such as `.agents/skills` or `.claude/skills`.
Create the desired agent skill directory first if your agent does not identify
itself to pnpm. Older pnpm versions can still run the CLI. See the
[pnpm skill documentation](https://pnpm.io/agent-skills) for approval behavior.

## Microsoft APM

From the consuming repository, install the GitHub package and select a skill

```sh
apm install TheRoks/next-bundle-explorer --skill next-bundle-explorer --skill next-bundle-analysis
```

APM resolves skills from the repository's `skills/` directory and records
dependencies in `apm.yml` and `apm.lock.yaml`. Pin a reviewed release or commit
when deploying to a team. Installing the skill does not install the npm CLI.
See the [APM package guide](https://microsoft.github.io/apm/reference/package-types/).
