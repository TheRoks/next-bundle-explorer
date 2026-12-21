# Pull request visual evidence

[Project home](../README.md) · [Usage guide](usage.md)

GitHub's [pull request artifacts](https://docs.github.com/en/pull-requests/reference/pull-request-artifacts) are in public preview. They appear in the PR's **Artifacts** tab and can be associated with an exact commit. Enable **Pull Request Artifacts** under your GitHub profile's **Feature preview** to view the feature if it is available to your account.

## Publish the visual walkthrough

The [Publish PR visual evidence](../.github/workflows/pr-visual-evidence.yml) workflow is opt-in. It creates a self-contained HTML artifact with synthetic dashboard screenshots and associates it with the PR head.

1. In repository **Settings → Secrets and variables → Actions → Variables**, add `ENABLE_PR_ARTIFACTS` with value `true`.
2. From **Actions → Publish PR visual evidence → Run workflow**, select `main` and enter an open PR number.
3. Open the PR's **Artifacts** tab and check the commit shown on **bundle-explorer-visual-guide**.

The workflow accepts same-repository PRs targeting `main`. It captures the selected head in a read-only job without repository write credentials, then publishes from the trusted workflow revision on `main`. The publishing job validates the PR's current base and head and refuses stale evidence. Fork PRs and closed PRs are excluded. The publishing job needs `pull-requests: write`; repository or organization policies may restrict this permission.

This is a manual preview integration. Normal CI and npm releases do not depend on the preview or its availability. If publication fails, check the feature preview, repository permissions and the workflow log. Re-run after the PR changes.

## Generate locally

```sh
pnpm exec playwright install chromium
pnpm docs:screenshots
```

Set `DOCS_SCREENSHOT_DIR` to write the screenshots elsewhere. To create a local HTML report, replace the example values with the PR's real identity and full commit hashes.

```sh
node scripts/pr-visual-report.mjs docs/images OWNER/REPO 123 HEAD_SHA BASE_SHA report.html --local
```

To publish from an authenticated GitHub CLI session, use `--publish` instead of `--local`. The script checks the open PR, same-repository origin, target branch, base and head before writing the artifact. Use only screenshots you have reviewed. The workflow generates screenshots from the checked-out PR, while a local invocation uses the directory you supply.

## Manual Markdown alternative

With an authenticated GitHub CLI and the [gh-pr-artifact extension](https://github.com/github/gh-pr-artifact), a maintainer can publish a Markdown walkthrough and attach individual images.

```sh
gh extension install github/gh-pr-artifact
gh pr-artifact publish 123 --repo OWNER/REPO --name visual-walkthrough \
  --body-file walkthrough.md --attach docs/images/dashboard.png \
  --commit FULL_HEAD_SHA
```

Reference the attachment in `walkthrough.md`. Review the content before publishing. GitHub's [publishing guide](https://docs.github.com/en/pull-requests/how-tos/review-pull-requests/adding-artifacts-to-a-pull-request) describes the supported methods. Ordinary Actions artifacts are downloadable workflow files and are separate from PR artifacts.

## Privacy

The checked-in screenshots use fictional data. Keep real HARs, proprietary module paths and capture files out of public artifacts. Visual evidence is visible to people who can access the PR. The workflow includes screenshots of the explorer only and does not upload application captures.
