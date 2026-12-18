import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

test('install prompt is deferred until requested and legacy page notices are removed', async () => {
  const source=await readFile(new URL('../js/pwa.js',import.meta.url),'utf8');
  const handlers={}, removed=[];
  const document={getElementById:id=>({remove(){removed.push(id)}})};
  const window={addEventListener:(name,fn)=>{handlers[name]=fn}};
  vm.runInNewContext(source,{window,document,navigator:{},console,alert(){}});
  let prevented=false, prompted=false;
  handlers.beforeinstallprompt({preventDefault(){prevented=true},async prompt(){prompted=true}});
  assert.equal(prevented,true); assert.equal(prompted,false);
  assert.deepEqual(removed,['install-notice','update-notice']);
  await handlers['wealthnest:install']();
  assert.equal(prompted,true);
});
