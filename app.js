import { sumEntries, mutualFundFigures, calculateMutualFundTransaction, tradeAmount, depositProjection, epfContribution, calculateBasket, stockQuantities } from './calculations.js?v=10';

import { ascendingLedger, icon } from './icons.js?v=109';

import { nextDueDate } from './reminders.js';

import { convertLegacyBackup } from './legacy-import.js';

import { validateBackup, normalizeCategoryNames } from './backup.js?v=5';

import { entryFields, renderFields } from './category-fields.js?v=6';

import { supportsBackupFolder, getBackupFolder, saveBackupFolder, forgetBackupFolder, writeBackupToFolder } from './backup-folder.js';

function syncNavigationViewportWidth(){document.documentElement.style.setProperty('--viewport-scrollbar-width',`${Math.max(0,window.innerWidth-document.documentElement.clientWidth)}px`)}

syncNavigationViewportWidth();

window.addEventListener('resize',syncNavigationViewportWidth,{passive:true});

window.addEventListener('scroll',()=>{if(lastRenderedRoute)lastRenderedRoute.scrollY=window.scrollY},{passive:true});

const KEY = 'wealthnest-manual-v1';

const WELCOME_KEY = 'wealthnest-welcome-seen-v1';

const BACKUP_STATUS_KEY = 'wealthnest-manual-backup-at';

const categoryData = [

 ['Stocks','Market','category_stocks','#00B8F4','#FFFFFF'],['Mutual Fund','Market','category_mutual_fund','#4F46E5','#FFFFFF'],['Gold / Silver','Real Assets','category_gold_silver','#2C3440','#FF9500'],['Fixed Deposit','Fixed Income','category_fixed_deposit','#00B2FF','#FFFFFF'],['Recurring Deposit','Fixed Income','category_recurring_deposit','#00C4B4','#FFFFFF'],['PPF','Fixed Income','category_ppf','linear-gradient(135deg,#6EE74E,#34C759)','#FFFFFF'],['EPFO','Fixed Income','category_epfo','#B455F5','#FFFFFF'],['NPS','Fixed Income','category_nps','#00B86B','#FFFFFF'],['Bonds','Fixed Income','category_bonds','#FF9500','#FFFFFF'],['LIC','Insurance','category_lic','#E11D48','#FFFFFF'],['Crypto','Market','category_crypto','#F7931A','#FFFFFF'],['Real Estate','Real Assets','category_real_estate','#38D456','#FFFFFF']

];

const categories = categoryData.map(([name,group,iconName,bg])=>[name,group,iconName,bg]);

const categoryVisuals = Object.fromEntries(categoryData.map(([name,,iconName,bg,fg])=>[name,{icon:iconName,bg,fg}]));

const groups = ['Market','Fixed Income','Real Assets','Insurance'];

const colors = ['#38D456','#00B86B','#232B38','#FF9500'];

const initial = () => ({version:1,name:'Investor',accounts:[],entries:[],reminders:[],valuations:[],settings:{reminders:true,lock:false,pinHash:''}});

let data; try { const raw = localStorage.getItem(KEY); data = raw ? JSON.parse(raw) : initial(); if (!Array.isArray(data.entries)||!Array.isArray(data.accounts)) throw Error(); data.reminders=Array.isArray(data.reminders)?data.reminders:[]; data.settings = {...initial().settings,...data.settings}; delete data.settings.autoBackup; if(normalizeCategoryNames(data)){try{localStorage.setItem(KEY,JSON.stringify(data))}catch{}} } catch { document.body.textContent='WealthNest data could not be read. Your stored data has not been changed.'; throw Error('Invalid stored data'); }

data.valuations=Array.isArray(data.valuations)?data.valuations.filter(snapshot=>snapshot&&typeof snapshot.id==='string'&&snapshot.id&&typeof snapshot.month==='string'&&/^\d{4}-\d{2}$/.test(snapshot.month)&&typeof snapshot.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(snapshot.date)&&snapshot.date.slice(0,7)===snapshot.month&&typeof snapshot.category==='string'&&categories.some(([name])=>name===snapshot.category)&&typeof snapshot.targetKey==='string'&&typeof snapshot.targetLabel==='string'&&Number.isFinite(Number(snapshot.invested))&&Number(snapshot.invested)>=0&&Number.isFinite(Number(snapshot.value))&&Number(snapshot.value)>=0):[];

let lastSavedData=JSON.stringify(data), backupDirectory=null;

let navigationHistory=[],lastRenderedRoute=null,restoringNavigation=false;

let settingsPage='';

let screen=(!localStorage.getItem(WELCOME_KEY)&&!data.accounts.length&&!data.entries.length)?'welcome':'home', mode='entry', filter='All', search='', masked=false, unlocked=!data.settings.lock, selected='', editingAccountId=null, editingEntryId=null, selectedTransactionId=null, detailCategory='', detailFund=null, detailStockTicker=null, detailBankAccount=null, calendarOffset=0, activitySort='Newest', activityFlow='All', activityDateRange='all', activityStartDate='', activityEndDate='', activityCategory='All', activityMonthOffset=0, showActivityFilters=false, lockAfterSetup=false, updateAvailable=false, editingReminderId=null, duplicateEntryMode=false;

const $ = selector => document.querySelector(selector);

function captureRoute(){return {screen,settingsPage,mode,selected,editingAccountId,editingEntryId,selectedTransactionId,detailCategory,detailFund:detailFund?{...detailFund}:null,detailStockTicker:detailStockTicker?{...detailStockTicker}:null,detailBankAccount:detailBankAccount?{...detailBankAccount}:null,duplicateEntryMode,scrollY:window.scrollY}}

function routeKey(route){const {scrollY,...state}=route;return JSON.stringify(state)}

function restoreRoute(route){screen=route.screen;settingsPage=route.settingsPage;mode=route.mode;selected=route.selected;editingAccountId=route.editingAccountId;editingEntryId=route.editingEntryId;selectedTransactionId=route.selectedTransactionId;detailCategory=route.detailCategory;detailFund=route.detailFund;detailStockTicker=route.detailStockTicker;detailBankAccount=route.detailBankAccount;duplicateEntryMode=route.duplicateEntryMode}

function goBack(){const route=navigationHistory.pop();if(!route){restoringNavigation=true;screen='home';settingsPage='';editingEntryId=null;editingAccountId=null;duplicateEntryMode=false;detailBankAccount=null;detailFund=null;detailStockTicker=null;render();restoringNavigation=false;return}restoringNavigation=true;restoreRoute(route);render();restoringNavigation=false;requestAnimationFrame(()=>window.scrollTo(0,Math.max(0,route.scrollY||0)))}

function openTransactionDetail(id){selectedTransactionId=id;screen='transaction-detail';render();requestAnimationFrame(()=>window.scrollTo(0,0))}

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

let activeDateInput=null,datePickerMonth=null;
let undoToastTimer=null,undoToastItems=[];

function renderUndoToast(){
  clearTimeout(undoToastTimer);
  undoToastItems=undoToastItems.filter(item=>item.expires>Date.now());
  const toast=document.querySelector('.wn-undo-toast');
  if(!undoToastItems.length){toast?.remove();undoToastTimer=null;return}
  const latest=undoToastItems.at(-1);
  const node=toast||document.createElement('div');node.className='wn-undo-toast';node.setAttribute('role','status');node.setAttribute('aria-live','polite');
  node.innerHTML=`<span>${esc(undoToastItems.length>1?`${undoToastItems.length} items deleted`:latest.message)}</span><button type="button" data-action="undo-delete" aria-label="Undo ${esc(latest.message.toLowerCase())}">Undo</button>`;
  if(!toast)document.body.append(node);
  const firstExpiry=Math.min(...undoToastItems.map(item=>item.expires));
  undoToastTimer=setTimeout(renderUndoToast,Math.max(0,firstExpiry-Date.now()));
}

function showUndoToast(message,undo){undoToastItems.push({message,undo,expires:Date.now()+5000});renderUndoToast()}

function clearUndoToasts(){clearTimeout(undoToastTimer);undoToastTimer=null;undoToastItems=[];document.querySelector('.wn-undo-toast')?.remove()}

function undoDelete(){
  undoToastItems=undoToastItems.filter(item=>item.expires>Date.now());
  const item=undoToastItems.pop();if(!item){renderUndoToast();return}renderUndoToast();item.undo();
}

function closeDatePicker(){document.querySelector('.wn-date-picker')?.remove();activeDateInput=null}

function openDatePicker(input){closeDatePicker();activeDateInput=input;const selected=input.value?new Date(`${input.value}T00:00:00`):new Date();datePickerMonth=new Date(selected.getFullYear(),selected.getMonth(),1);const picker=document.createElement('div');picker.className='wn-date-picker';picker.setAttribute('role','dialog');picker.setAttribute('aria-label','Choose date');document.body.append(picker);const draw=()=>{const year=datePickerMonth.getFullYear(),month=datePickerMonth.getMonth(),first=new Date(year,month,1),days=new Date(year,month+1,0).getDate(),today=new Date(),todayKey=`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`,selectedKey=input.value;picker.innerHTML=`<div class="wn-date-picker-head"><strong>${first.toLocaleDateString('en-US',{month:'long',year:'numeric'}).toUpperCase()}</strong><div class="wn-date-picker-nav"><button type="button" data-date-step="-1" aria-label="Previous month">${icon('chevron_left')}</button><button type="button" data-date-today>Today</button><button type="button" data-date-step="1" aria-label="Next month">${icon('chevron_right')}</button></div></div><div class="wn-date-picker-week">${['S','M','T','W','T','F','S'].map(day=>`<span>${day}</span>`).join('')}</div><div class="wn-date-picker-days">${'<span class="wn-date-empty"></span>'.repeat(first.getDay())}${Array.from({length:days},(_,i)=>{const day=i+1,key=`${year}-${String(month+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;return `<button type="button" data-date-value="${key}" class="${key===selectedKey?'is-selected':''} ${key===todayKey?'is-today':''}">${day}</button>`}).join('')}</div>`};draw();const rect=input.getBoundingClientRect(),width=picker.offsetWidth||340;picker.style.left=`${Math.max(8,Math.min(rect.left,innerWidth-width-8))}px`;picker.style.top=`${Math.min(rect.bottom+6,innerHeight-360)}px`;picker.addEventListener('click',ev=>{const step=ev.target.closest('[data-date-step]');if(step){datePickerMonth=new Date(datePickerMonth.getFullYear(),datePickerMonth.getMonth()+Number(step.dataset.dateStep),1);draw();return}if(ev.target.closest('[data-date-today]')){const n=new Date();choose(`${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,'0')}-${String(n.getDate()).padStart(2,'0')}`);return}const day=ev.target.closest('[data-date-value]');if(day)choose(day.dataset.dateValue)});function choose(value){input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));closeDatePicker()}}



const meta = name => categories.find(c => c[0]===name) || categories[0];

const badge = name => {const c=meta(name),v=categoryVisuals[name]||categoryVisuals.Stocks;return `<span class="badge" style="background:${v.bg};color:${v.fg}">${icon(v.icon)}</span>`};

const entryBadge = name => {const v=categoryVisuals[name]||categoryVisuals.Stocks;return `<span class="badge entry-badge" style="background:${v.bg};color:${v.fg}">${icon(v.icon)}</span>`};

const money = n => masked ? '₹••••••••' : new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(Number(n)||0);
const moneyFieldKeys=new Set(['amount','value','currentValue','depositAmount','charges','basisRemoved','valueRemoved','maturityAmount','sumAssured','faceValue','employeeContribution','employerContribution','pricePerGram','price','nav']);
const moneyFieldKey=name=>String(name||'').replace(/^detail_/,'');
const isMoneyField=field=>moneyFieldKeys.has(moneyFieldKey(field.name));
const parseMoney=value=>{const text=String(value??'').replace(/[₹,\s]/g,'');return text===''?NaN:Number(text)};
const moneyInputFormat=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:2,maximumFractionDigits:6});
function formatMoneyField(field){const raw=field.value;if(raw==='')return;const amount=parseMoney(raw);if(!Number.isFinite(amount))return;field.dataset.moneyRaw=String(raw).replace(/[₹,\s]/g,'');field.value=moneyInputFormat.format(amount)}
function normalizeMoneyField(field){if(field.dataset.moneyRaw!==undefined)field.value=field.dataset.moneyRaw;else field.value=String(field.value??'').replace(/[₹,\s]/g,'');delete field.dataset.moneyRaw}
function formatMoneyInputs(root){root?.querySelectorAll('input[type="number"],input[data-money-input]').forEach(field=>{if(!isMoneyField(field))return;field.type='text';field.inputMode='decimal';field.dataset.moneyInput='true';formatMoneyField(field)})}
function validateMoneyInputs(form){for(const field of form.querySelectorAll('input[data-money-input]')){if(field.value==='')continue;const value=parseMoney(field.value),min=field.min===''?-Infinity:Number(field.min),max=field.max===''?Infinity:Number(field.max);if(!Number.isFinite(value)||value<min||value>max){showAppMessage('Enter a valid monetary amount.');field.focus();return false}}return true}
function formValues(form){return Object.fromEntries([...new FormData(form)].map(([key,value])=>{if(!moneyFieldKeys.has(moneyFieldKey(key))||value==='')return[key,value];const amount=parseMoney(value);return[key,Number.isFinite(amount)?String(amount):value]}))}

const dateText = d => {if(!d)return 'Not set'; const x=new Date(d+'T00:00:00');return Number.isNaN(x.getTime())?'Not set':x.toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});};

let shareFontDataPromise=null;
async function shareFontData(){
  if(!shareFontDataPromise){
    const fontPaths=['fonts/Alata-Regular.ttf','fonts/InstrumentSans-Variable.ttf'];
    shareFontDataPromise=Promise.all(fontPaths.map(async path=>{
      const response=await fetch(new URL(path,document.baseURI));
      if(!response.ok)throw new Error(`Could not load local font: ${path}`);
      const bytes=new Uint8Array(await response.arrayBuffer());
      let binary='';
      for(let offset=0;offset<bytes.length;offset+=0x8000){
        binary+=String.fromCharCode(...bytes.subarray(offset,offset+0x8000));
      }
      return [new URL(path,document.baseURI).href,`data:font/ttf;base64,${btoa(binary)}`];
    })).then(Object.fromEntries).catch(error=>{
      shareFontDataPromise=null;
      throw error;
    });
  }
  return shareFontDataPromise;
}

async function transactionShareImage(){

  await document.fonts?.ready;

  const header=document.querySelector('#header'),main=document.querySelector('#main'),navigation=document.querySelector('#nav');

  if(!header||!main||!navigation)throw new Error('Transaction details are not available to capture.');

  const width=Math.max(320,Math.ceil(document.documentElement.clientWidth)),height=Math.ceil(header.getBoundingClientRect().height+main.scrollHeight+navigation.getBoundingClientRect().height+24);

  const app=document.createElement('div');app.className='app';app.append(header.cloneNode(true),main.cloneNode(true));

  const wrapper=document.createElement('div');wrapper.setAttribute('xmlns','http://www.w3.org/1999/xhtml');wrapper.className='share-capture';wrapper.style.width=`${width}px`;wrapper.style.height=`${height}px`;wrapper.append(app,navigation.cloneNode(true));

  const embeddedFonts=await shareFontData();
  const sourceCss=[...document.querySelectorAll('style')].map(node=>node.textContent).join('\n').replace(/url\((['\"]?)([^'\")]+)\1\)/g,(match,quote,path)=>{
    if(/^(data:|https?:|blob:)/i.test(path))return match;
    const url=new URL(path,document.baseURI).href;
    return `url(\"${embeddedFonts[url]||url}\")`;
  });

  const captureCss=`.share-capture{box-sizing:border-box;width:${width}px;height:${height}px;overflow:hidden;background:#F2F8F6;color:#232B38;font-family:'Instrument Sans',Arial,sans-serif}.share-capture .app{width:100%;max-width:none;min-height:0;margin:0 auto;padding:0}.share-capture #header{position:static!important;top:auto!important;width:100%;max-width:none}.share-capture #main{position:static!important;height:auto!important;max-height:none!important;min-height:0!important;overflow:visible!important;padding-bottom:24px!important}.share-capture #nav{position:static!important;inset:auto!important;transform:none!important;width:100%!important;max-width:none!important;margin:0!important;box-shadow:none!important}`;

  const serialized=new XMLSerializer().serializeToString(wrapper),css=(sourceCss+'\n'+captureCss).replace(/\]\]>/g,']]]]><![CDATA[>');

  const svg=`<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"${width}\" height=\"${height}\" viewBox=\"0 0 ${width} ${height}\"><foreignObject width=\"100%\" height=\"100%\"><div xmlns=\"http://www.w3.org/1999/xhtml\"><style><![CDATA[${css}]]></style>${serialized}</div></foreignObject></svg>`;
  const svgUrl=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}));

  try{
    const image=new Image(),loaded=new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error('Could not render the transaction image.'))});
    image.src=svgUrl;await loaded;
    const scale=Math.min(2,Math.max(1,window.devicePixelRatio||1)),canvas=document.createElement('canvas');
    canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
    const context=canvas.getContext('2d');if(!context)throw new Error('Image rendering is unavailable on this device.');
    context.scale(scale,scale);context.fillStyle='#F2F8F6';context.fillRect(0,0,width,height);context.drawImage(image,0,0,width,height);
    return await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Could not export the transaction image.')),'image/png'));
  }finally{URL.revokeObjectURL(svgUrl)}

}
async function shareTransactionImage(entry){

  const blob=await transactionShareImage(),filename=`wealthnest-transaction-${entry.date||today()}.png`,file=new File([blob],filename,{type:'image/png'});

  if(navigator.share&&navigator.canShare?.({files:[file]})){try{await navigator.share({title:'WealthNest transaction',text:entry.title||'Transaction details',files:[file]});return}catch(error){if(error.name==='AbortError')return}}

  const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);

}

