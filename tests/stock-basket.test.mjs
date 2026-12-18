import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateBasket, stockQuantities } from '../js/calculations.js';
test('aggregates bought and sold quantities across baskets', () => {
  assert.deepEqual(stockQuantities([{type:'Buy',basket:{lineItems:[{ticker:'abc',quantity:5}]}},{type:'Sell',basket:{lineItems:[{ticker:'ABC',quantity:2}]}}]),[{ticker:'ABC',quantity:3}]);
});
test('includes earlier single-stock and basket records including transfers out', () => {
  const entries = [{type:'Buy',legacy:{rawData:{ticker:'abc',quantity:5}}},{type:'Withdrawal',legacy:{fields:{lineItems:[{ticker:'ABC',quantity:2},{ticker:'XYZ',quantity:1}]}}}];
  assert.deepEqual(stockQuantities(entries),[{ticker:'ABC',quantity:3},{ticker:'XYZ',quantity:-1}]);
});
test('allocates shared charges and subtracts them from sale proceeds', () => {
  const items = [{ticker:'AAA',quantity:2,price:100},{ticker:'BBB',quantity:1,price:100}];
  const buy = calculateBasket(items, 3, 'Buy'), sell = calculateBasket(items, 3, 'Sell');
  assert.equal(buy.amount,303); assert.deepEqual(buy.lineItems.map(x=>x.charges),[2,1]);
  assert.equal(sell.amount,297); assert.deepEqual(sell.lineItems.map(x=>x.amount),[198,99]);
});
test('rounding never allocates negative charges', () => {
  const basket=calculateBasket(Array.from({length:5},(_,i)=>({ticker:String(i),quantity:1,price:1})),0.02,'Buy');
  assert.equal(Math.round(basket.lineItems.reduce((s,x)=>s+x.charges,0)*100),2);
  assert.ok(basket.lineItems.every(x=>x.charges>=0));
});
test('rejects invalid lines and charges exceeding sale proceeds', () => {
  assert.throws(()=>calculateBasket([{ticker:'X',quantity:0,price:2}],0,'Buy'));
  assert.throws(()=>calculateBasket([{ticker:'X',quantity:1,price:2}],3,'Sell'));
});
