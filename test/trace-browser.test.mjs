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
  assert.equal(trace.provenance.blockedExternalRequests, 1);
  assert.doesNotMatch(JSON.stringify(trace), /127\.0\.0\.1|example\.invalid/);
});
