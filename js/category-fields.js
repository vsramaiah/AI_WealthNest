// Optional category details complement the shared transaction fields.
const options = values => values.map(value => [value,value]);

export const accountFields = {
  'Mutual Fund': [['folioNumber','Folio number'],['platform','Platform'],['investmentType','Investment type','select',options(['SIP','Lumpsum'])]],
  'Recurring Dep.': [['bankName','Bank'],['accountNumber','Account number (last 4 digits)'],['interestRate','Annual interest rate (%)','number'],['tenureMonths','Tenure (months)','number'],['maturityDate','Maturity date','date']],
  'LIC': [['policyNumber','Policy number'],['insurer','Insurer'],['sumAssured','Sum assured','number'],['maturityDate','Maturity date','date']],
  'PPF': [['bankName','Bank'],['accountNumber','Account number (last 4 digits)'],['interestRate','Annual interest rate (%)','number'],['maturityDate','Maturity date','date']],
  'EPFO': [['employerName','Employer'],['uanNumber','UAN'],['memberId','Member ID'],['joiningDate','Joining date','date'],['exitDate','Exit date','date']],
  'NPS': [['pranNumber','PRAN'],['tier','Tier','select',options(['Tier I','Tier II'])],['scheme','Scheme']],
  'Bonds': [['issuer','Issuer'],['couponRate','Coupon rate (%)','number'],['couponPaymentDate','Coupon date','date'],['maturityDate','Maturity date','date']],
  'Crypto': [['symbol','Symbol'],['network','Network'],['exchange','Exchange']],
};

export const entryFields = {
  'Mutual Fund': [['fundName','Fund name'],['folioNumber','Folio number'],['platform','Platform']],
  'Gold / Silver': [['assetType','Asset type','select',options(['Gold','Silver'])],['holdingType','Holding type','select',options(['Physical','ETF','Digital'])],['quantity','Quantity (grams)','number'],['pricePerGram','Price per gram','number'],['charges','Charges','number']],
  'Fixed Deposit': [['bankName','Bank'],['accountNumber','Account number (last 4 digits)'],['interestRate','Annual interest rate (%)','number'],['tenureMonths','Tenure (months)','number'],['startDate','Start date','date'],['maturityDate','Maturity date','date'],['payoutType','Interest payout','select',options(['At maturity','Monthly','Quarterly','Yearly'])]],
  'Recurring Dep.': [['bankName','Bank'],['accountNumber','Account number (last 4 digits)'],['interestRate','Annual interest rate (%)','number'],['tenureMonths','Tenure (months)','number'],['autoDebitDay','Auto-debit day (1–31)','number'],['startDate','Start date','date'],['maturityDate','Maturity date','date']],
  'PPF': [['bankName','Bank'],['accountNumber','Account number (last 4 digits)'],['financialYear','Financial year'],['interestRate','Annual interest rate (%)','number']],
  'EPFO': [['employerName','Employer name'],['uanNumber','UAN (last 4 digits)'],['memberId','Member ID'],['joiningDate','Joining date','date'],['exitDate','Exit date','date'],['employeeContribution','Employee contribution','number'],['employerContribution','Employer contribution','number']],
  'NPS': [['pranNumber','PRAN'],['tier','Tier','select',options(['Tier I','Tier II'])],['scheme','Scheme']],
  'Bonds': [['bondName','Bond name'],['issuer','Issuer'],['faceValue','Face value per bond','number'],['quantity','Quantity','number'],['price','Trade price per bond','number'],['couponRate','Coupon rate (%)','number'],['couponPaymentDate','Next coupon date','date'],['purchaseDate','Purchase date','date'],['maturityDate','Maturity date','date'],['charges','Charges','number']],
  'Crypto': [['coinName','Coin name'],['symbol','Symbol'],['network','Network'],['exchange','Wallet or exchange'],['quantity','Quantity','number'],['price','Trade price','number'],['charges','Transaction fee','number']],
  'LIC': [['policyName','Policy name'],['policyNumber','Policy number'],['paymentFrequency','Premium frequency','select',options(['Monthly','Quarterly','Half-yearly','Yearly'])],['startDate','Policy start date','date'],['maturityDate','Maturity date','date'],['sumAssured','Sum assured','number'],['nominee','Nominee']],
  'Real Estate': [['propertyName','Property name'],['propertyType','Property type','select',options(['Residential','Commercial','Land','Other'])],['purchaseDate','Purchase date','date'],['ownershipPercent','Ownership (%)','number'],['location','Location']],
};

export function renderFields(fields, values, escape) {
  return (fields ?? []).map(([name,label,type='text',choices=[]]) => {
    const id=`detail-${name}`, value=values?.[name] ?? '';
    const control=type==='select'
      ? `<select id="${id}" name="detail_${name}"><option value="">Select ${escape(label.toLowerCase())}</option>${choices.map(([choiceLabel,choiceValue])=>`<option value="${escape(choiceValue)}" ${String(value)===String(choiceValue)?'selected':''}>${escape(choiceLabel)}</option>`).join('')}</select>`
      : `<input id="${id}" name="detail_${name}" type="${type}" ${type==='number'?'min="0" step="any"':'maxlength="150"'} value="${escape(value)}">`;
    return `<label for="${id}">${escape(label)} (optional)${control}</label>`;
  }).join('');
}
