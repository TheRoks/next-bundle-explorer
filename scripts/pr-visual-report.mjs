import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const images = [
  [
    'dashboard.png',
    'Bundle comparison',
    'Reference and current builds, suspect ranking and chunk details.',
  ],
  ['route-comparison.png', 'Route comparison', 'Route totals and their measurement basis.'],
  [
    'chunk-inspector.png',
    'Chunk inspector',
    'Module membership and import chains for the selected chunk.',
  ],
  [
    'interaction-chunks.png',
    'After interaction',
    'A separate view of chunks requested in the click window.',
  ],
];
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/** Validate the identity before using it in a report or API endpoint. */
export function validateTarget(repository, number, head) {
  if (
    !/^[\w.-]+\/[\w.-]+$/.test(repository) ||
    !/^[1-9]\d*$/.test(number) ||
    !/^[a-f0-9]{40}$/.test(head)
  )
    throw new Error('Invalid repository, PR number or head SHA.');
}

/** Reject stale, closed, retargeted or fork PRs before publishing. */
export function validatePull(pull, repository, number, head, base) {
  validateTarget(repository, number, head);
  if (
    !/^[a-f0-9]{40}$/.test(base) ||
    pull.state !== 'open' ||
    String(pull.number) !== number ||
    pull.base?.repo?.full_name !== repository ||
    pull.head?.repo?.full_name !== repository ||
    pull.base?.ref !== 'main' ||
    pull.head?.sha !== head ||
    pull.base?.sha !== base
  )
    throw new Error('PR is closed, changed, or is not a same-repository PR targeting main.');
}

/** Build self-contained HTML from a fixed set of bounded PNG files. */
export async function renderVisualReport(directory, repository, number, head) {
  validateTarget(repository, number, head);
  const sections = [];
  let total = 0;
  for (const [file, title, description] of images) {
    const data = await readFile(join(directory, file));
    total += data.length;
    if (
      data.length < 24 ||
      !data.subarray(0, 8).equals(pngSignature) ||
      data.toString('ascii', 12, 16) !== 'IHDR' ||
      data.length > 1024 * 1024 ||
      data.readUInt32BE(16) > 4000 ||
      data.readUInt32BE(20) > 10000 ||
      total > 3 * 1024 * 1024
    )
      throw new Error('Invalid or oversized screenshot: ' + file);
    sections.push(
      '<section><h2>' +
        title +
        '</h2><p>' +
        description +
        '</p><img alt="' +
        title +
        '" src="data:image/png;base64,' +
        data.toString('base64') +
        '"></section>',
    );
  }
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Bundle Explorer visual evidence</title><style>body{font:16px/1.5 system-ui,sans-serif;max-width:1100px;margin:24px auto;padding:0 16px;color:#242238;background:#f6f5fa}h1,h2{line-height:1.2}section{background:white;border:1px solid #dcd9e8;border-radius:12px;padding:16px;margin:16px 0}img{width:100%;height:auto;border-radius:6px}code{overflow-wrap:anywhere}</style></head><body>' +
    '<h1>Bundle Explorer visual evidence</h1><p>PR #' +
    number +
    ' · <code>' +
    head +
    '</code></p>' +
    '<p>Synthetic example data. Screenshots show the PR head, not a production application or measured network transfer.</p>' +
    sections.join('') +
    '</body></html>'
  );
}

async function main() {
  const [directory, repository, number, head, base, output, mode] = process.argv.slice(2);
  if (!directory || !output || !['--local', '--publish'].includes(mode))
    throw new Error(
      'Usage: pr-visual-report.mjs <screenshots> <owner/repo> <pr> <head> <base> <output> --local|--publish',
    );
  const body = await renderVisualReport(directory, repository, number, head);
  await writeFile(output, body);
  if (mode === '--local') return;
  const endpoint = 'repos/' + repository + '/pulls/' + number;
  const pull = JSON.parse(execFileSync('gh', ['api', endpoint], { encoding: 'utf8' }));
  validatePull(pull, repository, number, head, base);
  execFileSync(
    'gh',
    [
      'api',
      '--method',
      'PUT',
      endpoint + '/artifacts/bundle-explorer-visual-guide',
      '-H',
      'X-GitHub-Api-Version: 2026-03-10',
      '-f',
      'type=embedded_html',
      '-f',
      'commit_oid=' + head,
      '-F',
      'body=@' + output,
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  );
  console.log('Published visual evidence for PR #' + number + ' at ' + head);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  await main();