const today = () => {const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const backupTimestamp = () => {const d=new Date(),part=value=>String(value).padStart(2,'0');return `${d.getFullYear()}${part(d.getMonth()+1)}${part(d.getDate())}T${part(d.getHours())}${part(d.getMinutes())}${part(d.getSeconds())}`};

function save(){try{const next=JSON.stringify(data);localStorage.setItem(KEY,next);lastSavedData=next;return true}catch{data=JSON.parse(lastSavedData);showAppMessage('Unable to save on this device. The previous saved data has been retained.');return false}}

function totals(){return sumEntries(data.entries)}

function portfolioSummary(entries){const summary=sumEntries(entries);const licPolicies=new Map();for(const entry of entries.filter(item=>item.category==='LIC')){const key=`${String(entry.details?.policyName||entry.title||'').trim().toLocaleLowerCase()}::${String(entry.details?.policyNumber||'').trim()}`;if(!licPolicies.has(key))licPolicies.set(key,Number(entry.value)||0)}if(licPolicies.size){summary.value+=Array.from(licPolicies.values()).reduce((sum,value)=>sum+value,0)-entries.filter(item=>item.category==='LIC').reduce((sum,item)=>sum+(Number(item.value)||0),0);summary.value=summary.invested}return summary}
function grouped(){return groups.map((group,i)=>{const entries=data.entries.filter(e=>meta(e.category)[1]===group);return {group,color:colors[i],entries,...portfolioSummary(entries)}})}

function portfolioAllocationChart(groupTotals,total){
  let offset=0;
  const percentages=groupTotals.map(group=>total>0?Math.max(0,group.value)/total*100:0);
  const segments=groupTotals.map((group,index)=>{
    const percent=percentages[index],start=offset;
    offset+=percent;
    return `<circle class="portfolio-donut-segment" cx="60" cy="60" r="46" fill="none" stroke="${group.color}" stroke-width="13" stroke-dasharray="${percent.toFixed(4)} ${(100-percent).toFixed(4)}" stroke-dashoffset="${(-start).toFixed(4)}" transform="rotate(-90 60 60)" pathLength="100" data-allocation-filter="${esc(group.group)}" role="button" tabindex="0" aria-label="Show ${esc(group.group)}, ${percent.toFixed(1)} percent" aria-pressed="${filter===group.group}"><title>Show ${esc(group.group)}</title></circle>`;
  }).join('');
  const selected=groupTotals.find(group=>group.group===filter);
  const centerTotal=selected?.value??total;
  return `<section class="card portfolio-allocation"><div class="portfolio-allocation-heading"><h2>Allocation by group</h2><p>Tap a segment to filter</p></div><div class="portfolio-allocation-content"><div class="portfolio-donut-wrap"><svg class="portfolio-donut" viewBox="0 0 120 120" role="group" aria-label="Portfolio allocation by asset group"><circle class="portfolio-donut-track" cx="60" cy="60" r="46" fill="none" stroke-width="13"></circle>${segments}</svg><div class="portfolio-donut-center"><span>${esc(selected?.group||'Portfolio')}</span><strong class="money">${masked?'•••':money(centerTotal)}</strong></div></div><div class="portfolio-allocation-legend">${groupTotals.map((group,index)=>`<button type="button" class="portfolio-allocation-item ${filter===group.group?'is-selected':''}" data-filter="${esc(group.group)}" aria-pressed="${filter===group.group}"><span class="portfolio-allocation-dot" style="background:${group.color}"></span><span class="portfolio-allocation-name">${esc(group.group)}</span><span class="portfolio-allocation-percent">${masked?'•••':`${percentages[index].toFixed(1)}%`}</span></button>`).join('')}</div></div></section>`;
}

function entryDisplayName(e){return ({'Mutual Fund':e.details?.fundName,'Recurring Deposit':e.details?.bankName,'Fixed Deposit':e.details?.bankName,'PPF':e.details?.bankName,'EPFO':e.details?.employerName,'LIC':e.details?.policyName,'Stocks':e.basket?.lineItems?.map(item=>item.stockName||item.ticker).filter(Boolean).join(', '),'Gold / Silver':e.details?.assetType,'Bonds':e.details?.bondName||e.details?.issuer,'Crypto':e.details?.assetName||e.details?.symbol,'Real Estate':e.details?.propertyName}[e.category]||e.title||e.category)}

function due(){if(!data.settings.reminders)return[];return data.reminders.filter(r=>!r.completed).map(r=>({...r,name:r.name||r.title,dueDate:r.dueDate,category:r.category||'Stocks',reminderType:'personal'})).filter(r=>r.dueDate).sort((a,b)=>a.dueDate.localeCompare(b.dueDate))}

function maturityRadar(){
  const maturityCategories=new Set(['Fixed Deposit','Recurring Deposit','Bonds','LIC','PPF']),todayKey=today(),[year,month,day]=todayKey.split('-').map(Number),endDate=new Date(year,month-1,day+90),endKey=`${endDate.getFullYear()}-${String(endDate.getMonth()+1).padStart(2,'0')}-${String(endDate.getDate()).padStart(2,'0')}`,items=new Map();
  for(const entry of data.entries){
    if(!maturityCategories.has(entry.category))continue;
    const date=maturityDateFor(entry);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(new Date(`${date}T00:00:00Z`).getTime())||new Date(`${date}T00:00:00Z`).toISOString().slice(0,10)!==date||date<todayKey||date>endKey)continue;
    let key;
    if(['Fixed Deposit','Recurring Deposit','PPF'].includes(entry.category)){const accountKey=bankAccountKey(entry);key=`${entry.category}:${accountKey==='::'?String(entry.details?.bankName||entry.title||entry.id).trim().toLocaleLowerCase():accountKey}`}
    else if(entry.category==='LIC')key=`LIC:${String(entry.details?.policyName||entry.title||entry.id||'Policy').trim().toLocaleLowerCase()}::${String(entry.details?.policyNumber||'').trim()}`;
    else key=`Bonds:${String(entry.details?.bondName||entry.details?.issuer||entry.title||entry.id||'Bond').trim().toLocaleLowerCase()}::${String(entry.details?.isin||entry.details?.bondNumber||'').trim()}`;
    const existing=items.get(key),item={key,category:entry.category,name:entryDisplayName(entry),date,amount:entry.details?.maturityAmount||'',entry};
    if(!existing||date<existing.date||(!existing.amount&&item.amount))items.set(key,item);
  }
  const upcoming=[...items.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.name.localeCompare(b.name));
  if(!upcoming.length)return '';
  const daysLeft=date=>{const [y,m,d]=date.split('-').map(Number);return Math.round((Date.UTC(y,m-1,d)-Date.UTC(year,month-1,day))/86400000)};
  return `<section class="card home-card maturity-radar-card"><div class="row home-card-header"><div><h2>Maturing in next 90 days</h2><p>From your saved investment details</p></div><span class="home-pill">${upcoming.length} due</span></div>${upcoming.map(item=>{const left=daysLeft(item.date);return `<div class="line maturity-radar-row">${badge(item.category)}<div class="line-main"><strong>${esc(item.name)}</strong><span class="muted">${esc(item.category)} · Matures ${dateText(item.date)}</span></div><div class="maturity-radar-value">${item.amount!==''?`<strong class="money">${money(item.amount)}</strong>`:''}<span>${left===0?'Today':`${left} days`}</span></div></div>`}).join('')}</section>`;
}

