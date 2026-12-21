const categories = new Set(['Stocks','Mutual Fund','Gold / Silver','Fixed Deposit','Recurring Dep.','Recurring Deposit','PPF','EPFO','NPS','Bonds','LIC','Crypto','Real Estate']);
const types = new Set(['Buy','SIP','Lumpsum','Deposit','Interest','Dividend','Dividends','Premium','Maturity','Sell','Withdrawal','Rent']);
const frequencies = new Set(['once','weekly','monthly','quarterly','half-yearly','yearly']);

// Older WealthNest backups used the abbreviated recurring-deposit label.
export function normalizeCategoryNames(data) {
  let changed = false;
  for (const collection of [data?.accounts, data?.entries, data?.reminders, data?.valuations]) {
    if (!Array.isArray(collection)) continue;
    for (const record of collection) {
      if (record?.category === 'Recurring Dep.') {
        record.category = 'Recurring Deposit';
        changed = true;
      }
    }
  }
  return changed;
}

function dateValid(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return false;
  const [year,month,day] = value.split('-').map(Number), date = new Date(Date.UTC(year,month-1,day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month-1 && date.getUTCDate() === day;
}
function amountValid(value) { return value !== '' && value !== null && value !== undefined && Number.isFinite(Number(value)) && Number(value) >= 0; }
export function validateBackup(data) {
  if (!data || data.version !== 1 || !Array.isArray(data.entries) || !Array.isArray(data.accounts) || !data.settings || typeof data.settings !== 'object') throw Error('Invalid backup structure.');
  const ids = new Set();
  for (const account of data.accounts) {
    if (!account || typeof account.id !== 'string' || !account.id || ids.has(account.id) || !categories.has(account.category) || typeof account.name !== 'string' || !account.name.trim()) throw Error('Invalid or duplicate account.');
    if ((account.dueDate && !dateValid(account.dueDate)) || (account.endDate && !dateValid(account.endDate)) || (account.frequency && !frequencies.has(account.frequency)) || (account.frequency && account.frequency !== 'once' && !account.dueDate) || (account.endDate && (!account.dueDate || account.endDate < account.dueDate)) || (account.amount !== '' && account.amount != null && !amountValid(account.amount))) throw Error('Invalid account schedule or amount.');
    if (account.details != null && (typeof account.details !== 'object' || Array.isArray(account.details))) throw Error('Invalid account details.');
    ids.add(account.id);
  }
  ids.clear();
  for (const [index,entry] of data.entries.entries()) {
    const number=index+1;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw Error(`Transaction ${number} is not a valid record.`);
    if (typeof entry.id !== 'string' || !entry.id || ids.has(entry.id)) throw Error(`Transaction ${number} has a missing or duplicate ID.`);
    if (!categories.has(entry.category)) throw Error(`Transaction ${number} has an unsupported category: ${String(entry.category)}.`);
    if (typeof entry.title !== 'string') throw Error(`Transaction ${number} is missing its title.`);
    if (!dateValid(entry.date)) throw Error(`Transaction ${number} has an invalid date: ${String(entry.date)}.`);
    if (!types.has(entry.type)) throw Error(`Transaction ${number} has an unsupported type: ${String(entry.type)}.`);
    if (!amountValid(entry.amount)) throw Error(`Transaction ${number} has an invalid amount: ${String(entry.amount)}.`);
    for (const field of ['value','basisRemoved','valueRemoved']) if (entry[field] !== '' && entry[field] != null && !amountValid(entry[field])) throw Error(`Transaction ${number} has an invalid ${field} amount.`);
    if (entry.details != null && (typeof entry.details !== 'object' || Array.isArray(entry.details))) throw Error('Invalid transaction details.');
    if (entry.basket != null) {
      if (entry.category !== 'Stocks' || !['Buy','Sell','Dividend'].includes(entry.type) || !Array.isArray(entry.basket.lineItems) || !entry.basket.lineItems.length || !amountValid(entry.basket.charges)) throw Error('Invalid stock basket.');
      if (entry.basket.lineItems.some(item => !item || typeof item.ticker !== 'string' || !item.ticker.trim() || !amountValid(item.quantity) || Number(item.quantity) <= 0 || !amountValid(item.price) || Number(item.price) <= 0)) throw Error('Invalid stock basket item.');
    }
    ids.add(entry.id);
  }
  if (data.reminders != null && !Array.isArray(data.reminders)) throw Error('Invalid reminder list.');
  for (const reminder of data.reminders ?? []) {
    if (!reminder || typeof reminder.id !== 'string' || !reminder.id || typeof reminder.name !== 'string' || !reminder.name.trim() || !dateValid(reminder.dueDate) || !frequencies.has(reminder.frequency) || (reminder.endDate && (!dateValid(reminder.endDate) || reminder.endDate < reminder.dueDate)) || (reminder.amount !== '' && reminder.amount != null && !amountValid(reminder.amount)) || (reminder.category && !categories.has(reminder.category)) || typeof reminder.completed !== 'boolean') throw Error('Invalid reminder.');
  }
  if (data.valuations != null && !Array.isArray(data.valuations)) throw Error('Invalid valuation snapshot list.');
  const valuationIds = new Set(), valuationTargets = new Set();
  for (const snapshot of data.valuations ?? []) {
    if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot) || typeof snapshot.id !== 'string' || !snapshot.id || valuationIds.has(snapshot.id) || !dateValid(snapshot.date) || snapshot.month !== snapshot.date.slice(0,7) || !categories.has(snapshot.category) || typeof snapshot.targetKey !== 'string' || !snapshot.targetKey || typeof snapshot.targetLabel !== 'string' || !amountValid(snapshot.invested) || !amountValid(snapshot.value)) throw Error('Invalid valuation snapshot.');
    const key = `${snapshot.month}::${snapshot.category}::${snapshot.targetKey}`;
    if (valuationTargets.has(key)) throw Error('Duplicate valuation snapshot for the same holding and month.');
    valuationIds.add(snapshot.id);
    valuationTargets.add(key);
  }
  if (data.settings.lock && !/^[a-f0-9]{64}$/i.test(data.settings.pinHash ?? '')) throw Error('Backup has an invalid app-lock PIN.');
  return data;
}
