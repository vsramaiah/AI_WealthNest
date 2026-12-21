import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('app style element IDs are unique', async () => {
  const html=await readFile(new URL('../wealthnest-app.html',import.meta.url),'utf8');
  const ids=[...html.matchAll(/<style\b[^>]*\bid="([^"]+)"/g)].map(match=>match[1]);
  assert.equal(new Set(ids).size,ids.length,'duplicate style ID found');
});
