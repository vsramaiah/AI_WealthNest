// Shared portfolio and transaction calculations
function isOutflow(entry) { return entry.type === 'Sell' || entry.type === 'Withdrawal' }

// Category trade calculations: Gold / Silver, Bonds, and Crypto
export function tradeAmount(category, details, type) {
  const priceKey = {'Gold / Silver':'pricePerGram', Bonds:'price', Crypto:'price'}[category];
  if (!priceKey || !['Buy','Sell'].includes(type)) throw Error('Choose Buy or Sell for a trade calculation.');
  const quantity = Number(details.quantity), price = Number(details[priceKey]), charges = Number(details.charges || 0);
  if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(price) || price <= 0 || !Number.isFinite(charges) || charges < 0) throw Error('Enter positive quantity and trade price, and non-negative charges.');
  const gross = Math.round(quantity * price * 100), fee = Math.round(charges * 100);
  if (!Number.isSafeInteger(gross) || !Number.isSafeInteger(fee) || gross <= 0 || (type === 'Sell' && fee >= gross)) throw Error('Check the trade values and charges.');
  return (gross + (type === 'Sell' ? -fee : fee)) / 100;
}

// Fixed income calculations: approximate simple-interest illustrations.
export function depositProjection(category, amount, rate, months) {
  const normalizedCategory = category === 'Recurring Dep.' ? 'Recurring Deposit' : category;
  if (!['Fixed Deposit','Recurring Deposit'].includes(normalizedCategory)) throw Error('Choose a fixed or recurring deposit.');
  if ([amount, rate, months].some(v => v === '' || v == null)) throw Error('Enter amount, annual rate and tenure.');
  const principal = Number(amount), annual = Number(rate), tenure = Number(months);
  if (!Number.isFinite(principal) || principal <= 0 || !Number.isFinite(annual) || annual < 0 || !Number.isSafeInteger(tenure) || tenure <= 0) throw Error('Enter a positive amount, non-negative rate and whole number of months.');
  const invested = normalizedCategory === 'Fixed Deposit' ? principal : principal * tenure;
  const interest = normalizedCategory === 'Fixed Deposit' ? principal * annual * tenure / 1200 : principal * tenure * (tenure + 1) * annual / 2400;
  if (!Number.isSafeInteger(Math.round((invested + interest) * 100))) throw Error('The projected amount is too large.');
  return { invested: Math.round(invested * 100) / 100, interest: Math.round(interest * 100) / 100, maturity: Math.round((invested + interest) * 100) / 100 };
}

// EPFO calculations
export function epfContribution(employee, employer) {
  if ([employee, employer].some(v => v === '' || v == null || !Number.isFinite(Number(v)) || Number(v) < 0)) throw Error('Enter non-negative employee and employer contributions.');
  const paise = Math.round(Number(employee) * 100) + Math.round(Number(employer) * 100);
  if (!Number.isSafeInteger(paise) || paise <= 0) throw Error('Enter a positive total contribution.');
  return paise / 100;
}

// Mutual Fund calculations
// Derive the missing figure when exactly one of NAV or units is provided.
export function mutualFundFigures(amount, nav, units) {
  const a = Number(amount), n = Number(nav), u = Number(units);
  return {
    nav: n > 0 ? n : (a > 0 && u > 0 ? a / u : null),
    units: u > 0 ? u : (a > 0 && n > 0 ? a / n : null),
  };
}

export function calculateMutualFundTransaction(amount, nav, units, charges, type) {
  if (!['Lumpsum','SIP','Sell'].includes(type)) throw Error('Choose Lumpsum, SIP or Sell.');
  const enteredAmount = amount === '' || amount == null ? NaN : Number(amount), fee = Number(charges || 0);
  let gross = type === 'Sell' && Number(nav) > 0 && Number(units) > 0 ? Number(nav) * Number(units) : enteredAmount + (type === 'Sell' ? fee : 0);
  if(type==='Sell'){
    const n=Number(nav),u=Number(units),hasAmount=Number.isFinite(enteredAmount)&&enteredAmount>0,hasNav=Number.isFinite(n)&&n>0,hasUnits=Number.isFinite(u)&&u>0;
    if((hasAmount?1:0)+(hasNav?1:0)+(hasUnits?1:0)<2)throw Error('Enter any two of Amount, NAV and Units.');
    if(hasAmount&&hasNav&&hasUnits&&Math.abs(enteredAmount-(n*u-fee))>0.01)throw Error('Amount must equal NAV × Units minus Charges. Please correct the values.');
    if(hasAmount&&hasNav&&!hasUnits)units=(enteredAmount+fee)/n;
    if(hasAmount&&hasUnits&&!hasNav)nav=(enteredAmount+fee)/u;
    if(hasNav&&hasUnits&&!hasAmount)gross=n*u;
  }
  if (!Number.isFinite(gross) || gross <= 0 || !Number.isFinite(fee) || fee < 0) throw Error('Enter a positive amount and non-negative charges.');
  if (type === 'Sell' && fee >= gross) throw Error('Charges must be less than the sale amount.');
  for (const figure of [nav, units]) if (figure !== '' && figure != null && (!Number.isFinite(Number(figure)) || Number(figure) <= 0)) throw Error('NAV and units must be greater than zero when entered.');
  const signedFee = type === 'Sell' ? -fee : fee;
  return {
    gross: Math.round(gross * 100) / 100,
    charges: Math.round(fee * 100) / 100,
    amount: Math.round((gross + signedFee) * 100) / 100,
    ...mutualFundFigures(gross, nav, units),
  };
}