function valuationTargets(category){
  const entries=data.entries.filter(entry=>entry.category===category),targets=new Map();
  if(category==='Stocks'){
    for(const holding of stockBreakdown(entries).holdings){targets.set(`stock:${holding.ticker}`,{key:`stock:${holding.ticker}`,label:`${holding.ticker}${holding.name&&holding.name!==holding.ticker?` · ${holding.name}`:''}`})}
  }else for(const entry of entries){
    let key,label;
    if(category==='Mutual Fund'){const fund=mutualFundIdentity(entry);key=`fund:${fund.key}`;label=`${fund.name}${fund.folio!=='Not set'?` · Folio #${fund.folio}`:''}`}
    else if(['Recurring Deposit','Fixed Deposit','PPF','EPFO'].includes(category)){key=`account:${bankAccountKey(entry)}`;label=`${entry.details?.bankName||entry.details?.employerName||entry.title||'Account'}${bankAccountNumber(entry)?` · #${bankAccountNumber(entry)}`:''}`}
    else if(category==='LIC'){key=`policy:${String(entry.details?.policyName||entry.title||'Policy').trim().toLocaleLowerCase()}::${String(entry.details?.policyNumber||'').trim()}`;label=`${entry.details?.policyName||entry.title||'Policy'}${entry.details?.policyNumber?` · ${entry.details.policyNumber}`:''}`}
    else {label=entryDisplayName(entry);key=`holding:${String(label).trim().toLocaleLowerCase()}`}
    if(!targets.has(key))targets.set(key,{key,label});
  }
  return [{key:'all',label:'Entire category'},...targets.values()];
}

function valuationTargetOptions(category,selectedKey='all'){return valuationTargets(category).map(target=>`<option value="${esc(target.key)}" ${target.key===selectedKey?'selected':''}>${esc(target.label)}</option>`).join('')}

function valuationInvested(category,targetKey,date){
  const entries=data.entries.filter(entry=>entry.category===category&&entry.date<=date);
  if(targetKey==='all')return sumEntries(entries).invested;
  if(category==='Stocks'){
    const ticker=targetKey.slice(6),holdings=stockBreakdown(entries).holdings;
    return holdings.find(holding=>holding.ticker===ticker)?.costBasis||0;
  }
  const matches=entries.filter(entry=>{
    if(category==='Mutual Fund')return `fund:${mutualFundIdentity(entry).key}`===targetKey;
    if(['Recurring Deposit','Fixed Deposit','PPF','EPFO'].includes(category))return `account:${bankAccountKey(entry)}`===targetKey;
    if(category==='LIC'){const key=`policy:${String(entry.details?.policyName||entry.title||'Policy').trim().toLocaleLowerCase()}::${String(entry.details?.policyNumber||'').trim()}`;return key===targetKey}
    return `holding:${String(entryDisplayName(entry)).trim().toLocaleLowerCase()}`===targetKey;
  });
  return sumEntries(matches).invested;
}

function valuationHistory(){
  const months=new Map();
  for(const snapshot of data.valuations){const current=months.get(snapshot.month)||{month:snapshot.month,invested:0,value:0};current.invested+=Number(snapshot.invested)||0;current.value+=Number(snapshot.value)||0;months.set(snapshot.month,current)}
  const points=[...months.values()].sort((a,b)=>a.month.localeCompare(b.month)).slice(-6);
  if(!points.length)return '<div class="valuation-empty"><span>No monthly valuations recorded yet.</span><button class="home-pill" data-screen="valuation">Update valuation</button></div>';
  if(masked)return '<div class="valuation-empty"><span>Monthly valuation values are hidden.</span><button class="home-pill" data-screen="valuation">Update valuation</button></div>';
  const width=320,height=108,pad=12,max=Math.max(1,...points.flatMap(point=>[point.invested,point.value])),min=Math.min(0,...points.flatMap(point=>[point.invested,point.value])),range=Math.max(1,max-min),step=points.length>1?(width-pad*2)/(points.length-1):0;
  const coords=key=>points.map((point,index)=>`${(pad+step*index).toFixed(1)},${(height-pad-((point[key]-min)/range)*(height-pad*2)).toFixed(1)}`).join(' ');
  const monthLabel=month=>{const [year,m]=month.split('-').map(Number);return new Date(year,m-1,1).toLocaleDateString('en-IN',{month:'short'})};
  const latest=points.at(-1);
  return `<div class="valuation-chart-wrap"><svg class="valuation-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Invested and current value across ${points.length} recorded months"><polyline class="valuation-line-invested" points="${coords('invested')}"></polyline><polyline class="valuation-line-current" points="${coords('value')}"></polyline>${points.map((point,index)=>`<circle cx="${(pad+step*index).toFixed(1)}" cy="${(height-pad-((point.invested-min)/range)*(height-pad*2)).toFixed(1)}" r="2.5" class="valuation-point-invested"></circle><circle cx="${(pad+step*index).toFixed(1)}" cy="${(height-pad-((point.value-min)/range)*(height-pad*2)).toFixed(1)}" r="2.5" class="valuation-point-current"></circle>`).join('')}</svg><div class="valuation-month-labels">${points.map(point=>`<span>${esc(monthLabel(point.month))}</span>`).join('')}</div><div class="valuation-legend"><span><i class="is-invested"></i>Invested</span><span><i class="is-current"></i>Current value</span></div><div class="valuation-latest"><span>${esc(monthLabel(latest.month))} recorded</span><strong>${money(latest.value)}</strong></div></div>`;
}

function valuationForm(){
  const category=categories.find(([name])=>data.entries.some(entry=>entry.category===name))?.[0]||categories[0][0],date=today();
  if(!data.entries.length)return '<section class="card valuation-form-card"><h2>Update valuation</h2><p class="muted">Add an investment entry first, then record its monthly current value.</p></section>';
  const existing=data.valuations.slice().sort((a,b)=>b.date.localeCompare(a.date))[0],initialCategory=existing&&data.entries.some(entry=>entry.category===existing.category)?existing.category:category,initialDate=existing?.date||date,month=initialDate.slice(0,7),availableTargets=valuationTargets(initialCategory),initialTargetKey=existing?.category===initialCategory&&availableTargets.some(target=>target.key===existing.targetKey)?existing.targetKey:'all',saved=data.valuations.find(item=>item.month===month&&item.category===initialCategory&&item.targetKey===initialTargetKey);
  return `<section class="card valuation-form-card"><div class="valuation-form-heading"><span class="settings-navigation-icon">${icon('calendar_month')}</span><div><h2>Monthly snapshot</h2><p>Record a holding or category value for this month.</p></div></div><form id="valuation-form"><label>As of date<input name="date" type="date" value="${esc(initialDate)}" required></label><label>Category<select name="category" id="valuation-category">${categories.filter(([name])=>data.entries.some(entry=>entry.category===name)).map(([name])=>`<option value="${esc(name)}" ${name===initialCategory?'selected':''}>${esc(name)}</option>`).join('')}</select></label><label>Holding / scope<select name="targetKey" id="valuation-target">${valuationTargetOptions(initialCategory,initialTargetKey)}</select></label><label>Current value (₹)<input name="value" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Enter current value" value="${esc(saved?.value??'')}" required></label><p class="valuation-form-note">Invested amount is calculated from entries recorded up to this date. Save one category total or individual holdings per month; switching between them replaces the other snapshots for that category and month.</p><button class="primary valuation-submit" type="submit">Save monthly valuation</button></form></section>`;
}

function header(title){return screen==='home'?`<span class="brand-mark">${ascendingLedger}</span><div class="home-brand-copy"><h1>WealthNest</h1><p class="sub">Track. Invest. Grow.</p></div><div class="home-header-actions"><button class="home-update-action" data-action="update-app" aria-label="Update WealthNest" title="Update WealthNest" ${updateAvailable?'':'hidden'}>${icon('system_update_alt')}<span>Update</span></button><button class="home-lock-action" data-action="home-lock" aria-label="Lock WealthNest now" title="Lock now">${icon('lock')}</button></div>`:screen==='activity'||screen==='valuation'?`<button class="portfolio-back" data-action="back" aria-label="Go back">${icon('arrow_back')}</button><h1>${esc(title)}</h1>`:screen==='basket'?`<button class="portfolio-back" data-action="back" aria-label="Go back">${icon('arrow_back')}</button><h1>${esc(title)}</h1><span class="basket-header-badge">${icon('category_stocks')}<span>Stocks</span></span>`:screen==='form'&&mode==='entry'?`<button class="portfolio-back" data-action="back" aria-label="Go back">${icon('arrow_back')}</button><h1>${esc(title)}</h1><span class="basket-header-badge">${icon(categoryVisuals[selected]?.icon||'receipt_long')}<span>${esc(selected)}</span></span>`:`<button class="${screen==='portfolio'||screen==='add'||screen==='settings'||screen==='transaction-detail'?'portfolio-back':'plain'}" data-action="back" aria-label="Go back">${icon('arrow_back')}</button><h1>${esc(title)}</h1>`}

function nav(){return `<div class="nav-items">${[['home','house','Home'],['portfolio','pie_chart','Portfolio'],['add','circle_plus','Add'],['activity','receipt_text','Transactions'],['settings','settings','Settings']].map(([id,ic,label])=>`<button data-screen="${id}" aria-label="${label}" class="nav-item ${(screen===id||(screen==='transaction-detail'&&id==='activity'))?'active ':''}${id==='add'?'nav-add':''}">${id==='add'?`<span class="nav-add-disc">${icon(ic)}</span>`:icon(ic)}<span>${label}</span></button>`).join('')}</div>`}

function home(){

  const t=totals(), gs=grouped(), upcoming=due(), positiveTotal=gs.reduce((sum,g)=>sum+Math.max(0,g.value),0);

  return `<div class="home-screen"><div class="home-greeting"><div class="home-greeting-title"><h1>Hi, ${esc(data.name)}</h1><button class="home-edit" data-action="name" aria-label="Edit display name">${icon('edit')}</button></div><p>Your private wealth overview.</p></div>

  <section class="card hero home-hero"><div class="row"><span>PORTFOLIO VALUE</span><button class="home-visibility" data-action="mask" aria-label="${masked?'Show':'Hide'} portfolio values" aria-pressed="${masked}">${icon(masked?'visibility_off':'visibility')}</button></div><div class="money home-total">${money(t.value)}</div><p class="home-hero-caption">${data.entries.length} entries · ${gs.filter(g=>g.entries.length).length} asset groups</p>${data.importedFromLegacy?'':''}${t.incomplete?'':''}<div class="stats"><div class="stat"><span>Total invested</span><strong class="money">${money(t.invested)}</strong></div><div class="stat"><span>Next due date</span><strong class="home-date">${upcoming[0]?dateText(upcoming[0].dueDate):'—'}</strong></div></div></section>

  <section class="card home-card"><div class="row home-card-header"><div><h2>Asset allocation</h2><p>Distribution across 4 groups</p></div><button class="home-pill" data-screen="portfolio">View all</button></div><div class="home-allocation-bar" aria-label="Asset allocation">${gs.filter(g=>g.value>0).map(g=>`<span style="flex-grow:${g.value};background:${g.color}"></span>`).join('')}</div>${gs.map(g=>`<div class="home-allocation-row"><span class="home-dot" style="background:${g.color}"></span><div class="line-main"><strong>${g.group}</strong><span>${g.entries.length} entries</span></div><div class="right"><strong class="money">${money(g.value)}</strong><div class="home-percent">${masked?'•••':positiveTotal>0?(Math.max(0,g.value)/positiveTotal*100).toFixed(1)+'%':'0.0%'}</div></div></div>`).join('')}</section>

  <section class="card home-card home-valuation-card"><div class="row home-card-header"><div><h2>Monthly net worth</h2><p>Recorded snapshots · Invested vs current value</p></div><button class="home-pill" data-screen="valuation">Update valuation</button></div>${valuationHistory()}</section>${maturityRadar()}

  <section class="card home-card"><div class="row home-card-header"><h2>Upcoming due dates</h2><span class="home-pill">${upcoming.length} Due</span></div>${upcoming.length?upcoming.map(a=>`<div class="line">${badge(a.category)}<div class="line-main"><strong>${esc(a.name)}</strong><span class="muted">${dateText(a.dueDate)}</span></div><div class="home-due-value"><span class="money">${a.amount===''||a.amount==null?'':money(a.amount)}</span><span class="home-due-status ${a.dueDate<today()?'is-overdue':''}">${a.dueDate<today()?'Overdue':'Upcoming'}</span></div></div>`).join(''):`<div class="home-empty"><span class="home-empty-icon">${icon('event_available')}</span><strong>No upcoming due dates</strong><p>Add a SIP or maturity date to an account to track reminders here.</p></div>`}</section></div>`;

}

function welcome(){return `<section class="welcome-screen"><div class="welcome-context-pill"><span></span>Personal Investment Tracker</div><div class="welcome-art"><div class="welcome-art-glow"></div><div class="welcome-ledger-card">${ascendingLedger}</div><div class="welcome-preview-pill" aria-hidden="true"><span></span><i></i><i></i></div><div class="welcome-trust-badge"><span>${icon('pie_chart')}</span><div><b>Built around you</b><small>Private by design</small></div></div></div><div class="welcome-copy"><p class="welcome-eyebrow">YOUR WEALTH, YOUR WAY</p><h1>Welcome to <span>WealthNest</span></h1><p class="welcome-description">A calm place to track your investments, accounts, and important dates — all in one place.</p><div class="welcome-points"><div>${icon('edit')}<span>Track manually</span></div><div>${icon('verified_user')}<span>Stays on your device</span></div></div><button class="welcome-cta" data-action="get-started"><span>Get started</span>${icon('arrow_back')}</button><p class="welcome-footer">Track. Invest. Grow.</p></div></section>`}

function portfolio(){const gs=grouped(),t=totals(),positiveTotal=gs.reduce((sum,g)=>sum+Math.max(0,g.value),0);return `<div class="portfolio-screen"><section class="card portfolio-summary"><div class="row portfolio-summary-row"><div><p class="muted">Total portfolio value</p><div class="money big">${money(t.value)}</div></div><span class="portfolio-group-count">${gs.filter(g=>g.entries.length).length} groups</span></div><div class="chips portfolio-filters" aria-label="Filter asset groups">${['All','Market','Fixed Income','Real Assets','Insurance'].map(x=>`<button class="chip ${filter===x?'active':''}" data-filter="${x}" aria-pressed="${filter===x}">${x}</button>`).join('')}</div></section>${portfolioAllocationChart(gs,positiveTotal)}${gs.filter(g=>filter==='All'||filter===g.group).map(g=>`<section class="card portfolio-group"><div class="portfolio-group-head"><span class="home-dot" style="background:${g.color}"></span><h2>${g.group}</h2><span class="portfolio-percent">${masked?'•••':positiveTotal>0?(Math.max(0,g.value)/positiveTotal*100).toFixed(1)+'%':'0.0%'}</span><strong class="money">${money(g.value)}</strong></div><div class="portfolio-rows">${categories.filter(c=>c[1]===g.group).map(c=>{const entries=g.entries.filter(e=>e.category===c[0]);if(!entries.length)return '';const summary=portfolioSummary(entries);return `<div class="line">${badge(c[0])}<div class="line-main"><strong>${c[0]}</strong></div><span class="money">${money(c[0]==='LIC'?summary.invested:summary.value)}</span><button class="plain" data-detail-category="${esc(c[0])}" aria-label="View ${esc(c[0])} details">${icon('chevron_right')}</button></div>`}).join('')||'<p class="empty">No entries yet</p>'}</div></section>`).join('')}</div>`}

function calendar(){const now=new Date();const first=new Date(now.getFullYear(),now.getMonth()+calendarOffset,1);const year=first.getFullYear(),month=first.getMonth();const last=new Date(year,month+1,0).getDate();const key=(day)=>`${year}-${String(month+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;const start=key(1),end=key(last);const reminders=data.settings.reminders?[...data.accounts.filter(a=>a.status!=='CLOSED').map(a=>({...a,next:nextDueDate(a.dueDate,a.frequency||'once',start,a.endDate||'',a.scheduleDay),category:a.category})),...data.reminders.filter(r=>!r.completed).map(r=>({...r,name:r.name||r.title,category:r.category||'Stocks',next:r.dueDate}))].filter(a=>a.next&&a.next<=end):[];const entries=data.entries.filter(e=>e.date>=start&&e.date<=end);return `<section class="card"><div class="row"><button class="plain" data-calendar="-1" aria-label="Previous month">${icon('chevron_left')}</button><h2>${first.toLocaleDateString('en-IN',{month:'long',year:'numeric'})}</h2><button class="plain" data-calendar="1" aria-label="Next month">${icon('chevron_right')}</button></div><div class="calendar-grid">${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d=>`<span class="muted">${d}</span>`).join('')}${'<span></span>'.repeat(first.getDay())}${Array.from({length:last},(_,i)=>{const d=key(i+1),count=entries.filter(e=>e.date===d).length+reminders.filter(a=>a.next===d).length;return `<span class="calendar-day ${count?'has-events':''}">${i+1}${count?`<small>${count}</small>`:''}</span>`}).join('')}</div></section><section class="card"><h2>Due dates</h2>${reminders.map(a=>`<div class="line">${badge(a.category)}<div class="line-main"><strong>${esc(a.name)}</strong><span class="muted">${dateText(a.next)}</span></div><span class="money">${money(a.amount)}</span></div>`).join('')||'<p class="empty">No reminders this month.</p>'}</section><section class="card"><h2>Transactions</h2>${entries.map(e=>`<div class="line">${badge(e.category)}<div class="line-main"><strong>${esc(e.title)}</strong><span class="muted">${dateText(e.date)} · ${esc(e.type)}</span></div><span class="money">${money(e.amount)}</span></div>`).join('')||'<p class="empty">No transactions this month.</p>'}</section>`}

function mutualFundIdentity(entry){const name=String(entry.details?.fundName||'').trim(),folio=String(entry.details?.folioNumber||'').trim();return{key:name?`${name.toLocaleLowerCase()}::${folio}`:`entry:${entry.id}`,name:name||entry.title||'Unnamed fund',folio:folio||'Not set'}}

function bankAccountNumber(entry){const number=String(entry.details?.accountNumber||'').trim();if(number)return number;const bank=String(entry.details?.bankName||'').trim().toLocaleLowerCase(),numbers=[...new Set(data.entries.filter(item=>item.category===entry.category&&String(item.details?.bankName||'').trim().toLocaleLowerCase()===bank).map(item=>String(item.details?.accountNumber||'').trim()).filter(Boolean))];return numbers.length===1?numbers[0]:''}
function identifierHash(value){const text=String(value??'').trim();return text?`#${text}`:''}
function bankAccountKey(entry){return `${String(entry.details?.bankName||'').trim().toLocaleLowerCase()}::${bankAccountNumber(entry)}`}
function bankAccountDetail(entries,total,{includeSummary=true}={}){
  if(!['Recurring Deposit','Fixed Deposit','PPF','EPFO'].includes(detailCategory))return '';
  const accounts=new Map();
  for(const entry of entries){
    const key=bankAccountKey(entry);
    if(!accounts.has(key))accounts.set(key,{key,name:String(entry.details?.bankName||entry.details?.employerName||(detailCategory==='EPFO'?'EPFO account':'Bank not set')).trim(),number:bankAccountNumber(entry),entries:[]});
    accounts.get(key).entries.push(entry);
  }
  const accountList=[...accounts.values()].sort((a,b)=>a.name.localeCompare(b.name)||a.number.localeCompare(b.number));
  if(detailBankAccount){
    const account=accountList.find(item=>item.key===detailBankAccount.key);
    if(account){
      const summary=sumEntries(account.entries),isFixedDeposit=detailCategory==='Fixed Deposit',isEpfo=detailCategory==='EPFO',hasAccountDetailTiles=['Fixed Deposit','Recurring Deposit','PPF','EPFO'].includes(detailCategory),accountInsights=['PPF','EPFO'].includes(detailCategory)?yearlyContributionView(detailCategory,account.entries):['Fixed Deposit','Recurring Deposit'].includes(detailCategory)?depositMaturityView(account.entries):'',firstDetail=(key)=>account.entries.find(entry=>String(entry.details?.[key]??'').trim())?.details?.[key],maturityAmount=firstDetail('maturityAmount'),startDate=firstDetail('startDate'),maturityDate=firstDetail('maturityDate'),depositFields=isFixedDeposit?[['Bank Name',account.name],['Account Number',account.number?identifierHash(account.number):'Not set'],['Deposit Amount',money(summary.invested)],['Maturity Amount',maturityAmount?money(maturityAmount):'Not set'],['Start Date',startDate?dateText(startDate):'Not set'],['Maturity Date',maturityDate?dateText(maturityDate):'Not set']]:isEpfo?[['Employer Name',account.name],['Account Number',account.number?identifierHash(account.number):'Not set'],['Member ID',firstDetail('memberId')||'Not set'],['Financial Year',firstDetail('financialYear')||'Not set'],['Annual Interest Rate (%)',firstDetail('interestRate')?`${firstDetail('interestRate')}%`:'Not set'],['Current Value',money(summary.value)]]:[['Bank Name',account.name],['Account Number',account.number?identifierHash(account.number):'Not set'],['Start Date',startDate?dateText(startDate):'Not set'],['Maturity Date',maturityDate?dateText(maturityDate):'Not set'],['Current Value',money(summary.value)]];
      const accountSummary=hasAccountDetailTiles?`<section class="card mutual-fund-summary"><div class="stock-detail-metrics deposit-account-detail-metrics">${depositFields.map(([label,value])=>`<div><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`).join('')}</div></section>`:`<section class="card mutual-fund-summary"><p class="muted">${esc(account.name)}${account.number?` · Account ${esc(identifierHash(account.number))}`:' · Account number not set'}</p><div class="money big">${money(summary.value)}</div><p class="muted">${account.entries.length} transactions · Invested ${money(summary.invested)}</p></section>`;
      const transactionsHeading=hasAccountDetailTiles?`<div class="mf-detail-transactions-heading"><h2>Transactions</h2><span class="portfolio-group-count">${account.entries.length} ${account.entries.length===1?'transaction':'transactions'}</span></div>`:'<h2>Transactions</h2>';
      return `${hasAccountDetailTiles?`${accountSummary}${accountInsights}`:`${accountInsights}${accountSummary}`}<section class="card mutual-fund-transactions">${transactionsHeading}${account.entries.map(entry=>`<div class="line">${badge(detailCategory)}<div class="line-main"><strong>${esc(entry.type)} · ${dateText(entry.date)}</strong><span class="muted">${esc(entry.details?.platform||entry.title||detailCategory)}</span></div><span class="money">${money(entry.amount)}</span><button class="plain" data-edit-entry="${esc(entry.id)}" aria-label="Edit ${dateText(entry.date)} transaction">${icon('edit')}</button></div>`).join('')}</section>`;
    }
  }
  const searchable=['Fixed Deposit','Recurring Deposit','EPFO'].includes(detailCategory),accountHeading=detailCategory==='EPFO'?'EPFO Accounts':'Bank Accounts',accountSubheading=detailCategory==='EPFO'?'Accounts grouped by employer and member ID':'Deposits grouped by bank account';
  return `${includeSummary?`<section class="card portfolio-category-summary deposit-portfolio-summary"><div class="mf-summary-heading"><span>Total Value</span><span class="portfolio-group-count">${accountList.length} ${accountList.length===1?'Account':'Accounts'}</span></div><div class="money big">${money(total.value)}</div></section>`:''}<section class="card mutual-fund-holdings deposit-bank-accounts"><div class="mf-holdings-heading mf-holdings-heading-count"><div><h2>${accountHeading}</h2><p>${accountSubheading}</p></div><span class="portfolio-group-count">${accountList.length} ${accountList.length===1?'account':'accounts'}</span></div>${searchable?`<div class="deposit-account-search-wrap"><label class="stock-holdings-search mf-holdings-search deposit-account-search">${icon('search')}<input id="deposit-account-search" type="search" placeholder="${detailCategory==='EPFO'?'Search employer, member ID or account...':'Search bank or account...'}" aria-label="Search account"></label></div>`:''}<div class="deposit-account-list">${accountList.map(account=>{const summary=sumEntries(account.entries),isFixedDeposit=detailCategory==='Fixed Deposit',hideTransactionCount=['Fixed Deposit','Recurring Deposit','PPF','EPFO'].includes(detailCategory),accountDescription=account.number?`Account ending ${esc(identifierHash(account.number))}`:'Account number not set',transactionText=`${account.entries.length} ${account.entries.length===1?'transaction':'transactions'}`,searchText=`${account.name} ${account.number} ${account.entries.map(entry=>entry.details?.memberId||'').join(' ')}`.toLocaleLowerCase();return `<button type="button" class="mutual-fund-group-row deposit-account-row" data-detail-bank-account-key="${esc(account.key)}" data-deposit-search-text="${esc(searchText)}">${badge(detailCategory)}<span class="mutual-fund-group-main"><strong>${esc(account.name)}</strong><span>${accountDescription}${hideTransactionCount?'':` · ${transactionText}`}</span></span><span class="mutual-fund-group-total"><strong>${money(isFixedDeposit?summary.invested:summary.value)}</strong><span>${isFixedDeposit?'Deposit Amount':'Current Value'}</span></span>${icon('chevron_right')}</button>`}).join('')||'<p class="empty">No bank accounts yet.</p>'}<p class="empty deposit-account-no-results" hidden>No matching accounts.</p></div></section>`;
}
function stockBreakdown(entries){
  const groupedLines=new Map();
  let unknownRealizedBasis=false;
  for(const entry of entries){
    if(!['Buy','Sell'].includes(entry.type))continue;
    const raw=entry.legacy?.rawData??entry.legacy?.fields;
    const lines=entry.basket?.lineItems??(raw?(Array.isArray(raw.lineItems)&&raw.lineItems.length?raw.lineItems:[raw]):[]);
    if(!lines.length)continue;
    const grossTotal=lines.reduce((sum,line)=>sum+(Number(line.gross)||Number(line.quantity)*Number(line.price)||0),0);
    const basis=entry.basisRemoved==null||entry.basisRemoved===''?NaN:Number(entry.basisRemoved);
    if(entry.type==='Sell'&&!Number.isFinite(basis))unknownRealizedBasis=true;
    for(const line of lines){
      const ticker=String(line.ticker||'').trim().toUpperCase();
      const quantity=Number(line.quantity);
      if(!ticker||!Number.isFinite(quantity)||quantity<=0)continue;
      const gross=Number(line.gross)||quantity*(Number(line.price)||0);
      const holding=groupedLines.get(ticker)||{ticker,name:String(line.stockName||line.name||ticker),buyQuantity:0,buyGross:0,buyCost:0,sellQuantity:0,soldBasis:0,realized:0};
      if(entry.type==='Buy'){
        holding.buyQuantity+=quantity;
        holding.buyGross+=gross;
        holding.buyCost+=Number(line.amount)||gross+(Number(line.charges)||0);
      }else{
        const allocatedBasis=Number.isFinite(basis)&&grossTotal>0?basis*gross/grossTotal:0;
        const proceeds=Number(line.amount)||gross-(Number(line.charges)||0);
        holding.sellQuantity+=quantity;
        if(Number.isFinite(basis)){
          holding.soldBasis+=allocatedBasis;
          holding.realized+=proceeds-allocatedBasis;
        }
      }
      groupedLines.set(ticker,holding);
    }
  }
  const netByTicker=new Map(stockQuantities(entries).map(item=>[item.ticker,item.quantity]));
  return {holdings:[...groupedLines.values()].map(item=>({...item,quantity:netByTicker.get(item.ticker)||0,costBasis:item.buyCost-item.soldBasis,averageBuyPrice:item.buyQuantity?item.buyGross/item.buyQuantity:0})).sort((a,b)=>a.ticker.localeCompare(b.ticker)),unknownRealizedBasis};
}

function stockTickerTransactions(entries,ticker){
  return entries.flatMap(entry=>{
    if(!['Buy','Sell'].includes(entry.type))return [];
    const raw=entry.legacy?.rawData??entry.legacy?.fields;
    const lines=entry.basket?.lineItems??(raw?(Array.isArray(raw.lineItems)&&raw.lineItems.length?raw.lineItems:[raw]):[]);
    return lines.filter(line=>String(line.ticker||'').trim().toUpperCase()===ticker).map(line=>({entry,line}));
  }).sort((a,b)=>b.entry.date.localeCompare(a.entry.date));
}

function stockBreakdownView(entries){
  const {holdings,unknownRealizedBasis}=stockBreakdown(entries);
  if(!holdings.length)return '<section class="card category-summary-card"><h2>Stock holdings</h2><p class="empty">No stock basket details are available yet.</p></section>';
  const quantityFormat=new Intl.NumberFormat('en-IN',{maximumFractionDigits:6});
  const gross=entries.reduce((sum,entry)=>sum+(Number(entry.basket?.gross)||0),0),charges=entries.reduce((sum,entry)=>sum+(Number(entry.basket?.charges)||0),0);
  return `<section class="card stock-breakdown-card"><div class="stock-holdings-heading stock-holdings-heading-count"><div><h2>Stock Holdings</h2><p>Holdings grouped by stock ticker</p></div><span class="portfolio-group-count">${holdings.length} ${holdings.length===1?'ticker':'tickers'}</span></div><label class="stock-holdings-search">${icon('search')}<input id="stock-ticker-search" type="search" placeholder="Search ticker or company..." aria-label="Search stock ticker or company"></label><div class="stock-holding-list">${holdings.map(item=>`<article class="stock-holding-item" data-stock-search-text="${esc(`${item.ticker} ${item.name}`.toLowerCase())}"><button type="button" class="stock-holding-main" data-detail-stock-ticker="${esc(item.ticker)}">${badge('Stocks')}<span class="stock-holding-name"><strong>${esc(item.ticker)}</strong><span>${esc(item.name)}</span></span><span class="stock-holding-invested"><strong class="money">${money(item.buyGross-item.soldBasis)}</strong><span>Invested</span></span>${icon('chevron_right')}</button><div class="stock-holding-metrics"><div><span>Shares</span><strong>${quantityFormat.format(item.quantity)}</strong></div><div><span>Avg Price</span><strong class="money">${money(item.averageBuyPrice)}</strong></div></div></article>`).join('')}<p class="empty stock-holdings-no-results" hidden>No matching stocks.</p></div>${unknownRealizedBasis?'<p class="muted stock-breakdown-note">Some sale entries do not have an original cost basis, so their realized P&amp;L is not included.</p>':''}</section>`;
}

function maturityDateFor(entry){
  const details=entry.details||{};
  if(details.maturityDate)return details.maturityDate;
  if(!details.startDate||!Number(details.tenureMonths))return '';
  const start=new Date(`${details.startDate}T00:00:00`);
  if(Number.isNaN(start.getTime()))return '';
  const monthIndex=start.getFullYear()*12+start.getMonth()+Number(details.tenureMonths),year=Math.floor(monthIndex/12),month=monthIndex%12;
  const day=Math.min(start.getDate(),new Date(year,month+1,0).getDate());
  return `${year}-${String(month+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
}

function depositMaturityView(entries){
  const deposits=entries.filter(entry=>entry.type==='Deposit');
  const accounts=new Map();
  for(const entry of deposits){
    const key=bankAccountKey(entry),account=accounts.get(key)||{key,name:String(entry.details?.bankName||entry.title||'Deposit account').trim(),number:bankAccountNumber(entry),entries:[],details:entry.details||{}};
    account.entries.push(entry);
    accounts.set(key,account);
  }
  const active=[...accounts.values()].map(account=>{
    const maturityDate=maturityDateFor(account.entries.at(-1));
    const hasWithdrawal=entries.some(entry=>bankAccountKey(entry)===account.key&&entry.type==='Withdrawal');
    const startDate=account.details.startDate||account.entries[0]?.date||'';
    const tenure=Number(account.details.tenureMonths)||0;
    const remaining=maturityDate?Math.ceil((new Date(`${maturityDate}T00:00:00`)-new Date(`${today()}T00:00:00`))/86400000):Infinity;
    const depositsTotal=account.entries.reduce((sum,entry)=>sum+(Number(entry.amount)||0),0);
    let elapsed=0;
    if(startDate&&tenure){const start=new Date(`${startDate}T00:00:00`),now=new Date(`${today()}T00:00:00`);elapsed=Math.max(0,(now.getFullYear()-start.getFullYear())*12+now.getMonth()-start.getMonth()+(now.getDate()-start.getDate())/30)}
    return {...account,maturityDate,startDate,tenure,elapsed:Math.min(tenure,elapsed),progress:tenure?Math.min(100,Math.max(0,elapsed/tenure*100)):0,remaining,depositsTotal};
  }).filter(account=>!account.entries.some(deposit=>entries.some(entry=>bankAccountKey(entry)===account.key&&entry.type==='Withdrawal'))&&(account.remaining===Infinity||account.remaining>=0)).sort((a,b)=>a.remaining-b.remaining||a.name.localeCompare(b.name));
  if(!active.length)return '<section class="card deposit-maturity-card"><h2>Active Deposits</h2><p class="empty">No active deposits with a future maturity date.</p></section>';
  return `<section class="card deposit-maturity-card"><div class="category-detail-heading"><div><h2>Active Deposits</h2><p class="muted">Sorted by nearest maturity date</p></div></div>${active.map(account=>`<article class="deposit-maturity-row"><div class="deposit-maturity-top"><div><strong>${esc(account.name)}</strong><span>${account.number?`Account ending ${esc(identifierHash(account.number))}`:'Account number not set'}</span></div><strong class="money">${money(account.depositsTotal)}</strong></div><div class="deposit-maturity-meta"><span>Matures ${account.maturityDate?dateText(account.maturityDate):'Date not set'}</span><span>${account.tenure?`${Math.floor(account.elapsed)} / ${account.tenure} months`:'Tenure not set'}</span></div>${account.tenure?`<div class="deposit-progress" role="progressbar" aria-label="Deposit tenure elapsed" aria-valuemin="0" aria-valuemax="${account.tenure}" aria-valuenow="${Math.floor(account.elapsed)}"><span style="width:${account.progress.toFixed(1)}%"></span></div>`:'<p class="muted">Add a start date and tenure to show progress.</p>'}</article>`).join('')}</section>`;
}

function financialYear(entry){
  const supplied=String(entry.details?.financialYear||'').trim();
  if(/^\d{4}\s*[-–/]\s*\d{2,4}$/.test(supplied))return supplied.replace(/\s+/g,' ').replace('-', '–').replace('/', '–');
  const date=new Date(`${entry.date}T00:00:00`),year=date.getFullYear(),start=date.getMonth()<3?year-1:year;
  return `${start}–${String(start+1).slice(-2)}`;
}

function yearlyContributionView(category,entries){
  const contributionTypes=category==='LIC'?new Set(['Premium']):new Set(['Deposit']);
  const totalsByYear=new Map();
  for(const entry of entries){
    const year=financialYear(entry),summary=totalsByYear.get(year)||{contribution:0,total:0,entries:0};
    const amount=Math.abs(Number(entry.amount)||0);
    summary.total+=category==='PPF'&&entry.type==='Withdrawal'?-amount:amount;
    summary.entries++;
    if(contributionTypes.has(entry.type))summary.contribution+=amount;
    totalsByYear.set(year,summary);
  }
  const years=[...totalsByYear].sort(([a],[b])=>b.localeCompare(a));
  if(!years.length)return '';
  return `<section class="card yearly-contribution-card"><div class="category-detail-heading"><div><h2>Yearly contributions</h2><p class="muted">Contribution or premiums compared with each financial year total</p></div></div>${years.map(([year,summary])=>`<article class="yearly-contribution-row"><div class="yearly-contribution-heading"><strong>${esc(year)}</strong><span class="money">${money(summary.total)} total</span></div><div class="yearly-contribution-track" role="img" aria-label="${money(summary.contribution)} contribution out of ${money(summary.total)} total"><span style="width:${summary.total?Math.min(100,summary.contribution/summary.total*100).toFixed(1):0}%"></span></div><div class="yearly-contribution-footer"><span>${category==='LIC'?'Premiums':'Contributions'} ${money(summary.contribution)}</span><span>${summary.entries} entries</span></div></article>`).join('')}</section>`;
}

function categoryDetail(){
  const entries=data.entries.filter(entry=>entry.category===detailCategory).sort((a,b)=>b.date.localeCompare(a.date));
  const total=sumEntries(entries);
  if(detailCategory==='Mutual Fund'){
    const funds=new Map();
    for(const entry of entries){const identity=mutualFundIdentity(entry);if(!funds.has(identity.key))funds.set(identity.key,{...identity,entries:[]});funds.get(identity.key).entries.push(entry)}
    const fundGroups=[...funds.values()].sort((a,b)=>(b.entries[0]?.date||'').localeCompare(a.entries[0]?.date||''));
    if(detailFund){
      const fund=fundGroups.find(item=>item.key===detailFund.key);
      if(fund){const fundTotal=sumEntries(fund.entries),units=fund.entries.reduce((sum,entry)=>{const amount=Number(entry.fundFigures?.units??entry.details?.units)||0;return sum+(entry.type==='Sell'?-amount:amount)},0),unitText=new Intl.NumberFormat('en-IN',{maximumFractionDigits:6}).format(Math.max(0,units));return `<section class="card mutual-fund-summary"><div class="stock-detail-metrics mf-detail-metrics"><div><span>Fund Name</span><strong>${esc(fund.name)}</strong></div><div><span>Folio Number</span><strong>${fund.folio==='Not set'?'Not set':esc(identifierHash(fund.folio))}</strong></div><div><span>Total Invested</span><strong class="money">${money(fundTotal.invested)}</strong></div><div><span>Total Units</span><strong>${unitText}</strong></div></div></section><section class="card mutual-fund-transactions"><div class="mf-detail-transactions-heading"><h2>Transactions</h2><span class="portfolio-group-count">${fund.entries.length} ${fund.entries.length===1?'transaction':'transactions'}</span></div>${fund.entries.map(entry=>{const nav=entry.fundFigures?.nav??entry.details?.nav,units=entry.fundFigures?.units??entry.details?.units;return `<div class="line">${badge('Mutual Fund')}<div class="line-main"><strong>${esc(entry.type)} · ${dateText(entry.date)}</strong><span class="muted">NAV ${esc(nav??'Not set')} · Units ${esc(units??'Not set')}</span></div><span class="money">${money(entry.amount)}</span><button class="plain" data-edit-entry="${esc(entry.id)}" aria-label="Edit ${dateText(entry.date)} transaction">${icon('edit')}</button></div>`}).join('')}</section>`}
    }
    return `<section class="card portfolio-category-summary mf-portfolio-summary"><div class="mf-summary-heading"><span>Total Value</span><span class="portfolio-group-count">${fundGroups.length} ${fundGroups.length===1?'Fund':'Funds'}</span></div><div class="money big">${money(total.invested)}</div></section><section class="card mutual-fund-holdings mf-portfolio-holdings"><div class="mf-holdings-heading mf-holdings-heading-count"><div><h2>Mutual Fund Holdings</h2><p>Holdings grouped by fund name and folio number</p></div><span class="portfolio-group-count">${fundGroups.length} ${fundGroups.length===1?'fund':'funds'}</span></div><label class="stock-holdings-search mf-holdings-search">${icon('search')}<input id="mf-fund-search" type="search" placeholder="Search fund or folio..." aria-label="Search fund or folio"></label><div class="mf-holding-list">${fundGroups.map(fund=>{const summary=sumEntries(fund.entries),units=fund.entries.reduce((sum,entry)=>{const amount=Number(entry.fundFigures?.units??entry.details?.units)||0;return sum+(entry.type==='Sell'?-amount:amount)},0),unitText=new Intl.NumberFormat('en-IN',{maximumFractionDigits:6}).format(Math.max(0,units));return `<article class="mf-holding-item" data-mf-search-text="${esc(`${fund.name} ${fund.folio}`.toLowerCase())}"><button type="button" class="mutual-fund-group-row" data-detail-fund-key="${esc(fund.key)}"><span class="mutual-fund-group-badge">${icon('category_mutual_fund')}</span><span class="mutual-fund-group-main"><strong>${esc(fund.name)}</strong></span><span class="mutual-fund-group-total"><strong>${money(summary.invested)}</strong><span>Invested</span></span>${icon('chevron_right')}</button><div class="mf-holding-metrics"><div><span>Folio</span><strong>#${esc(fund.folio)}</strong></div><div><span>Units</span><strong>${unitText}</strong></div></div></article>`}).join('')}<p class="empty mf-holdings-no-results" hidden>No matching funds.</p></div></section>`;
  }
  if(detailCategory==='LIC'){
    const policies=new Map();
    for(const entry of entries){const name=String(entry.details?.policyName||entry.title||'LIC policy').trim(),number=String(entry.details?.policyNumber||'').trim(),key=`${name.toLocaleLowerCase()}::${number}`;if(!policies.has(key))policies.set(key,{key,name,number,entries:[]});policies.get(key).entries.push(entry)}
    const policyGroups=[...policies.values()];
    if(detailFund){
      const policy=policyGroups.find(item=>item.key===detailFund.key);
      if(policy){const summary=sumEntries(policy.entries),firstPolicyDetail=key=>policy.entries.find(entry=>String(entry.details?.[key]??'').trim())?.details?.[key],sumAssured=firstPolicyDetail('sumAssured'),nominee=firstPolicyDetail('nominee'),frequency=firstPolicyDetail('premiumFrequency'),policyFields=[['Policy Name',policy.name],['Policy Number',policy.number?identifierHash(policy.number):'Not set'],['Nominee',nominee||'Not set'],['Premium Frequency',frequency||'Not set'],['Sum Assured',sumAssured?money(sumAssured):'Not set'],['Total Premium Paid',money(summary.invested)]];return `<section class="card mutual-fund-summary"><div class="stock-detail-metrics category-detail-metrics">${policyFields.map(([label,value])=>`<div><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`).join('')}</div></section>${yearlyContributionView('LIC',policy.entries)}<section class="card mutual-fund-transactions"><div class="mf-detail-transactions-heading"><h2>Transactions</h2><span class="portfolio-group-count">${policy.entries.length} ${policy.entries.length===1?'transaction':'transactions'}</span></div>${policy.entries.map(entry=>`<div class="line">${badge('LIC')}<div class="line-main"><strong>${esc(entry.type)} · ${dateText(entry.date)}</strong><span class="muted">${esc(entry.details?.premiumFrequency||'Premium')}</span></div><span class="money">${money(entry.amount)}</span><button class="plain" data-edit-entry="${esc(entry.id)}">Edit</button></div>`).join('')}</section>`}
    }
    return `<section class="card portfolio-category-summary mf-portfolio-summary"><div class="mf-summary-heading"><span>Total Value</span><span class="portfolio-group-count">${policyGroups.length} ${policyGroups.length===1?'Policy':'Policies'}</span></div><div class="money big">${money(total.invested)}</div></section><section class="card mutual-fund-holdings"><div class="mf-holdings-heading mf-holdings-heading-count"><div><h2>Policies</h2><p>Policies grouped by policy name and number</p></div><span class="portfolio-group-count">${policyGroups.length} ${policyGroups.length===1?'policy':'policies'}</span></div>${policyGroups.map(policy=>{const summary=sumEntries(policy.entries);return `<button type="button" class="mutual-fund-group-row" data-detail-policy-key="${esc(policy.key)}">${badge('LIC')}<span class="mutual-fund-group-main"><strong>${esc(policy.name)}</strong><span>${policy.number?`Policy ${esc(identifierHash(policy.number))}`:'Policy number not set'}</span></span><span class="mutual-fund-group-total"><strong>${money(summary.invested)}</strong><span>Total Premium Paid</span></span>${icon('chevron_right')}</button>`}).join('')||'<p class="empty">No policies yet.</p>'}</section>`;
  }
  const views=[];
  if(detailCategory==='Stocks')views.push(stockBreakdownView(entries));
  if(detailCategory==='Stocks'&&detailStockTicker){
    const holding=stockBreakdown(entries).holdings.find(item=>item.ticker===detailStockTicker.ticker);
    if(holding){const quantityFormat=new Intl.NumberFormat('en-IN',{maximumFractionDigits:6}),transactions=stockTickerTransactions(entries,holding.ticker),invested=holding.buyGross-holding.soldBasis,charges=transactions.reduce((sum,{entry,line})=>sum+(entry.type==='Buy'?(Number(line.charges)||0):0),0),totalPaid=invested+charges;return `<section class="card mutual-fund-summary"><div class="stock-detail-metrics"><div><span>Stock Ticker</span><strong>${esc(holding.ticker)}</strong></div><div><span>Stock Name</span><strong>${esc(holding.name)}</strong></div><div><span>Quantity</span><strong>${quantityFormat.format(holding.quantity)}</strong></div><div><span>Price Per Share</span><strong class="money">${money(holding.averageBuyPrice)}</strong></div><div><span>Invested</span><strong class="money">${money(invested)}</strong></div><div><span>Charges</span><strong class="money">${money(charges)}</strong></div><div><span>Total Paid</span><strong class="money">${money(totalPaid)}</strong></div></div></section><section class="card mutual-fund-transactions"><div class="mf-detail-transactions-heading"><h2>Transactions</h2><span class="portfolio-group-count">${transactions.length} ${transactions.length===1?'transaction':'transactions'}</span></div>${transactions.map(({entry,line})=>{const lineAmount=Number(line.amount)||Number(line.gross)||Number(line.quantity)*Number(line.price)||0;return `<div class="line">${badge('Stocks')}<div class="line-main"><strong>${esc(entry.type)} · ${dateText(entry.date)}</strong><span class="muted">${quantityFormat.format(Number(line.quantity)||0)} shares × ${money(line.price)} per share</span></div><span class="money ${entry.type==='Sell'?'is-negative':''}">${money(lineAmount)}</span><button class="plain" data-edit-entry="${esc(entry.id)}" aria-label="Edit ${esc(holding.ticker)} transaction on ${dateText(entry.date)}">${icon('edit')}</button></div>`}).join('')||'<p class="empty">No transactions yet.</p>'}</section>`}
  }
  if(detailCategory==='Stocks'){
    const stockGross=entries.reduce((sum,entry)=>sum+(Number(entry.basket?.gross)||0),0),stockCharges=entries.reduce((sum,entry)=>sum+(Number(entry.basket?.charges)||0),0),stockTickerCount=stockBreakdown(entries).holdings.length;
    return `<section class="card stock-portfolio-summary"><div class="stock-portfolio-total"><div class="stock-portfolio-total-heading"><span>Total Value</span><span class="portfolio-group-count">${stockTickerCount} tickers</span></div><strong class="money">${money(stockGross+stockCharges)}</strong><div class="stock-portfolio-total-tiles"><div><span>Invested</span><strong class="money">${money(stockGross)}</strong></div><div><span>Charges</span><strong class="money">${money(stockCharges)}</strong></div></div></div></section>${views.join('')}`;
  }
  const bankAccountView=bankAccountDetail(entries,total);
  if(bankAccountView)return `${views.join('')}${bankAccountView}`;
  return `<section class="card mutual-fund-summary category-detail-summary"><div class="stock-detail-metrics category-detail-metrics"><div><span>Total Value</span><strong class="money">${money(total.value)}</strong></div><div><span>Total Invested</span><strong class="money">${money(total.invested)}</strong></div></div>${total.incomplete?'<p class="muted category-detail-note">Some transaction details need review.</p>':''}</section>${views.join('')}<section class="card mutual-fund-transactions"><div class="mf-detail-transactions-heading"><h2>Transactions</h2><span class="portfolio-group-count">${entries.length} ${entries.length===1?'transaction':'transactions'}</span></div>${entries.map(entry=>`<div class="line">${badge(entry.category)}<div class="line-main"><strong>${esc(entry.title)}</strong><span class="muted">${dateText(entry.date)} · ${esc(entry.type)}</span></div><span class="money">${money(entry.amount)}</span><button class="plain" data-edit-entry="${esc(entry.id)}">${icon('edit')}</button></div>`).join('')||'<p class="empty">No transactions yet.</p>'}</section>`;
}
function add(){

  const addCategories=[

    ['Stocks','Stocks','#00B8F4','#FFFFFF'],

    ['Mutual Fund','Mutual Fund','#4F46E5','#FFFFFF'],

    ['Recurring Deposit','Recurring Deposit','#00C4B4','#FFFFFF'],

    ['Fixed Deposit','Fixed Deposit','#00B2FF','#FFFFFF'],

    ['PPF','PPF','linear-gradient(135deg,#6EE74E,#34C759)','#FFFFFF'],

    ['EPFO','EPFO','#B455F5','#FFFFFF'],

    ['Gold / Silver','Gold / Silver','#2C3440','#FF9500'],

    ['Bonds','Bonds','#FF9500','#FFFFFF'],

    ['LIC','LIC','#E11D48','#FFFFFF'],

    ['NPS','NPS','#00B86B','#FFFFFF'],

    ['Crypto','Crypto','#F7931A','#FFFFFF'],

    ['Real Estate','Real Estate','#38D456','#FFFFFF']

  ];

  const entryCards=addCategories.map(([category,label,background,color])=>{

    const visual=categoryVisuals[category];

    return `<button class="entry-category" data-category="${esc(category)}"><span class="entry-badge" style="background:${visual.bg};color:${visual.fg}">${icon(visual.icon)}</span><span class="entry-category-label">${esc(label)}</span></button>`;

  }).join('');

  return `<section class="add-choice-panel"><h2 class="add-panel-heading">Choose category</h2><p class="add-panel-subtitle">Record a transaction against an account or direct category.</p><div class="entry-category-grid">${entryCards}</div></section>`

}

// Category entry forms

// Shared category form: common transaction fields, then the selected category fields.

function entryCurrentValue(existing){return existing?.valueNeedsReview?'':existing?.value??''}

function mutualFundForm(existing){

  const charges=Number(existing?.details?.charges)||0;

  const grossAmount=existing?Math.max(0,Number(existing.amount||0)+(existing.type==='Sell'?charges:-charges)):'';

  const selectedType=existing?.type==='Buy'?'Lumpsum':existing?.type||'Lumpsum';

  const types=['Lumpsum','SIP','Sell'];

  if(!types.includes(selectedType))types.push(selectedType);

  return `<section class="stocks-form category-entry-form"><form id="entry-form"><section class="card stocks-form-tile"><div class="stocks-section-heading"><span class="stocks-section-icon">${icon('receipt_long')}</span><h2>Transaction Details</h2></div><label class="stocks-field stocks-date-label" for="entry-date">Transaction Date<span class="stocks-date-control"><input id="entry-date" name="date" type="date" value="${esc(existing?.date||today())}" required>${icon('calendar_month')}</span></label><label class="stocks-field" for="mf-platform">Platform<input id="mf-platform" name="detail_platform" maxlength="100" placeholder="e.g., Groww, Zerodha, AMC" value="${esc(existing?.details?.platform||'')}"></label><label class="stocks-field" for="entry-type">Transaction Type<select id="entry-type" name="type">${types.map(type=>`<option value="${esc(type)}" ${type===selectedType?'selected':''}>${esc(type)}</option>`).join('')}</select></label><label class="stocks-field" for="entry-title">Description<input id="entry-title" name="title" maxlength="150" value="${esc(existing?.title||'')}" placeholder="Optional note" required></label></section><section class="card stocks-form-tile"><div class="stocks-section-heading"><span class="stocks-section-icon">${icon('category_mutual_fund')}</span><h2>Mutual Fund Details</h2></div><div class="stocks-field-grid"><label class="stocks-field" for="mf-fund-name">Fund Name<input id="mf-fund-name" name="detail_fundName" maxlength="150" value="${esc(existing?.details?.fundName||'')}" required></label><label class="stocks-field" for="mf-folio">Folio Number<input id="mf-folio" name="detail_folioNumber" maxlength="80" value="${esc(existing?.details?.folioNumber||'')}"></label><label class="stocks-field" for="entry-amount">Amount<input id="entry-amount" name="amount" type="number" min="0.01" step="0.01" inputmode="decimal" value="${esc(grossAmount)}" required></label><label class="stocks-field" for="mf-nav">NAV<input id="mf-nav" name="nav" type="number" min="0.000001" step="any" inputmode="decimal" placeholder="Optional" value="${esc(existing?.fundFigures?.nav??existing?.details?.nav??'')}"></label><label class="stocks-field" for="mf-units">Units<input id="mf-units" name="units" type="number" min="0.000001" step="any" inputmode="decimal" placeholder="Optional" value="${esc(existing?.fundFigures?.units??existing?.details?.units??'')}"></label><label class="stocks-field" for="mf-charges">Total Charges<input id="mf-charges" name="detail_charges" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(charges)}"></label></div><div class="sale-details" id="sale-details" ${existing?.type==='Sell'?'':'hidden'}><label class="stocks-field" for="entry-basis"><span class="basket-value-label">Amount you paid for units sold<button type="button" class="basket-value-info" aria-label="About amount paid for units sold" aria-expanded="false" data-stocks-help="mf-basis-help">i</button></span><input id="entry-basis" name="basisRemoved" type="number" min="0" step="0.01" value="${esc(existing?.basisRemoved??'')}"><span class="basket-value-help" id="mf-basis-help" hidden>The amount you originally paid for the fund units you are selling.</span></label></div><button class="primary basket-save" type="submit">${duplicateEntryMode?'Save copy':existing?'Save changes':'Save Mutual Fund Entry'}</button></section></form></section>`;

}

function recurringDepositForm(existing){

  const types=['Deposit','Interest','Withdrawal'];

  return `<section class="stocks-form category-entry-form"><form id="entry-form"><section class="card stocks-form-tile"><div class="stocks-section-heading"><span class="stocks-section-icon">${icon('receipt_long')}</span><h2>Transaction Details</h2></div><label class="stocks-field stocks-date-label" for="entry-date">Transaction Date<span class="stocks-date-control"><input id="entry-date" name="date" type="date" value="${esc(existing?.date||today())}" required>${icon('calendar_month')}</span></label><label class="stocks-field" for="rd-platform">Platform<input id="rd-platform" name="detail_platform" maxlength="100" value="${esc(existing?.details?.platform||'')}"></label><label class="stocks-field" for="entry-type">Transaction Type<select id="entry-type" name="type">${types.map(type=>`<option value="${esc(type)}" ${existing?.type===type?'selected':''}>${esc(type)}</option>`).join('')}</select></label><label class="stocks-field" for="entry-title">Description<input id="entry-title" name="title" maxlength="150" value="${esc(existing?.title||'')}" placeholder="Optional note" required></label></section><section class="card stocks-form-tile"><div class="stocks-section-heading"><span class="stocks-section-icon">${icon('category_recurring_deposit')}</span><h2>Recurring Deposit Details</h2></div><div class="category-detail-grid"><label for="rd-bank">Bank Name<input id="rd-bank" name="detail_bankName" maxlength="100" value="${esc(existing?.details?.bankName||'')}"></label><label for="rd-account">Account Number<input id="rd-account" name="detail_accountNumber" inputmode="numeric" maxlength="4" placeholder="Last 4 digits" value="${esc(existing?.details?.accountNumber||'')}"></label><label for="rd-rate">Annual Interest Rate (%)<input id="rd-rate" name="detail_interestRate" type="number" min="0" step="0.01" value="${esc(existing?.details?.interestRate||'')}"></label><label for="rd-tenure">Tenure<input id="rd-tenure" name="detail_tenureMonths" type="number" min="1" step="1" placeholder="Months" value="${esc(existing?.details?.tenureMonths||'')}"></label><label for="rd-day">Auto-Debit Day<input id="rd-day" name="detail_autoDebitDay" type="number" min="1" max="31" step="1" placeholder="1–31" value="${esc(existing?.details?.autoDebitDay||'')}"></label><label for="rd-start">Start Date<input id="rd-start" name="detail_startDate" type="date" value="${esc(existing?.details?.startDate||'')}"></label><label for="rd-maturity">Maturity Date<input id="rd-maturity" name="detail_maturityDate" type="date" value="${esc(existing?.details?.maturityDate||'')}"></label></div><div class="stocks-field-grid"><label class="stocks-field" for="entry-amount">Amount<input id="entry-amount" name="amount" type="number" min="0.01" step="0.01" inputmode="decimal" value="${esc(existing?.amount??'')}" required></label><label class="stocks-field" for="entry-value">Current Value<input id="entry-value" name="value" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(entryCurrentValue(existing))}"></label></div><button class="primary basket-save" type="submit">${duplicateEntryMode?'Save copy':existing?'Save changes':'Save Recurring Deposit Entry'}</button></section></form></section>`;

}

function fixedDepositForm(existing){

  const types=['Deposit','Interest','Withdrawal'];

  const payouts=['At maturity','Monthly','Quarterly','Half-yearly','Yearly'];

  return `<section class="stocks-form category-entry-form"><form id="entry-form"><section class="card stocks-form-tile"><div class="stocks-section-heading"><span class="stocks-section-icon">${icon('receipt_long')}</span><h2>Transaction Details</h2></div><label class="stocks-field stocks-date-label" for="entry-date">Transaction Date<span class="stocks-date-control"><input id="entry-date" name="date" type="date" value="${esc(existing?.date||today())}" required>${icon('calendar_month')}</span></label><label class="stocks-field" for="fd-platform">Platform<input id="fd-platform" name="detail_platform" maxlength="100" value="${esc(existing?.details?.platform||'')}"></label><label class="stocks-field" for="entry-type">Transaction Type<select id="entry-type" name="type">${types.map(type=>`<option value="${esc(type)}" ${existing?.type===type?'selected':''}>${esc(type)}</option>`).join('')}</select></label><label class="stocks-field" for="entry-title">Description<input id="entry-title" name="title" maxlength="150" value="${esc(existing?.title||'')}" placeholder="Optional note" required></label></section><section class="card stocks-form-tile"><div class="stocks-section-heading"><span class="stocks-section-icon">${icon('category_fixed_deposit')}</span><h2>Fixed Deposit Details</h2></div><div class="category-detail-grid"><label for="fd-bank">Bank Name<input id="fd-bank" name="detail_bankName" maxlength="100" value="${esc(existing?.details?.bankName||'')}"></label><label for="fd-account">Account Number<input id="fd-account" name="detail_accountNumber" inputmode="numeric" maxlength="4" placeholder="Last 4 digits" value="${esc(existing?.details?.accountNumber||'')}"></label><label for="entry-amount">Deposit Amount<input id="entry-amount" name="amount" type="number" min="0.01" step="0.01" inputmode="decimal" value="${esc(existing?.amount??'')}" required></label><label for="fd-rate">Interest Rate (%)<input id="fd-rate" name="detail_interestRate" type="number" min="0" step="0.01" value="${esc(existing?.details?.interestRate||'')}"></label><label for="fd-payout">Interest Payout<select id="fd-payout" name="detail_interestPayout">${payouts.map(value=>`<option value="${esc(value)}" ${existing?.details?.interestPayout===value?'selected':''}>${esc(value)}</option>`).join('')}</select></label><label for="fd-tenure">Tenure<input id="fd-tenure" name="detail_tenureMonths" type="number" min="1" step="1" placeholder="Months" value="${esc(existing?.details?.tenureMonths||'')}"></label><label for="fd-start">Start Date<input id="fd-start" name="detail_startDate" type="date" value="${esc(existing?.details?.startDate||'')}"></label><label for="fd-maturity">Maturity Date<input id="fd-maturity" name="detail_maturityDate" type="date" value="${esc(existing?.details?.maturityDate||'')}"></label><label for="fd-maturity-amount">Maturity Amount<input id="fd-maturity-amount" name="detail_maturityAmount" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(existing?.details?.maturityAmount||'')}"></label></div><button class="primary basket-save" type="submit">${duplicateEntryMode?'Save copy':existing?'Save changes':'Save Fixed Deposit Entry'}</button></section></form></section>`;

}

function ppfForm(existing){

 const types=['Deposit','Interest','Withdrawal'],frequencies=['Monthly','Quarterly','Half-yearly','Yearly','Flexible'];

 return `<section class="stocks-form category-entry-form"><form id="entry-form"><section class="card stocks-form-tile"><div class="stocks-section-heading"><span class="stocks-section-icon">${icon('receipt_long')}</span><h2>Transaction Details</h2></div><label class="stocks-field stocks-date-label" for="entry-date">Transaction Date<span class="stocks-date-control"><input id="entry-date" name="date" type="date" value="${esc(existing?.date||today())}" required>${icon('calendar_month')}</span></label><label class="stocks-field" for="ppf-platform">Platform<input id="ppf-platform" name="detail_platform" maxlength="100" value="${esc(existing?.details?.platform||'')}"></label><label class="stocks-field" for="entry-type">Transaction Type<select id="entry-type" name="type">${types.map(type=>`<option value="${esc(type)}" ${type===existing?.type?'selected':''}>${esc(type)}</option>`).join('')}</select></label><label class="stocks-field" for="entry-title">Description<input id="entry-title" name="title" maxlength="150" value="${esc(existing?.title||'')}" placeholder="Optional note" required></label></section><section class="card stocks-form-tile"><div class="stocks-section-heading"><span class="stocks-section-icon">${icon('category_ppf')}</span><h2>PPF Details</h2></div><div class="category-detail-grid"><label for="ppf-bank">Bank Name<input id="ppf-bank" name="detail_bankName" maxlength="100" value="${esc(existing?.details?.bankName||'')}"></label><label for="ppf-account">Account Number<input id="ppf-account" name="detail_accountNumber" inputmode="numeric" maxlength="4" placeholder="Last 4 digits" value="${esc(existing?.details?.accountNumber||'')}"></label><label for="ppf-year">Financial Year<input id="ppf-year" name="detail_financialYear" placeholder="e.g., 2026–27" value="${esc(existing?.details?.financialYear||'')}"></label><label for="ppf-rate">Annual Interest Rate (%)<input id="ppf-rate" name="detail_interestRate" type="number" min="0" step="0.01" value="${esc(existing?.details?.interestRate||'')}"></label><label for="ppf-tenure">Tenure<input id="ppf-tenure" name="detail_tenureMonths" type="number" min="1" step="1" placeholder="Months" value="${esc(existing?.details?.tenureMonths||'')}"></label><label for="ppf-start">Start Date<input id="ppf-start" name="detail_startDate" type="date" value="${esc(existing?.details?.startDate||'')}"></label><label for="ppf-maturity">Maturity Date<input id="ppf-maturity" name="detail_maturityDate" type="date" value="${esc(existing?.details?.maturityDate||'')}"></label><label for="ppf-day">Auto-Debit Day<input id="ppf-day" name="detail_autoDebitDay" type="number" min="1" max="31" step="1" placeholder="1–31" value="${esc(existing?.details?.autoDebitDay||'')}"></label><label for="ppf-frequency">Deposit Frequency<select id="ppf-frequency" name="detail_depositFrequency">${frequencies.map(value=>`<option value="${esc(value)}" ${value===existing?.details?.depositFrequency?'selected':''}>${esc(value)}</option>`).join('')}</select></label><label for="entry-amount">Amount<input id="entry-amount" name="amount" type="number" min="0.01" step="0.01" inputmode="decimal" value="${esc(existing?.amount??'')}" required></label><label for="entry-value">Current Value<input id="entry-value" name="value" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(entryCurrentValue(existing))}"></label></div><button class="primary basket-save" type="submit">${duplicateEntryMode?'Save copy':existing?'Save changes':'Save PPF Entry'}</button></section></form></section>`;

}

function epfoForm(existing){

 const types=['Deposit','Interest','Withdrawal'],frequencies=['Monthly','Quarterly','Half-yearly','Yearly','As needed'];

 const withdrawal=existing?.type==='Withdrawal';

 return `<section class="stocks-form category-entry-form"><form id="entry-form"><section class="card stocks-form-tile"><div class="stocks-section-heading"><span class="stocks-section-icon">${icon('receipt_long')}</span><h2>Transaction Details</h2></div><label class="stocks-field stocks-date-label" for="entry-date">Transaction Date<span class="stocks-date-control"><input id="entry-date" name="date" type="date" value="${esc(existing?.date||today())}" required>${icon('calendar_month')}</span></label><label class="stocks-field" for="epfo-platform">Platform<input id="epfo-platform" name="detail_platform" maxlength="100" value="${esc(existing?.details?.platform||'')}"></label><label class="stocks-field" for="entry-type">Transaction Type<select id="entry-type" name="type">${types.map(type=>`<option value="${esc(type)}" ${type===existing?.type?'selected':''}>${esc(type)}</option>`).join('')}</select></label><label class="stocks-field" for="entry-title">Description<input id="entry-title" name="title" maxlength="150" value="${esc(existing?.title||'')}" placeholder="Optional note" required></label></section><section class="card stocks-form-tile"><div class="stocks-section-heading"><span class="stocks-section-icon">${icon('category_epfo')}</span><h2>EPFO Details</h2></div><div class="category-detail-grid"><label for="epfo-account">Account Number<input id="epfo-account" name="detail_accountNumber" inputmode="numeric" maxlength="4" placeholder="Last 4 digits" value="${esc(existing?.details?.accountNumber||'')}"></label><label for="epfo-employer">Employer Name<input id="epfo-employer" name="detail_employerName" maxlength="120" value="${esc(existing?.details?.employerName||'')}"></label><label for="epfo-member">Member ID<input id="epfo-member" name="detail_memberId" maxlength="80" value="${esc(existing?.details?.memberId||'')}"></label><label for="epfo-year">Financial Year<input id="epfo-year" name="detail_financialYear" placeholder="e.g., 2026–27" value="${esc(existing?.details?.financialYear||'')}"></label><label for="epfo-rate">Annual Interest Rate (%)<input id="epfo-rate" name="detail_interestRate" type="number" min="0" step="0.01" value="${esc(existing?.details?.interestRate||'')}"></label><label for="epfo-record-date"><span id="epfo-record-date-label">${withdrawal?'Withdrawal Date':'Contribution Date'}</span><input id="epfo-record-date" name="detail_recordDate" type="date" value="${esc(existing?.details?.recordDate||'')}"></label><label id="epfo-frequency-field" for="epfo-frequency" ${withdrawal?'hidden':''}>Contribution Frequency<select id="epfo-frequency" name="detail_contributionFrequency">${frequencies.map(value=>`<option value="${esc(value)}" ${value===existing?.details?.contributionFrequency?'selected':''}>${esc(value)}</option>`).join('')}</select></label><label for="entry-amount">Amount<input id="entry-amount" name="amount" type="number" min="0.01" step="0.01" inputmode="decimal" value="${esc(existing?.amount??'')}" required></label><label for="entry-value">Current Value<input id="entry-value" name="value" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(entryCurrentValue(existing))}"></label></div><button class="primary basket-save" type="submit">${duplicateEntryMode?'Save copy':existing?'Save changes':'Save EPFO Entry'}</button></section></form></section>`;

}

function goldSilverForm(existing){

 const types=['Buy','Sell'],assets=['Gold','Silver'],holdings=['Physical','ETF','Digital'];

 return `<section class="stocks-form category-entry-form"><form id="entry-form"><section class="card stocks-form-tile"><div class="stocks-section-heading"><span class="stocks-section-icon">${icon('receipt_long')}</span><h2>Transaction Details</h2></div><label class="stocks-field stocks-date-label" for="entry-date">Transaction Date<span class="stocks-date-control"><input id="entry-date" name="date" type="date" value="${esc(existing?.date||today())}" required>${icon('calendar_month')}</span></label><label class="stocks-field" for="gold-platform">Platform<input id="gold-platform" name="detail_platform" maxlength="100" value="${esc(existing?.details?.platform||'')}"></label><label class="stocks-field" for="entry-type">Transaction Type<select id="entry-type" name="type">${types.map(type=>`<option value="${esc(type)}" ${type===existing?.type?'selected':''}>${esc(type)}</option>`).join('')}</select></label><label class="stocks-field" for="entry-title">Description<input id="entry-title" name="title" maxlength="150" value="${esc(existing?.title||'')}" placeholder="Optional note" required></label></section><section class="card stocks-form-tile"><div class="stocks-section-heading"><span class="stocks-section-icon">${icon('category_gold_silver')}</span><h2>Gold / Silver Details</h2></div><div class="category-detail-grid"><label for="gold-asset">Asset Type<select id="gold-asset" name="detail_assetType">${assets.map(value=>`<option value="${esc(value)}" ${value===(existing?.details?.assetType||'Gold')?'selected':''}>${esc(value)}</option>`).join('')}</select></label><label for="gold-holding">Holding Type<select id="gold-holding" name="detail_holdingType">${holdings.map(value=>`<option value="${esc(value)}" ${value===(existing?.details?.holdingType||'Physical')?'selected':''}>${esc(value)}</option>`).join('')}</select></label><label for="gold-quantity">Quantity<input id="gold-quantity" name="detail_quantity" type="number" min="0.000001" step="any" inputmode="decimal" placeholder="Grams" value="${esc(existing?.details?.quantity||'')}" required></label><label for="gold-price">Price Per Gram<input id="gold-price" name="detail_pricePerGram" type="number" min="0.000001" step="any" inputmode="decimal" value="${esc(existing?.details?.pricePerGram||'')}" required></label><label for="entry-amount">Amount<input id="entry-amount" name="amount" type="number" min="0.01" step="0.01" inputmode="decimal" value="${esc(existing?.amount??'')}" required></label><label for="gold-charges">Charges<input id="gold-charges" name="detail_charges" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(existing?.details?.charges||'0')}"></label><label for="entry-value">Current Value<input id="entry-value" name="value" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(entryCurrentValue(existing))}"></label></div><button class="primary basket-save" type="submit">${duplicateEntryMode?'Save copy':existing?'Save changes':'Save Gold / Silver Entry'}</button></section></form></section>`;

}

function licForm(existing){

 const types=['Premium','Maturity'],frequencies=['Monthly','Quarterly','Half-yearly','Yearly','Single premium'];

 return `<section class="stocks-form category-entry-form"><form id="entry-form"><section class="card stocks-form-tile"><div class="stocks-section-heading"><span class="stocks-section-icon">${icon('receipt_long')}</span><h2>Transaction Details</h2></div><label class="stocks-field stocks-date-label" for="entry-date">Transaction Date<span class="stocks-date-control"><input id="entry-date" name="date" type="date" value="${esc(existing?.date||today())}" required>${icon('calendar_month')}</span></label><label class="stocks-field" for="lic-platform">Platform<input id="lic-platform" name="detail_platform" maxlength="100" value="${esc(existing?.details?.platform||'')}"></label><label class="stocks-field" for="entry-type">Transaction Type<select id="entry-type" name="type">${types.map(type=>`<option value="${esc(type)}" ${type===existing?.type?'selected':''}>${esc(type)}</option>`).join('')}</select></label><label class="stocks-field" for="entry-title">Description<input id="entry-title" name="title" maxlength="150" value="${esc(existing?.title||'')}" placeholder="Optional note" required></label></section><section class="card stocks-form-tile"><div class="stocks-section-heading"><span class="stocks-section-icon">${icon('category_lic')}</span><h2>LIC Details</h2></div><div class="category-detail-grid"><label for="lic-policy-name">Policy Name<input id="lic-policy-name" name="detail_policyName" maxlength="150" value="${esc(existing?.details?.policyName||'')}"></label><label for="lic-policy-number">Policy Number<input id="lic-policy-number" name="detail_policyNumber" maxlength="80" value="${esc(existing?.details?.policyNumber||'')}"></label><label for="lic-sum-assured">Sum Assured<input id="lic-sum-assured" name="detail_sumAssured" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(existing?.details?.sumAssured||'')}"></label><label for="lic-nominee">Nominee<input id="lic-nominee" name="detail_nominee" maxlength="120" placeholder="Optional" value="${esc(existing?.details?.nominee||'')}"></label><label for="lic-frequency">Premium Frequency<select id="lic-frequency" name="detail_premiumFrequency">${frequencies.map(value=>`<option value="${esc(value)}" ${value===existing?.details?.premiumFrequency?'selected':''}>${esc(value)}</option>`).join('')}</select></label><label for="lic-premium-date">Premium Date<input id="lic-premium-date" name="detail_premiumDate" type="date" value="${esc(existing?.details?.premiumDate||'')}"></label><label for="entry-amount">Amount<input id="entry-amount" name="amount" type="number" min="0.01" step="0.01" inputmode="decimal" value="${esc(existing?.amount??'')}" required></label><label for="entry-value">Current Value<input id="entry-value" name="value" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(entryCurrentValue(existing))}"></label></div><button class="primary basket-save" type="submit">${duplicateEntryMode?'Save copy':existing?'Save changes':'Save LIC Entry'}</button></section></form></section>`;

}

function form(){

  const existing=editingEntryId?data.entries.find(entry=>entry.id===editingEntryId):null;

  if(selected==='Mutual Fund'&&mode==='entry')return mutualFundForm(existing);

  if(selected==='Recurring Deposit'&&mode==='entry')return recurringDepositForm(existing);

  if(selected==='Fixed Deposit'&&mode==='entry')return fixedDepositForm(existing);

  if(selected==='PPF'&&mode==='entry')return ppfForm(existing);

  if(selected==='EPFO'&&mode==='entry')return epfoForm(existing);

  if(selected==='Gold / Silver'&&mode==='entry')return goldSilverForm(existing);

  if(selected==='LIC'&&mode==='entry')return licForm(existing);

  const typeOptions=selected==='LIC'?['Premium','Maturity']:selected==='Real Estate'?['Buy','Sell','Rent']:selected==='Gold / Silver'?['Buy','Sell']:selected==='Crypto'?['Buy','Sell','Deposit','Withdrawal']:['Buy','Sell','Deposit','Interest','Withdrawal'];

  const transactionDetails=renderFields(entryFields[selected],existing?.details||{},esc);

  const categoryIcon=categoryVisuals[selected]?.icon||'receipt_long';

  return `<section class="stocks-form category-entry-form"><form id="entry-form"><section class="card stocks-form-tile"><div class="stocks-section-heading"><span class="stocks-section-icon">${icon('receipt_long')}</span><h2>Transaction Details</h2></div><label class="stocks-field stocks-date-label" for="entry-date">Transaction Date<span class="stocks-date-control"><input id="entry-date" name="date" type="date" value="${esc(existing?.date||today())}" required>${icon('calendar_month')}</span></label><label class="stocks-field" for="category-platform">Platform<input id="category-platform" name="detail_platform" maxlength="100" value="${esc(existing?.details?.platform||'')}"></label><label class="stocks-field" for="entry-type">Transaction Type<select id="entry-type" name="type">${typeOptions.map(type=>`<option value="${esc(type)}" ${existing?.type===type?'selected':''}>${esc(type)}</option>`).join('')}</select></label><label class="stocks-field" for="entry-title">Description<input id="entry-title" name="title" maxlength="150" value="${esc(existing?.title||'')}" placeholder="${esc(selected)} transaction" required></label></section><section class="card stocks-form-tile"><div class="stocks-section-heading"><span class="stocks-section-icon">${icon(categoryIcon)}</span><h2>${esc(selected)} Details</h2></div><div class="category-detail-grid">${transactionDetails}</div><div class="stocks-field-grid"><label class="stocks-field" for="entry-amount">Amount<input id="entry-amount" name="amount" type="number" min="0.01" step="0.01" inputmode="decimal" value="${esc(existing?.amount??'')}" required></label><label class="stocks-field" for="entry-value">Current Value (optional)<input id="entry-value" name="value" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(entryCurrentValue(existing))}"></label></div><div class="sale-details" id="sale-details" ${existing?.type==='Sell'?'':'hidden'}><label class="stocks-field" for="entry-basis">Cost basis removed<input id="entry-basis" name="basisRemoved" type="number" min="0" step="0.01" value="${esc(existing?.basisRemoved??'')}"></label><label class="stocks-field" for="entry-removed">Holding value removed<input id="entry-removed" name="valueRemoved" type="number" min="0" step="0.01" value="${esc(existing?.valueRemoved??'')}"></label></div><button class="primary basket-save" type="submit">${duplicateEntryMode?'Save copy':existing?'Save changes':`Save ${esc(selected)} Entry`}</button></section></form></section>`;

}

// Stocks form: basket-specific transaction fields and repeatable stock rows.

function stockRow(item={},index=document.querySelectorAll('.basket-row').length){return `<article class="basket-row"><div class="basket-row-heading"><strong>Item ${index+1}</strong><button type="button" class="basket-remove-stock" data-remove-stock aria-label="Delete item ${index+1}" title="Delete stock item">${icon('delete')}</button></div><div class="basket-item-fields"><label>Stock Ticker<input name="ticker" maxlength="30" placeholder="e.g., INFY" value="${esc(item.ticker??'')}" required></label><label>Stock Name<input name="stockName" maxlength="100" placeholder="e.g., Infosys Ltd" value="${esc(item.stockName??'')}"></label><label>Quantity<input name="quantity" type="number" min="0.000001" step="any" placeholder="0" value="${esc(item.quantity??'')}" required></label><label>Price Per Share<input name="price" type="number" min="0.000001" step="any" placeholder="₹ 0.00" value="${esc(item.price??'')}" required></label></div></article>`}

function basketForm(){const entry=data.entries.find(item=>item.id===editingEntryId);const items=entry?.basket?.lineItems||[{}];return `<section class="stocks-form"><form id="basket-form"><section class="card stocks-form-tile"><div class="stocks-section-heading"><span class="stocks-section-icon">${icon('receipt_long')}</span><h2>Transaction Details</h2></div><label class="stocks-field stocks-date-label" for="basket-date">Trade Date<span class="stocks-date-control"><input id="basket-date" name="date" type="date" value="${esc(entry?.date??today())}" required>${icon('calendar_month')}</span></label><label class="stocks-field" for="basket-broker">Broker<input id="basket-broker" name="broker" value="${esc(entry?.details?.broker??'')}" placeholder="e.g., Zerodha, Groww, Angel One" maxlength="100"></label><div class="stocks-field-grid"><label class="stocks-field" for="basket-exchange">Exchange<select id="basket-exchange" name="exchange"><option value="">Select exchange</option>${['NSE','BSE'].map(value=>`<option value="${esc(value)}" ${entry?.details?.exchange===value?'selected':''}>${esc(value)}</option>`).join('')}</select></label><label class="stocks-field" for="basket-order-type">Order Type<select id="basket-order-type" name="orderType"><option value="">Select order type</option>${['Delivery','Intraday'].map(value=>`<option value="${esc(value)}" ${entry?.details?.orderType===value?'selected':''}>${esc(value)}</option>`).join('')}</select></label></div><label class="stocks-field" for="basket-type">Transaction Type<select id="basket-type" name="type">${['Buy','Sell','Dividend'].map(value=>`<option value="${esc(value)}" ${(entry?.type===value||(value==='Dividend'&&entry?.type==='Dividends'))?'selected':''}>${esc(value)}</option>`).join('')}</select></label><label class="stocks-field" for="basket-title">Description<input id="basket-title" name="title" value="${esc(entry?.title??'')}" placeholder="Optional note or strategy tag" maxlength="100"></label></section><section class="card stocks-form-tile"><div class="stocks-items-heading"><div class="stocks-section-heading"><span class="stocks-section-icon">${icon('category_stocks')}</span><h2>Stocks Details</h2></div><button type="button" class="basket-add-stock" data-add-stock>${icon('add')}<span>Add Stock</span></button></div><div id="basket-rows">${items.map((item,index)=>stockRow(item,index)).join('')}</div><label class="stocks-field" for="basket-charges">Total Charges<input id="basket-charges" name="charges" type="number" min="0" step="0.01" value="${esc(entry?.basket?.charges??0)}" placeholder="₹ 0"></label><div class="sale-details" id="sale-details" ${entry?.type==='Sell'?'':'hidden'}><label class="stocks-field" for="basket-basis"><span class="basket-value-label">Original cost of shares sold<button type="button" class="basket-value-info" aria-label="About original cost of shares sold" aria-expanded="false" data-stocks-help="basket-basis-help">i</button></span><input id="basket-basis" name="basisRemoved" type="number" min="0" step="0.01" value="${esc(entry?.basisRemoved??'')}"><span class="basket-value-help" id="basket-basis-help" hidden>The amount you originally paid for the shares when you bought them earlier.</span></label></div><div class="basket-estimate"><span>Estimated Basket Total</span><strong id="basket-estimated-total">${money(entry?.basket?.amount??0)}</strong></div><button class="primary basket-save" type="submit">${duplicateEntryMode?'Save copy':'Save Stocks Entry'}</button></section></form></section>`}

function updateBasketEstimate(){const form=$('#basket-form'),output=$('#basket-estimated-total');if(!form||!output)return;const values=formValues(form);const items=[...form.querySelectorAll('.basket-row')].map(row=>({ticker:row.querySelector('[name=ticker]').value,quantity:row.querySelector('[name=quantity]').value,price:parseMoney(row.querySelector('[name=price]').value)}));try{output.textContent=money(calculateBasket(items,values.charges||0,values.type).amount)}catch{output.textContent=money(0)}}

function renumberStockRows(){document.querySelectorAll('#basket-rows .basket-row').forEach((row,index)=>{const number=index+1,title=row.querySelector('.basket-row-heading strong'),remove=row.querySelector('[data-remove-stock]');if(title)title.textContent=`Item ${number}`;if(remove)remove.setAttribute('aria-label',`Delete item ${number}`)})}

function activity(){

  const debit=e=>['Sell','Withdrawal'].includes(e.type);

  const all=[...data.entries];

  const dateKey=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

  const now=new Date(),todayKey=today();let rangeStart='',rangeEnd='';

  const monthBase=new Date(now.getFullYear(),now.getMonth(),1);

  const selectedMonth=new Date(monthBase.getFullYear(),monthBase.getMonth()+activityMonthOffset,1);

  const selectedMonthStart=selectedMonth?dateKey(selectedMonth):'',selectedMonthEnd=selectedMonth?dateKey(new Date(selectedMonth.getFullYear(),selectedMonth.getMonth()+1,0)):'';

  const monthEntries=all.filter(e=>e.date>=selectedMonthStart&&e.date<=selectedMonthEnd);

  if(activityDateRange==='this-month'){rangeStart=dateKey(new Date(now.getFullYear(),now.getMonth(),1));rangeEnd=todayKey}

  else if(activityDateRange==='last-month'){rangeStart=dateKey(new Date(now.getFullYear(),now.getMonth()-1,1));rangeEnd=dateKey(new Date(now.getFullYear(),now.getMonth(),0))}

  else if(activityDateRange==='last-3-months'){rangeStart=dateKey(new Date(now.getFullYear(),now.getMonth()-2,1));rangeEnd=todayKey}

  else if(activityDateRange==='this-year'){rangeStart=dateKey(new Date(now.getFullYear(),0,1));rangeEnd=todayKey}

  else if(activityDateRange==='custom'){rangeStart=activityStartDate;rangeEnd=activityEndDate}

  const formatRange=d=>d?new Date(d+'T00:00:00').toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}):'';

  const matches=all.filter(e=>{

    const typeMatch=filter==='All'||(filter==='Dividends'?['Dividends','Dividend'].includes(e.type):e.type===filter);

    const flowMatch=activityFlow==='All'||(activityFlow==='Debits'?debit(e):!debit(e));

    const dateMatch=(!rangeStart||e.date>=rangeStart)&&(!rangeEnd||e.date<=rangeEnd);

    const monthMatch=e.date>=selectedMonthStart&&e.date<=selectedMonthEnd;

    const categoryMatch=activityCategory==='All'||e.category===activityCategory;

    const searchText=`${e.title} ${e.category} ${e.type} ${JSON.stringify(e.details||{})} ${(e.basket?.lineItems||[]).map(i=>i.ticker).join(' ')}`.toLowerCase();

    return typeMatch&&flowMatch&&dateMatch&&monthMatch&&categoryMatch&&searchText.includes(search.toLowerCase());

  });

  matches.sort((a,b)=>activitySort==='Oldest'?a.date.localeCompare(b.date):activitySort==='Highest amount'?Number(b.amount||0)-Number(a.amount||0)||b.date.localeCompare(a.date):b.date.localeCompare(a.date));

  const matchingTotal=matches.reduce((sum,e)=>sum+Number(e.amount||0),0);

  const dates=matches.map(e=>e.date).filter(Boolean).sort();

  const investedTypes=new Set(['Buy','SIP','Lumpsum','Deposit','Premium']);

  const investedTotal=matches.filter(e=>investedTypes.has(e.type)).reduce((sum,e)=>sum+Number(e.amount||0),0);

  const withdrawalTotal=matches.filter(e=>e.type==='Sell'||e.type==='Withdrawal').reduce((sum,e)=>sum+Number(e.amount||0),0);

  const incomeTotal=matches.filter(e=>e.type==='Dividends'||e.type==='Dividend'||e.type==='Interest'||e.type==='Rent').reduce((sum,e)=>sum+Number(e.amount||0),0);

  const typeChips=['All','Buy','Sell','SIP','Lumpsum','Dividends','Deposit','Interest','Premium','Rent'];

  const sortOptions=['Newest','Oldest','Highest amount'];

  const flowOptions=['All','Credits','Debits'];

  const entryRow=e=>{const date=new Date(e.date+'T00:00:00'),day=date.toLocaleDateString('en-IN',{day:'2-digit'}),month=date.toLocaleDateString('en-IN',{month:'short'}),fullDate=formatRange(e.date),rowTitle=entryDisplayName(e);return `<article class="activity-row"><div class="activity-row-open" data-entry-detail="${esc(e.id)}" tabindex="0" role="link" aria-label="View transaction details for ${esc(rowTitle)}"><time class="activity-date" datetime="${esc(e.date)}" aria-label="${fullDate}"><span>${day}</span><span>${month}</span></time>${entryBadge(e.category)}<div class="activity-main"><strong>${esc(rowTitle)}</strong><span class="activity-subtitle">${esc(e.category)} · <span class="transaction-type-label" data-type="${esc(e.type)}">${esc(e.type)}</span></span></div><strong class="activity-amount transaction-type-label" data-type="${esc(e.type)}">${money(e.amount)}</strong></div></article>`};

  const rangeOptions=[['all','All time'],['this-month','This month'],['last-month','Last month'],['last-3-months','Last 3 months'],['this-year','This year'],['custom','Custom range']];

  const categoryOptions=[['All','All categories'],...categories.map(([name])=>[name,name])];

  const typeOptions=['All','Buy','Sell','SIP','Lumpsum','Dividends','Deposit','Interest','Premium','Rent'];

  const selectOptions=(items,value)=>items.map(item=>{const [v,label]=Array.isArray(item)?item:[item,item];return `<option value="${esc(v)}" ${value===v?'selected':''}>${esc(label)}</option>`}).join('');

  const activeFilters=activityDateRange!=='all'||activityCategory!=='All'||filter!=='All'||activitySort!=='Newest'||activityFlow!=='All';

  const monthLabel=selectedMonth.toLocaleDateString('en-IN',{month:'long',year:'numeric'});

  const monthNavigation=`<section class="activity-month-navigation"><div class="activity-month-nav-row"><button class="activity-month-arrow" data-activity-month-step="-1" aria-label="Previous month">${icon('chevron_left')}</button><strong>${monthLabel}</strong><button class="activity-month-arrow" data-activity-month-step="1" aria-label="Next month">${icon('chevron_right')}</button></div><div class="activity-month-subheader"><span>${matches.length} entries</span><strong>${money(matchingTotal)}</strong></div></section>`;

  return `<section class="card activity-summary"><div class="activity-summary-top"><div><p>Total transactions</p><h2>${matches.length}</h2></div><div class="right"><p>Net cash flow</p><strong class="activity-total-amount">${money(investedTotal+incomeTotal-withdrawalTotal)}</strong></div></div><p class="activity-range">${dates.length?`From ${formatRange(dates[0])} to ${formatRange(dates.at(-1))}`:'No transactions this month'}</p><div class="activity-flow-summary"><div class="activity-credit"><span>INVESTED</span><strong>${money(investedTotal)}</strong></div><div class="activity-income"><span>INCOME</span><strong>${money(incomeTotal)}</strong></div><div class="activity-debit"><span>WITHDRAWALS</span><strong>${money(withdrawalTotal)}</strong></div></div></section><div class="activity-search-row"><label class="activity-search-field">${icon('search')}<input class="search" id="search" type="search" placeholder="Search fund, ticker, bank, folio..." value="${esc(search)}" aria-label="Search transactions"></label><button class="activity-filter-button ${showActivityFilters||activeFilters?'is-active':''}" data-toggle-activity-filters aria-expanded="${showActivityFilters}" aria-controls="activity-filter-panel">${icon('filter_list')}</button></div><div class="chips activity-type-chips" aria-label="Transaction type filter">${typeChips.map(x=>`<button class="chip ${filter===x?'active':''}" data-filter="${x}" aria-pressed="${filter===x}">${x}</button>`).join('')}</div>${showActivityFilters?`<section class="card activity-filter-panel" id="activity-filter-panel"><div class="activity-filter-fields"><label class="activity-filter-field">Date Range<select id="activity-date-range">${selectOptions(rangeOptions,activityDateRange)}</select></label><label class="activity-filter-field">Category<select id="activity-category-filter">${selectOptions(categoryOptions,activityCategory)}</select></label><label class="activity-filter-field">Transaction Type<select id="activity-transaction-type">${selectOptions(typeOptions.map(x=>[x,x==='All'?'All types':x]),filter)}</select></label><label class="activity-filter-field">Sort By<select id="activity-sort">${selectOptions(sortOptions,activitySort)}</select></label><label class="activity-filter-field">Flow<select id="activity-flow">${selectOptions(flowOptions,activityFlow)}</select></label><div class="activity-date-filter-range" ${activityDateRange==='custom'?'':'hidden'}><label class="activity-filter-field">From<input id="activity-start-date" type="date" value="${esc(activityStartDate)}"></label><label class="activity-filter-field">To<input id="activity-end-date" type="date" value="${esc(activityEndDate)}"></label></div></div><button type="button" class="activity-clear-filters" data-clear-activity-filters>Clear filters</button></section>`:''}${monthNavigation}${matches.length?`<div class="card activity-ledger">${matches.map(entryRow).join('')}</div>`:'<p class="empty activity-no-results">No matching transactions.</p>'}`;

}

