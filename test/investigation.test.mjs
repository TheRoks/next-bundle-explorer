import test from 'node:test';
import assert from 'node:assert/strict';
import { investigationLead, investigationBrief } from '../dist/src/domain/investigation.js';

const route = { path: '/products', chunks: [] };
const build = { name: 'test', format: 'test', routes: [route] };
const hit = {
  strength: 3,
  module: { path: 'src/Widget.tsx', component: 'Widget' },
  chunk: { file: 'widget.js' },
};

test('prioritizes observed evidence and generates a reviewable brief', () => {
  const lead = investigationLead(route, [hit], build, null, 'raw', 'all');
  assert.equal(lead.kind, 'eager');
  assert.match(investigationBrief(lead), /src\/Widget.tsx/);
  assert.match(investigationBrief(lead), /cold browser trace/);
});

test('labels candidates and missing evidence conservatively', () => {
  assert.equal(
    investigationLead(route, [{ ...hit, strength: 1 }], build, null, 'raw', 'all').kind,
    'unverified',
  );
  assert.equal(investigationLead(route, [], build, null, 'raw', 'all').kind, 'review');
});