// Shared portfolio valuation calculations
// A disposal reduces holdings by the amounts the user records, not by its proceeds.
function entryAmounts(entry) {
  if (entry.category === 'LIC') {
    const amount = Number(entry.amount) || 0;
    return {
      invested: entry.type === 'Premium' ? amount : 0,
      value: entry.type === 'Premium' ? amount : 0,
      incomplete: Boolean(entry.amountNeedsReview),
    };
  }
  if (isOutflow(entry)) {
    const basis = Number(entry.basisRemoved);
    const hasBasis = entry.basisRemoved != null && entry.basisRemoved !== '';
    const hasValueRemoved = entry.valueRemoved != null && entry.valueRemoved !== '';
    const isMutualFundSale = entry.category === 'Mutual Fund';
    const isCostBasedSale = entry.category === 'Stocks';
    const isCashflowWithdrawal = ['Fixed Deposit','Recurring Deposit','PPF','EPFO'].includes(entry.category) && entry.type === 'Withdrawal';
    const value = isCostBasedSale ? basis : isMutualFundSale || isCashflowWithdrawal ? Number(entry.amount) : (hasValueRemoved ? Number(entry.valueRemoved) : NaN);
    return {
      invested: isMutualFundSale || isCashflowWithdrawal ? -(Number(entry.amount) || 0) : Number.isFinite(basis) && hasBasis ? -basis : 0,
      value: Number.isFinite(value) ? -value : 0,
      incomplete: Boolean(entry.amountNeedsReview) || (isCostBasedSale && !hasBasis) || (!isCostBasedSale && !isMutualFundSale && !isCashflowWithdrawal && (!hasBasis || !hasValueRemoved)),
    };
  }
  // These categories track value from recorded cash flows because their forms
  // do not provide a reliable per-transaction market valuation. Deposits,
  // purchases and explicitly recorded interest add value; the outflow branch
  // above subtracts withdrawals and sales.
  if (['Mutual Fund','Fixed Deposit','Recurring Deposit','PPF','EPFO'].includes(entry.category)) {
    const amount = Number(entry.amount) || 0;
    return {
      invested: entry.type === 'Interest' ? 0 : amount,
      value: amount,
      incomplete: Boolean(entry.amountNeedsReview),
    };
  }
  // Amount is the transaction flow, not a current valuation. Only include a
  // holding value when the user entered one explicitly.
  if (entry.type === 'Interest' || entry.type === 'Dividends' || entry.type === 'Dividend' || entry.type === 'Rent') {
    return { invested: 0, value: entry.valueNeedsReview ? 0 : Number(entry.value) || 0, incomplete: Boolean(entry.amountNeedsReview) };
  }
  return { invested: Number(entry.amount) || 0, value: entry.valueNeedsReview ? 0 : Number(entry.value) || 0, incomplete: Boolean(entry.amountNeedsReview) };
}

