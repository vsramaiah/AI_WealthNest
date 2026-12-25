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
    ['wealthnest-manual-v1', JSON.stringify({version:1,name:'Investor',accounts:[],entries:Array.isArray(entry)?entry:[entry],reminders:[],settings:{reminders:true,autoBackup:true,lock:false,pinHash:''}})],
    ['wealthnest-welcome-seen-v1', '1'],
    ['wealthnest-local-snapshot-v1', 'older-snapshot'],
  ]);
  const storage = {getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,String(value)),removeItem:key=>store.delete(key)};
  const listeners = new Map();
  const makeElement = () => ({innerHTML:'',textContent:'',style:{setProperty(){}},classList:{toggle(){},add(){},remove(){}},querySelectorAll(){return []},insertAdjacentHTML(_position,html){this.innerHTML+=html}});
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
    document,window,localStorage:storage,FormData:TestFormData,crypto,requestAnimationFrame:callback=>callback(),
    ...calculations,ascendingLedger,icon,nextDueDate,convertLegacyBackup,normalizeCategoryNames,validateBackup,
    entryFields,renderFields,
    supportsBackupFolder:()=>false,getBackupFolder:()=>Promise.resolve(null),saveBackupFolder:async()=>{},forgetBackupFolder:async()=>{},writeBackupToFolder:async()=>false,
    alert:()=>{},confirm:()=>true,prompt:()=>null,console,
  };
  vm.runInNewContext(appSource, context, {filename:'js/app.js'});
  return {store,listeners,header:elements.get('#header'),main:elements.get('#main'),body:document.body};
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
    ['activity','Transactions'],
    ['settings','Device Backup'],
  ];
  for(const [screen,text] of checks){
    await dispatchScreen(listeners,screen);
    assert.ok(`${header.innerHTML}${main.innerHTML}`.includes(text),`${screen} tab should render ${text}`);
    if(screen==='activity')assert.match(header.innerHTML,/<h1>Transactions<\/h1>/,'Transactions screen header matches the bottom navigation label');
  }
  assert.match(appSource,/calendar:'Calendar'/,'the calendar screen uses a title that covers both due dates and transactions');
});

test('CSV export includes LIC Maturity and clarifies EPFO Deposit as Contribution', () => {
  const {listeners,main}=bootApp({id:'csv-export-seed',category:'LIC',title:'Policy maturity',type:'Maturity',date:'2026-12-01',amount:1000,value:null});
  const handler=listeners.get('click').find(fn=>fn.toString().includes('if(b.dataset.settingsPage)'));
  assert.ok(handler,'Settings page handler is registered');
  const button={dataset:{settingsPage:'csv'}};
  handler({target:{closest:selector=>selector==='button'?button:null}});
  assert.match(main.innerHTML,/<input class='export-type-check' type="checkbox" value="Maturity"><span>Maturity<\/span>/);
  assert.match(main.innerHTML,/<input class='export-type-check' type="checkbox" value="Contribution"><span>Contribution \(EPFO Deposit\)<\/span>/);
});

