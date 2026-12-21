#!/usr/bin/env node
import { runLab } from '../src/infrastructure/node/lab.js';
import { recommendBudgets } from '../src/domain/budget-recommendations.js';
import { htmlReport } from '../src/application/html-report.js';
import { parseArgs } from 'node:util';
import {
  cliErrorMessage,
  commandHelp,
  isCommand,
  validateCommandOptions,
} from '../src/infrastructure/node/cli-options.js';
import { budgetExitCode, evaluateBudgets, isMetric, isScope } from '../src/domain/budget.js';
import { pullRequestReport, redactedReport } from '../src/application/redacted-report.js';
import { routeTrend } from '../src/domain/route-trend.js';
import { trendHtml } from '../src/infrastructure/node/trend-report.js';
import { parseByteSize } from '../src/infrastructure/node/byte-size.js';
import { initializeBudgets } from '../src/domain/budget-initialization.js';
import { decodeBudgets } from '../src/infrastructure/formats/budget.js';
import { resolve } from 'node:path';
import { loadProjectConfig } from '../src/infrastructure/node/config.js';
import { COMMAND_OPTIONS } from '../src/infrastructure/node/cli-options.js';
import { discoverApps } from '../src/infrastructure/node/workspace.js';
import { setupCi } from '../src/infrastructure/node/ci-setup.js';
import { diagnose } from '../src/infrastructure/node/doctor.js';
import { missingClientSizes } from '../src/infrastructure/node/build-diagnostics.js';
import { readFile, writeFile } from 'node:fs/promises';
import {
  captureNetwork,
  localTraceUrl,
  resolveChromium,
} from '../src/infrastructure/node/trace.js';
import { runVerifiedBuild, verifiedCapture } from '../src/infrastructure/node/build-receipt.js';
import { createSnapshotSource } from '../src/infrastructure/node/next.js';
import { fetchBaseline, resolveBaselineRun } from '../src/infrastructure/node/baseline-artifact.js';
import { exportCapture, importCapture } from '../src/infrastructure/node/portable-capture.js';
import { loadAttachedTraces, saveAttachedTrace } from '../src/infrastructure/node/trace-store.js';
import { runManagedTrace } from '../src/infrastructure/node/managed-trace.js';
import { scenarioFingerprint } from '../src/infrastructure/node/trace-scenario.js';
import { matchesTraceRoute } from '../src/domain/trace.js';
import { networkAssets } from '../src/infrastructure/formats/har.js';
import { fileHistory } from '../src/infrastructure/node/history.js';
import { nativeCapture } from '../src/infrastructure/node/capture.js';
import { compareBranches } from '../src/infrastructure/node/branch-comparison.js';
import { pruneHistory } from '../src/application/history-retention.js';
import { historyTrend } from '../src/application/history-trend.js';
import { captureBuild, loadHistory, pinReference } from '../src/application/history.js';
import { loadBuilds } from '../src/application/snapshots.js';
import { startServer } from '../src/infrastructure/node/server.js';
import { openBrowser } from '../src/infrastructure/node/browser.js';
import { parse } from '../src/infrastructure/formats/parse.js';
import { errorMessage, parseJson, record } from '../src/infrastructure/formats/json.js';

