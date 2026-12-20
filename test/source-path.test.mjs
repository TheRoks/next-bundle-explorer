import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceLocation } from '../dist/src/domain/source-path.js';

test('maps project paths to encoded editor links inside the source root', () => {
  assert.deepEqual(sourceLocation('/work/app', '[project]/src/My File.tsx'), {
    path: '/work/app/src/My File.tsx',
    editorUrl: 'vscode://file/work/app/src/My%20File.tsx',
  });
  assert.equal(
    sourceLocation('C:\\work\\app', 'src/page.tsx').editorUrl,
    'vscode://file/C:/work/app/src/page.tsx',
  );
  for (const path of [
    '../secret',
    '[project]/../secret',
    '/etc/passwd',
    'C:\\secret',
    '[runtime]/x',
    'src//x',
    'src/a?b',
  ])
    assert.equal(sourceLocation('/work/app', path), null);
  assert.equal(sourceLocation(null, 'src/a.ts'), null);
});
