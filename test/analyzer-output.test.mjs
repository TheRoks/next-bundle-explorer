import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';
import { analyzerOutput } from '../dist/src/infrastructure/node/analyzer-output.js';

test('rewrites only the known Next analyzer hint across chunk boundaries', async () => {
  const input = [
    'Build completed\nTo explore the analyze results ',
    'interactively, run `next analyze` without `--output`.\nWarning: keep this\n',
  ];
  const output = await text(Readable.from(input).pipe(analyzerOutput()));
  assert.equal(
    output,
    'Build completed\nOpen the saved results with next-bundle-explorer serve.\nWarning: keep this\n',
  );
});
