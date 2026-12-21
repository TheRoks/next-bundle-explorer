import test from 'node:test';
import assert from 'node:assert/strict';
import { captureBuild } from '../dist/src/application/history.js';
import { captureLabel } from '../dist/src/domain/capture.js';

test('labels are validated before capture and stored with the build', async () => {
  const calls = [];
  const source = {
    async metadata() {
      calls.push('metadata');
      return { id: 'test' };
    },
    async capture(metadata) {
      calls.push(metadata.label);
      return { name: 'test', routes: [] };
    },
  };
  const history = {
    async save(value) {
      calls.push(value.metadata.label);
    },
  };
  await assert.rejects(captureBuild(source, history, '  '), /Label/);
  assert.deepEqual(calls, []);
  const result = await captureBuild(source, history, '  before change  ');
  assert.deepEqual(calls, ['metadata', 'before change', 'before change']);
  assert.equal(result.build.capture.label, 'before change');
  assert.throws(() => captureLabel('one\ntwo'), /Label/);
  assert.throws(() => captureLabel('x'.repeat(121)), /Label/);
});
