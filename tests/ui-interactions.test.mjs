import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import * as calculations from '../js/calculations.js';
import { ascendingLedger, icon } from '../js/icons.js';
import { nextDueDate } from '../js/reminders.js';
import { convertLegacyBackup } from '../js/legacy-import.js';
import { normalizeCategoryNames, validateBackup } from '../js/backup.js';
import { entryFields, renderFields } from '../js/category-fields.js';

const appSource = (await readFile(new URL('../js/app.js', import.meta.url), 'utf8'))
  .replace(/^import\s.+?;\s*$/gm, '');

function bootApp(entry) {
  const store = new Map([
    ['wealthnest-manual-v1', JSON.stringify({version:1,name:'Investor',accounts:[],entries:[entry],reminders:[],settings:{reminders:true,autoBackup:true,lock:false,pinHash:''}})],
    ['wealthnest-welcome-seen-v1', '1'],
    ['wealthnest-local-snapshot-v1', 'older-snapshot'],
  ]);
  const storage = {getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,String(value)),removeItem:key=>store.delete(key)};
  const listeners = new Map();
  const makeElement = () => ({innerHTML:'',textContent:'',style:{setProperty(){}},classList:{toggle(){},add(){},remove(){}},querySelectorAll(){return []}});
  const elements = new Map(['#header','#main','#nav'].map(selector=>[selector,makeElement()]));
  const document = {
    body:makeElement(),
    documentElement:{clientWidth:375,style:{setProperty(){}}},
    querySelector:selector=>elements.get(selector)||null,
    querySelectorAll:()=>[],
    getElementById:()=>null,
    addEventListener:(name,handler)=>{const list=listeners.get(name)||[];list.push(handler);listeners.set(name,list)},
  };
  const window = {innerWidth:375,addEventListener(){},scrollTo(){}};
  class TestFormData { constructor(form){this.values=Object.entries(form.values||{})}[Symbol.iterator](){return this.values[Symbol.iterator]()}}
  const context = {
    document,window,localStorage:storage,FormData:TestFormData,crypto,
    ...calculations,ascendingLedger,icon,nextDueDate,convertLegacyBackup,normalizeCategoryNames,validateBackup,
    entryFields,renderFields,
    supportsBackupFolder:()=>false,getBackupFolder:()=>Promise.resolve(null),saveBackupFolder:async()=>{},forgetBackupFolder:async()=>{},writeBackupToFolder:async()=>false,
    alert:()=>{},confirm:()=>true,prompt:()=>null,console,
  };
  vm.runInNewContext(appSource, context, {filename:'js/app.js'});
  return {store,listeners,header:elements.get('#header'),main:elements.get('#main')};
}

function dispatchDuplicate(listeners, id) {
  const handler=listeners.get('click').find(fn=>fn.toString().includes('dataset.duplicateEntry'));
  assert.ok(handler,'Duplicate click handler is registered');
  const button={dataset:{duplicateEntry:id},hasAttribute:()=>false};
  handler({target:{closest:selector=>selector==='button'?button:null}});
}

function dispatchScreen(listeners, screen) {
  const handler=listeners.get('click').find(fn=>fn.toString().includes('dataset.duplicateEntry'));
  assert.ok(handler,'Main navigation click handler is registered');
  const button={dataset:{screen},hasAttribute:()=>false};
  return handler({target:{closest:selector=>selector==='button'?button:null}});
}

function submitHandler(listeners) {
  const handler=listeners.get('submit').find(fn=>fn.toString().includes("ev.target.id==='entry-form'")||fn.toString().includes("ev.target.id==='basket-form'"));
  assert.ok(handler,'Entry save handler is registered');
  return handler;
}

