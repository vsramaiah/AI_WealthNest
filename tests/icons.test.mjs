import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { icon, iconPaths, ascendingLedger, materialSymbolNames } from '../js/icons.js';

test('registered WealthNest icons render locally and remain referenced by the app', async () => {
  const app = await readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  for (const name of Object.keys(iconPaths)) {
    assert.ok(app.includes(`'${name}'`) || app.includes(`"${name}"`), `Unused icon ${name}`);
    assert.match(icon(name), /<svg[^>]*aria-hidden="true"/);
  }
  assert.deepEqual(materialSymbolNames, ['category']);
  assert.match(icon('category'), /material-symbols-rounded/);
  assert.equal(icon('unknown'), '');
  assert.match(ascendingLedger, /viewBox="0 0 192 192"/);
  assert.match(ascendingLedger, /#232B38.*#00B86B.*#38D456.*#FF9500/);
});
