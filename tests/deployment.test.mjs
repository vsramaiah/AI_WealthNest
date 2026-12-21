import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('GitHub Pages workflow publishes a static allowlist without local backup files', async () => {
  const workflow=await readFile(new URL('../.github/workflows/deploy.yml',import.meta.url),'utf8');
  assert.match(workflow,/path: _site/);
  assert.match(workflow,/include-hidden-files: true/);
  assert.match(workflow,/cp index\.html wealthnest-app\.html offline\.html manifest\.webmanifest service-worker\.mjs/);
  assert.match(workflow,/cp -R js fonts _site/);
  assert.doesNotMatch(workflow,/npm ci|npm run build|cp -R \. /);
});