test('custom date picker uses the app en-IN locale for its month header', () => {
  assert.match(appSource,/first\.toLocaleDateString\('en-IN',\{month:'long',year:'numeric'\}\)/);
  assert.doesNotMatch(appSource,/first\.toLocaleDateString\('en-US'/);
});

test('Transaction Details hides stale Withdrawal Type on an Interest entry and uses dd-mm-yyyy', () => {
  const entry={id:'rd-interest-detail',category:'Recurring Deposit',title:'RD interest',type:'Interest',date:'2026-12-24',amount:100,details:{bankName:'Suryoday SFB',accountNumber:'5678',withdrawalType:'Partial'}};
  const {listeners,main}=bootApp(entry);
  const handler=listeners.get('click').find(fn=>fn.toString().includes('openTransactionDetail(detail.dataset.entryDetail)'));
  assert.ok(handler,'Transaction detail click handler is registered');
  const detail={dataset:{entryDetail:entry.id}};
  handler({target:{closest:selector=>selector==='[data-entry-detail]'?detail:null}});
  assert.match(main.innerHTML,/<span>Transaction Date<\/span><strong[^>]*>24-12-2026<\/strong>/);
  assert.match(main.innerHTML,/<span>Bank Name<\/span><strong[^>]*>Suryoday SFB<\/strong>/);
  assert.doesNotMatch(main.innerHTML,/Withdrawal Type/,'Interest details do not show a stale withdrawal-only field');
});

test('Recurring Deposit withdrawal details mirror both form tiles and retain the remaining value', () => {
  const entry={id:'rd-withdrawal-detail',category:'Recurring Deposit',title:'RD withdrawal',type:'Withdrawal',date:'2026-12-24',amount:500,details:{bankName:'Suryoday SFB',accountNumber:'5678',withdrawalType:'Partial',interestRate:8.1,startDate:'2026-12-01',maturityDate:'2027-12-01',tenureMonths:12,autoDebitDay:1}};
  const entries=[{id:'rd-deposit',category:'Recurring Deposit',title:'RD deposit',type:'Deposit',date:'2026-12-01',amount:3000,details:{bankName:'Suryoday SFB',accountNumber:'5678'}},{id:'rd-interest',category:'Recurring Deposit',title:'RD interest',type:'Interest',date:'2026-12-23',amount:100,details:{bankName:'Suryoday SFB',accountNumber:'5678'}},entry];
  const {listeners,main}=bootApp(entries);
  const handler=listeners.get('click').find(fn=>fn.toString().includes('openTransactionDetail(detail.dataset.entryDetail)'));
  const detail={dataset:{entryDetail:entry.id}};
  handler({target:{closest:selector=>selector==='[data-entry-detail]'?detail:null}});
  const withdrawalTile=main.innerHTML.match(/<h2>Recurring Deposit Withdrawal Details<\/h2>([\s\S]*?)<\/section>/)?.[1]||'';
  const remainingTile=main.innerHTML.match(/<h2>Recurring Deposit Remaining Details<\/h2>([\s\S]*?)<\/section>/)?.[1]||'';
  for(const field of ['Bank Name','Account Number','Withdrawal Amount'])assert.ok(withdrawalTile.includes(`<span>${field}</span>`),`${field} appears in the withdrawal tile`);
  for(const field of ['Bank Name','Account Number','Annual Interest Rate (%)','Start Date','Maturity Date','Tenure','Auto-Debit Day','Current Value after withdrawal'])assert.ok(remainingTile.includes(`<span>${field}</span>`),`${field} appears in the remaining tile`);
  assert.match(remainingTile,/<strong[^>]*>₹2,600\.00<\/strong>/);
});

test('Fixed Deposit withdrawal details keep the form field order across all detail tiles', () => {
  const entry={id:'fd-withdrawal-detail',category:'Fixed Deposit',title:'FD',type:'Withdrawal',date:'2026-12-14',amount:70000,details:{bankName:'Suryoday SFB',accountNumber:'0624',depositReference:'FD-02',withdrawalType:'Partial',withdrawalInterestRate:4.5,interestRate:8.1,interestPayout:'At maturity',tenureMonths:30,startDate:'2026-10-29',maturityDate:'2029-04-29',remainingPrincipal:30000,maturityAmount:36660}};
  const {listeners,main}=bootApp(entry);
  const handler=listeners.get('click').find(fn=>fn.toString().includes('openTransactionDetail(detail.dataset.entryDetail)'));
  const detail={dataset:{entryDetail:entry.id}};
  handler({target:{closest:selector=>selector==='[data-entry-detail]'?detail:null}});
  const withdrawalTile=main.innerHTML.match(/<h2>Fixed Deposit Withdrawal Details<\/h2>([\s\S]*?)<\/section>/)?.[1]||'';
  const withdrawalLabels=['Bank Name','Account Number','Deposit Reference','Withdrawal Interest Rate (%)','Withdrawal Amount'].map(label=>withdrawalTile.indexOf(`<span>${label}</span>`));
  assert.ok(withdrawalLabels.every(position=>position>=0),'Withdrawal tile shows only its form fields');
  assert.deepEqual(withdrawalLabels,[...withdrawalLabels].sort((a,b)=>a-b),'Withdrawal fields follow the form order');
  for(const label of ['Interest Rate (%)','Interest Payout','Tenure','Start Date','Maturity Date','Remaining Principal','Estimated Maturity Amount'])assert.ok(!withdrawalTile.includes(`<span>${label}</span>`),`${label} stays in the remaining tile`);
  const transactionLabels=['Transaction Type','Withdrawal Type','Description'].map(label=>main.innerHTML.indexOf(`<span>${label}</span>`));
  assert.deepEqual(transactionLabels,[...transactionLabels].sort((a,b)=>a-b),'Withdrawal Type appears between Transaction Type and Description');
  const remainingLabels=['Bank Name','Account Number','Deposit Reference','Interest Rate (%)','Interest Payout','Tenure','Start Date','Maturity Date','Remaining Principal','Estimated Maturity Amount'];
  const remainingPositions=remainingLabels.map(label=>main.innerHTML.indexOf(`<span>${label}</span>`,main.innerHTML.indexOf('<h2>Fixed Deposit Remaining Details</h2>')));
  assert.ok(remainingPositions.every(position=>position>=0),'All remaining fields are displayed');
  assert.deepEqual(remainingPositions,[...remainingPositions].sort((a,b)=>a-b),'Remaining fields follow the Fixed Deposit form order');
});

test('PPF deposit details follow the entry form field order', () => {
  const entry={id:'ppf-deposit-detail-order',category:'PPF',title:'PPF',type:'Deposit',date:'2026-12-06',amount:6000,details:{bankName:'State Bank Of India',accountNumber:'4763',financialYear:'2026-27',interestRate:7.1,tenureMonths:180,startDate:'2023-08-19',maturityDate:'2038-07-02',autoDebitDay:6,depositFrequency:'Monthly'}};
  const {listeners,main}=bootApp(entry);
  const handler=listeners.get('click').find(fn=>fn.toString().includes('openTransactionDetail(detail.dataset.entryDetail)'));
  const detail={dataset:{entryDetail:entry.id}};
  handler({target:{closest:selector=>selector==='[data-entry-detail]'?detail:null}});
  const labels=['Bank Name','Account Number','Financial Year','Annual Interest Rate (%)','Tenure','Start Date','Maturity Date','Auto-Debit Day','Deposit Frequency','Deposit Amount'];
  const positions=labels.map(label=>main.innerHTML.indexOf(`<span>${label}</span>`,main.innerHTML.indexOf('<h2>PPF Details</h2>')));
  assert.ok(positions.every(position=>position>=0),'All PPF detail fields are shown');
  assert.deepEqual(positions,[...positions].sort((a,b)=>a-b),'PPF detail fields follow the entry form order');
});

test('LIC Premium transaction details include Sum Assured and keep Financial Year in form order', () => {
  const entry={id:'lic-premium-detail-order',category:'LIC',title:'LIC',type:'Premium',date:'2026-12-24',amount:26802,details:{policyName:'LIC Jeevan Labh',policyNumber:'4094',nominee:'VNM',sumAssured:500000,premiumFrequency:'Yearly',premiumDate:'2026-06-05'}};
  const {listeners,main}=bootApp(entry);
  const handler=listeners.get('click').find(fn=>fn.toString().includes('openTransactionDetail(detail.dataset.entryDetail)'));
  const detail={dataset:{entryDetail:entry.id}};
  handler({target:{closest:selector=>selector==='[data-entry-detail]'?detail:null}});
  const labels=['Policy Name','Policy Number','Nominee','Sum Assured','Financial Year','Premium Frequency','Premium Date','Premium Amount'];
  const start=main.innerHTML.indexOf('<h2>LIC Details</h2>');
  const positions=labels.map(label=>main.innerHTML.indexOf(`<span>${label}</span>`,start));
  assert.ok(positions.every(position=>position>=0),'All LIC Premium form fields are shown, including blank optional fields');
  assert.deepEqual(positions,[...positions].sort((a,b)=>a-b),'LIC Premium detail fields follow the form order');
  assert.match(main.innerHTML,/<span>Sum Assured<\/span><strong[^>]*>₹5,00,000\.00<\/strong>/);
  assert.match(main.innerHTML,/<span>Financial Year<\/span><strong[^>]*>Not set<\/strong>/);
});

test('Add categories list LIC immediately after EPFO', () => {
  const {listeners,main}=bootApp({id:'add-order-seed',category:'LIC',title:'Policy premium',type:'Premium',date:'2026-12-01',amount:1000,value:null,details:{policyName:'Example Policy'}});
  dispatchScreen(listeners,'add');
  const categories=[...main.innerHTML.matchAll(/data-category="([^"]+)"/g)].map(match=>match[1]);
  assert.equal(categories.indexOf('LIC'),categories.indexOf('EPFO')+1,'LIC is directly after EPFO in Add categories');
});

test('Add categories list Crypto immediately after Bonds', () => {
  const {listeners,main}=bootApp({id:'add-order-crypto-seed',category:'Crypto',title:'Crypto purchase',type:'Buy',date:'2026-12-01',amount:1000,value:null,details:{assetName:'Example'}});
  dispatchScreen(listeners,'add');
  const categories=[...main.innerHTML.matchAll(/data-category="([^"]+)"/g)].map(match=>match[1]);
  assert.equal(categories.indexOf('Crypto'),categories.indexOf('Bonds')+1,'Crypto is directly after Bonds in Add categories');
});

test('PPF portfolio overview labels its balance Current Value', () => {
  const {listeners,main}=bootApp({id:'ppf-overview-seed',category:'PPF',title:'PPF deposit',type:'Deposit',date:'2026-12-01',amount:1000,value:null,details:{bankName:'State Bank of India',accountNumber:'4763'}});
  const handler=listeners.get('click').find(fn=>fn.toString().includes('if(b.dataset.detailCategory)'));
  assert.ok(handler,'Portfolio category detail handler is registered');
  const button={dataset:{detailCategory:'PPF'},hasAttribute:()=>false};
  handler({target:{closest:selector=>selector==='button'?button:null}});
  assert.match(main.innerHTML,/<span>Current Value<\/span>/);
  assert.doesNotMatch(main.innerHTML,/<span>Total Value<\/span>/);
});

test('PPF account overview searches accounts and groups zero-balance accounts as closed', () => {
  const entries=[
    {id:'ppf-open',category:'PPF',title:'Open PPF',type:'Deposit',date:'2026-12-01',amount:1000,value:null,details:{bankName:'State Bank of India',accountNumber:'4763'}},
    {id:'ppf-closed-deposit',category:'PPF',title:'Closed PPF deposit',type:'Deposit',date:'2026-11-01',amount:500,value:null,details:{bankName:'Old Bank',accountNumber:'2222'}},
    {id:'ppf-closed-withdrawal',category:'PPF',title:'Closed PPF withdrawal',type:'Withdrawal',date:'2026-11-02',amount:500,value:null,details:{bankName:'Old Bank',accountNumber:'2222',currentValue:0,withdrawalType:'Full'}},
  ];
  const {listeners,main}=bootApp(entries);
  const handler=listeners.get('click').find(fn=>fn.toString().includes('if(b.dataset.detailCategory)'));
  assert.ok(handler,'Portfolio category detail handler is registered');
  const button={dataset:{detailCategory:'PPF'},hasAttribute:()=>false};
  handler({target:{closest:selector=>selector==='button'?button:null}});
  assert.match(main.innerHTML,/id="deposit-account-search"/);
  assert.match(main.innerHTML,/Closed Accounts/);
  assert.match(main.innerHTML,/Old Bank/);
  assert.match(main.innerHTML,/State Bank of India/);
});

test('EPFO account grouping uses employer and member ID with account number shown as detail', () => {
  const entries=[
    {id:'epfo-a1',category:'EPFO',title:'EPFO contribution',type:'Deposit',date:'2026-12-01',amount:100,value:100,details:{employerName:'Acme Ltd',memberId:'MEM-01',accountNumber:'1234'}},
    {id:'epfo-a2',category:'EPFO',title:'EPFO contribution',type:'Deposit',date:'2026-12-02',amount:150,value:150,details:{employerName:' acme ltd ',memberId:' mem-01 ',accountNumber:'5678'}},
    {id:'epfo-withdraw-partial',category:'EPFO',title:'EPFO withdrawal',type:'Withdrawal',date:'2026-12-02',amount:50,value:null,details:{employerName:'Acme Ltd',memberId:'MEM-01',accountNumber:'1234',withdrawalType:'Partial',currentValue:100}},
    {id:'epfo-b1',category:'EPFO',title:'EPFO contribution',type:'Deposit',date:'2026-12-03',amount:200,value:200,details:{employerName:'Acme Ltd',memberId:'MEM-02',accountNumber:'1234'}},
    {id:'epfo-c1',category:'EPFO',title:'EPFO contribution',type:'Deposit',date:'2026-12-04',amount:250,value:250,details:{employerName:'Contoso Ltd',memberId:'MEM-01',accountNumber:'1234'}},
    {id:'epfo-closed',category:'EPFO',title:'Closed EPFO account',type:'Withdrawal',date:'2026-12-05',amount:500,value:0,details:{employerName:'Former Employer',memberId:'MEM-OLD',accountNumber:'9999'}},
  ];
  const {listeners,main}=bootApp(entries);
  const handler=listeners.get('click').find(fn=>fn.toString().includes('if(b.dataset.detailCategory)'));
  assert.ok(handler,'Portfolio category detail handler is registered');
  const button={dataset:{detailCategory:'EPFO'},hasAttribute:()=>false};
  handler({target:{closest:selector=>selector==='button'?button:null}});
  assert.match(main.innerHTML,/<span>Current Value<\/span>/,'EPFO overview labels its amount Current Value');
  const accountKeys=[...main.innerHTML.matchAll(/data-detail-bank-account-key="([^"]+)"/g)].map(match=>match[1]);
    assert.equal(accountKeys.length,4,'same employer and member ID are grouped while distinct identities remain separate');
    assert.match(main.innerHTML,/Closed Accounts/,'zero-balance EPFO accounts are placed in the closed dropdown');
    const sameMemberRow=main.innerHTML.match(/<button[^>]*data-detail-bank-account-key="epfo:acme ltd::member:mem-01"[\s\S]*?<\/button>/)?.[0]||'';
    assert.match(sameMemberRow,/Member ID mem-01/i);
    assert.match(sameMemberRow,/Account ending #1234, #5678|Account ending #5678, #1234/,'all account numbers for an employer and member group are shown');
  assert.match(main.innerHTML,/Member ID MEM-02/);
    const accountHandler=listeners.get('click').find(fn=>fn.toString().includes('button[data-detail-bank-account-key]'));
    const accountButton={dataset:{detailBankAccountKey:'epfo:acme ltd::member:mem-01'}};
    accountHandler({target:{closest:selector=>selector==='button[data-detail-bank-account-key]'?accountButton:null},preventDefault(){},stopImmediatePropagation(){}});
    assert.match(main.innerHTML,/<span>Account Number<\/span><strong>(?:#5678, #1234|#1234, #5678)<\/strong>/,'the detail view shows all account numbers for the grouped member');
    assert.match(main.innerHTML,/Contribution \|/,'EPFO transaction rows call Deposit a Contribution');
    assert.match(main.innerHTML,/<h2>Transactions<\/h2><span class="portfolio-group-count">3 transactions<\/span>/,'the EPFO detail view keeps its transaction count pill');
    assert.match(main.innerHTML,/Withdrawal \(Partial\) \|/,'EPFO transaction rows identify partial withdrawals');
    assert.match(main.innerHTML,/<h2>Yearly EPFO activity<\/h2>/);
    for(const label of ['Contributions','Interest','Withdrawals','Net Change'])assert.ok(main.innerHTML.includes(`<span>${label}</span>`),`EPFO yearly summary shows ${label}`);
    const accountSummary=main.innerHTML.slice(0,main.innerHTML.indexOf('<section class="card mutual-fund-transactions"'));
    assert.doesNotMatch(accountSummary,/<span>Financial Year<\/span>/,'Financial Year remains out of the account detail tiles');
    assert.doesNotMatch(accountSummary,/<span>Annual Interest Rate \(%\)<\/span>/,'transaction-specific interest rate remains out of the account detail tiles');
});

test('LIC portfolio overview labels its summary Total Premium Paid', () => {
  const entry={id:'lic-overview',category:'LIC',title:'Policy premium',type:'Premium',date:'2026-12-01',amount:1000,value:null,details:{policyName:'Example Policy',policyNumber:'1234'}};
  const {listeners,main}=bootApp(entry);
  const handler=listeners.get('click').find(fn=>fn.toString().includes('if(b.dataset.detailCategory)'));
  const button={dataset:{detailCategory:'LIC'},hasAttribute:()=>false};
  handler({target:{closest:selector=>selector==='button'?button:null}});
  assert.match(main.innerHTML,/<span>Total Premium Paid<\/span>/);
  assert.doesNotMatch(main.innerHTML,/<span>Total Value<\/span>/);
});

test('LIC form offers Withdrawal as a transaction type', () => {
  const entry={id:'lic-form-check',category:'LIC',title:'Policy premium',type:'Premium',date:'2026-12-01',amount:1000,value:null,details:{policyName:'Example Policy',policyNumber:'1234'}};
  const {listeners,main}=bootApp(entry);
  const handler=listeners.get('click').find(fn=>fn.toString().includes('if(b.dataset.category)'));
  const button={dataset:{category:'LIC'},hasAttribute:()=>false};
  handler({target:{closest:selector=>selector==='button'?button:null}});
  assert.match(main.innerHTML,/<option value="Withdrawal"\s*>Withdrawal<\/option>/);
});

test('LIC form renders type-specific Premium, Maturity and Withdrawal panels', () => {
  const scenarios=[
    {type:'Premium',active:'Premium',amount:'Premium Amount',hidden:['Maturity','Withdrawal']},
    {type:'Maturity',active:'Maturity',amount:'Maturity Amount',hidden:['Premium','Withdrawal']},
    {type:'Withdrawal',active:'Withdrawal',amount:'Withdrawal Amount',hidden:['Premium','Maturity']},
  ];
  for(const scenario of scenarios){
    const entry={id:`lic-${scenario.type.toLowerCase()}`,category:'LIC',title:'LIC entry',type:scenario.type,date:'2026-12-01',amount:1000,value:null,details:{policyName:'Example Policy',policyNumber:'1234',financialYear:'2026–27',withdrawalType:'Partial'}};
    const {listeners,main}=bootApp(entry);
    dispatchDuplicate(listeners,entry.id);
    const panel=main.innerHTML.match(new RegExp(`<section class="card stocks-form-tile" data-lic-type-panel="${scenario.active}"[^>]*>[\\s\\S]*?<\\/section>`))?.[0]||'';
    assert.ok(panel,`${scenario.type} panel is visible`);
    assert.ok(panel.includes(scenario.amount),`${scenario.type} has its correct amount label`);
    for(const hiddenType of scenario.hidden)assert.match(main.innerHTML,new RegExp(`data-lic-type-panel="${hiddenType}" hidden`),`${hiddenType} panel is hidden`);
    if(scenario.type==='Withdrawal'){
      assert.match(main.innerHTML,/id="lic-withdrawal-type-field"[^>]*>Withdrawal Type/);
      assert.match(main.innerHTML,/<h2>LIC Remaining Details<\/h2>/);
    }else assert.match(main.innerHTML,/id="lic-withdrawal-type-field"[^>]*hidden/);
  }
});

test('LIC policies with a Maturity transaction appear under Closed Policies', () => {
  const entries=[
    {id:'lic-active',category:'LIC',title:'Active premium',type:'Premium',date:'2026-12-01',amount:1000,value:null,details:{policyName:'Active Policy',policyNumber:'1001'}},
    {id:'lic-matured-premium',category:'LIC',title:'Matured premium',type:'Premium',date:'2025-12-01',amount:2000,value:null,details:{policyName:'Matured Policy',policyNumber:'2002'}},
    {id:'lic-maturity',category:'LIC',title:'Maturity payout',type:'Maturity',date:'2026-12-01',amount:5000,value:null,details:{policyName:'Matured Policy',policyNumber:'2002'}},
  ];
  const {listeners,main}=bootApp(entries);
  const handler=listeners.get('click').find(fn=>fn.toString().includes('if(b.dataset.detailCategory)'));
  const button={dataset:{detailCategory:'LIC'},hasAttribute:()=>false};
  handler({target:{closest:selector=>selector==='button'?button:null}});
  assert.match(main.innerHTML,/1 policy/,'only open policies are counted in the overview list');
  assert.match(main.innerHTML,/<input id="lic-policy-search" type="search" placeholder="Search policy name or number\.\.\." aria-label="Search policy name or number">/);
  assert.match(main.innerHTML,/<details class="mf-closed-funds deposit-closed-accounts" data-lic-closed-policies><summary>Closed Policies/);
  assert.match(main.innerHTML,/Active Policy/);
  assert.match(main.innerHTML,/Matured Policy/);
});

test('LIC full Withdrawal closes a policy while partial Withdrawal leaves it open', () => {
  const entries=[
    {id:'lic-partial-premium',category:'LIC',title:'Partial policy',type:'Premium',date:'2025-12-01',amount:2000,value:null,details:{policyName:'Partial Policy',policyNumber:'3003'}},
    {id:'lic-partial',category:'LIC',title:'Partial surrender',type:'Withdrawal',date:'2026-12-01',amount:500,value:null,details:{policyName:'Partial Policy',policyNumber:'3003',withdrawalType:'Partial',currentValue:1500}},
    {id:'lic-full-premium',category:'LIC',title:'Full policy',type:'Premium',date:'2025-12-01',amount:3000,value:null,details:{policyName:'Full Policy',policyNumber:'4004'}},
    {id:'lic-full',category:'LIC',title:'Full surrender',type:'Withdrawal',date:'2026-12-01',amount:3200,value:null,details:{policyName:'Full Policy',policyNumber:'4004',withdrawalType:'Full'}},
  ];
  const {listeners,main}=bootApp(entries);
  const handler=listeners.get('click').find(fn=>fn.toString().includes('if(b.dataset.detailCategory)'));
  const button={dataset:{detailCategory:'LIC'},hasAttribute:()=>false};
  handler({target:{closest:selector=>selector==='button'?button:null}});
  assert.match(main.innerHTML,/1 policy/,'partial withdrawal remains in the open-policy count');
  assert.match(main.innerHTML,/<summary>Closed Policies <span class="portfolio-group-count">1 policy<\/span><\/summary>/);
  assert.match(main.innerHTML,/Partial Policy/);
  assert.match(main.innerHTML,/Full Policy/);
});

test('LIC policy detail keeps policy-level fields in the requested order', () => {
  const entry={id:'lic-detail',category:'LIC',title:'Policy premium',type:'Premium',date:'2026-12-01',amount:1000,value:null,details:{policyName:'Example Policy',policyNumber:'1234',nominee:'VNM',premiumFrequency:'Yearly',sumAssured:500000}};
  const {listeners,main}=bootApp(entry);
  const categoryHandler=listeners.get('click').find(fn=>fn.toString().includes('if(b.dataset.detailCategory)'));
  const categoryButton={dataset:{detailCategory:'LIC'},hasAttribute:()=>false};
  categoryHandler({target:{closest:selector=>selector==='button'?categoryButton:null}});
  const policyHandler=listeners.get('click').find(fn=>fn.toString().includes('if(b.dataset.detailPolicyKey)'));
  const policyButton={dataset:{detailPolicyKey:'example policy::1234'}};
  policyHandler({target:{closest:selector=>selector==='button'?policyButton:null},preventDefault(){},stopImmediatePropagation(){}});
  const detailTiles=main.innerHTML.slice(0,main.innerHTML.indexOf('<section class="card mutual-fund-transactions"'));
  const labels=['Policy Name','Policy Number','Nominee','Premium Frequency','Sum Assured','Total Premium Paid'];
  const positions=labels.map(label=>detailTiles.indexOf(`<span>${label}</span>`));
  assert.ok(positions.every(position=>position>=0),'all policy-level fields appear in the detail tiles');
  assert.deepEqual(positions,[...positions].sort((a,b)=>a-b),'policy-level fields follow the requested order');
  assert.doesNotMatch(detailTiles,/<span>(?:Transaction Date|Platform|Description)<\/span>/,'transaction-specific fields stay out of policy detail tiles');
  assert.match(main.innerHTML,/<h2>Yearly Premiums<\/h2>/);
  assert.match(main.innerHTML,/Premiums Paid ₹1,000\.00/);
  assert.match(main.innerHTML,/1 premium entry/);
  assert.match(main.innerHTML,/class="yearly-contribution-track" role="img" aria-label="2026–27 premiums paid ₹1,000\.00, relative to highest year"/,'LIC yearly bar compares each financial year against the highest premium year');
  assert.match(main.innerHTML,/<button class="plain" data-edit-entry="lic-detail" aria-label="Edit LIC Premium transaction on [^"]+" title="Edit transaction"><svg[^>]*><path/,'LIC transaction editing uses the shared edit icon');
  assert.doesNotMatch(main.innerHTML,/<button class="plain" data-edit-entry="lic-detail">Edit<\/button>/,'LIC transaction editing no longer uses text');
});

test('EPFO form labels Deposit as Contribution while keeping the stored type compatible', () => {
  for(const [type,activePanel] of [['Deposit','epfo-contribution-panel'],['Interest','epfo-interest-panel'],['Withdrawal','epfo-withdrawal-panel']]){
    const original={id:`epfo-form-${type.toLowerCase()}`,category:'EPFO',title:'EPFO entry',type,date:'2026-12-01',amount:1000,details:{employerName:'Acme Ltd',memberId:'MEM-01'}};
    const {listeners,main}=bootApp(original);
    dispatchDuplicate(listeners,original.id);
    if(type==='Deposit'){
      assert.match(main.innerHTML,/<option value="Deposit" selected>Contribution<\/option>/);
      assert.match(main.innerHTML,/<option value="Interest"\s*>Interest<\/option>/);
      assert.match(main.innerHTML,/<option value="Withdrawal"\s*>Withdrawal<\/option>/);
    }
    assert.match(main.innerHTML,new RegExp(`id="${activePanel}"[^>]*data-epfo-type-panel="${type}"`));
    if(type==='Deposit'){
      const contributionPanel=main.innerHTML.match(/<section id="epfo-contribution-panel"[\s\S]*?<\/section>/)?.[0]||'';
      assert.doesNotMatch(contributionPanel,/>Current Value</,'Contribution no longer has a per-entry Current Value snapshot field');
    }
    for(const otherPanel of ['epfo-contribution-panel','epfo-interest-panel','epfo-withdrawal-panel'].filter(id=>id!==activePanel))assert.match(main.innerHTML,new RegExp(`id="${otherPanel}"[^>]*hidden`));
  }
});

test('PPF account detail keeps the requested field order and transaction count pill', () => {
  const entries=[
    {id:'ppf-detail-deposit',category:'PPF',title:'PPF deposit',type:'Deposit',date:'2026-12-01',amount:1000,value:null,details:{bankName:'State Bank of India',accountNumber:'4763',startDate:'2023-08-19',maturityDate:'2038-07-02'}},
    {id:'ppf-detail-interest',category:'PPF',title:'PPF interest',type:'Interest',date:'2026-12-02',amount:20,value:null,details:{bankName:'State Bank of India',accountNumber:'4763'}},
    {id:'ppf-detail-partial',category:'PPF',title:'Partial withdrawal',type:'Withdrawal',date:'2026-12-03',amount:100,value:null,details:{bankName:'State Bank of India',accountNumber:'4763',withdrawalType:'Partial',currentValue:920}},
    {id:'ppf-detail-full',category:'PPF',title:'Full withdrawal',type:'Withdrawal',date:'2026-12-04',amount:920,value:null,details:{bankName:'State Bank of India',accountNumber:'4763',withdrawalType:'Full',currentValue:0}},
  ];
  const {listeners,main}=bootApp(entries);
  const categoryHandler=listeners.get('click').find(fn=>fn.toString().includes('if(b.dataset.detailCategory)'));
  const categoryButton={dataset:{detailCategory:'PPF'},hasAttribute:()=>false};
  categoryHandler({target:{closest:selector=>selector==='button'?categoryButton:null}});
  const accountHandler=listeners.get('click').find(fn=>fn.toString().includes('button[data-detail-bank-account-key]'));
  assert.ok(accountHandler,'Account detail handler is registered');
  const accountButton={dataset:{detailBankAccountKey:'state bank of india::4763'}};
  accountHandler({target:{closest:selector=>selector==='button[data-detail-bank-account-key]'?accountButton:null},preventDefault(){},stopImmediatePropagation(){}});
  const labels=['Bank Name','Account Number','Start Date','Maturity Date','Current Value'];
  const positions=labels.map(label=>main.innerHTML.indexOf(`<span>${label}</span>`));
  assert.ok(positions.every(position=>position>=0),'All requested PPF account fields are displayed');
  assert.deepEqual(positions,[...positions].sort((a,b)=>a-b),'PPF account fields appear in the requested order');
  assert.match(main.innerHTML,/<h2>Transactions<\/h2><span class="portfolio-group-count">4 transactions<\/span>/);
  assert.match(main.innerHTML,/Withdrawal \(Partial\) \|/);
  assert.match(main.innerHTML,/Withdrawal \(Full\) \|/);
  assert.ok(main.innerHTML.includes('<h2>Yearly PPF activity</h2>'));
  for(const [label,value] of [['Deposits','₹1,000.00'],['Interest','₹20.00'],['Withdrawals','₹1,020.00'],['Net Change','₹0.00']]){
    assert.ok(main.innerHTML.includes(`<span>${label}</span><strong class="money">${value}</strong>`),`${label} is shown separately`);
  }
});

test('PPF partial withdrawal blocks a negative remaining value before saving', async () => {
  const original={id:'ppf-negative-check',category:'PPF',title:'PPF withdrawal',type:'Withdrawal',date:'2026-12-03',amount:100,details:{bankName:'State Bank of India',accountNumber:'4763',withdrawalType:'Partial',currentValue:900}};
  const {store,listeners,body}=bootApp(original);
  dispatchDuplicate(listeners,original.id);
  const negativeField={id:'ppf-remaining-value',value:'-1',focus(){this.focused=true}};
  const form={id:'entry-form',querySelector:selector=>selector==='#ppf-remaining-value'?negativeField:null,querySelectorAll:()=>[]};
  await submitHandler(listeners)({preventDefault(){},target:form});
  assert.match(body.innerHTML,/Current Value after withdrawal cannot be negative\./);
  assert.equal(JSON.parse(store.get('wealthnest-manual-v1')).entries.length,1);
  assert.equal(JSON.parse(store.get('wealthnest-manual-v1')).entries[0].details.currentValue,900);
});

test('PPF category opens its entry form without a manual current-value field', async () => {
  const {listeners,main}=bootApp({id:'ppf-seed',category:'Stocks',title:'Seed',type:'Buy',date:'2026-12-01',amount:10,value:10});
  dispatchScreen(listeners,'add');
  const handler=listeners.get('click').find(fn=>fn.toString().includes('dataset.category'));
  assert.ok(handler,'Category click handler is registered');
  const button={dataset:{category:'PPF'},hasAttribute:()=>false};
  await handler({target:{closest:selector=>selector==='button'?button:null}});
  assert.match(main.innerHTML,/id="entry-form"/);
  assert.match(main.innerHTML,/Deposit Amount/);
  assert.match(main.innerHTML,/PPF Remaining Details/);
  assert.match(main.innerHTML,/id="ppf-withdrawal-type-field"[^>]*hidden/);
  assert.match(main.innerHTML,/id="ppf-remaining-value"[^>]*name="detail_currentValue"/);
  assert.match(main.innerHTML,/id="ppf-remaining-value"[^>]*data-manually-edited=/);
});

test('PPF form hides deposit-only fields for Interest and labels its amount accordingly', () => {
  const interest={id:'ppf-interest',category:'PPF',title:'PPF interest',type:'Interest',date:'2026-12-02',amount:20,value:null,details:{bankName:'State Bank of India',accountNumber:'4763',financialYear:'2026–27'}};
  const {listeners,main}=bootApp(interest);
  dispatchDuplicate(listeners,interest.id);
  assert.match(main.innerHTML,/Interest Amount/);
  assert.match(main.innerHTML,/PPF Details/);
  assert.match(main.innerHTML,/id="ppf-interest-bank"/);
  assert.match(main.innerHTML,/id="ppf-interest-account"/);
});

test('PPF Withdrawal shows a Partial or Full withdrawal-type selector', () => {
  const withdrawal={id:'ppf-withdrawal',category:'PPF',title:'PPF withdrawal',type:'Withdrawal',date:'2026-12-03',amount:500,details:{bankName:'State Bank of India',accountNumber:'4763',withdrawalType:'Partial'}};
  const {listeners,main}=bootApp(withdrawal);
  dispatchDuplicate(listeners,withdrawal.id);
  assert.match(main.innerHTML,/Withdrawal Type/);
  assert.match(main.innerHTML,/<option[^>]*>Partial<\/option>/);
  assert.match(main.innerHTML,/<option[^>]*>Full<\/option>/);
  assert.doesNotMatch(main.innerHTML,/id="ppf-withdrawal-type-field"[^>]*hidden/);
});


