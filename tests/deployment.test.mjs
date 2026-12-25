import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('GitHub Pages workflow publishes a static allowlist without local backup files', async () => {
  const workflow=await readFile(new URL('../.github/workflows/deploy.yml',import.meta.url),'utf8');
  assert.match(workflow,/path: _site/);
  assert.match(workflow,/include-hidden-files: true/);
  assert.match(workflow,/cp index\.html wealthnest-app\.html offline\.html manifest\.webmanifest service-worker\.mjs/);
  assert.match(workflow,/test ! -e js\/wealthnest-logo\.png/);
  assert.match(workflow,/cp -R js fonts _site/);
  assert.doesNotMatch(workflow,/npm ci|npm run build|cp -R \. /);
});

test('service worker revision comment matches its active cache version', async () => {
  const worker=await readFile(new URL('../js/service-worker.js',import.meta.url),'utf8');
  const wrapper=await readFile(new URL('../service-worker.mjs',import.meta.url),'utf8');
  const cacheVersion=worker.match(/const CACHE = 'wealthnest-v(\d+)'/)?.[1];
  const commentVersion=wrapper.match(/worker revision (\d+)/)?.[1];
  assert.ok(cacheVersion,'Service worker cache version exists');
  assert.equal(commentVersion,cacheVersion,'Wrapper revision comment matches the worker cache version');
});