function transactionDetail(){

  const entry=data.entries.find(item=>item.id===selectedTransactionId);

  if(!entry)return '<section class="card"><p class="empty">This transaction could not be found.</p></section>';

  const account=data.accounts.find(item=>item.id===entry.accountId);

  const formatValue=(key,value)=>{

    if(value===null||value===undefined||value==='')return 'Not set';

    if(typeof value==='boolean')return value?'Yes':'No';

    if(typeof value==='object')return JSON.stringify(value);

    if(/(amount|value|price|cost|premium|charge|basis|contribution)/i.test(key)&&Number.isFinite(Number(value)))return money(Number(value));

    return String(value);

  };

  const row=(label,value)=>`<div class="transaction-detail-row"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`;

  const humanize=key=>key.replace(/([a-z0-9])([A-Z])/g,'$1 $2').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());

  const flatten=(source,prefix='')=>Object.entries(source||{}).flatMap(([key,value])=>{

    if(value===undefined||value===null||value==='')return [];

    const label=prefix?`${prefix} · ${humanize(key)}`:humanize(key);

    if(Array.isArray(value))return value.flatMap((item,index)=>item&&typeof item==='object'?flatten(item,`${label} ${index+1}`):[[`${label} ${index+1}`,formatValue(key,item)]]);

    if(typeof value==='object')return flatten(value,label);

    return [[label,formatValue(key,value)]];

  });

