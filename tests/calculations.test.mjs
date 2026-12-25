import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sumEntries, mutualFundFigures, tradeAmount, depositProjection, epfContribution } from '../js/calculations.js';
test('EPF contribution sums employee and employer amounts without inventing interest', () => {
  assert.equal(epfContribution('1200.50','500'),1700.5);
  assert.throws(()=>epfContribution('','500'));
  assert.throws(()=>epfContribution(-1,500));
});
test('EPFO current value sums contributions and interest less withdrawals per employer and member ID', () => {
  const summary = sumEntries([
    { id:'epfo-deposit-1', category:'EPFO', type:'Deposit', date:'2026-04-01', amount:1000, details:{employerName:'Acme Ltd',memberId:'MEM-1',accountNumber:'1234'} },
    { id:'epfo-interest', category:'EPFO', type:'Interest', date:'2026-05-01', amount:100, details:{employerName:'Acme Ltd',memberId:'MEM-1',accountNumber:'1234'} },
    { id:'epfo-withdrawal', category:'EPFO', type:'Withdrawal', date:'2026-06-01', amount:300, details:{employerName:'Acme Ltd',memberId:'MEM-1',accountNumber:'1234',withdrawalType:'Partial'} },
    { id:'epfo-other-member', category:'EPFO', type:'Deposit', date:'2026-06-02', amount:500, details:{employerName:'Acme Ltd',memberId:'MEM-2',accountNumber:'5678'} },
  ]);
  assert.equal(summary.invested,1200);
  assert.equal(summary.value,1300);
});
test('EPFO partial withdrawal can set remaining value and full withdrawal closes account', () => {
  const base={category:'EPFO',type:'Deposit',date:'2026-01-01',amount:1000,details:{employerName:'Acme Ltd',memberId:'MEM-1'}};
  const partial={category:'EPFO',type:'Withdrawal',date:'2026-02-01',amount:200,details:{employerName:'Acme Ltd',memberId:'MEM-1',withdrawalType:'Partial',currentValue:800}};
  const full={category:'EPFO',type:'Withdrawal',date:'2026-03-01',amount:800,details:{employerName:'Acme Ltd',memberId:'MEM-1',withdrawalType:'Full'}};
  assert.equal(sumEntries([base,partial]).value,800);
  assert.equal(sumEntries([base,partial,full]).value,0);
});
test('fixed and recurring deposit illustrations use simple-interest assumptions', () => {
  assert.deepEqual(depositProjection('Fixed Deposit',10000,6,12),{invested:10000,interest:600,maturity:10600});
  assert.deepEqual(depositProjection('Recurring Dep.',1000,6,12),{invested:12000,interest:390,maturity:12390});
  assert.equal(depositProjection('Fixed Deposit',1000,0,12).maturity,1000);
  assert.throws(()=>depositProjection('Fixed Deposit',1000,'',12));
  assert.throws(()=>depositProjection('Recurring Dep.',1000,6,1.5));
});
test('category trade amounts use actual trade price and correctly apply charges', () => {
  assert.equal(tradeAmount('Gold / Silver',{quantity:2,pricePerGram:5000,charges:25},'Buy'),10025);
  assert.equal(tradeAmount('Crypto',{quantity:2,price:100,charges:3},'Sell'),197);
  assert.equal(tradeAmount('Bonds',{quantity:2,faceValue:1000,price:950,charges:5},'Buy'),1905);
  assert.throws(()=>tradeAmount('Bonds',{quantity:2,faceValue:1000},'Buy'));
  assert.throws(()=>tradeAmount('Crypto',{quantity:1,price:2,charges:3},'Sell'));
});

test('mutual fund entries derive NAV or units from amount', () => {
  assert.deepEqual(mutualFundFigures(1000, 20, ''), { nav: 20, units: 50 });
  assert.deepEqual(mutualFundFigures(1000, '', 50), { nav: 20, units: 50 });
  assert.deepEqual(mutualFundFigures(1000, '', ''), { nav: null, units: null });
});

test('sale proceeds do not replace the cost basis removed', () => {
  const summary = sumEntries([
    { type: 'Buy', amount: 1000, value: 1200 },
    { type: 'Sell', amount: 750, basisRemoved: 500, valueRemoved: 600 },
  ]);
  assert.deepEqual(summary, { invested: 500, value: 600, incomplete: false });
});

