import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import { captureNetwork, localTraceUrl } from '../dist/src/infrastructure/node/trace.js';
import { observedAssets } from '../dist/src/infrastructure/formats/har.js';

test('local trace records script paths without query data', async (t) => {
  const server = createServer((req, res) => {
    if (req.url.startsWith('/static/chunks/app.js')) {
      res.writeHead(200, { 'Content-Type': 'text/javascript' }).end('window.loaded = true');
    } else {
      res
        .writeHead(200, { 'Content-Type': 'text/html' })
        .end(
          '<script src="/static/chunks/app.js?token=secret"></script><script src="https://example.invalid/external.js"></script>',
        );
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const driver = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
    ? {
        launch: (options) =>
          chromium.launch({
            ...options,
            executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
            args: ['--no-sandbox'],
          }),
      }
    : chromium;
  const trace = await captureNetwork(
    localTraceUrl('http://127.0.0.1:' + server.address().port),
    10,
    driver,
  );
  assert.deepEqual(observedAssets(JSON.stringify(trace)), ['static/chunks/app.js']);
  assert.doesNotMatch(JSON.stringify(trace), /secret/);
  assert.equal(trace.provenance.observationMs, 10);
  assert.equal(trace.provenance.requests[0].asset, 'static/chunks/app.js');
  assert.ok(trace.provenance.requests[0].startMs >= 0);
  assert.equal(trace.provenance.requests[0].initiator, 'parser');
  assert.ok(trace.provenance.scriptBodyBytes.initial > 0);
  assert.equal(trace.provenance.scriptBodyBytes.interaction, null);
  assert.equal(trace.provenance.blockedExternalRequests, 1);
  assert.doesNotMatch(JSON.stringify(trace), /127\.0\.0\.1|example\.invalid/);
});

test('local trace separates scripts associated with a prefetched Flight response', async (t) => {
  const server = createServer((req, res) => {
    if (req.url === '/flight') {
      res
        .writeHead(200, { 'Content-Type': 'text/x-component' })
        .end('["static/chunks/prefetch.js"]');
    } else if (req.url.startsWith('/static/chunks/')) {
      res.writeHead(200, { 'Content-Type': 'text/javascript' }).end('window.loaded = true');
    } else {
      res
        .writeHead(200, { 'Content-Type': 'text/html' })
        .end(
          '<script src="/static/chunks/app.js"></script><script>fetch("/flight",{headers:{"next-router-prefetch":"1"}}).then(r=>r.text()).then(()=>{const s=document.createElement("script");s.src="/static/chunks/prefetch.js";document.head.append(s)})</script>',
        );
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const driver = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
    ? {
        launch: (options) =>
          chromium.launch({
            ...options,
            executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
            args: ['--no-sandbox'],
          }),
      }
    : chromium;
  const trace = await captureNetwork(
    new URL('http://127.0.0.1:' + server.address().port),
    500,
    driver,
  );
  const { networkAssets } = await import('../dist/src/infrastructure/formats/har.js');
  assert.deepEqual(networkAssets(JSON.stringify(trace)), {
    initial: ['static/chunks/app.js'],
    prefetch: ['static/chunks/prefetch.js'],
    interaction: [],
  });
});

test('click trace separates initial, prefetch and interaction requests without storing the selector', async (t) => {
  const server = createServer((req, res) => {
    if (req.url.startsWith('/static/chunks/')) {
      res.writeHead(200, { 'Content-Type': 'text/javascript' }).end('window.chunkLoaded = true');
    } else {
      res
        .writeHead(200, { 'Content-Type': 'text/html' })
        .end(
          '<script src="/static/chunks/app.js"></script><button id="private-selector" onclick="const s=document.createElement(\'script\');s.src=\'/static/chunks/lazy.js?secret=1\';document.head.append(s)">Open</button>',
        );
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const driver = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
    ? {
        launch: (options) =>
          chromium.launch({
            ...options,
            executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
            args: ['--no-sandbox'],
          }),
      }
    : chromium;
  const trace = await captureNetwork(
    new URL('http://127.0.0.1:' + server.address().port),
    10,
    driver,
    undefined,
    { click: '#private-selector', waitMs: 200 },
  );
  const { networkAssets } = await import('../dist/src/infrastructure/formats/har.js');
  assert.deepEqual(networkAssets(JSON.stringify(trace)), {
    initial: ['static/chunks/app.js'],
    prefetch: [],
    interaction: ['static/chunks/lazy.js'],
  });
  assert.deepEqual(trace.provenance.interaction, { action: 'click', observationMs: 200 });
  assert.ok(trace.provenance.scriptBodyBytes.interaction > 0);
  assert.doesNotMatch(JSON.stringify(trace), /private-selector|secret/);
});

test('browser lab collects bounded local samples', async (t) => {
  const { runLab } = await import('../dist/src/infrastructure/node/lab.js');
  const server = createServer((_req, res) =>
    res.writeHead(200, { 'Content-Type': 'text/html' }).end('<h1>Local lab</h1>'),
  );
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const driver = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
    ? {
        launch: (options) =>
          chromium.launch({
            ...options,
            executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
            args: ['--no-sandbox'],
          }),
      }
    : chromium;
  const result = await runLab(new URL('http://127.0.0.1:' + server.address().port), 2, 100, driver);
  assert.equal(result.samples.length, 2);
  assert.equal(result.blockedExternalRequests, 0);
  assert.equal(result.summary.longTaskBlockingMs.measured, 2);
  assert.doesNotMatch(JSON.stringify(result), /127\.0\.0\.1/);
});