test('Duplicate opens a prefilled category form and saves a separate transaction', async () => {
  const original={id:'mf-original',category:'Mutual Fund',title:'Monthly SIP',type:'SIP',date:'2026-12-01',amount:1000,value:1000,details:{fundName:'Example Equity Fund',folioNumber:'1234',platform:'CAMS',charges:0},fundFigures:{nav:10,units:100}};
  const {store,listeners,main}=bootApp(original);
  dispatchDuplicate(listeners,original.id);
  assert.match(main.innerHTML,/id="entry-form"/);
  assert.match(main.innerHTML,/value="Example Equity Fund"/);
  assert.match(main.innerHTML,/value="Monthly SIP"/);
  assert.match(main.innerHTML,/Save copy/);

  const fields={date:'2026-12-01',type:'SIP',title:'Monthly SIP copy',amount:'1000',nav:'10',units:'100',detail_fundName:'Example Equity Fund',detail_folioNumber:'1234',detail_platform:'CAMS',detail_charges:'0'};
  await submitHandler(listeners)({preventDefault(){},target:{id:'entry-form',values:fields,querySelectorAll:()=>[]}});
  const saved=JSON.parse(store.get('wealthnest-manual-v1'));
  assert.equal(saved.entries.length,2);
  assert.deepEqual(saved.entries[0],original);
  assert.notEqual(saved.entries[1].id,original.id);
  assert.equal(saved.entries[1].title,'Monthly SIP copy');
  assert.equal(saved.settings.autoBackup,undefined);
  assert.equal(store.get('wealthnest-local-snapshot-v1'),'older-snapshot');
});

test('Duplicate opens a prefilled Stocks basket and gives the copy a fresh ID', async () => {
  const original={id:'stock-original',category:'Stocks',title:'INFY Buy',type:'Buy',date:'2026-12-02',amount:203,value:203,details:{broker:'Groww',exchange:'NSE',orderType:'Delivery'},basket:{charges:3,amount:203,lineItems:[{ticker:'INFY',stockName:'Infosys',quantity:2,price:100,gross:200,charges:3,amount:203}]}};
  const {store,listeners,main}=bootApp(original);
  dispatchDuplicate(listeners,original.id);
  assert.match(main.innerHTML,/id="basket-form"/);
  assert.match(main.innerHTML,/value="INFY"/);
  assert.match(main.innerHTML,/value="Groww"/);
  assert.match(main.innerHTML,/Save copy/);

  const fields={date:'2026-12-02',type:'Buy',title:'INFY Buy copy',broker:'Groww',exchange:'NSE',orderType:'Delivery',charges:'3',basisRemoved:''};
  const row={querySelector(selector){const name=selector.match(/\[name=(\w+)\]/)?.[1];const values={ticker:'INFY',stockName:'Infosys',quantity:'2',price:'100'};return {value:values[name]||''}}};
  await submitHandler(listeners)({preventDefault(){},target:{id:'basket-form',values:fields,querySelectorAll:selector=>selector==='.basket-row'?[row]:[]}});
  const saved=JSON.parse(store.get('wealthnest-manual-v1'));
  assert.equal(saved.entries.length,2);
  assert.deepEqual(saved.entries[0],original);
  assert.notEqual(saved.entries[1].id,original.id);
  assert.equal(saved.entries[1].title,'INFY Buy copy');
  assert.equal(saved.settings.autoBackup,undefined);
  assert.equal(store.get('wealthnest-local-snapshot-v1'),'older-snapshot');
});

test('main navigation renders each primary tab', async () => {
  const {listeners,header,main}=bootApp({id:'nav-seed',category:'Stocks',title:'Seed',type:'Buy',date:'2026-12-01',amount:10,value:10});
  const checks=[
    ['home','Upcoming due dates'],
    ['portfolio','Market'],
    ['add','Choose category'],
    ['activity','Transaction History'],
    ['settings','Device Backup'],
  ];
  for(const [screen,text] of checks){
    await dispatchScreen(listeners,screen);
    assert.ok(`${header.innerHTML}${main.innerHTML}`.includes(text),`${screen} tab should render ${text}`);
  }
});