const transactionFields=entry.category==='Stocks'?[['Trade Date',dateText(entry.date)],['Broker',entry.details?.broker||'Not set'],['Exchange',entry.details?.exchange||'Not set'],['Order Type',entry.details?.orderType||'Not set'],['Transaction Type',entry.type],['Description',entry.title]]:[['Transaction Date',dateText(entry.date)],['Platform',entry.details?.platform||'Not set'],['Transaction Type',entry.type],['Description',entry.title]];

  const detailLabels={accountNumber:'Account Number',bankName:'Bank Name',interestRate:'Annual Interest Rate (%)',tenureMonths:'Tenure (months)',autoDebitDay:'Auto-Debit Day',startDate:'Start Date',maturityDate:'Maturity Date',maturityAmount:'Maturity Amount',financialYear:'Financial Year',recordDate:entry.type==='Withdrawal'?'Withdrawal Date':'Contribution Date',contributionFrequency:'Contribution Frequency',depositFrequency:'Deposit Frequency',assetType:'Asset Type',holdingType:'Holding Type',quantity:entry.category==='Gold / Silver'?'Quantity (grams)':'Quantity',pricePerGram:'Price Per Gram',policyName:'Policy Name',policyNumber:'Policy Number',sumAssured:'Sum Assured',premiumFrequency:'Premium Frequency',premiumDate:'Premium Date',nominee:'Nominee',fundName:'Fund Name',folioNumber:'Folio Number',charges:'Total Charges',employerName:'Employer Name',memberId:'Member ID',platform:'Platform'};

  const details=flatten(Object.fromEntries(Object.entries(entry.details||{}).filter(([key])=>!['platform','broker','exchange','orderType'].includes(key)).map(([key,value])=>[detailLabels[key]||humanize(key),['accountNumber','folioNumber'].includes(key)&&String(value??'').trim()?identifierHash(value):value])));

  const figures=flatten(entry.fundFigures);

  const categoryFields=[['Amount',money(entry.amount)],...(entry.category!=='Mutual Fund'&&entry.value!==null&&entry.value!==undefined?[['Current Value',money(entry.value)]]:[]),...(entry.category==='Mutual Fund'?[['NAV',entry.fundFigures?.nav??entry.details?.nav??'Not set'],['Units',entry.fundFigures?.units??entry.details?.units??'Not set']]:[]),...figures.filter(([label])=>!['Nav','Units'].includes(label))];

  const basket=entry.basket||{};

  const basketSummary=flatten(Object.fromEntries(Object.entries(basket).filter(([key])=>key!=='lineItems')));

  const legacyLines=entry.legacy?.rawData?.lineItems||entry.legacy?.calculated?.lineItems||[];

  const basketLines=basket.lineItems||legacyLines;

  const lines=basketLines.map((line,index)=>{const stockName=line.stockName||line.name||line.ticker||`Holding ${index+1}`;const quantity=line.quantity??line.units;const price=line.price??line.pricePerShare??line.nav;const lineDetails=flatten(Object.fromEntries(Object.entries(line).filter(([key])=>!['id','ticker','stockName','name','quantity','units','price','pricePerShare','nav'].includes(key))),`Holding ${index+1}`);return `<div class="transaction-detail-line"><strong>${esc(stockName)}${line.ticker&&line.ticker!==stockName?` (${esc(line.ticker)})`:''}</strong><span>${quantity!=null?`${esc(quantity)} units`:''}${price!=null?` · ${money(price)} each`:''}</span></div>${lineDetails.map(([label,value])=>row(label,value)).join('')}`}).join('');

  const detailCard=(title,items)=>items.length?`<section class="card transaction-detail-card"><h2>${esc(title)}</h2>${items.map(([label,value])=>row(label,value)).join('')}</section>`:'';

  const exchange=entry.details?.exchange||entry.legacy?.rawData?.exchange;

  const summaryLabel=`${String(entry.type||'Transaction').toUpperCase()} · ${exchange||entry.category}`;

  return `<section class="card transaction-detail-hero"><div class="transaction-detail-heading">${entryBadge(entry.category)}<div><h2>${esc(entry.category)}</h2><p>${esc(summaryLabel)}</p></div></div><strong class="transaction-detail-total">${money(entry.amount)}</strong><time class="transaction-detail-date">${dateText(entry.date)}</time></section><section class="card transaction-detail-card"><h2>Transaction details</h2>${transactionFields.map(([label,value])=>row(label,value)).join('')}</section>${detailCard(`${entry.category} Details`,[...details,...categoryFields])}${basketSummary.length||lines?`<section class="card transaction-detail-card"><h2>Stock basket</h2>${basketSummary.map(([label,value])=>row(label,value)).join('')}${lines}</section>`:''}<div class="transaction-detail-actions"><button class="primary transaction-detail-edit" data-edit-entry="${esc(entry.id)}" aria-label="Edit transaction" title="Edit transaction">${icon('edit')}</button><button class="transaction-detail-duplicate" data-duplicate-entry="${esc(entry.id)}" aria-label="Duplicate transaction" title="Duplicate transaction">${icon('duplicate')}</button><button class="transaction-detail-delete" data-delete-entry="${esc(entry.id)}" aria-label="Delete transaction" title="Delete transaction">${icon('delete')}</button><button class="transaction-detail-share" data-share-entry="${esc(entry.id)}" aria-label="Share transaction as image" title="Share as image">${icon('share')}</button></div>`;

}

