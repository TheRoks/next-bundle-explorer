import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeLab } from '../dist/src/domain/lab-metrics.js';
import { runLab } from '../dist/src/infrastructure/node/lab.js';

test('summaries retain missing values and show median and spread', async () => {
  const samples = [
    { fcpMs: 100, lcpMs: null, longTaskBlockingMs: 0 },
    { fcpMs: 200, lcpMs: 80, longTaskBlockingMs: 10 },
    { fcpMs: 300, lcpMs: null, longTaskBlockingMs: null },
    { fcpMs: 400, lcpMs: null, longTaskBlockingMs: null },
  ];
  assert.deepEqual(summarizeLab(samples).fcpMs, { median: 250, min: 100, max: 400, measured: 4 });
  assert.equal(summarizeLab(samples).lcpMs.measured, 1);
  assert.equal(summarizeLab([]).lcpMs.median, null);
  await assert.rejects(runLab(new URL('https://example.com'), 1, 0, null), /loopback/);
  await assert.rejects(runLab(new URL('http://localhost'), 11, 0, null), /runs/);
});