const version = record(
  parseJson(await readFile(new URL('../../package.json', import.meta.url), 'utf8')),
).version;
const help = `Next.js Bundle Explorer ${version}

Usage:
  next-bundle-explorer [analyze|serve|list|history|apps|doctor] [options]
  next-bundle-explorer reference [set [id]|clear] [options]
  next-bundle-explorer compare --ref <git-ref> [options]
  next-bundle-explorer history [prune|label <id> <label>|unlabel <id>]
  next-bundle-explorer capture export <id> --output <file>
  next-bundle-explorer capture import <file>
  next-bundle-explorer capture fetch --repo <owner/repo> [--run <id>] --commit <sha> --workflow <file>
  next-bundle-explorer lab --url <local-url> [--runs <n>] [--output <file>]
  next-bundle-explorer trace run --capture <id> --scenario <name>
  next-bundle-explorer trace --url <local-url> [--output <file>] [--capture <id> --route <path>]
  next-bundle-explorer build run [--profile <label>] [--dist-dir <dir>]
  next-bundle-explorer ci init --app <path> --budget <file> --revision <sha> [--dry-run]
  next-bundle-explorer budget init [--capture <id>] [--max-increase <bytes>] [--output <file>]
  next-bundle-explorer budget recommend [--limit <n>] [--headroom <percent>] [--output <file>]
  next-bundle-explorer report --budget <file> [--capture <id>] [--baseline <id>]
  next-bundle-explorer trend --route <path> [--output <file>]
  next-bundle-explorer summary [--capture <id>] [--baseline <id>] [--output <file>]

  analyze              Capture current source with Next.js, retain it and open the explorer
  compare              Build a detached Git reference and compare it with the working tree
  serve                Open saved captures (or native snapshots if no captures exist)
  list                 List native Next.js snapshots
  history              List durable local captures (newest first)
  apps                 Discover Next.js applications under --project
  doctor               Check local prerequisites and suggest recovery steps
  summary              Generate a redacted Markdown report

Options:
  --project <dir>       Next.js application directory (default: cwd)
  --config <file>       Project JSON configuration (default: next-bundle-explorer.config.json)
  --dist-dir <dir>      Analyzer output directory relative to app (default: .next)
  --snapshot <name>     Select a snapshot; repeat for comparison, oldest first
  --capture <id>        Select a durable capture; repeat, oldest first
  --require-matching-build Skip file-based sizes unless using --build
  --from-build          Verify and reuse a build run receipt
  --profile <label>     Record a non-secret build profile
  --ref <git-ref>       Local reference to compare (compare only)
  --allow-scripts       Allow dependency install scripts in the reference worktree
  --build               Run next build --analyze to link sizes to the same production build
  --capture-only        Capture without opening or serving the dashboard (analyze only)
  --label <text>        Label and retain a new capture (analyze only)
  --route <path>        Export only this route, e.g. / or /insurance
  --default-route <path> Open this route first in the dashboard
  --include-unconfirmed  Include packages with only a Next.js dependency (apps only)
  --diagnostics <file>  Merge route-bundle-stats.json with one selected snapshot
  --increase-percent <n> Derive growth limits from --baseline
  --max-increase <size> Add a per-route growth cap to generated budgets
  --budget <file>       Budget configuration for report
  --baseline <id>       Saved baseline capture for increase limits
  --strict-provenance   Require identical recorded configuration and dependencies
  --allow-incompatible-baseline  Override provenance checks for regression budgets
  --keep <number>       Keep newest captures when pruning (default: 10)
  --apply               Apply the history prune plan (default: dry run)
  --json                Write JSON for report, history, list or apps
  --url <url>           Loopback page to trace with Playwright Chromium
  --output <file>       New trace file, relative to the project
  --metric <metric>     Summary measurement (default: raw)
  --scope <scope>       Summary scope: initial or all (default: initial)
  --format <format>     Summary format: markdown or pr (default: markdown)
  --include-routes      Disclose sanitized route paths in a summary
  --wait <ms>           Observe after DOMContentLoaded (default: 2000, max: 30000)
  --click <selector>    Click a Playwright selector after the initial window
  --after-wait <ms>     Observe after the click (default: 2000, max: 30000)
  --scenario <name>     Run a configured trace scenario with --url and --capture
  --source-root <dir>   Source root for editor links (default: project)
  --port <number>       Loopback HTTP port (default: 0, choose a free port)
  --no-open             Print the URL without opening a browser
  --help, -h            Show this help
  --version, -v         Print package version

Run Next.js first: pnpm exec next analyze --output --snapshot before
With no selection, use saved captures, including the pinned reference and previous capture.
`;