let activeAppDialogResolver=null;
function closeAppDialog(result=false){
  const overlay=$('#app-dialog-overlay');
  overlay?.remove();
  const resolve=activeAppDialogResolver;
  activeAppDialogResolver=null;
  resolve?.(result);
}
function showAppDialog(message,{title='WealthNest',confirmLabel='OK',cancelLabel='',destructive=false}={}){
  closeAppDialog(false);
  return new Promise(resolve=>{
    activeAppDialogResolver=resolve;
    const cancelButton=cancelLabel?`<button type="button" class="app-dialog-cancel" data-action="app-dialog-cancel">${esc(cancelLabel)}</button>`:'';
    document.body.insertAdjacentHTML('beforeend',`<div class="app-dialog-overlay" id="app-dialog-overlay"><section class="app-dialog" role="alertdialog" aria-modal="true" aria-labelledby="app-dialog-title" aria-describedby="app-dialog-message"><h2 id="app-dialog-title">${esc(title)}</h2><p id="app-dialog-message">${esc(String(message)).replace(/\n/g,'<br>')}</p><div class="app-dialog-actions">${cancelButton}<button type="button" class="app-dialog-confirm${destructive?' is-destructive':''}" data-action="app-dialog-confirm">${esc(confirmLabel)}</button></div></section></div>`);
    $('#app-dialog-confirm')?.focus();
    $('#app-dialog-overlay [data-action="app-dialog-confirm"]')?.focus();
  });
}
function showAppMessage(message,title='WealthNest'){return showAppDialog(message,{title})}
function showAppConfirm(message,title='Please confirm'){return showAppDialog(message,{title,confirmLabel:'Continue',cancelLabel:'Cancel'})}

function closeNameDialog(){$('#name-dialog-overlay')?.remove()}
function showNameDialog(){
  if($('#name-dialog-overlay'))return;
  document.body.insertAdjacentHTML('beforeend',`<div class="name-dialog-overlay" id="name-dialog-overlay"><section class="name-dialog" role="dialog" aria-modal="true" aria-labelledby="name-dialog-title"><button class="name-dialog-close" type="button" data-action="cancel-name-dialog" aria-label="Close">×</button><h2 id="name-dialog-title">Display name</h2><p>Choose the name WealthNest uses to greet you.</p><form id="name-dialog-form"><label for="name-dialog-input">Name</label><input id="name-dialog-input" name="name" type="text" maxlength="80" autocomplete="nickname" value="${esc(data.name||'')}" required><div class="name-dialog-actions"><button class="name-dialog-cancel" type="button" data-action="cancel-name-dialog">Cancel</button><button class="name-dialog-save" type="submit">Save</button></div></form></section></div>`);
  $('#name-dialog-input')?.focus();
}

function showLockSetup(lockImmediately=false){

  if($('#lock-setup-overlay'))return;

  lockAfterSetup=lockImmediately;

  document.body.insertAdjacentHTML('beforeend',`<div class="lock-setup-overlay" id="lock-setup-overlay"><section class="lock-setup-dialog" role="dialog" aria-modal="true" aria-labelledby="lock-setup-title"><button class="lock-setup-close" type="button" data-action="cancel-lock-setup" aria-label="Close">×</button><span class="lock-setup-badge">${icon('lock')}</span><h2 id="lock-setup-title">Set your App Lock PIN</h2><p>Choose a 4-digit PIN to protect access to WealthNest.</p><form id="lock-setup-form"><label for="lock-setup-pin">4-digit PIN<input id="lock-setup-pin" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" placeholder="••••" autocomplete="new-password" required></label><label for="lock-setup-confirm">Confirm PIN<input id="lock-setup-confirm" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" placeholder="••••" autocomplete="new-password" required></label><p class="lock-setup-error" id="lock-setup-error" role="alert"></p><div class="lock-setup-actions"><button type="button" class="settings-lock-now" data-action="cancel-lock-setup">Cancel</button><button class="settings-save-pin">Save PIN &amp; Enable</button></div></form></section></div>`);

  $('#lock-setup-pin').focus();

}