export function sumEntries(entries) {
  const result = { invested: 0, value: 0, incomplete: false };
  const recurringAccounts = new Map();
  const ordered = entries.map((entry, index) => ({ entry, index })).sort((a, b) => String(a.entry.date || '').localeCompare(String(b.entry.date || '')) || a.index - b.index);
  for (const { entry, index } of ordered) {
    const amounts = entryAmounts(entry);
    result.invested += amounts.invested;
    result.incomplete ||= amounts.incomplete;
    if (entry.category === 'EPFO') {
      const employer = String(entry.details?.employerName || '').trim().toLocaleLowerCase();
      const member = String(entry.details?.memberId || '').trim().toLocaleLowerCase();
      const account = String(entry.details?.accountNumber || '').trim().toLocaleLowerCase();
      const accountKey = employer || member || account ? `${employer}::${member || `account:${account}`}` : `entry:${entry.id || index}`;
      const currentValue = entry.details?.currentValue;
      if (entry.type === 'Withdrawal' && entry.details?.withdrawalType === 'Full') {
        recurringAccounts.set('EPFO:' + accountKey, 0);
      } else if (entry.type === 'Withdrawal' && currentValue !== '' && currentValue != null && Number.isFinite(Number(currentValue)) && Number(currentValue) >= 0) {
        recurringAccounts.set('EPFO:' + accountKey, Number(currentValue));
      } else {
        recurringAccounts.set('EPFO:' + accountKey, (recurringAccounts.get('EPFO:' + accountKey) || 0) + amounts.value);
      }
      continue;
    }
    if (!['Recurring Deposit', 'PPF'].includes(entry.category)) {
      result.value += amounts.value;
      continue;
    }
    const bank = String(entry.details?.bankName || '').trim().toLocaleLowerCase();
    const account = String(entry.details?.accountNumber || '').trim();
    const accountKey = bank || account ? bank + '::' + account : 'entry:' + (entry.id || index);
    const key = entry.category + ':' + accountKey;
    const currentValue = entry.details?.currentValue;
    if (entry.type === 'Withdrawal' && currentValue !== '' && currentValue != null && Number.isFinite(Number(currentValue)) && Number(currentValue) >= 0) {
      recurringAccounts.set(key, Number(currentValue));
    } else {
      recurringAccounts.set(key, (recurringAccounts.get(key) || 0) + amounts.value);
    }
  }
  result.value += [...recurringAccounts.values()].reduce((sum, value) => sum + value, 0);
  return result;
}

// Stocks calculations: basket totals, fee allocation, and held share quantities
// Amounts are rounded to paise. Shared charges are allocated by gross trade value.
export function calculateBasket(items, charges, type) {
  if (!Array.isArray(items) || !items.length || !['Buy','Sell','Dividend'].includes(type)) throw Error('Add at least one stock and choose Buy, Sell or Dividend.');
  const fee=Number(charges);
  if (!Number.isFinite(fee) || fee<0) throw Error('Charges must be zero or more.');
  const rows=items.map(item=>{
    const ticker=String(item.ticker??'').trim(),stockName=String(item.stockName??'').trim();
    const quantity=Number(item.quantity),price=Number(item.price);
    if(!ticker||!Number.isFinite(quantity)||quantity<=0||!Number.isFinite(price)||price<=0) throw Error('Each stock needs a ticker, positive quantity and price.');
    return {ticker,stockName,quantity,price,grossPaise:Math.round(quantity*price*100)};
  });
  const grossPaise=rows.reduce((sum,row)=>sum+row.grossPaise,0),chargePaise=Math.round(fee*100);
  if(!grossPaise||(type!=='Buy'&&chargePaise>grossPaise)) throw Error('Check the trade values and charges.');
  let remainder=chargePaise,remainingGross=grossPaise;
  const lineItems=rows.map((row,index)=>{
    const allocated=index===rows.length-1?remainder:Math.min(remainder,Math.round(remainder*row.grossPaise/remainingGross));
    remainder-=allocated;remainingGross-=row.grossPaise;
    const signedCharges=type==='Buy'?allocated:-allocated;
    return {ticker:row.ticker,stockName:row.stockName,quantity:row.quantity,price:row.price,gross:row.grossPaise/100,charges:allocated/100,amount:(row.grossPaise+signedCharges)/100};
  });
  const signedCharges=type==='Buy'?chargePaise:-chargePaise;
  return {gross:grossPaise/100,charges:chargePaise/100,amount:(grossPaise+signedCharges)/100,lineItems};
}

export function stockQuantities(entries) {
  const quantities=new Map();
  for(const entry of entries){
    if(entry.type==='Dividend'||entry.type==='Dividends'||entry.type==='Interest') continue;
    const sign=entry.type==='Sell'||entry.type==='Withdrawal'?-1:1;
    const raw=entry.legacy?.rawData??entry.legacy?.fields;
    const legacyLines=raw?(Array.isArray(raw.lineItems)&&raw.lineItems.length?raw.lineItems:[raw]):[];
    for(const item of entry.basket?.lineItems??legacyLines){
      const ticker=String(item.ticker??'').trim().toUpperCase(),quantity=Number(item.quantity);
      if(ticker&&Number.isFinite(quantity)&&quantity>0) quantities.set(ticker,(quantities.get(ticker)??0)+sign*quantity);
    }
  }
  return [...quantities].map(([ticker,quantity])=>({ticker,quantity})).sort((a,b)=>a.ticker.localeCompare(b.ticker));
}
