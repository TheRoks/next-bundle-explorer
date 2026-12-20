# Releasing Next.js Bundle Explorer

[← Back to project](../README.md)

Changesets manages versions and changelogs. The existing npm trusted publisher builds, validates and publishes releases after their release PR is merged. There is no npm token and no manual version bump for routine releases.

## Everyday workflow

1. Implement your feature or fix on a branch.
2. Add a changeset describing the user-facing change:

   ```sh
   pnpm release
   # Or use a non-interactive command:
   pnpm release --patch next-bundle-explorer -m "Fix incorrect route comparison"
   ```

   Choose `patch` for bug fixes, `minor` for features, and `major` for breaking changes (while the project is pre-1.0, use `minor` for breaking changes). Commit the generated `.changeset/*.md` file alongside your code. Internal-only changes do not need a changeset.

3. Merge the feature PR after CI passes. The [Publish to npm](https://github.com/TheRoks/next-bundle-explorer/actions/workflows/publish.yml) workflow creates or updates the **chore: release next-bundle-explorer** PR. Additional changesets accumulate in that PR until you merge it.
4. Review the generated version and changelog, approve workflow execution if GitHub requires it, and merge once CI is green. This merge is the release approval. A version-changing push to `main` automatically triggers validation and publication; normal commits without changesets or a version bump do nothing.
5. The publish job uses OIDC and the exact tested tarball. The verification job waits for npm processing and compares the SHA-512 registry integrity with the archive. Stable versions use `latest`; conventional alpha, beta and RC versions use `next`.
6. The release-recording job attempts to create a matching GitHub tag and release. If GitHub denies this with HTTP 403, the verified npm release remains successful; the job summary supplies the exact source commit and a link for creating the release manually. GitHub release tags do not trigger another npm publication.

```sh
pnpm release:status
npm view next-bundle-explorer version
```

The `release:version` script is used by Changesets automation to calculate versions and format the generated changelog. Do not run it on `main` just to prepare an individual change.

## One-time GitHub settings

In [repository Actions settings](https://github.com/TheRoks/next-bundle-explorer/settings/actions), enable **Allow GitHub Actions to create and approve pull requests** if it is disabled. The release PR job requests only `contents: write` and `pull-requests: write`; the publish job alone gets `id-token: write`. GitHub may require an explicit approval to run CI on a bot-created or updated release PR. See [GitHub's GITHUB_TOKEN behavior](https://docs.github.com/en/actions/concepts/security/github_token).

If the repository or organization denies creation of release PRs, use a maintainer branch and `pnpm release:version`, then commit the generated manifest, changelog and consumed changesets and open a PR manually. The merge still triggers automated npm publication. Do not grant a broad personal access token to work around an API denial.

## One-time registry setup

Trusted publishing requires an existing package. For a new name, first register it with a maintainer's interactive npm login and two-factor authentication. Do not create a CI token. If bootstrapping using a prerelease, use the `next` dist-tag and publish the stable `latest` version promptly; npm may initially assign `latest` to the only published version.

In the npm package settings, add a GitHub Actions trusted publisher with the following fields (case-sensitive):

| Setting              | Value                  |
| -------------------- | ---------------------- |
| Organization or user | `TheRoks`              |
| Repository           | `next-bundle-explorer` |
| Workflow filename    | `publish.yml`          |
| Environment name     | `npm`                  |
| Allowed actions      | Direct `npm publish`   |

Keep dist-tag management permission disabled unless explicitly needed. Alternatively, with npm CLI 11.15 or newer, a maintainer with 2FA can configure direct publishing using:

```sh
npm trust github next-bundle-explorer --repo TheRoks/next-bundle-explorer \
  --file publish.yml --env npm --allow-publish
npm trust list next-bundle-explorer
```

Complete a successful workflow publish within two days of creating the trust configuration. After verifying the automated publish, restrict traditional token publishing in npm package settings to require 2FA and disallow tokens. Configure the `npm` GitHub environment to restrict deployments to `main`, optionally with required reviewers. See the [npm trusted publishing documentation](https://docs.npmjs.com/trusted-publishers/).

The workflow uses a GitHub-hosted runner and Node 24, with OIDC access limited to the publish job. No `NPM_TOKEN` or other persistent registry publishing secret is required. Public OIDC publishes carry provenance. Only the release-PR and GitHub release-recording jobs request repository write permissions.

## Release pull request checks

For unattended pull request checks, configure a GitHub App installed on this repository with contents and pull requests write access. Set the repository variable `RELEASE_APP_CLIENT_ID` and the secret `RELEASE_APP_PRIVATE_KEY`. The workflow generates a short-lived installation token for the Changesets action.

Alternatively, set the repository secret `RELEASE_PR_TOKEN` to a fine-grained personal access token with contents and pull requests write access. Rotate credentials according to your security policy.

Without this secret, the workflow uses `GITHUB_TOKEN`. GitHub may then require a maintainer to approve the release PR's workflow runs. The repository setting allowing Actions to create pull requests must also be enabled. Check the release PR before merging it.

## Failure recovery

- If checks fail, fix the source via a normal PR; do not bypass the checks. To retry an unpublished version after a failed or superseded run, dispatch the workflow from `main` with `version` set to the current manifest version and no pending changesets. A registry lookup prevents repeat publication.
- If npm rejects authentication, verify the trusted publisher fields exactly match the workflow, environment and repository; verify it has not expired. Re-run the workflow after resolving the underlying issue.
- npm versions are immutable. If only verification failed, rerun the failed job, not the successful publish job. If a previous run reported failure after npm accepted the package, use **Run workflow** from `main` with the same version, `recover_existing: true`, and the full original published `source_commit` SHA. The workflow rebuilds that commit, skips publication, waits for the registry, verifies the exact archive integrity and produces the release summary. The recording job will also try to create the matching GitHub release, with a manual fallback on HTTP 403. If the registry archive differs, recovery stops without changing it.
- If a broken version ships, publish a corrected higher version. Deprecate the problematic version if necessary; avoid unpublishing a version consumers may already use.
- For a prerelease, consumers can install `next-bundle-explorer@next` explicitly. Stable consumers continue using `latest`.