function settings(){

  const header=(ic,title)=>`<div class="settings-card-head"><span>${icon(ic)}</span><h2>${title}</h2></div>`;

  const rowIcon=(ic)=>`<span class="settings-row-icon">${icon(ic)}</span>`;

  const lastBackup=localStorage.getItem(BACKUP_STATUS_KEY);

  const lastBackupText=lastBackup?new Date(lastBackup).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'}):'Never';

  if(settingsPage==='reminders') return `<div class="reminders-page"><section class="settings-card reminders-editor"><div class="settings-card-body reminders-form-body"><p class="reminders-help">Reminders help you keep track of dates. They never create transactions automatically.</p><form class="reminder-form" id="reminder-form"><label class="reminder-name-field">Reminder name<input name="name" maxlength="100" placeholder="e.g. Monthly SIP contribution" required value="${esc(data.reminders.find(r=>r.id===editingReminderId)?.name||'')}"></label><label>Next due date<input name="dueDate" type="date" required value="${esc(data.reminders.find(r=>r.id===editingReminderId)?.dueDate||'')}"></label><label>Repeats<select name="frequency">${[['once','One time'],['weekly','Weekly'],['monthly','Monthly'],['quarterly','Quarterly'],['half-yearly','Half-yearly'],['yearly','Yearly']].map(([v,l])=>`<option value="${v}" ${(data.reminders.find(r=>r.id===editingReminderId)?.frequency||'monthly')===v?'selected':''}>${l}</option>`).join('')}</select></label><label>Category (optional)<select name="category"><option value="">No category</option>${categories.map(([name])=>`<option value="${esc(name)}" ${data.reminders.find(r=>r.id===editingReminderId)?.category===name?'selected':''}>${esc(name)}</option>`).join('')}</select></label><label>Amount (₹)<input name="amount" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Optional for reminders" value="${esc(data.reminders.find(r=>r.id===editingReminderId)?.amount??'')}"></label><div class="reminder-form-actions"><button class="primary" type="submit">${icon('event_available')}<span>${editingReminderId?'Save changes':'Add Reminder'}</span></button>${editingReminderId?'<button class="settings-action" type="button" data-reminder-cancel>Cancel</button>':''}</div></form></div></section><section class="settings-card scheduled-reminders"><div class="reminders-list-header"><h2>Scheduled Reminders</h2><span class="reminders-count">${data.reminders.filter(r=>!r.completed).length} active</span></div><div class="reminders-list-body">${data.reminders.length?data.reminders.slice().sort((a,b)=>Number(Boolean(a.completed))-Number(Boolean(b.completed))||(a.dueDate||'').localeCompare(b.dueDate||'')).map(r=>{const next=r.completed?null:r.dueDate,overdue=!r.completed&&r.dueDate<today(),frequency=r.frequency==='once'?'One time':r.frequency||'One time',amount=r.amount!==''&&r.amount!=null?money(r.amount):'';return `<article class="reminder-row ${r.completed?'is-complete':''}"><div class="reminder-entry-summary"><span class="reminder-entry-icon">${icon('event_available')}</span><div class="reminder-copy"><strong>${esc(r.name)}</strong><span>${dateText(r.dueDate)} · ${esc(r.category||'Reminder only')} · ${esc(frequency)}</span></div><div class="reminder-entry-value">${amount?`<strong>${amount}</strong>`:''}<span class="reminder-status ${r.completed?'is-complete':overdue?'is-overdue':''}">${r.completed?'Completed':overdue?'Overdue':'Upcoming'}</span></div></div><div class="reminder-actions">${!r.completed&&next?`<button class="reminder-action reminder-action-done" data-reminder-done="${esc(r.id)}">${icon('check_circle')}<span>Mark done</span></button>${r.frequency!=='once'?`<button class="reminder-action reminder-action-skip" data-reminder-skip="${esc(r.id)}">${icon('skip_next')}<span>Skip</span></button>`:''}`:''}<button class="reminder-action reminder-action-edit" data-reminder-edit="${esc(r.id)}">${icon('edit')}<span>Edit</span></button><button class="reminder-action reminder-action-delete" data-reminder-delete="${esc(r.id)}">${icon('delete')}<span>Delete</span></button></div></article>`}).join(''):'<p class="reminders-empty">No reminders yet. Add one above.</p>'}</div></section></div>`;

  if(settingsPage==='backup') return `<section class="settings-card backup-page">${header('cloud_sync','Backup & Restore')}<div class="settings-card-body backup-page-body"><div class="backup-last-status"><strong>Last backup:</strong><span>${esc(lastBackupText)}</span></div><div class="backup-folder-card"><strong>Backup folder: ${backupDirectory?esc(backupDirectory.name):'Not selected'}</strong><div class="backup-folder-actions">${supportsBackupFolder()?`<button class="settings-action" data-action="choose-backup-folder">${backupDirectory?'Change folder':'Choose folder'}</button>${backupDirectory?'<button class="settings-action backup-forget-folder" data-action="forget-backup-folder">Forget</button>':''}`:'<small>Backups use this browserâ€™s download location.</small>'}</div></div><div class="backup-actions-grid"><article class="backup-action-card"><span class="backup-action-icon backup-download-icon">${icon('database')}</span><h3>Backup</h3><p>Download a complete snapshot of your WealthNest data.</p><button class="backup-action-button backup-download-button" data-action="backup">${icon('download')}<span>Download</span></button></article><article class="backup-action-card"><span class="backup-action-icon backup-restore-icon">${icon('restore')}</span><h3>Restore</h3><p>Load a saved snapshot to restore your WealthNest records.</p><button class="backup-action-button backup-restore-button" data-action="restore">${icon('upload')}<span>Import</span></button></article></div><input id="restore-file" type="file" accept="application/json" hidden></div></section></div>`;  if(settingsPage==='csv') return `<section class='settings-card export-page'>${header('table_view','Export Options')}<div class='settings-card-body export-card-body'><div class='settings-export-period'><span>${icon('event_available')}<strong>Period</strong></span><select id='export-period'><option value='all'>All transactions</option><option value='this-month'>This month</option><option value='last-month'>Last month</option><option value='3m'>Last 3 months</option><option value='custom'>Custom range</option></select></div><div class='settings-export-dates' id='export-custom-range' hidden><label>From<input id='export-start' type='date'></label><label>To<input id='export-end' type='date'></label></div><div class='export-filters-grid'><label><span>${icon('category')}Category</span><select id='export-category'><option value=''>All categories</option>${categories.map(([name])=>`<option value="${esc(name)}">${esc(name)}</option>`).join('')}</select></label><label><span>${icon('category_ppf')}Account</span><select id='export-account'><option value=''>All accounts</option>${data.accounts.map(a=>`<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('')}</select></label></div><h3 class='export-types-title'>Include transactions</h3><details class='export-types-dropdown'><summary><span>Choose transaction types</span><span class='export-types-selected' id='export-types-selected'>All types</span>${icon('chevron_right')}</summary><div class='export-type-choices'>${['Buy','Sell','SIP','Lumpsum','Dividends','Deposit','Interest','Premium','Withdrawal','Rent'].map(type=>`<label class='export-type-choice'><input class='export-type-check' type="checkbox" value="${esc(type)}"><span>${esc(type)}</span></label>`).join('')}</div></details><div class='export-submit-row'><span class='export-selection-summary'>${icon('table_view')}<span id='export-selection-label'>CSV · 0 types selected</span></span><button class='settings-action settings-export-button' data-action='csv'>${icon('download')}<span>Export CSV</span></button></div></div></section></div>`;

  return `<button class="settings-reminder-tile" data-settings-page="reminders"><span class="settings-reminder-top">${icon('tune')}${icon('chevron_right')}</span><strong>Reminders</strong><small>Show upcoming dates in the app</small></button><button class="settings-navigation-card" data-settings-page="backup"><span class="settings-navigation-icon">${icon('cloud_sync')}</span><span class="settings-navigation-copy"><strong>Device Backup</strong><small>Backup &amp; restore local JSON data</small></span>${icon('chevron_right')}</button><button class="settings-navigation-card" data-settings-page="csv"><span class="settings-navigation-icon">${icon('table_view')}</span><span class="settings-navigation-copy"><strong>Export CSV</strong><small>Filter transactions and choose a date range</small></span>${icon('chevron_right')}</button>

  <section class="settings-card">${header('lock','Security')}<div class="settings-card-body"><div class="settings-row"><div class="settings-row-copy"><strong>App Lock</strong><span>Requires a saved PIN</span></div><input class="settings-toggle" type="checkbox" data-setting="lock" aria-label="App Lock" ${data.settings.lock?'checked':''}></div></div></section>

  <section class="settings-card">${header('info','About')}<div class="settings-card-body"><div class="settings-about-brand"><span class="settings-brand-mark">${ascendingLedger}</span><div><strong>WealthNest</strong><p>A private offline personal investment tracker for manual holdings, accounts, and due dates.</p></div></div><div class="settings-row settings-about-row">${rowIcon('download')}<div class="settings-row-copy"><strong>Install WealthNest</strong><span>Add this app to this device for quick access.</span></div><button class="settings-install" data-action="install-app">Install App</button></div><div class="settings-row settings-about-row settings-version-row">${rowIcon('smartphone')}<div class="settings-row-copy"><strong>App Version</strong><span>Current installed build for this device.</span></div><span class="settings-version">v1.0.0</span></div></div></section>

  <section class="settings-card">${header('admin_panel_settings','Data & Privacy')}<div class="settings-card-body"><div class="settings-row settings-about-row">${rowIcon('delete_forever')}<div class="settings-row-copy"><strong>Clear Local Data</strong><span>Remove WealthNest data stored on this device. This cannot be undone.</span></div><button class="settings-clear" data-action="clear-local-data">Clear</button></div></div></section>

  <section class="settings-local-banner"><span>${icon('verified_user')}</span><strong>Data stored locally</strong></section><div class="settings-footer-pill">Built with ${icon('favorite')} by <strong>VISIRA</strong></div>`

}

function render(){const currentRoute=captureRoute();if(lastRenderedRoute&&routeKey(currentRoute)!==routeKey(lastRenderedRoute)&&!restoringNavigation){navigationHistory.push(lastRenderedRoute);if(navigationHistory.length>50)navigationHistory.shift()}lastRenderedRoute=currentRoute;$('#header').classList.toggle('section-sticky',unlocked&&(screen==='home'||screen==='portfolio'||screen==='add'||screen==='activity'||screen==='settings'||screen==='transaction-detail'||screen==='valuation'));$('#header').classList.toggle('settings-header',unlocked&&screen==='settings');$('#header').classList.toggle('add-header',unlocked&&(screen==='add'||screen==='basket'));$('#header').classList.toggle('activity-header',unlocked&&(screen==='activity'||screen==='transaction-detail'));if(!unlocked){$('#header').innerHTML=header('Locked');$('#nav').innerHTML='';$('#main').innerHTML='<section class="card form"><h2>Unlock WealthNest</h2><form id="unlock-form"><label for="unlock-pin">PIN</label><input id="unlock-pin" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required><button class="primary">Unlock</button></form><p id="error" class="error"></p></section>';return}if(screen==='welcome'){$('#header').innerHTML='';$('#header').className='header welcome-header';$('#nav').innerHTML='';$('#main').innerHTML=welcome();$('#main').classList.add('welcome-content');return}$('#header').classList.remove('welcome-header');$('#main').classList.remove('welcome-content');const titles={basket:'Stock basket',calendar:'Due Dates',detail:detailStockTicker?.ticker||detailFund?.name||detailCategory,portfolio:'Portfolio',add:'Add Investment',activity:'Transaction History','transaction-detail':'Transaction Details',valuation:'Update valuation',settings:settingsPage==='backup'?'Device Backup':settingsPage==='csv'?'Export CSV':settingsPage==='reminders'?'Reminders':'Settings',form:mode==='account'?'Add Accounts':'Add Investment'};$('#header').innerHTML=header(titles[screen]);$('#nav').innerHTML=nav();$('#main').innerHTML=({home,portfolio,calendar,detail:categoryDetail,add,activity,'transaction-detail':transactionDetail,valuation:valuationForm,settings,form,basket:()=>basketForm()}[screen])();if(screen==='form'&&mode==='entry'&&editingEntryId){const entry=data.entries.find(e=>e.id===editingEntryId);const form=$('#entry-form');if(entry&&form&&selected!=='Mutual Fund'){for(const [key,value] of Object.entries(entry)){const field=form.elements.namedItem(key);if(field&&typeof value!=='object')field.value=value??''}for(const [key,value] of Object.entries(entry.details||{})){const field=form.elements.namedItem('detail_'+key);if(field)field.value=value??''}}}formatMoneyInputs($('#main'));}

function download(name,content,type){const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}

async function hash(pin){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(pin));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')}

document.addEventListener('click',ev=>{if(!ev.target.closest('[data-clear-activity-filters]'))return;activityDateRange='all';activityStartDate='';activityEndDate='';activityCategory='All';filter='All';activitySort='Newest';activityFlow='All';render()});

document.addEventListener('click',ev=>{const accountButton=ev.target.closest('button[data-detail-bank-account-key]');if(accountButton){const entry=data.entries.find(item=>item.category===detailCategory&&bankAccountKey(item)===accountButton.dataset.detailBankAccountKey);if(entry){detailBankAccount={key:bankAccountKey(entry)};screen='detail';render()}ev.preventDefault();ev.stopImmediatePropagation();return}if(ev.target.closest('[data-detail-category],[data-screen]'))detailBankAccount=null});
document.addEventListener('click',ev=>{const b=ev.target.closest('button');if(!b)return;if(b.dataset.detailStockTicker){detailStockTicker={ticker:b.dataset.detailStockTicker};screen='detail';render();ev.preventDefault();ev.stopImmediatePropagation();return}if(b.dataset.detailPolicyKey){detailFund={key:b.dataset.detailPolicyKey};render();ev.preventDefault();ev.stopImmediatePropagation();return}if(b.dataset.detailFundKey){const entry=data.entries.find(item=>item.category==='Mutual Fund'&&mutualFundIdentity(item).key===b.dataset.detailFundKey);if(!entry)return;detailFund=mutualFundIdentity(entry);screen='detail';render();ev.preventDefault();ev.stopImmediatePropagation();return}if(b.dataset.screen||b.dataset.detailCategory){detailFund=null;detailStockTicker=null}});

document.addEventListener('click',async ev=>{if(ev.target.id==='app-dialog-overlay'){closeAppDialog(false);
    return}
  if(ev.target.id==='name-dialog-overlay'){closeNameDialog();
    return}
  const allocationSegment=ev.target.closest('[data-allocation-filter]');
  if(allocationSegment){filter=allocationSegment.dataset.allocationFilter;
    render();
    return}
  const detail=ev.target.closest('[data-entry-detail]');
  if(detail){openTransactionDetail(detail.dataset.entryDetail);
    return}
  const b=ev.target.closest('button');
  if(!b)return;
  if(b.dataset.action==='undo-delete'){undoDelete();return}
  if(b.dataset.action==='app-dialog-confirm'){closeAppDialog(true);
    return}
  if(b.dataset.action==='app-dialog-cancel'){closeAppDialog(false);
    return}
  if(b.dataset.shareEntry){const entry=data.entries.find(item=>item.id===b.dataset.shareEntry);
    if(!entry)return;
    b.disabled=true;
    try{await shareTransactionImage(entry)}
    catch(error){showAppMessage('Unable to create the transaction page image. Please try again.')}
    finally{b.disabled=false}
    return}
  if(b.dataset.settingsPage){settingsPage=b.dataset.settingsPage;
    screen='settings';
    render();
    return}
  if(b.dataset.screen){if(b.dataset.screen==='settings')settingsPage='';
    if(b.dataset.screen==='add')mode='entry';
    screen=b.dataset.screen;
    filter='All';
    search='';
    render();
    return}
  if(b.dataset.action==='get-started'){localStorage.setItem(WELCOME_KEY,'1');
    screen='home';
    render();
    return}
  if(b.hasAttribute('data-toggle-activity-filters')){if(showActivityFilters){showActivityFilters=false;
      activityDateRange='all';
      activityStartDate='';
      activityEndDate='';
      activityCategory='All';
      filter='All';
      activitySort='Newest';
      activityFlow='All'}
    else{showActivityFilters=true}render();
    return}
  if(b.dataset.activityMonthStep){activityMonthOffset+=Number(b.dataset.activityMonthStep);
    render();
    return}
  if(b.dataset.filter){filter=b.dataset.filter;
    render();
    return}
  if(b.hasAttribute('data-calculate-epf')){const form=$('#entry-form');
    const values=formValues(form);
    try{const amount=form.elements.namedItem('amount');
      amount.value=epfContribution(values.detail_employeeContribution,values.detail_employerContribution).toFixed(2);
      formatMoneyField(amount)}
    catch(error){showAppMessage(error.message)}
    return}
  if(b.hasAttribute('data-project-deposit')){const form=$('#entry-form');
    const values=formValues(form);
    try{if(!['Buy','Deposit','SIP'].includes(values.type))throw Error('Choose a contribution type for a projection.');
      const result=depositProjection(selected,values.amount,values.detail_interestRate,values.detail_tenureMonths);
      $('#deposit-projection').textContent=`Illustrative total contributions: ${money(result.invested)} · Interest: ${money(result.interest)} · Estimated maturity: ${money(result.maturity)}. This is not the current balance.`}
    catch(error){$('#deposit-projection').textContent=error.message}
    return}
  if(b.hasAttribute('data-calculate-trade')){const form=$('#entry-form');
    const values=formValues(form);
    const details=Object.fromEntries(Object.entries(values).filter(([key])=>key.startsWith('detail_')).map(([key,value])=>[key.slice(7),value]));
    try{const amount=form.elements.namedItem('amount');
      amount.value=tradeAmount(selected,details,values.type).toFixed(2);
      formatMoneyField(amount)}
    catch(error){showAppMessage(error.message)}
    return}
  if(b.hasAttribute('data-add-stock')){$('#basket-rows').insertAdjacentHTML('beforeend',stockRow());
    formatMoneyInputs($('#basket-rows .basket-row:last-child'));
    return}
  if(b.hasAttribute('data-remove-stock')){const rows=document.querySelectorAll('.basket-row');
    if(rows.length>1)b.closest('.basket-row').remove();
    else showAppMessage('Keep at least one stock.');
    return}
  if(b.dataset.calendar){calendarOffset+=Number(b.dataset.calendar);
    render();
    return}
  if(b.dataset.detailCategory){detailCategory=b.dataset.detailCategory;
    screen='detail';
    render();
    return}
  if(b.dataset.toggleAccount){const account=data.accounts.find(a=>a.id===b.dataset.toggleAccount);
    if(account){account.status=account.status==='CLOSED'?'ACTIVE':'CLOSED';
      save();
      render()}
    return}
  if(b.dataset.editAccount){const account=data.accounts.find(a=>a.id===b.dataset.editAccount);
    if(!account)return;
    editingAccountId=account.id;
    selected=account.category;
    mode='account';
    screen='form';
    render();
    return}
  if(b.dataset.category){editingAccountId=null;
    editingEntryId=null;
    selected=b.dataset.category;
    screen=selected==='Stocks'&&mode==='entry'?'basket':'form';
    if(screen==='basket')window.scrollTo(0,0);
    render();
    return}
  if(b.dataset.editEntry){const e=data.entries.find(x=>x.id===b.dataset.editEntry);
    if(!e)return;
    editingEntryId=e.id;
    duplicateEntryMode=false;
    editingAccountId=null;
    selected=e.category;
    mode='entry';
    screen=e.basket?'basket':'form';
    render();
    return}
  if(b.dataset.reminderEdit){editingReminderId=b.dataset.reminderEdit;
    settingsPage='reminders';
    screen='settings';
    render();
    return}
  if(b.hasAttribute('data-reminder-cancel')){editingReminderId=null;
    render();
    return}
  if(b.dataset.reminderDelete){const index=data.reminders.findIndex(item=>item.id===b.dataset.reminderDelete);if(index<0)return;const [deleted]=data.reminders.splice(index,1);
    if(editingReminderId===b.dataset.reminderDelete)editingReminderId=null;
    if(save()){render();showUndoToast('Reminder deleted',()=>{data.reminders.splice(Math.min(index,data.reminders.length),0,deleted);if(save())render()})}else render();
    return}
  if(b.dataset.reminderDone||b.dataset.reminderSkip){const reminderId=b.dataset.reminderDone||b.dataset.reminderSkip,reminder=data.reminders.find(r=>r.id===reminderId);
    if(reminder){if(reminder.frequency==='once'){reminder.completed=true}
      else{const dueDate=reminder.dueDate;
        const [y,m,d]=dueDate.split('-').map(Number),after=new Date(Date.UTC(y,m-1,d+1)).toISOString().slice(0,10),next=nextDueDate(reminder.dueDate,reminder.frequency,after,reminder.endDate||'');
        if(next)reminder.dueDate=next;
        else reminder.completed=true}save();
      render()}
    return}
  if(b.dataset.duplicateEntry){const original=data.entries.find(item=>item.id===b.dataset.duplicateEntry);
    if(!original)return;
    editingEntryId=original.id;
    duplicateEntryMode=true;
    selected=original.category;
    mode='entry';
    screen=selected==='Stocks'?'basket':'form';
    render();
    return}
  if(b.dataset.deleteEntry){const index=data.entries.findIndex(item=>item.id===b.dataset.deleteEntry);if(index<0)return;const [deleted]=data.entries.splice(index,1);
    if(screen==='transaction-detail')screen='activity';
    selectedTransactionId=null;
    if(save()){render();showUndoToast('Transaction deleted',()=>{data.entries.splice(Math.min(index,data.entries.length),0,deleted);if(save())render()})}else render();
    return}
  if(b.dataset.deleteAccount){const index=data.accounts.findIndex(item=>item.id===b.dataset.deleteAccount);if(index<0)return;const [deleted]=data.accounts.splice(index,1);
    if(save()){render();showUndoToast('Account deleted',()=>{data.accounts.splice(Math.min(index,data.accounts.length),0,deleted);if(save())render()})}else render();
    return}
  switch(b.dataset.action){case'back':goBack();
    break;
    case'name':showNameDialog();
    break;
    case'cancel-name-dialog':closeNameDialog();
    break;
    case'mask':masked=!masked;
    render();
    break;
    case'cancel-lock-setup':lockAfterSetup=false;
    $('#lock-setup-overlay')?.remove();
    break;
    case'update-app':window.dispatchEvent(new Event('wealthnest:apply-update'));
    break;
    case'home-lock':if(!data.settings.pinHash){showLockSetup(true)}
    else{if(!data.settings.lock){data.settings.lock=true;
        if(!save())break}unlocked=false;
      screen='home';
      render()}break;
    case'install-app':window.dispatchEvent(new Event('wealthnest:install'));
    break;
    case'clear-local-data':if(await showAppConfirm('Clear all WealthNest data stored on this device? This cannot be undone.')){clearUndoToasts();localStorage.removeItem(KEY);
      localStorage.removeItem(BACKUP_STATUS_KEY);
      localStorage.removeItem(WELCOME_KEY);
      data=initial();
      lastSavedData=JSON.stringify(data);
      navigationHistory=[];
      screen='welcome';
      filter='All';
      search='';
      editingAccountId=null;
      editingEntryId=null;
      editingReminderId=null;
      duplicateEntryMode=false;
      selectedTransactionId=null;
      detailCategory='';
      detailFund=null;
      detailStockTicker=null;
      detailBankAccount=null;
      settingsPage='';
      lockAfterSetup=false;
      selected='';
      unlocked=true;
      render()}break;
    case'backup':{const filename=`wealthnest-backup-${backupTimestamp()}.json`,content=JSON.stringify(data,null,2);
      try{if(!backupDirectory||!await writeBackupToFolder(backupDirectory,filename,content))download(filename,content,'application/json');
        localStorage.setItem(BACKUP_STATUS_KEY,new Date().toISOString());
        if(screen==='settings')render()}
      catch(error){showAppMessage(`Could not save to the selected folder. ${error.message||'Choose another folder or use the normal download option.'}`)}break}case'choose-backup-folder':try{backupDirectory=await window.showDirectoryPicker({mode:'readwrite'});
      await saveBackupFolder(backupDirectory);
      render()}
    catch(error){if(error.name!=='AbortError')showAppMessage('Unable to remember this folder in your browser.')}break;
    case'forget-backup-folder':try{await forgetBackupFolder();
      backupDirectory=null;
      render()}
    catch{showAppMessage('Could not forget the selected backup folder.')}break;
    case'restore':$('#restore-file').click();
    break;
    case'csv':{const period=$('#export-period')?.value||'all',category=$('#export-category')?.value||'',types=[...document.querySelectorAll('.export-type-check:checked')].map(input=>input.value),account=$('#export-account')?.value||'';
      const now=new Date(),todayKey=today();
      let start='',end=todayKey;
      if(period==='this-month')start=`${todayKey.slice(0,7)}-01`;
      else if(period==='last-month'){const d=new Date(now.getFullYear(),now.getMonth()-1,1);
        start=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-01`;
        const lastDay=new Date(now.getFullYear(),now.getMonth(),0);
        end=`${lastDay.getFullYear()}-${String(lastDay.getMonth()+1).padStart(2,'0')}-${String(lastDay.getDate()).padStart(2,'0')}`}
      else if(period==='3m'){const d=new Date(now.getFullYear(),now.getMonth()-3,1),day=Math.min(now.getDate(),new Date(d.getFullYear(),d.getMonth()+1,0).getDate());
        start=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`}
      else if(period==='custom'){start=$('#export-start')?.value||'';
        end=$('#export-end')?.value||todayKey;
        if(start&&end<start){showAppMessage('The end date must be on or after the start date.');
          break}}
      const entries=data.entries.filter(e=>(!start||e.date>=start)&&(!end||e.date<=end)&&(!category||e.category===category)&&(!types.length||types.includes(e.type)||(e.type==='Dividend'&&types.includes('Dividends')))&&(!account||e.accountId===account));
      const rows=[['Date','Category','Description','Type','Account','Amount','Value'],...entries.map(e=>[e.date,e.category,e.title,e.type,data.accounts.find(a=>a.id===e.accountId)?.name||'',e.amount,e.value])];
      download(`wealthnest-transactions-${today()}.csv`,rows.map(row=>row.map(v=>'"'+String(v??'').replace(/^[=+\-@\t\r]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n'),'text/csv');
      break}}});
  

document.addEventListener('keydown',ev=>{if(ev.key!=='Enter'&&ev.key!==' ')return;const segment=ev.target.closest('[data-allocation-filter]');if(segment){ev.preventDefault();filter=segment.dataset.allocationFilter;render();return}const row=ev.target.closest('.activity-row-open');if(!row)return;ev.preventDefault();openTransactionDetail(row.dataset.entryDetail)});

document.addEventListener('change',async ev=>{const el=ev.target;if(el.id==='activity-date-range'){activityDateRange=el.value;render();return}if(el.id==='activity-category-filter'){activityCategory=el.value;render();return}if(el.id==='activity-transaction-type'){filter=el.value;render();return}if(el.id==='activity-sort'){activitySort=el.value;render();return}if(el.id==='activity-flow'){activityFlow=el.value;render();return}if(el.id==='activity-start-date'){activityStartDate=el.value;render();return}if(el.id==='activity-end-date'){activityEndDate=el.value;render();return}if(el.id==='export-period'){const custom=$('#export-custom-range');if(custom)custom.hidden=el.value!=='custom';return}if(el.classList.contains('export-type-check')){const count=document.querySelectorAll('.export-type-check:checked').length,label=$('#export-selection-label'),selected=$('#export-types-selected');if(label)label.textContent=`CSV · ${count} type${count===1?'':'s'} selected`;if(selected)selected.textContent=count?`${count} selected`:'All types';return}if(el.dataset.setting){const key=el.dataset.setting;if(key==='lock'&&el.checked){el.checked=false;showLockSetup();return}data.settings[key]=el.checked;save();return}if(el.id==='restore-file'&&el.files[0]){try{const parsed=JSON.parse(await el.files[0].text());const legacy=parsed?.wealthNestData||(!parsed?.version&&parsed?.masters);const incoming=legacy?convertLegacyBackup(parsed):parsed;const usedTransactionIds=new Set();for(const entry of incoming.entries||[]){if(!entry||typeof entry!=='object')continue;if(typeof entry.id!=='string'||!entry.id||usedTransactionIds.has(entry.id))entry.id=crypto.randomUUID();usedTransactionIds.add(entry.id)}validateBackup(incoming);normalizeCategoryNames(incoming);if(await showAppConfirm(legacy?'Import this earlier backup and replace current WealthNest data? Original records are retained in the backup data. Review imported amounts, valuations, and sale cost basis.':'Restore this backup and replace current WealthNest data?')){const previous=data;incoming.reminders=Array.isArray(incoming.reminders)?incoming.reminders:[];incoming.valuations=Array.isArray(incoming.valuations)?incoming.valuations:[];clearUndoToasts();if(incoming.settings&&typeof incoming.settings==='object')delete incoming.settings.autoBackup;data=incoming;if(!save()){data=previous;return}unlocked=!data.settings.lock;screen='home';render()}}catch(error){showAppMessage(`Could not restore backup. ${error.message || 'Invalid backup.'}`)}el.value=''}});

window.addEventListener('wealthnest:update-ready',()=>{updateAvailable=true;if(screen==='home'&&unlocked)render()});

document.addEventListener('input',ev=>{if(ev.target.closest('#entry-form')&&$('#deposit-projection'))$('#deposit-projection').textContent='';if(ev.target.id==='search'){search=ev.target.value;const pos=ev.target.selectionStart;render();$('#search').focus();$('#search').setSelectionRange(pos,pos)}});

document.addEventListener('change',ev=>{const form=ev.target.closest('#valuation-form');if(!form||(!['valuation-category','valuation-target'].includes(ev.target.id)&&ev.target.name!=='date'))return;const category=$('#valuation-category'),target=$('#valuation-target'),dateField=form.elements.namedItem('date'),valueField=form.elements.namedItem('value');if(ev.target.id==='valuation-category'&&target){target.innerHTML=valuationTargetOptions(category.value);target.value='all'}if(valueField&&dateField&&category&&target){const month=dateField.value.slice(0,7),snapshot=data.valuations.find(item=>item.month===month&&item.category===category.value&&item.targetKey===target.value);valueField.value=snapshot?String(snapshot.value):''}});

document.addEventListener('input',ev=>{if(!['entry-amount','mf-nav','mf-units'].includes(ev.target.id)||selected!=='Mutual Fund'||screen!=='form')return;const amountField=$('#entry-amount'),navField=$('#mf-nav'),unitsField=$('#mf-units');if(!amountField||!navField||!unitsField)return;const amount=parseMoney(amountField.value),nav=parseMoney(navField.value),units=Number(unitsField.value);if(ev.target===navField)delete navField.dataset.autoCalculated;if(ev.target===unitsField)delete unitsField.dataset.autoCalculated;const setAuto=(field,value)=>{field.value=Number.isFinite(value)&&value>0?String(Number(value.toFixed(6))):'';if(field.value)field.dataset.autoCalculated='true';else delete field.dataset.autoCalculated};if(ev.target===amountField){if(unitsField.dataset.autoCalculated==='true'&&nav>0)setAuto(unitsField,mutualFundFigures(amount,nav,'').units);else if(navField.dataset.autoCalculated==='true'&&units>0)setAuto(navField,mutualFundFigures(amount,'',units).nav);else if(!units&&nav>0)setAuto(unitsField,mutualFundFigures(amount,nav,'').units);else if(!nav&&units>0)setAuto(navField,mutualFundFigures(amount,'',units).nav)}else if(ev.target===navField){if((!unitsField.value||unitsField.dataset.autoCalculated==='true')&&amount>0&&nav>0)setAuto(unitsField,mutualFundFigures(amount,nav,'').units)}else if((!navField.value||navField.dataset.autoCalculated==='true')&&amount>0&&units>0)setAuto(navField,mutualFundFigures(amount,'',units).nav)});

document.addEventListener('change',ev=>{if(!['type','entry-type','basket-type'].includes(ev.target.id))return;const sale=document.querySelector('#sale-details');if(sale)sale.hidden=ev.target.value!=='Sell';const label=document.querySelector('#entry-amount-label');if(label)label.textContent=amountLabel(selected,ev.target.value)+' (₹)';const epfoDateLabel=document.querySelector('#epfo-record-date-label');if(epfoDateLabel)epfoDateLabel.textContent=ev.target.value==='Withdrawal'?'Withdrawal Date':'Contribution Date';const epfoFrequency=document.querySelector('#epfo-frequency-field');if(epfoFrequency)epfoFrequency.hidden=ev.target.value==='Withdrawal'});

document.addEventListener('focusin',ev=>{if(ev.target.matches('input[data-money-input]'))normalizeMoneyField(ev.target)});
document.addEventListener('input',ev=>{if(ev.target.matches('input[data-money-input]'))delete ev.target.dataset.moneyRaw});
document.addEventListener('focusout',ev=>{if(ev.target.matches('input[data-money-input]'))formatMoneyField(ev.target)});

document.addEventListener('submit',async ev=>{ev.preventDefault();
  if(!validateMoneyInputs(ev.target))return;
  if(ev.target.id==='name-dialog-form'){const name=$('#name-dialog-input')?.value.trim();
    if(!name){$('#name-dialog-input')?.focus();
      return}
    const previous=data.name;
    data.name=name.slice(0,80);
    if(save()){closeNameDialog();
      render()}
    else data.name=previous;
    return}
  if(ev.target.id==='reminder-form'){const form=ev.target,v=formValues(form),name=v.name.trim(),existing=data.reminders.find(r=>r.id===editingReminderId);
    if(!name||!/^\d{4}-\d{2}-\d{2}$/.test(v.dueDate)){showAppMessage('Enter a reminder name and valid due date.');
      return}
    if(v.amount!==''&&(!Number.isFinite(Number(v.amount))||Number(v.amount)<0)){showAppMessage('Enter a valid amount.');
      return}
    const item={id:existing?.id||crypto.randomUUID(),name,dueDate:v.dueDate,frequency:v.frequency,category:v.category,amount:v.amount===''?'':Number(v.amount),completed:false};
    data.reminders=existing?data.reminders.map(r=>r.id===existing.id?item:r):[...data.reminders,item];
    if(save()){editingReminderId=null;
      render()}
    return}
  if(ev.target.id==='valuation-form'){
    const values=formValues(ev.target),value=Number(values.value),date=values.date,category=values.category,targetKey=values.targetKey,parsedDate=new Date(`${date}T00:00:00Z`),validDate=/^\d{4}-\d{2}-\d{2}$/.test(date)&&!Number.isNaN(parsedDate.getTime())&&parsedDate.toISOString().slice(0,10)===date;
    if(!validDate||!Number.isFinite(value)||value<0){showAppMessage('Enter a valid date and current value.');return}
    const target=valuationTargets(category).find(item=>item.key===targetKey);
    if(!target){showAppMessage('Choose a holding or category to value.');return}
    const month=date.slice(0,7),invested=valuationInvested(category,targetKey,date),existing=data.valuations.find(item=>item.month===month&&item.category===category&&item.targetKey===targetKey),snapshot={id:existing?.id||crypto.randomUUID(),month,date,category,targetKey,targetLabel:target.label,invested,value};
    const previous=data.valuations;
    data.valuations=[...previous.filter(item=>!(item.month===month&&item.category===category&&(targetKey==='all'||item.targetKey==='all'||item.targetKey===targetKey))),snapshot];
    if(save()){screen='home';render()}else data.valuations=previous;
    return
  }
  if(ev.target.id==='lock-setup-form'){const pin=$('#lock-setup-pin').value,confirmPin=$('#lock-setup-confirm').value,error=$('#lock-setup-error');
    if(pin!==confirmPin){error.textContent='PINs do not match.';
      return}data.settings.pinHash=await hash(pin);
    data.settings.lock=true;
    if(save()){unlocked=!lockAfterSetup;
      lockAfterSetup=false;
      screen='home';
      $('#lock-setup-overlay')?.remove();
      render()}
    else error.textContent='PIN could not be saved on this device. Please try again.';
    return}
  if(ev.target.id==='basket-form'){const form=ev.target;
    const v=formValues(form);
    const items=[...form.querySelectorAll('.basket-row')].map(row=>({
      ticker:row.querySelector('[name=ticker]').value,
      stockName:row.querySelector('[name=stockName]').value,
      quantity:row.querySelector('[name=quantity]').value,
      price:parseMoney(row.querySelector('[name=price]').value)
    }));
    try{const basket=calculateBasket(items,v.charges,v.type);
      if(v.type==='Sell'&&v.basisRemoved==='')throw Error('Enter the original cost of shares sold.');
      const record={
        id:duplicateEntryMode?crypto.randomUUID():(editingEntryId||crypto.randomUUID()),
        category:'Stocks',
        title:v.title.trim(),
        accountId:v.accountId||'',
        date:v.date,
        type:v.type,
        amount:basket.amount,
        value:basket.amount,
        basisRemoved:v.basisRemoved,
        valueRemoved:v.basisRemoved,
        details:{broker:v.broker,exchange:v.exchange,orderType:v.orderType},
        basket
      };
      if(!record.title)throw Error('Enter a description.');
      const previous=data.entries;
      data.entries=editingEntryId&&!duplicateEntryMode?previous.map(e=>e.id===editingEntryId?{...e,...record}:e):[...previous,record];
      if(save()){editingEntryId=null;
        duplicateEntryMode=false;
        screen='activity';
        render()}
      else data.entries=previous}
    catch(error){showAppMessage(error.message)}
    return}
  if(ev.target.id==='entry-form'){const v=formValues(ev.target);
    const isSaleOrWithdrawal=['Sell','Withdrawal'].includes(v.type);
    const requiresValueRemoved=!['Mutual Fund','Recurring Deposit','Fixed Deposit'].includes(selected);
    if(mode==='entry'&&isSaleOrWithdrawal&&(v.basisRemoved===''||(requiresValueRemoved&&v.valueRemoved===''))){showAppMessage(selected==='Mutual Fund'?'Enter the amount you paid for units sold.':'Enter cost basis and holding value removed for this sale or withdrawal.');
      return}
    if(mode==='account'&&v.frequency!=='once'&&!v.dueDate){showAppMessage('Choose a first due date for a recurring schedule.');
      return}
    if(mode==='account'&&v.endDate&&(!v.dueDate||v.endDate<v.dueDate)){showAppMessage('The schedule end date must be on or after the first due date.');
      return}
    let mfTransaction=null;
    if(mode==='entry'&&selected==='Mutual Fund'){try{mfTransaction=calculateMutualFundTransaction(v.amount,v.nav,v.units,v.detail_charges,v.type)}
      catch(error){showAppMessage(error.message);
        return}}
    if(mfTransaction){delete v.nav;
      delete v.units}
    const details=Object.fromEntries(Object.entries(v).filter(([key])=>key.startsWith('detail_')).map(([key,value])=>[key.slice(7),value]));
    for(const key of Object.keys(v))if(key.startsWith('detail_'))delete v[key];
    const record={
      ...v,
      details,
      id:crypto.randomUUID(),
      category:selected,
      amount:mfTransaction?mfTransaction.amount:Number(v.amount)||0,
      basisRemoved:['Recurring Deposit','Fixed Deposit','PPF','EPFO'].includes(selected)&&v.type==='Withdrawal'?v.amount:v.basisRemoved,
      valueRemoved:selected==='Mutual Fund'&&v.type==='Sell'
        ?v.basisRemoved
        :['Recurring Deposit','Fixed Deposit','PPF','EPFO'].includes(selected)&&v.type==='Withdrawal'
          ?v.amount
          :v.valueRemoved,
      amountNeedsReview:false,
      valueNeedsReview:(v.value==null||v.value==='')&&!['Sell','Withdrawal'].includes(v.type)
    };
    if(mode==='entry'){record.value=v.value==null||v.value===''?null:Number(v.value);
      if(selected==='Mutual Fund')record.fundFigures={nav:mfTransaction.nav,units:mfTransaction.units};
      if(editingEntryId&&!duplicateEntryMode){const index=data.entries.findIndex(e=>e.id===editingEntryId);
        if(index<0){showAppMessage('Entry not found.');
          return}data.entries[index]={...data.entries[index],...record,id:editingEntryId}}
      else data.entries.push(record)}
    else if(editingAccountId){const index=data.accounts.findIndex(a=>a.id===editingAccountId);
      if(index<0){showAppMessage('Account not found.');
        return}data.accounts[index]={...data.accounts[index],...record,scheduleDay:data.accounts[index].dueDate===record.dueDate?data.accounts[index].scheduleDay:null,id:editingAccountId}}
    else data.accounts.push(record);
    if(save()){const wasEditingEntry=Boolean(editingEntryId)&&!duplicateEntryMode;
      editingAccountId=null;
      editingEntryId=null;
      duplicateEntryMode=false;
      screen=wasEditingEntry?'activity':'add';
      render()}}
  else if(ev.target.id==='unlock-form'){if(await hash($('#unlock-pin').value)===data.settings.pinHash){unlocked=true;
      screen='home';
      render()}
    else $('#error').textContent='Incorrect PIN.'}});
  

document.addEventListener('input',ev=>{if(ev.target.closest('#basket-form'))updateBasketEstimate()});
document.addEventListener('input',ev=>{if(ev.target.id!=='stock-ticker-search')return;const query=ev.target.value.trim().toLocaleLowerCase(),rows=[...document.querySelectorAll('.stock-holding-item')];let visible=0;for(const row of rows){const match=row.dataset.stockSearchText.includes(query);row.hidden=!match;if(match)visible++}const empty=document.querySelector('.stock-holdings-no-results');if(empty)empty.hidden=visible>0});
document.addEventListener('input',ev=>{if(ev.target.id!=='mf-fund-search')return;const query=ev.target.value.trim().toLocaleLowerCase(),rows=[...document.querySelectorAll('.mf-holding-item')];let visible=0;for(const row of rows){const match=row.dataset.mfSearchText.includes(query);row.hidden=!match;if(match)visible++}const empty=document.querySelector('.mf-holdings-no-results');if(empty)empty.hidden=visible>0});
document.addEventListener('input',ev=>{if(ev.target.id!=='deposit-account-search')return;const query=ev.target.value.trim().toLocaleLowerCase(),rows=[...document.querySelectorAll('.deposit-account-row')];let visible=0;for(const row of rows){const match=row.dataset.depositSearchText.includes(query);row.hidden=!match;if(match)visible++}const empty=document.querySelector('.deposit-account-no-results');if(empty)empty.hidden=visible>0});

document.addEventListener('change',ev=>{if(ev.target.id!=='basket-type')return;const isSell=ev.target.value==='Sell';const sale=document.querySelector('#sale-details');if(sale)sale.hidden=!isSell;updateBasketEstimate()});

document.addEventListener('click',ev=>{if(ev.target.closest('[data-add-stock],[data-remove-stock]'))requestAnimationFrame(()=>{renumberStockRows();updateBasketEstimate()})});

document.addEventListener('submit',ev=>{if(ev.target.id!=='basket-form')return;const title=ev.target.elements.namedItem('title');if(title&&!title.value.trim()){const type=ev.target.elements.namedItem('type')?.value||'Buy',ticker=ev.target.querySelector('[name=ticker]')?.value.trim();title.value=`${type==='Dividend'?'Stock dividend':type==='Sell'?'Stock sale':'Stock purchase'}${ticker?` · ${ticker}`:''}`}},true);

getBackupFolder().then(handle=>{backupDirectory=handle||null;if(screen==='settings')render()}).catch(()=>{backupDirectory=null});

render();

document.addEventListener('click',ev=>{const input=ev.target.closest('input[type="date"]');if(input){ev.preventDefault();openDatePicker(input);return}if(activeDateInput&&!ev.target.closest('.wn-date-picker'))closeDatePicker()},true);

document.addEventListener('keydown',ev=>{if(ev.key==='Escape'){closeDatePicker();closeNameDialog();if($('#app-dialog-overlay'))closeAppDialog(false);if($('#lock-setup-overlay')){lockAfterSetup=false;$('#lock-setup-overlay').remove()}}});

document.addEventListener('click',ev=>{const button=ev.target.closest('[data-stocks-help]');if(!button)return;const help=document.getElementById(button.dataset.stocksHelp);if(!help)return;help.hidden=!help.hidden;button.setAttribute('aria-expanded',String(!help.hidden))});

