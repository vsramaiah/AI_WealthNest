import { test } from 'node:test';
import assert from 'node:assert/strict';
import { convertLegacyBackup } from '../js/legacy-import.js';
import { stockQuantities, sumEntries } from '../js/calculations.js';
import { validateBackup } from '../js/backup.js';
import { readFile } from 'node:fs/promises';
test('preserves original account and transaction data and flags sale basis as unknown', () => {
  const old = {wealthNestData:{masters:{mf:[{id:'fund',fundName:'Example'}]},transactions:[{id:'txn',category:'mf',rawData:{masterId:'fund',date:'2026-01-10',txnType:'REDEEM',amount:100}}]}};
  const result = convertLegacyBackup(old);
  assert.equal(result.accounts[0].id,'fund');
  assert.equal(result.entries[0].accountId,'fund');
  assert.equal(result.entries[0].type,'Sell');
  assert.equal(result.entries[0].basisRemoved,undefined);
  assert.deepEqual(result.entries[0].legacy,old.wealthNestData.transactions[0]);
});
test('migrates recurring schedule, status and account details', () => {
  const old={masters:{mf:[{id:'m',fundName:'Fund',folioNumber:'42',investmentType:'SIP',sipStartDate:'2026-01-12',sipDueDate:25,sipEndDate:'2026-12-31',status:'STOPPED'}],lic:[{id:'l',policyName:'Policy',startDate:'2026-02-10',paymentFrequency:'Quarterly'}]},transactions:[]};
  const {accounts}=convertLegacyBackup(old);
  assert.equal(accounts[0].dueDate,'2026-01-25'); assert.equal(accounts[0].frequency,'monthly');
  assert.equal(accounts[0].status,'CLOSED'); assert.equal(accounts[0].details.folioNumber,'42');
  assert.equal(accounts[1].frequency,'quarterly');
});
test('representative earlier backup converts and survives a JSON backup round trip', () => {
  const old={wealthNestData:{masters:{mf:[{id:'fund-1',fundName:'Example Fund',folioNumber:'123'}],fd:[],rd:[],lic:[],ppf:[]},transactions:[
    {id:'buy-1',category:'stocks',rawData:{tradeDate:'2025-01-12',txnType:'BUY',ticker:'ABC',quantity:10,pricePerShare:100,charges:5},calculated:{totalAmount:1005}},
    {id:'sell-1',category:'stocks',rawData:{tradeDate:'2025-03-02',txnType:'SELL',lineItems:[{ticker:'ABC',quantity:3,pricePerShare:120}],charges:2},calculated:{totalAmount:358}},
    {id:'sip-1',category:'mf',rawData:{masterId:'fund-1',date:'2025-04-01',txnType:'SIP',amount:500,nav:10}},
  ]}};
  const restored=JSON.parse(JSON.stringify(convertLegacyBackup(old)));
  assert.equal(restored.accounts[0].id,'fund-1');
  assert.equal(restored.entries[2].accountId,'fund-1');
  assert.deepEqual(stockQuantities(restored.entries.filter(e=>e.category==='Stocks')),[{ticker:'ABC',quantity:7}]);
  assert.equal(sumEntries(restored.entries).incomplete,true);
  assert.deepEqual(restored.entries[1].legacy,old.wealthNestData.transactions[1]);
});
test('rejects invalid dates and unsupported categories rather than discarding data', () => {
  assert.throws(()=>convertLegacyBackup({masters:{},transactions:[{category:'unknown',rawData:{date:'2026-01-01'}}]}));
  assert.throws(()=>convertLegacyBackup({masters:{},transactions:[{category:'mf',rawData:{}}]}));
  assert.throws(()=>convertLegacyBackup({masters:{},transactions:[{category:'mf',rawData:{date:'2026-02-30'}}]}));
});
test('fixture from earlier format passes current restore validation', async () => {
  const input=JSON.parse(await readFile(new URL('./fixtures/legacy-backup.json',import.meta.url),'utf8'));
  const converted=validateBackup(convertLegacyBackup(input));
  assert.equal(converted.entries.length,2);
  assert.equal(converted.accounts[0].frequency,'monthly');
  assert.deepEqual(stockQuantities(converted.entries.filter(e=>e.category==='Stocks')),[{ticker:'SAMPLE',quantity:2}]);
});
test('migrates EPF contributions and flags amounts that cannot be inferred', () => {
  const backup={masters:{},transactions:[{id:'e',category:'epf',rawData:{date:'2026-01-01',employeeContribution:1000,employerContribution:500}},{id:'b',category:'bonds',rawData:{date:'2026-01-01',faceValue:1000,quantity:2}}]};
  const data=convertLegacyBackup(backup);
  assert.equal(data.entries[0].amount,1500);
  assert.equal(data.entries[0].details.employeeContribution,1000);
  assert.equal(data.entries[1].amountNeedsReview,true);
  assert.equal(sumEntries(data.entries).incomplete,true);
});
