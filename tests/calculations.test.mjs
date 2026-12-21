import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sumEntries, mutualFundFigures, tradeAmount, depositProjection, epfContribution } from '../js/calculations.js';
test('EPF contribution sums employee and employer amounts without inventing interest', () => {
  assert.equal(epfContribution('1200.50','500'),1700.5);
  assert.throws(()=>epfContribution('','500'));
  assert.throws(()=>epfContribution(-1,500));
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
