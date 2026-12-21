# Upgrading

Review the package's [changelog](../CHANGELOG.md) for each release before
upgrading. The release notes identify new commands and any required changes to
existing workflows.

## Existing captures

The 0.5 capture archive and local history formats remain supported by the
features described in the usage guide. No migration is required for those
captures. Keep a backup of important references before upgrading. If a capture
cannot be read, use `history --json` to identify damaged entries and import a
known-good archive into a separate application directory.

## Check compatibility

1. Check the installed Next.js version against the range in the package's
   `peerDependencies`. The analyzer graph is version sensitive.
2. Run `next-bundle-explorer doctor` in the application directory.
3. Run `next-bundle-explorer analyze --capture-only` and compare against a pinned
   reference. Review any provenance warnings before interpreting deltas.

## pnpm release-age policies

Some pnpm configurations delay installation of newly published packages.
Waiting until the configured period has elapsed is the safest default.
If your team approves an immediate installation, you can exempt the exact
version in `pnpm-workspace.yaml`:

```yaml
minimumReleaseAgeExclude:
  - next-bundle-explorer@0.5.0
```

Replace the example version with the reviewed release. An exclusion bypasses
the waiting period for that version. Remove it when it is no longer needed and
follow your team's dependency policy. See the [pnpm settings reference](https://pnpm.io/settings/dependency-resolution#minimumreleaseageexclude).
