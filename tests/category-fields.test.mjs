import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entryFields, renderFields } from '../js/category-fields.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

test('every non-stock investment category has category-specific details', () => {
  for (const category of ['Mutual Fund','Gold / Silver','Fixed Deposit','Recurring Deposit','PPF','EPFO','NPS','Bonds','Crypto','LIC','Real Estate']) {
    assert.ok(entryFields[category]?.length, `${category} should have category-specific fields`);
  }
});

test('select fields render accessible labels and their category options', () => {
  const fields = renderFields(entryFields['Gold / Silver'], {}, escape);
  assert.match(fields, /Asset type \(optional\)/);
  assert.match(fields, /<option value="Gold"/);
  assert.match(fields, /<option value="Silver"/);
  assert.match(fields, /<option value="Physical"/);
});
