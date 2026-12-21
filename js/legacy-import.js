const names = { stocks:'Stocks', mf:'Mutual Fund', goldSilver:'Gold / Silver', fd:'Fixed Deposit', rd:'Recurring Deposit', ppf:'PPF', epf:'EPFO', nps:'NPS', bonds:'Bonds', lic:'LIC', crypto:'Crypto', realEstate:'Real Estate' };
const number = value => Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : 0;
const text = value => typeof value === 'string' ? value : '';
const validDate = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text(value))) return '';
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? value : '';
};
function schedule(category, item) {
  const start = validDate(item.sipStartDate || item.startDate || item.maturityDate);
  const day = Number(category === 'mf' ? item.sipDueDate : item.autoDebitDay);
  let dueDate = start;
  if (start && Number.isInteger(day) && day >= 1 && day <= 31) {
    const [year, month] = start.split('-').map(Number);
    dueDate = `${start.slice(0,8)}${String(Math.min(day,new Date(Date.UTC(year,month,0)).getUTCDate())).padStart(2,'0')}`;
  }
  const freq = String(item.paymentFrequency ?? '').toLowerCase();
  const recurring = (category === 'mf' && (item.transactionType ?? item.investmentType) === 'SIP') || category === 'rd' || category === 'ppf';
  return { dueDate, scheduleDay:Number.isInteger(day) && day >= 1 && day <= 31 ? day : null, frequency: category === 'lic' && ['monthly','quarterly','yearly'].includes(freq) ? freq : recurring ? 'monthly' : 'once', endDate:validDate(item.sipEndDate) };
}
function legacyAmount(txn, raw) {
  const direct = txn.calculated?.totalAmount ?? txn.calculated?.totalValue ?? raw.amount ?? raw.depositAmount ?? raw.purchaseValue;
  if (direct !== undefined && direct !== null && direct !== '' && Number.isFinite(Number(direct))) return {amount:Math.abs(Number(direct)), amountNeedsReview:false};
  if (txn.category === 'epf' && (raw.employeeContribution !== undefined || raw.employerContribution !== undefined)) return {amount:number(raw.employeeContribution)+number(raw.employerContribution),amountNeedsReview:false};
  // Missing trade prices cannot be safely inferred from face value or balances.
  return {amount:0,amountNeedsReview:true};
}

// Preserve original records for review; derived balances from the old app are not trusted as current values.
export function convertLegacyBackup(backup) {
  const source = backup?.wealthNestData ?? backup;
  if (!source || typeof source !== 'object' || !Array.isArray(source.transactions) || !source.masters || typeof source.masters !== 'object' || Array.isArray(source.masters)) throw Error('Not an earlier WealthNest backup.');
  const accounts = [];
  for (const [category, records] of Object.entries(source.masters)) {
    if (!Array.isArray(records) || (!names[category] && records.length)) throw Error('Unsupported account category in earlier backup.');
    if (!names[category]) continue;
    for (const item of records) {
      if (!item || typeof item !== 'object') throw Error('Invalid account in earlier backup.');
      const id = text(item.id) || crypto.randomUUID();
      const details = Object.fromEntries(['folioNumber','platform','investmentType','bankName','accountNumber','policyNumber','insurer','sumAssured','interestRate','tenureMonths','maturityDate','employerName','uanNumber','memberId','joiningDate','exitDate','pranNumber','tier','scheme','issuer','couponRate','couponPaymentDate','symbol','network','exchange'].filter(key=>item[key]!=null).map(key=>[key,item[key]]));
      accounts.push({id, category:names[category], name:text(item.fundName || item.policyName || item.bankName || item.employerName || item.scheme || item.bondName || item.coinName) || names[category], ...schedule(category,item), status:['STOPPED','CLOSED','REDEEMED'].includes(String(item.status).toUpperCase())?'CLOSED':'ACTIVE', details, amount:number(item.sipAmount ?? item.monthlyDeposit ?? item.premiumAmount ?? item.depositAmount), legacy:item});
    }
  }
  const entries = source.transactions.map(txn => {
    if (!txn || typeof txn !== 'object' || !names[txn.category]) throw Error('Unsupported transaction category in earlier backup.');
    const raw = txn.rawData ?? txn.fields ?? {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid transaction in earlier backup.');
    const type = text(raw.txnType || raw.transactionType).toUpperCase();
    const convertedType = ({BUY:'Buy',INVEST:'Buy',LUMPSUM:'Buy',SIP:'SIP',DEPOSIT:'Deposit',PREMIUM:'Premium',SELL:'Sell',REDEEM:'Sell','TRANSFER OUT':'Withdrawal','TRANSFER IN':'Deposit',INTEREST:'Deposit'})[type] || 'Buy';
    const date = validDate(raw.tradeDate || raw.date || raw.purchaseDate || raw.startDate);
    if (!date) throw Error('A transaction has no valid date. The backup was not changed.');
    const {amount,amountNeedsReview} = legacyAmount(txn,raw);
    const details = Object.fromEntries(['ticker','broker','exchange','quantity','pricePerShare','charges','assetType','holdingType','pricePerGram','bankName','accountNumber','interestRate','tenureMonths','maturityDate','financialYear','employeeContribution','employerContribution','tier','scheme','faceValue','price','symbol','location','propertyType'].filter(key=>raw[key]!=null).map(key=>[key,raw[key]]));
    return {id:text(txn.id)||crypto.randomUUID(), category:names[txn.category], title:text(raw.batchLabel || raw.stockName || raw.fundName || raw.bankName || raw.policyName || raw.propertyName || raw.coinName || raw.bondName) || names[txn.category], accountId:text(raw.masterId), type:convertedType, date, amount, amountNeedsReview, value:amount, details, nav:raw.nav??'', units:raw.units??'', notes:text(raw.notes), legacy:txn};
  });
  return { version:1, name:'Investor', accounts, entries, settings:{reminders:true,lock:false,pinHash:''}, importedFromLegacy:true };
}
