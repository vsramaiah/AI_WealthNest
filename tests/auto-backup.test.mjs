import { test } from 'node:test';
import assert from 'node:assert/strict';
import { updateLocalSnapshot, readLocalSnapshot } from '../js/auto-backup.js';
test('local auto snapshot runs once per day and never replaces a snapshot with invalid data', () => {
  const store=new Map(), storage={getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,value)};
  const data={version:1,settings:{autoBackup:true},accounts:[],entries:[]};
  assert.equal(updateLocalSnapshot(storage,data,'2026-01-01'),true);
  assert.equal(updateLocalSnapshot(storage,data,'2026-01-01'),false);
  assert.throws(()=>updateLocalSnapshot(storage,{...data,entries:[{}]},'2026-01-02'));
  assert.equal(readLocalSnapshot(storage).day,'2026-01-01');
  assert.equal(updateLocalSnapshot(storage,data,'2026-01-02'),true);
});
