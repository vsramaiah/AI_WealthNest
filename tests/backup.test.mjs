import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateBackup } from '../js/backup.js';
const valid = () => ({version:1,settings:{lock:false},accounts:[{id:'a',name:'Fund',category:'Mutual Fund'}],entries:[{id:'e',category:'Mutual Fund',title:'Deposit',type:'SIP',date:'2026-01-01',amount:100}]});
test('accepts valid backups and rejects corrupted data before overwrite', () => {
  assert.equal(validateBackup(valid()).entries.length,1);
  for (const edit of [x=>x.entries[0].date='2026-02-30',x=>x.entries[0].amount='oops',x=>x.entries.push({...x.entries[0]}),x=>x.accounts[0].frequency='weekly',x=>{x.settings.lock=true;x.settings.pinHash='bad'}]) {
    const data=valid(); edit(data); assert.throws(()=>validateBackup(data));
  }
});
test('rejects malformed stock baskets and invalid account schedules', () => {
  const data=valid(); data.entries[0]={id:'s',category:'Stocks',title:'Trade',type:'Buy',date:'2026-01-01',amount:10,basket:{charges:0,lineItems:[{ticker:'ABC',quantity:1,price:10}]}};
  assert.doesNotThrow(()=>validateBackup(data));
  data.entries[0].basket.lineItems[0].price='bad'; assert.throws(()=>validateBackup(data));
  const bad=valid(); bad.accounts[0].endDate='2026-02-01'; assert.throws(()=>validateBackup(bad));
});
