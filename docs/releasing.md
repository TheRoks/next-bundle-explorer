# Releasing Next.js Bundle Explorer

[← Back to project](../README.md)

Releases are explicit, versioned and reproducible. GitHub Actions builds and tests the source, checks the exact package archive, publishes it with npm trusted publishing (OIDC), and verifies the registry artifact. A maintainer records the matching GitHub release. Normal commits and pull requests do not publish anything.

## Release checklist

1. Open a release PR with the desired version in `package.json` and a matching dated heading in `CHANGELOG.md`. Use `npm version patch --no-git-tag-version` (or `minor`, `major`, `prerelease`) to increment the manifest; review the resulting changes. During the 0.x series, bump the minor version for breaking changes.
2. Run `pnpm install --frozen-lockfile`, `pnpm check`, `pnpm format:check`, and `pnpm test:browser` (install Chromium first). Check the package with `pnpm pack`. Merge once CI is green.
3. On [Actions → Publish to npm](https://github.com/TheRoks/next-bundle-explorer/actions/workflows/publish.yml), choose **Run workflow**, select `main`, and enter the exact version (e.g. `0.3.0`). Alternatively, tag the reviewed commit with `v0.3.0` and push that tag. Use one method, not both.
4. Review the `npm` environment deployment if protection is enabled. The workflow validates that the source commit is on the history of `main`, the version matches the request or tag, and the changelog is finalized. It runs unit, architecture, browser and Next.js 16.5.x integration checks before packing and verifying the CLI.
5. The publish job downloads the verified tarball, checks its checksum and publishes to the public npm registry. A stable version uses `latest`; an `alpha.N`, `beta.N`, or `rc.N` version uses `next`. A separate read-only verification job waits for npm processing and compares the registry integrity with the exact archive. The job summary supplies the version, exact source commit and release tag.
6. After the workflow is green, [create a GitHub release](https://github.com/TheRoks/next-bundle-explorer/releases/new) using the version tag and **exact source commit** from the workflow summary. If you triggered publishing by pushing the tag, select that existing tag; otherwise create it at the published commit. Add the corresponding changelog notes and mark prereleases accordingly. GitHub release creation is a separate maintainer action because the repository’s Actions token receives HTTP 403 for the Releases API. No broader credentials are needed.
7. Verify the [npm listing](https://www.npmjs.com/package/next-bundle-explorer), [GitHub releases](https://github.com/TheRoks/next-bundle-explorer/releases) and provenance information.

```sh
npm view next-bundle-explorer version
npm view next-bundle-explorer dist-tags
```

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

Complete a successful workflow publish within two days of creating the trust configuration. After verifying the automated publish, restrict traditional token publishing in npm package settings to require 2FA and disallow tokens. Configure the `npm` GitHub environment to restrict deployments to `main` and approved version tags, optionally with required reviewers. See the [npm trusted publishing documentation](https://docs.npmjs.com/trusted-publishers/).

The workflow uses a GitHub-hosted runner and Node 24, with OIDC access limited to the publish job. No `NPM_TOKEN` or other persistent registry publishing secret is required. Public OIDC publishes carry provenance. All non-publishing jobs use read-only repository permissions.

## Failure recovery

- If checks fail, fix the source via a normal PR; do not bypass the checks.
- If npm rejects authentication, verify the trusted publisher fields exactly match the workflow, environment and repository; verify it has not expired. Re-run the workflow after resolving the underlying issue.
- npm versions are immutable. If only verification failed, rerun the failed job, not the successful publish job. If a previous run reported failure after npm accepted the package, use **Run workflow** from `main` with the same version, `recover_existing: true`, and the full original published `source_commit` SHA. The workflow rebuilds that commit, skips publication, waits for the registry, verifies the exact archive integrity and produces the release summary. Create the matching GitHub release manually. If the registry archive differs, recovery stops without changing it.
- If a broken version ships, publish a corrected higher version. Deprecate the problematic version if necessary; avoid unpublishing a version consumers may already use.
- For a prerelease, consumers can install `next-bundle-explorer@next` explicitly. Stable consumers continue using `latest`.