async function main() {
  const { values, positionals, tokens } = parseArgs({
    tokens: true,
    options: {
      project: { type: 'string', default: '.' },
      config: { type: 'string' },
      'dist-dir': { type: 'string', default: '.next' },
      snapshot: { type: 'string', multiple: true, default: [] },
      capture: { type: 'string', multiple: true, default: [] },
      'capture-only': { type: 'boolean' },
      build: { type: 'boolean' },
      'from-build': { type: 'boolean' },
      profile: { type: 'string' },
      ref: { type: 'string' },
      'allow-scripts': { type: 'boolean' },
      app: { type: 'string' },
      revision: { type: 'string' },
      'dry-run': { type: 'boolean' },
      'require-matching-build': { type: 'boolean' },
      label: { type: 'string' },
      'compare-reference': { type: 'boolean' },
      route: { type: 'string' },
      'default-route': { type: 'string' },
      'include-unconfirmed': { type: 'boolean' },
      diagnostics: { type: 'string' },
      budget: { type: 'string' },
      'max-increase': { type: 'string' },
      'increase-percent': { type: 'string' },
      headroom: { type: 'string', default: '10' },
      metric: { type: 'string', default: 'raw' },
      format: { type: 'string', default: 'markdown' },
      scope: { type: 'string', default: 'initial' },
      'include-routes': { type: 'boolean' },
      baseline: { type: 'string' },
      'no-reference': { type: 'boolean' },
      'allow-incompatible-baseline': { type: 'boolean' },
      'strict-provenance': { type: 'boolean' },
      json: { type: 'boolean' },
      tracing: { type: 'boolean' },
      analyzer: { type: 'boolean' },
      keep: { type: 'string', default: '10' },
      limit: { type: 'string', default: '10' },
      apply: { type: 'boolean' },
      url: { type: 'string' },
      output: { type: 'string' },
      repo: { type: 'string' },
      run: { type: 'string' },
      'baseline-wait': { type: 'string', default: '0' },
      commit: { type: 'string' },
      workflow: { type: 'string' },
      branch: { type: 'string', default: 'main' },
      artifact: { type: 'string', default: 'bundle-baseline' },
      wait: { type: 'string', default: '2000' },
      runs: { type: 'string', default: '3' },
      click: { type: 'string' },
      scenario: { type: 'string' },
      'after-wait': { type: 'string' },
      'source-root': { type: 'string' },
      port: { type: 'string', default: '0' },
      'no-open': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
    allowPositionals: true,
  });
  const command = positionals[0] ?? 'serve';
  if (
    !isCommand(command) ||
    (!['reference', 'capture', 'history', 'budget', 'ci', 'build', 'trace'].includes(command) &&
      positionals.length > 1)
  )
    throw new Error('Unknown command or extra argument. Use --help.');
  const supplied = tokens.flatMap((token) => (token.kind === 'option' ? [token.name] : []));
  validateCommandOptions(command, supplied);
  if (values.help) return console.log(positionals.length ? commandHelp(command) : help);
  if (values.version) return console.log(version);
  const project = resolve(values.project);
  const config = await loadProjectConfig(project, values.config);
  const supported: readonly string[] = COMMAND_OPTIONS[command];
  const provided = new Set(supplied);
  if (config.metric && supported.includes('metric') && !provided.has('metric'))
    values.metric = config.metric;
  if (config.scope && supported.includes('scope') && !provided.has('scope'))
    values.scope = config.scope;
  if (config.keep && supported.includes('keep') && !provided.has('keep'))
    values.keep = String(config.keep);
  if (config.defaultRoute && supported.includes('default-route') && !provided.has('default-route'))
    values['default-route'] = config.defaultRoute;
  if (config.budget && supported.includes('budget') && !provided.has('budget'))
    values.budget = config.budget;

  if (command === 'build') {
    if (positionals.length !== 2 || positionals[1] !== 'run')
      throw new Error('Expected build run.');
    const receipt = await runVerifiedBuild(project, values['dist-dir'], values.profile);
    console.log('Verified build receipt: ' + receipt.snapshot);
    return;
  }
  if (command === 'ci') {
    if (
      positionals.length !== 2 ||
      positionals[1] !== 'init' ||
      !values.app ||
      !values.budget ||
      !values.revision
    )
      throw new Error(
        'Expected ci init --app <path> --budget <file> --revision <sha> [--dry-run].',
      );
    const files = await setupCi(
      project,
      { app: values.app, budget: values.budget, revision: values.revision },
      values['dry-run'] ?? false,
    );
    for (const file of files)
      console.log(
        (values['dry-run'] ? '--- ' : 'Created .github/workflows/') +
          file.name +
          (values['dry-run'] ? '\n' + file.content : ''),
      );
    return;
  }
  if (command === 'lab') {
    if (!values.url || !/^\d+$/.test(values.runs) || !/^\d+$/.test(values.wait))
      throw new Error('Lab requires a loopback --url and numeric --runs and --wait.');
    const result = await runLab(
      localTraceUrl(values.url),
      Number(values.runs),
      Number(values.wait),
      await resolveChromium(project),
    );
    const output = JSON.stringify(result, null, 2) + '\n';
    if (values.output)
      await writeFile(resolve(project, values.output), output, { flag: 'wx', mode: 0o600 });
    else process.stdout.write(output);
    return;
  }
  if (command === 'doctor') {
    const checks = await diagnose(
      project,
      values['dist-dir'],
      values.tracing ?? false,
      values.analyzer ?? false,
    );
    if (values.json) console.log(JSON.stringify({ checks }, null, 2));
    else
      for (const check of checks)
        console.log(
          '[' +
            check.status +
            '] ' +
            check.stage +
            ' · ' +
            check.detail +
            (check.recovery ? '\n  Recovery: ' + check.recovery : ''),
        );
    if (checks.some((check) => check.status === 'error')) process.exitCode = 1;
    return;
  }
  if (command === 'apps') {
    const apps = await discoverApps(project, 6, values['include-unconfirmed'] ?? false);
    if (values.json) console.log(JSON.stringify(apps, null, 2));
    else
      for (const app of apps)
        console.log(
          [
            app.path,
            app.name,
            'declared=' + (app.nextRange ?? 'unknown'),
            'installed=' + (app.installedNextVersion ?? 'unavailable'),
            app.kind,
          ].join('\t'),
        );
    return;
  }
  if (command === 'trace') {
    if (positionals[1] !== undefined) {
      if (positionals.length !== 2 || positionals[1] !== 'run')
        throw new Error('Expected trace run or trace with options.');
      if (!values.scenario || values.capture.length !== 1 || !config.scenarios?.[values.scenario])
        throw new Error('Trace run requires one --capture and a configured --scenario.');
      if (
        ['url', 'route', 'click', 'wait', 'after-wait', 'output'].some((key) =>
          (provided as ReadonlySet<string>).has(key),
        )
      )
        throw new Error(
          'Trace run uses the configured scenario and attaches evidence automatically.',
        );
      const captureId = values.capture[0];
      const selectedScenario = config.scenarios?.[values.scenario];
      if (!captureId || !selectedScenario) throw new Error('Missing capture or scenario.');
      const controller = new AbortController();
      const abort = () => controller.abort(new Error('Trace interrupted.'));
      process.on('SIGINT', abort);
      process.on('SIGTERM', abort);
      try {
        await runManagedTrace(
          project,
          values['dist-dir'],
          captureId,
          values.scenario,
          selectedScenario,
          controller.signal,
        );
      } finally {
        process.off('SIGINT', abort);
        process.off('SIGTERM', abort);
      }
      console.log('Attached local trace: ' + values.capture[0] + ' · ' + selectedScenario.route);
      return;
    }
    const scenario = values.scenario ? config.scenarios?.[values.scenario] : undefined;
    if (values.scenario) {
      if (!scenario) throw new Error('Unknown trace scenario. Check the project configuration.');
      if (
        ['route', 'click', 'wait', 'after-wait'].some((key) =>
          (provided as ReadonlySet<string>).has(key),
        )
      )
        throw new Error('--scenario cannot be combined with route or interaction options.');
      if (!values.url || values.capture.length !== 1)
        throw new Error('--scenario requires --url with a loopback origin and one --capture.');
      const origin = localTraceUrl(values.url);
      if (origin.pathname !== '/' || origin.search || origin.hash)
        throw new Error('--scenario requires a loopback origin without a path or query.');
      values.url = new URL(scenario.path, origin).href;
      values.route = scenario.route;
      values.wait = String(scenario.wait ?? 2000);
      if (scenario.click) {
        values.click = scenario.click;
        values['after-wait'] = String(scenario.afterWait ?? 2000);
      }
    }

    if (!values.url || !/^\d+$/.test(values.wait) || (!values.output && !values.capture.length))
      throw new Error(
        'Trace requires --url, a numeric --wait, and --output or --capture with --route.',
      );
    const url = localTraceUrl(values.url);
    if (values.capture.length > 1 || Boolean(values.capture.length) !== Boolean(values.route))
      throw new Error('Attach a trace with exactly one --capture and one --route.');
    const captureId = values.capture[0];
    if (captureId && values.route) {
      const capture = await fileHistory(project).load(captureId);
      if (!capture.build.routes.some((route) => route.path === values.route))
        throw new Error('The selected route was not found in the capture.');
      if (!matchesTraceRoute(values.route, url.pathname))
        throw new Error('The trace URL does not match the selected route.');
    }
    if (
      values['after-wait'] !== undefined &&
      (!values.click || !/^\d+$/.test(values['after-wait']))
    )
      throw new Error('--after-wait requires --click and a nonnegative integer.');
    const chromium = await resolveChromium(project);
    const trace = await captureNetwork(
      url,
      Number(values.wait),
      chromium,
      undefined,
      values.click !== undefined
        ? { click: values.click, waitMs: Number(values['after-wait'] ?? 2000) }
        : undefined,
    );
    if (scenario && values.scenario)
      trace.provenance = {
        ...trace.provenance,
        scenario: { name: values.scenario, fingerprint: scenarioFingerprint(scenario) },
      };
    const assets = networkAssets(JSON.stringify(trace));
    if (captureId && values.route) {
      trace.provenance = { ...trace.provenance, captureId, route: values.route };
      await saveAttachedTrace(project, {
        ...trace.provenance,
        schemaVersion: 1,
        captureId,
        assets: [...assets.initial],
        prefetchAssets: [...assets.prefetch],
        ...(trace.provenance.interaction ? { interactionAssets: [...assets.interaction] } : {}),
      });
      console.log('Attached local trace: ' + captureId + ' · ' + values.route);
    }
    if (values.output) {
      await writeFile(resolve(project, values.output), JSON.stringify(trace, null, 2) + '\n', {
        flag: 'wx',
        mode: 0o600,
      });
      console.log('Saved local script trace: ' + values.output);
    }
    if (trace.provenance.blockedExternalRequests)
      console.warn('External requests were blocked. This trace may be unrepresentative.');
    return;
  }
  const history = fileHistory(project);
  if (command === 'trend') {
    if (!values.route?.startsWith('/') || !isMetric(values.metric) || !isScope(values.scope))
      throw new Error('Trend requires --route and valid --metric and --scope.');
    const limit = Number(values.limit);
    if (!/^\d+$/.test(values.limit) || limit < 1 || limit > 100)
      throw new Error('--limit must be an integer from 1 to 100.');
    const entries = (await history.list()).slice(0, limit).toReversed();
    if (!entries.length) throw new Error('No saved captures. Run analyze --capture-only first.');
    const builds = [];
    for (const entry of entries) {
      try {
        builds.push((await history.load(entry.id)).build);
      } catch (error) {
        console.error('Skipping damaged capture ' + entry.id + ': ' + errorMessage(error));
      }
    }
    if (!builds.length) throw new Error('No readable captures remain.');
    const trend = routeTrend(builds, values.route, values.metric, values.scope);
    if (values.output)
      await writeFile(resolve(project, values.output), trendHtml(trend), {
        flag: 'wx',
        mode: 0o600,
      });
    if (values.json) console.log(JSON.stringify(trend, null, 2));
    else
      for (const point of trend.points)
        console.log(
          [
            point.createdAt,
            point.commit?.slice(0, 12) ?? 'unknown',
            point.bytes === null ? point.excluded : point.bytes + ' bytes',
          ].join('\t'),
        );
    return;
  }
  if (command === 'budget') {
    if (positionals.length === 2 && positionals[1] === 'recommend') {
      const limit = Number(values.limit);
      if (
        !Number.isSafeInteger(limit) ||
        limit < 3 ||
        limit > 100 ||
        !/^\d+$/.test(values.headroom) ||
        !isMetric(values.metric) ||
        !isScope(values.scope)
      )
        throw new Error(
          'Budget recommend requires a limit from 3 to 100 and valid headroom, metric and scope.',
        );
      const entries = (await history.list()).slice(0, limit).toReversed();
      const builds = await Promise.all(
        entries.map(async (entry) => (await history.load(entry.id)).build),
      );
      const draft = recommendBudgets(builds, values.metric, values.scope, Number(values.headroom));
      const output = JSON.stringify(draft, null, 2) + '\n';
      if (values.output)
        await writeFile(resolve(project, values.output), output, { flag: 'wx', mode: 0o600 });
      else process.stdout.write(output);
      return;
    }
    if (positionals.length !== 2 || positionals[1] !== 'init')
      throw new Error('Expected budget init or budget recommend. Use budget --help.');
    if (values.capture.length > 1 || !isMetric(values.metric) || !isScope(values.scope))
      throw new Error('Budget init requires at most one capture and valid metric and scope.');
    if (!/^\d+$/.test(values.headroom))
      throw new Error('--headroom must be a nonnegative integer.');
    if (
      values['increase-percent'] !== undefined &&
      (!values.baseline || !/^\d+$/.test(values['increase-percent']))
    )
      throw new Error('--increase-percent requires --baseline and a nonnegative integer.');
    const id = values.capture[0] ?? (await history.list())[0]?.id;
    if (!id) throw new Error('No saved captures. Run analyze --capture-only first.');
    const draft = initializeBudgets(
      (await history.load(id)).build,
      values.metric,
      values.scope,
      Number(values.headroom),
      values['max-increase'] === undefined ? undefined : parseByteSize(values['max-increase']),
      values.baseline ? (await history.load(values.baseline)).build : undefined,
      values['increase-percent'] === undefined ? undefined : Number(values['increase-percent']),
      config.routePairs,
    );
    for (const skipped of draft.skipped)
      console.error('Skipped ' + skipped.route + ': ' + skipped.reason);
    if (!draft.configuration.rules.length)
      throw new Error('No complete page measurements. Try another metric or scope.');
    const output = values.output ?? 'bundle-budgets.json';
    await writeFile(resolve(project, output), JSON.stringify(draft.configuration, null, 2) + '\n', {
      flag: 'wx',
      mode: 0o600,
    });
    console.log('Created ' + output + ' with ' + draft.configuration.rules.length + ' rules.');
    return;
  }
  if (command === 'summary') {
    if (values.capture.length > 1 || !isMetric(values.metric) || !isScope(values.scope))
      throw new Error('Summary requires at most one --capture and valid --metric and --scope.');
    const targetId = values.capture[0] ?? (await history.list())[0]?.id;
    if (!targetId) throw new Error('No saved captures. Run analyze --capture-only first.');
    if (values.baseline && values['no-reference'])
      throw new Error('--baseline and --no-reference cannot be combined.');
    const baselineId = values['no-reference']
      ? null
      : (values.baseline ?? (await history.reference()));
    const target = (await history.load(targetId)).build;
    const baseline = baselineId ? (await history.load(baselineId)).build : null;
    const budgets = values.budget
      ? evaluateBudgets(
          decodeBudgets(parseJson(await readFile(resolve(project, values.budget), 'utf8'))),
          target,
          baseline,
          false,
          false,
          config.routePairs,
        )
      : undefined;
    if (!['markdown', 'pr', 'html'].includes(values.format))
      throw new Error('--format must be markdown, pr or html.');
    const summary = redactedReport(target, baseline, {
      metric: values.metric,
      scope: values.scope,
      includeRoutes: values['include-routes'] ?? false,
      ...(config.routePairs ? { routePairs: config.routePairs } : {}),
      ...(budgets ? { budgets } : {}),
    });
    const markdown =
      values.format === 'html'
        ? htmlReport(target, baseline, {
            metric: values.metric,
            scope: values.scope,
            includeRoutes: values['include-routes'] ?? false,
            ...(config.routePairs ? { routePairs: config.routePairs } : {}),
            ...(budgets ? { budgets } : {}),
          })
        : values.format === 'pr'
          ? pullRequestReport(summary, budgets)
          : summary;
    if (values.output)
      await writeFile(resolve(project, values.output), markdown, { flag: 'wx', mode: 0o600 });
    else console.log(markdown);
    return;
  }
  if (command === 'report') {
    try {
      if (!values.budget || values.capture.length > 1)
        throw new Error('Report requires --budget and at most one --capture.');
      const rules = decodeBudgets(
        parseJson(await readFile(resolve(project, values.budget), 'utf8')),
      );
      const targetId = values.capture[0] ?? (await history.list())[0]?.id;
      if (!targetId) throw new Error('No saved captures. Run analyze --capture-only first.');
      if (values.baseline && values['no-reference'])
        throw new Error('--baseline and --no-reference cannot be combined.');
      const baselineId = values['no-reference']
        ? null
        : (values.baseline ?? (await history.reference()));
      const target = (await history.load(targetId)).build;
      const baseline = baselineId ? (await history.load(baselineId)).build : null;
      const report = evaluateBudgets(
        rules,
        target,
        baseline,
        values['allow-incompatible-baseline'] ?? false,
        values['strict-provenance'] ?? false,
        config.routePairs,
      );
      if (values.json) console.log(JSON.stringify(report, null, 2));
      else {
        for (const result of report.results) {
          const basis = result.targetMeasurement?.label ?? 'unavailable';
          for (const check of result.checks)
            console.log(
              check.status.toUpperCase() +
                ' ' +
                result.rule.route +
                ' ' +
                result.rule.metric +
                ' ' +
                result.rule.scope +
                ' ' +
                check.kind +
                ' actual=' +
                (check.actual ?? 'unknown') +
                'B limit=' +
                check.limit +
                'B basis=' +
                basis +
                ' · ' +
                check.reason,
            );
        }
        console.log(report.passed ? 'All budgets passed.' : 'One or more budgets did not pass.');
      }
      process.exitCode = budgetExitCode(report);
    } catch (error) {
      console.error('Bundle Explorer report: ' + errorMessage(error));
      process.exitCode = 2;
    }
    return;
  }
  if (command === 'capture') {
    const [, action, argument] = positionals;
    if (action === 'fetch' && positionals.length === 2) {
      if (!values.repo || !values.commit || !values.workflow || values.output)
        throw new Error(
          'Capture fetch requires --repo, --commit and --workflow. Optionally supply --run.',
        );
      if (!/^\d+$/.test(values['baseline-wait']))
        throw new Error('--baseline-wait must be 0 to 300 seconds.');
      const run =
        values.run ??
        (await resolveBaselineRun({
          repository: values.repo,
          commit: values.commit,
          workflow: values.workflow,
          branch: values.branch,
          waitSeconds: Number(values['baseline-wait']),
        }));
      const id = await fetchBaseline(history, {
        repository: values.repo,
        run,
        commit: values.commit,
        workflow: values.workflow,
        branch: values.branch,
        artifact: values.artifact,
      });
      console.log('Imported baseline capture: ' + id);
      return;
    }
    if (action === 'export' && argument && positionals.length === 3 && values.output) {
      await exportCapture(history, argument, resolve(project, values.output));
      console.log('Exported capture: ' + argument);
      return;
    }
    if (action === 'import' && argument && positionals.length === 3 && !values.output) {
      console.log(
        'Imported capture: ' + (await importCapture(history, resolve(project, argument))),
      );
      return;
    }
    throw new Error('Expected capture export, import or fetch.');
  }
  if (command === 'history') {
    const [, action, id, label] = positionals;
    if (action === 'prune' && positionals.length === 2) {
      if (!/^\d+$/.test(values.keep)) throw new Error('--keep must be a positive integer.');
      const plan = await pruneHistory(history, Number(values.keep), values.apply ?? false);
      if (values.json)
        console.log(JSON.stringify({ applied: values.apply ?? false, ...plan }, null, 2));
      else
        console.log(
          (values.apply ? 'Removed: ' : 'Dry run, would remove: ') +
            (plan.remove.join(', ') || 'none'),
        );
      return;
    }
    if (action === 'label' && id && label && positionals.length === 4) {
      await history.setLabel(id, label);
      console.log('Label saved: ' + id);
      return;
    }
    if (action === 'unlabel' && id && positionals.length === 3) {
      await history.setLabel(id, null);
      console.log('Label removed: ' + id);
      return;
    }
    if (action) throw new Error('Expected history prune, label <id> <label> or unlabel <id>.');
    const issues = await history.issues();
    const reference = await history.reference();
    const entries = await history.list();
    if (values.json)
      return console.log(
        JSON.stringify(
          { reference, captures: entries, ...(issues.length ? { issues } : {}) },
          null,
          2,
        ),
      );
    for (const issue of issues) console.error('Damaged capture ' + issue.id + ': ' + issue.reason);
    if (!entries.length)
      console.error('No saved captures. Run next-bundle-explorer analyze --capture-only first.');
    for (const [index, item] of entries.entries()) {
      console.log(
        [
          item.id,
          item.createdAt,
          item.app,
          item.label ?? '',
          item.branch ?? 'local',
          item.commit?.slice(0, 8) ?? '',
          item.dirty === true ? 'working tree' : item.dirty === false ? 'clean' : 'unknown',
          index === 0 ? 'current' : '',
          reference === item.id ? 'reference' : '',
        ]
          .filter(Boolean)
          .join('\t'),
      );
    }
    return;
  }
  if (command === 'reference') {
    const action = positionals[1];
    if (!action) {
      console.log((await history.reference()) ?? 'No pinned reference');
      return;
    }
    if (action === 'set' && positionals.length <= 3) {
      console.log('Reference: ' + (await pinReference(history, positionals[2])));
      return;
    }
    if (action === 'clear' && positionals.length === 2) {
      await history.setReference(null);
      console.log('Reference cleared.');
      return;
    }
    throw new Error('Expected reference set [id] or reference clear.');
  }
  if (
    values['compare-reference'] &&
    (values['capture-only'] || values.snapshot.length || values.capture.length)
  )
    throw new Error(
      '--compare-reference requires managed history and cannot be combined with explicit selections or --capture-only.',
    );
  if (values.snapshot.length && values.capture.length)
    throw new Error('Select either native snapshots or saved captures, not both.');
  if (values['capture-only'] && command !== 'analyze' && command !== 'compare')
    throw new Error('--capture-only requires analyze or compare.');
  if (
    command === 'analyze' &&
    (values.snapshot.length || values.capture.length || values.diagnostics || values.route)
  )
    throw new Error(
      'Analyze captures the complete application. Use serve to select routes or existing snapshots.',
    );
  if (command === 'list') {
    const source = createSnapshotSource(project, values['dist-dir']);
    const entries = await source.list();
    if (values.json) return console.log(JSON.stringify(entries, null, 2));
    for (const item of entries)
      console.log(
        [
          item.name,
          item.nextVersion,
          item.createdAt,
          item.routeCount == null ? '' : item.routeCount + ' routes',
        ]
          .filter(Boolean)
          .join('\t'),
      );
    return;
  }
  const port = Number(values.port);
  if (!/^\d+$/.test(values.port) || !Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error('Port must be an integer from 0 to 65535.');
  if (values.route && !values.route.startsWith('/')) throw new Error('Route must start with /.');
  if (values['default-route'] && !values['default-route'].startsWith('/'))
    throw new Error('Default route must start with /.');
  let comparison: Awaited<ReturnType<typeof compareBranches>> | undefined;
  if (command === 'compare') {
    if (!values.ref) throw new Error('Compare requires --ref <git-ref>.');
    const controller = new AbortController();
    const abort = () => controller.abort(new Error('Branch comparison interrupted.'));
    process.on('SIGINT', abort);
    process.on('SIGTERM', abort);
    try {
      comparison = await compareBranches({
        project,
        ref: values.ref,
        dist: values['dist-dir'],
        ...(values.profile ? { profile: values.profile } : {}),
        allowScripts: values['allow-scripts'] ?? false,
        signal: controller.signal,
      });
    } finally {
      process.off('SIGINT', abort);
      process.off('SIGTERM', abort);
    }
    console.log('Reference capture: ' + comparison.reference.metadata.id);
    console.log('Current capture: ' + comparison.current.metadata.id);
    if (values['capture-only']) return;
  }
  if (command === 'analyze') {
    if (values['from-build'] && values.profile !== undefined)
      throw new Error('--from-build uses the profile recorded in the build receipt.');
    if (values['from-build'] && values.build)
      throw new Error('--from-build and --build cannot be combined.');
    console.log('Capturing current application with Next.js analyze…');
    const result = await captureBuild(
      values['from-build']
        ? verifiedCapture(project, values['dist-dir'])
        : nativeCapture(
            project,
            values['dist-dir'],
            values.build ?? false,
            values['require-matching-build'] ?? false,
            values.profile,
          ),
      history,
      values.label,
    );
    if (result.metadata.buildOutput === 'unverified')
      console.error(
        'Warning: local production output is not linked to this analysis. File-derived sizes may be stale. Use analyze --build --capture-only to build and analyze together.',
      );
    const missingSizes = missingClientSizes(result.build);
    if (missingSizes)
      console.error(
        'Warning: ' +
          missingSizes +
          ' distinct client chunks lack raw or gzip sizes. ' +
          'Run pnpm exec next build in the selected app, then analyze the same source. ' +
          'Check --dist-dir if using a custom output directory.',
      );
    console.log('Saved capture: ' + result.metadata.id);
    if (values['capture-only']) return;
  }
  const saved = comparison
    ? [comparison.reference.build, comparison.current.build]
    : values.snapshot.length
      ? []
      : await loadHistory(history, values.capture);
  if (saved.length && values.diagnostics)
    throw new Error(
      '--diagnostics applies only to native snapshots. Select --snapshot explicitly.',
    );
  const diagnosticsFile = values.diagnostics;
  const source = saved.length ? undefined : createSnapshotSource(project, values['dist-dir']);
  const builds = source
    ? await loadBuilds(
        source,
        {
          names: values.snapshot,
          route: values.route,
          diagnostics: diagnosticsFile
            ? async () => parse(await readFile(resolve(project, diagnosticsFile), 'utf8'))
            : undefined,
        },
        (snapshot) =>
          console.log('Reading Next.js ' + source.version + ' snapshot: ' + snapshot.name),
      )
    : saved.map((build) =>
        values.route
          ? { ...build, routes: build.routes.filter((route) => route.path === values.route) }
          : build,
      );
  if (builds.some((build) => !build.routes.length))
    throw new Error('Selected route is not present in every selected build.');
  if (
    values['default-route'] &&
    !builds.some((build) => build.routes.some((route) => route.path === values['default-route']))
  )
    throw new Error('Default route was not found in the selected builds.');
  const reference =
    comparison?.reference.metadata.id ??
    (!values.capture.length && saved.length ? await history.reference() : null);
  if (
    values['compare-reference'] &&
    (!reference || builds.length < 2 || builds[0]?.capture?.id !== reference)
  )
    throw new Error(
      'No distinct pinned reference and current capture. Run reference set, then analyze again.',
    );
  const { server, url } = await startServer(builds, port, {
    compareReference: Boolean(comparison) || (values['compare-reference'] ?? false),
    routePairs: config.routePairs ?? [],
    loadTrend: (route, metric, scope) => historyTrend(history, route, metric, scope),
    reference,
    defaultRoute: values['default-route'] ?? null,
    sourceRoot: resolve(project, values['source-root'] ?? '.'),
    attachedTraces: await loadAttachedTraces(
      project,
      builds.flatMap((build) => (build.capture ? [build.capture.id] : [])),
    ),
  });
  console.log('Bundle Explorer: ' + url + '\nPress Ctrl+C to stop.');
  if (!values['no-open']) openBrowser(url);
  const stop = () => {
    server.close();
    server.closeAllConnections();
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

main().catch((error: unknown) => {
  console.error('Bundle Explorer: ' + cliErrorMessage(error, process.argv.slice(2)));
  process.exitCode = 1;
});
