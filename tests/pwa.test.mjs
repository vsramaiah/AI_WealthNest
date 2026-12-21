import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

test('install prompt is deferred until requested', async () => {
  const source=await readFile(new URL('../js/pwa.js',import.meta.url),'utf8');
  const handlers={};
  const window={addEventListener:(name,fn)=>{handlers[name]=fn}};
  vm.runInNewContext(source,{window,navigator:{},console,alert(){}});
  let prevented=false, prompted=false;
  handlers.beforeinstallprompt({preventDefault(){prevented=true},async prompt(){prompted=true}});
  assert.equal(prevented,true); assert.equal(prompted,false);
  await handlers['wealthnest:install']();
  assert.equal(prompted,true);
});