test('legacy disposals with missing values are marked incomplete', () => {
  const summary = sumEntries([{ type: 'Withdrawal', amount: 100 }]);
  assert.equal(summary.incomplete, true);
  assert.equal(summary.invested, 0);
});

test('zero value and zero disposal basis are preserved', () => {
  const summary = sumEntries([{ type: 'Buy', amount: 100, value: 0 }, { type: 'Sell', amount: 5, basisRemoved: 0, valueRemoved: 0 }]);
  assert.deepEqual(summary, { invested: 100, value: 0, incomplete: false });
});

test('interest and dividends increase recorded value without adding to invested principal', () => {
  const summary=sumEntries([
    {id:'i',type:'Interest',amount:125,value:125},
    {id:'d',type:'Dividends',amount:75,value:75},
  ]);
  assert.deepEqual(summary,{invested:0,value:200,incomplete:false});
});

test('real estate rent increases income value without increasing invested principal', () => {
  const summary=sumEntries([{category:'Real Estate',type:'Rent',amount:1500,value:1500}]);
  assert.deepEqual(summary,{invested:0,value:1500,incomplete:false});
});

test('LIC Total Premium Paid excludes maturity and withdrawal payouts', () => {
  const summary=sumEntries([
    {category:'LIC',type:'Premium',amount:1000,value:null},
    {category:'LIC',type:'Maturity',amount:5000,value:null},
    {category:'LIC',type:'Withdrawal',amount:300,value:null},
  ]);
  assert.equal(summary.invested,1000);
  assert.equal(summary.value,1000,'LIC value matches Total Premium Paid on Home and Portfolio, regardless of maturity or withdrawal amounts');
});

test('recurring deposit withdrawal can use its manually recorded remaining value', () => {
  const entries = [
    { id: 'deposit', category: 'Recurring Deposit', type: 'Deposit', date: '2026-12-01', amount: 3000, details: { bankName: 'Suryoday SFB', accountNumber: '5678' } },
    { id: 'interest', category: 'Recurring Deposit', type: 'Interest', date: '2026-12-02', amount: 100, details: { bankName: 'Suryoday SFB', accountNumber: '5678' } },
    { id: 'withdrawal', category: 'Recurring Deposit', type: 'Withdrawal', date: '2026-12-03', amount: 500, details: { bankName: 'Suryoday SFB', accountNumber: '5678', currentValue: 2500 } },
    { id: 'later-interest', category: 'Recurring Deposit', type: 'Interest', date: '2026-12-04', amount: 50, details: { bankName: 'Suryoday SFB', accountNumber: '5678' } },
  ];
  assert.equal(sumEntries(entries.slice(0, 3)).value, 2500);
  assert.equal(sumEntries(entries).value, 2550);
  assert.equal(sumEntries(entries.slice(0, 2)).value, 3100);
});

test('PPF current value is calculated from deposits, interest and withdrawals', () => {
  const summary = sumEntries([
    { category: 'PPF', type: 'Deposit', amount: 6000, value: 99999 },
    { category: 'PPF', type: 'Interest', amount: 20 },
    { category: 'PPF', type: 'Withdrawal', amount: 1000 },
  ]);
  assert.equal(summary.invested, 5000);
  assert.equal(summary.value, 5020);
});

test('PPF withdrawal uses its editable remaining value for the account balance', () => {
  const entries = [
    { id: 'ppf-deposit', category: 'PPF', type: 'Deposit', date: '2026-12-01', amount: 6000, details: { bankName: 'State Bank of India', accountNumber: '4763' } },
    { id: 'ppf-interest', category: 'PPF', type: 'Interest', date: '2026-12-02', amount: 20, details: { bankName: 'State Bank of India', accountNumber: '4763' } },
    { id: 'ppf-withdrawal', category: 'PPF', type: 'Withdrawal', date: '2026-12-03', amount: 1000, details: { bankName: 'State Bank of India', accountNumber: '4763', currentValue: 5000 } },
    { id: 'ppf-later-interest', category: 'PPF', type: 'Interest', date: '2026-12-04', amount: 25, details: { bankName: 'State Bank of India', accountNumber: '4763' } },
  ];
  assert.equal(sumEntries(entries.slice(0, 3)).value, 5000);
  assert.equal(sumEntries(entries).value, 5025);
});
