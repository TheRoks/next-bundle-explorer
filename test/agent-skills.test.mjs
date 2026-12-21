import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

test('shipped skills have matching names, discoverable descriptions and safe guidance', async () => {
  const names = await readdir(new URL('../skills/', import.meta.url));
  assert.deepEqual(names.toSorted(), ['next-bundle-analysis', 'next-bundle-explorer']);
  for (const name of names) {
    const content = await readFile(
      new URL('../skills/' + name + '/SKILL.md', import.meta.url),
      'utf8',
    );
    const frontmatter = /^---\nname: ([a-z0-9-]+)\ndescription: ([^\n]+)\nlicense: MIT\n---\n/.exec(
      content,
    );
    assert.ok(frontmatter, 'Missing skill frontmatter for ' + name);
    assert.equal(frontmatter[1], name);
    assert.ok(frontmatter[2].length > 40 && frontmatter[2].length <= 1024);
    assert.match(content, /authorization|permission/);
    assert.match(content, /unavailable|missing/i);
  }
});
