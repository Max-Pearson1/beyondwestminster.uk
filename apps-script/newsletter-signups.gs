// Beyond Westminster newsletter. Run setupNewsletter once, then deploy as web app.
const BW_REQUESTS = ['Request ID','Received UTC','First name','Email','Consent','Consent version','Placement','Status','Token hash','Expires UTC','Confirmed UTC'];
const BW_CONFIRMED = ['Request ID','Confirmed UTC','First name','Email','Consent version','Placement'];
const BW_MANAGE = ['Request ID','Received UTC','Email','Status','Token hash','Expires UTC'];
const BW_QUEUE = ['Request ID','Requested UTC','Email'];
const BW_EVENTS = ['Email','Status','Event UTC'];
const BW_STATUS = ['Subscription status','Unsubscribed UTC'];
const BW_VERSION = '2026-12-27-v1';
const BW_TTL = 7 * 24 * 60 * 60 * 1000;

function setupNewsletter() {
  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty('BW_NEWSLETTER_SHEET_ID');
  if (!id) {
    const book = SpreadsheetApp.create('BW Newsletter Subscriptions');
    id = book.getId();
    props.setProperty('BW_NEWSLETTER_SHEET_ID', id);
    const sheet = book.getSheets()[0];
    sheet.setName('Requests');
    book.insertSheet('Confirmed');
  }
  const book = SpreadsheetApp.openById(id);
  [[book.getSheetByName('Requests'), BW_REQUESTS], [book.getSheetByName('Confirmed'), BW_CONFIRMED]].forEach(([sheet, headers]) => {
    if (!sheet) throw Error('Required worksheet missing');
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1,1,1,headers.length).setValues([headers])
        .setBackground('#842546').setFontColor('#ffffff').setFontWeight('bold');
      sheet.setFrozenRows(1);
      sheet.setColumnWidths(1,headers.length,150);
      sheet.setColumnWidth(headers.indexOf('Email')+1,260);
    }
    checkHeaders_(sheet, headers);
  });
  const confirmed = book.getSheetByName('Confirmed');
  const extra = confirmed.getRange(1,7,1,2);
  const old = extra.getDisplayValues()[0];
  if (old.every(x=>!x)) extra.setValues([BW_STATUS]).setBackground('#842546').setFontColor('#ffffff').setFontWeight('bold');
  else if (JSON.stringify(old)!==JSON.stringify(BW_STATUS)) throw Error('Confirmed columns G:H already in use');
  [['Manage requests',BW_MANAGE],['Unsubscribe queue',BW_QUEUE],['Sender events',BW_EVENTS]].forEach(([name,headers])=>{
    const sheet=book.getSheetByName(name)||book.insertSheet(name);
    if(sheet.getLastRow()===0){
      sheet.getRange(1,1,1,headers.length).setValues([headers]).setBackground('#842546').setFontColor('#ffffff').setFontWeight('bold');
      sheet.setFrozenRows(1);
      sheet.setColumnWidths(1,headers.length,180);
      sheet.setColumnWidth(headers.indexOf('Email')+1,260);
    }
    checkHeaders_(sheet,headers);
  });
  refreshSubscriptionStatus();
  console.log('Private newsletter spreadsheet: ' + book.getUrl());
}

function checkHeaders_(sheet, headers) {
  if (!sheet || JSON.stringify(sheet.getRange(1,1,1,headers.length).getDisplayValues()[0]) !== JSON.stringify(headers)) {
    throw Error('Newsletter spreadsheet columns do not match');
  }
}
function sheets_() {
  const id = PropertiesService.getScriptProperties().getProperty('BW_NEWSLETTER_SHEET_ID');
  if (!id) throw Error('Run setupNewsletter first');
  const book = SpreadsheetApp.openById(id);
  const requests = book.getSheetByName('Requests'), confirmed = book.getSheetByName('Confirmed');
  checkHeaders_(requests, BW_REQUESTS);
  checkHeaders_(confirmed, BW_CONFIRMED);
  const manage=book.getSheetByName('Manage requests'), queue=book.getSheetByName('Unsubscribe queue'), events=book.getSheetByName('Sender events');
  checkHeaders_(manage,BW_MANAGE);checkHeaders_(queue,BW_QUEUE);checkHeaders_(events,BW_EVENTS);
  if(JSON.stringify(confirmed.getRange(1,7,1,2).getDisplayValues()[0])!==JSON.stringify(BW_STATUS)) throw Error('Run setupNewsletter');
  return {requests, confirmed, manage, queue, events};
}
function json_(ok) {
  return ContentService.createTextOutput(JSON.stringify({kind:'bw-newsletter',ok}))
    .setMimeType(ContentService.MimeType.JSON);
}
function hash_(value) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,value,Utilities.Charset.UTF_8)
    .map(x=>(x&255).toString(16).padStart(2,'0')).join('');
}
function literal_(value) {
  return /^[=+\-@\t\r\n]/.test(value) ? "'" + value : value;
}
function records_(sheet, col, value) {
  if (sheet.getLastRow()<2) return [];
  return sheet.getRange(2,col,sheet.getLastRow()-1,1).createTextFinder(value)
    .matchCase(false).matchEntireCell(true).useRegularExpression(false).findAll();
}
function html_(message, token, action='confirm') {
  const url = ScriptApp.getService().getUrl();
  const confirm = token ? '<form method="post" target="_top" action="'+url+'"><input type="hidden" name="action" value="'+action+'"><input type="hidden" name="token" value="'+token+'"><button type="submit">'+ (action==='confirmUnsubscribe'?'Confirm unsubscribe':'Confirm subscription') +'</button></form>' : '';
  return HtmlService.createHtmlOutput('<!doctype html><html lang="en-GB"><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>BW Briefing</title><style>body{font:16px/1.6 system-ui;color:#201e20;background:#faf9f6;max-width:38rem;margin:3rem auto;padding:1.5rem}h1{font-family:Georgia,serif}button{background:#842546;color:white;border:0;padding:1rem;font:inherit;cursor:pointer}a{color:#842546}</style></head><body><h1>BW Briefing</h1><p>'+message+'</p>'+confirm+'<p><a target="_top" href="https://beyondwestminster.uk/">Return to Beyond Westminster</a></p></body></html>');
}
function doGet(e) {
  const token = String(e?.parameter?.token || '');
  if (!token) return ContentService.createTextOutput(JSON.stringify({kind:'bw-newsletter-health',version:2})).setMimeType(ContentService.MimeType.JSON);
  if (!/^[a-f0-9]{64}$/.test(token)) return html_('This confirmation link is invalid or has expired.');
  // A link preview or automated scanner must not itself confirm a subscription.
  try {
    const {requests,manage} = sheets_();
    const optout=records_(manage,5,hash_(token))[0];
    if(optout){
      const r=manage.getRange(optout.getRow(),1,1,BW_MANAGE.length).getValues()[0];
      if(r[3]!=='Pending' || !(Date.parse(r[5])>Date.now())) return html_('This unsubscribe link is invalid or expired.');
      return html_('Click below to confirm your request to stop receiving the BW Briefing.',token,'confirmUnsubscribe');
    }
    const found = records_(requests,9,hash_(token))[0];
    if (!found) return html_('This confirmation link is invalid or has expired.');
    const row = requests.getRange(found.getRow(),1,1,BW_REQUESTS.length).getValues()[0];
    if (row[7]!=='Pending confirmation' || !(Date.parse(row[9])>Date.now())) return html_('This confirmation link has expired or already been used.');
    return html_('Click below to confirm that you want to receive the BW Briefing by email.',token);
  } catch (_) { return html_('Confirmation is temporarily unavailable. Please try again later.'); }
}
function doPost(e) {
  const p = e?.parameter || {};
  if (p.action==='confirm') return confirm_(String(p.token || ''));
  if (p.action==='confirmUnsubscribe') return confirmUnsubscribe_(String(p.token||''));
  if (p.action==='requestUnsubscribe') return requestUnsubscribe_(p);
  const firstName = String(p.firstName || '').trim();
  const email = String(p.email || '').trim().toLowerCase();
  const placement = String(p.placement || '');
  if (p.website || p.consent!=='yes' || p.consentVersion!==BW_VERSION ||
      !['home','article','newsletter'].includes(placement) ||
      firstName.length>80 || /[\x00-\x1f\x7f]/.test(firstName) ||
      email.length>254 || !/^[a-z0-9][a-z0-9.!#$%&'*+/=?^_{}|~-]*@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(email)) return json_(false);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return json_(false);
  let requestRow = 0;
  try {
    const db = sheets_(), {requests,confirmed} = db;
    // Duplicate checks look at the latest confirmed consent and Sender opt-out.
    const state = subscriptionState_(db,email);
    if(state.blocked || (state.confirmed && state.unsubscribe<=state.confirmed)) return json_(true);
    const now = Date.now();
    for (const cell of records_(requests,4,email)) {
      const r = requests.getRange(cell.getRow(),1,1,BW_REQUESTS.length).getValues()[0];
      if (r[7]==='Pending confirmation' && Date.parse(r[9])>now && Date.parse(r[1])>state.unsubscribe) return json_(true);
    }
    // Daily cap protects the owner's email quota and limits abuse; no IP tracking.
    const today = new Date(now).toISOString().slice(0,10);
    const props = PropertiesService.getScriptProperties();
    const key = 'BW_DAILY_CONFIRMATIONS';
    const count = JSON.parse(props.getProperty(key) || '{}');
    const sent = count.day===today ? Number(count.count || 0) : 0;
    if (sent>=40 || MailApp.getRemainingDailyQuota()<1) return json_(false);
    const token = (Utilities.getUuid()+Utilities.getUuid()).replace(/-/g,'').toLowerCase();
    const requestId = Utilities.getUuid();
    requests.appendRow([requestId,new Date(now).toISOString(),literal_(firstName),email,'Yes',BW_VERSION,placement,'Pending confirmation',hash_(token),new Date(now+BW_TTL).toISOString(),'']);
    requestRow = requests.getLastRow();
    SpreadsheetApp.flush();
    props.setProperty(key,JSON.stringify({day:today,count:sent+1}));
    try {
      MailApp.sendEmail({
        to:email,subject:'Confirm your BW Briefing subscription',
        name:'Beyond Westminster',replyTo:'admin@beyondwestminster.uk',
        body:'You requested the BW Briefing newsletter. Confirm your subscription here: '+ScriptApp.getService().getUrl()+'?token='+token+'\n\nIf you did not request this email, ignore it. You will not be subscribed.'
      });
    } catch (_) {
      requests.getRange(requestRow,8,1,2).setValues([['Email failed','']]);
      SpreadsheetApp.flush();
      return json_(false);
    }
    return json_(true);
  } catch (_) { return json_(false); }
  finally { lock.releaseLock(); }
}
function confirm_(token) {
  if (!/^[a-f0-9]{64}$/.test(token)) return html_('This confirmation link is invalid or has expired.');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return html_('Please try again in a moment.');
  try {
    const db = sheets_(), {requests,confirmed} = db;
    const match = records_(requests,9,hash_(token))[0];
    if (!match) return html_('This confirmation link is invalid or has already been used.');
    const line = match.getRow();
    const r = requests.getRange(line,1,1,BW_REQUESTS.length).getValues()[0];
    if (r[7]!=='Pending confirmation' || !(Date.parse(r[9])>Date.now())) return html_('This confirmation link is invalid or has expired.');
    const now = new Date().toISOString();
    const state=subscriptionState_(db,String(r[3]));
    // A newer opt-out cancels any earlier pending subscription request.
    if(state.blocked || state.unsubscribe>=Date.parse(r[1])){
      requests.getRange(line,8,1,3).setValues([['Cancelled by opt-out','','']]);
      return html_('This request was superseded by an unsubscribe. Please submit a new subscription request if you wish to rejoin.');
    }
    if (!records_(confirmed,1,String(r[0])).length && (!state.confirmed || state.unsubscribe>state.confirmed)) {
      // This is the sole tab Zapier should monitor. No unconfirmed addresses.
      confirmed.appendRow([r[0],now,literal_(String(r[2])),r[3],r[5],r[6],'Consent confirmed','']);
      SpreadsheetApp.flush();
    }
    requests.getRange(line,8,1,4).setValues([['Confirmed','','',now]]);
    SpreadsheetApp.flush();
    return html_('Thank you. Your subscription is confirmed. You can unsubscribe at any time.');
  } catch (_) { return html_('Confirmation is temporarily unavailable. Please try again later.'); }
  finally { lock.releaseLock(); }
}


function validEmail_(email){
  return email.length<=254 && /^[a-z0-9][a-z0-9.!#$%&'*+/=?^_{}|~-]*@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(email);
}
function time_(value){const t=Date.parse(value);return Number.isFinite(t)?t:0;}
function latestTime_(sheet,col,email,timeCol,filter){
  let t=0;
  for(const cell of records_(sheet,col,email)){
    const r=sheet.getRange(cell.getRow(),1,1,sheet.getLastColumn()).getValues()[0];
    if(!filter||filter(r)) t=Math.max(t,time_(r[timeCol-1]));
  }
  return t;
}
function subscriptionState_(db,email){
  const confirmed=latestTime_(db.confirmed,4,email,2);
  const queue=latestTime_(db.queue,3,email,2);
  const unsubscribe=latestTime_(db.events,1,email,3,r=>String(r[1]).trim().toLowerCase()==='unsubscribed');
  // A queued website unsubscribe blocks fresh opt-in until Sender confirms it.
  // Unknown/malformed event timestamps are treated as unresolved, not as consent.
  const invalid=records_(db.events,1,email).some(cell=>{
    const r=db.events.getRange(cell.getRow(),1,1,3).getValues()[0];
    return String(r[1]).trim().toLowerCase()==='unsubscribed' && !time_(r[2]);
  });
  return {confirmed,unsubscribe,blocked:invalid || queue>unsubscribe};
}
function refreshSubscriptionStatus(){
  const lock=LockService.getScriptLock();
  lock.waitLock(30000);
  try{
    const db=sheets_();
    const n=db.confirmed.getLastRow()-1;
    if(n<1)return;
    const rows=db.confirmed.getRange(2,1,n,6).getValues();
    const events=db.events.getLastRow()>1?db.events.getRange(2,1,db.events.getLastRow()-1,3).getValues():[];
    const queue=db.queue.getLastRow()>1?db.queue.getRange(2,1,db.queue.getLastRow()-1,3).getValues():[];
    const map=new Map();
    const get=e=>{e=String(e).trim().toLowerCase();if(!map.has(e))map.set(e,{confirmed:0,unsubscribe:0,queue:0,invalid:false});return map.get(e);};
    for(const r of rows){const x=get(r[3]);x.confirmed=Math.max(x.confirmed,time_(r[1]));}
    for(const r of events){if(String(r[1]).trim().toLowerCase()!=='unsubscribed')continue;const x=get(r[0]),t=time_(r[2]);if(!t)x.invalid=true;else x.unsubscribe=Math.max(x.unsubscribe,t);}
    for(const r of queue){const x=get(r[2]);x.queue=Math.max(x.queue,time_(r[1]));}
    const result=rows.map(r=>{
      const x=get(r[3]),t=time_(r[1]);
      const status=x.invalid?'Review Sender status':x.queue>x.unsubscribe?'Unsubscribe requested':x.unsubscribe>=t?'Unsubscribed':t<x.confirmed?'Superseded':'Consent confirmed';
      return [status,x.unsubscribe?new Date(x.unsubscribe).toISOString():''];
    });
    db.confirmed.getRange(2,7,n,2).setValues(result);
  }finally{lock.releaseLock();}
}
function installStatusRefresh(){
  refreshSubscriptionStatus();
  if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='refreshSubscriptionStatus')){
    ScriptApp.newTrigger('refreshSubscriptionStatus').timeBased().everyMinutes(15).create();
  }
}
function requestUnsubscribe_(p){
  const email=String(p.email||'').trim().toLowerCase();
  if(p.website||!validEmail_(email))return json_(false);
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(10000))return json_(false);
  try{
    const db=sheets_(),now=Date.now();
    for(const cell of records_(db.manage,3,email)){
      const r=db.manage.getRange(cell.getRow(),1,1,6).getValues()[0];
      if(r[3]==='Pending' && time_(r[5])>now)return json_(true);
    }
    const props=PropertiesService.getScriptProperties(),day=new Date(now).toISOString().slice(0,10);
    const count=JSON.parse(props.getProperty('BW_DAILY_UNSUBSCRIBE_EMAILS')||'{}'),sent=count.day===day?Number(count.count||0):0;
    if(sent>=20||MailApp.getRemainingDailyQuota()<1)return json_(false);
    const token=(Utilities.getUuid()+Utilities.getUuid()).replace(/-/g,'').toLowerCase();
    db.manage.appendRow([Utilities.getUuid(),new Date(now).toISOString(),email,'Pending',hash_(token),new Date(now+BW_TTL).toISOString()]);
    const row=db.manage.getLastRow();
    SpreadsheetApp.flush();
    props.setProperty('BW_DAILY_UNSUBSCRIBE_EMAILS',JSON.stringify({day,count:sent+1}));
    try{
      MailApp.sendEmail({to:email,subject:'Confirm your BW Briefing unsubscribe request',name:'Beyond Westminster',replyTo:'admin@beyondwestminster.uk',body:'Someone requested to unsubscribe this address from the BW Briefing. Confirm your request: '+ScriptApp.getService().getUrl()+'?token='+token+'\n\nIf you did not request this, ignore this email. You can also unsubscribe immediately using the link in any BW Briefing email.'});
    }catch(_){db.manage.getRange(row,4,1,2).setValues([['Email failed','']]);return json_(false);}
    return json_(true);
  }catch(_){return json_(false);}finally{lock.releaseLock();}
}
function confirmUnsubscribe_(token){
  if(!/^[a-f0-9]{64}$/.test(token))return html_('This unsubscribe link is invalid or expired.');
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(10000))return html_('Please try again in a moment.');
  try{
    const db=sheets_(),cell=records_(db.manage,5,hash_(token))[0];
    if(!cell)return html_('This unsubscribe link is invalid or already used.');
    const row=cell.getRow(),r=db.manage.getRange(row,1,1,6).getValues()[0];
    if(r[3]!=='Pending'||!(time_(r[5])>Date.now()))return html_('This unsubscribe link is invalid or expired.');
    const state=subscriptionState_(db,String(r[2]));
    if(!records_(db.queue,1,String(r[0])).length && !(state.unsubscribe && state.unsubscribe>=state.confirmed && !state.blocked)){
      const now=new Date().toISOString();
      db.queue.appendRow([r[0],now,r[2]]);
      SpreadsheetApp.flush();
    }
    // Cancel any pending signup, so a stale confirmation link cannot override opt-out.
    for(const hit of records_(db.requests,4,String(r[2]))){
      const q=db.requests.getRange(hit.getRow(),1,1,BW_REQUESTS.length).getValues()[0];
      if(q[7]==='Pending confirmation')db.requests.getRange(hit.getRow(),8,1,3).setValues([['Cancelled by opt-out','','']]);
    }
    db.manage.getRange(row,4,1,3).setValues([['Queued','','']]);
    SpreadsheetApp.flush();
    return html_('Your unsubscribe request has been recorded and will be processed. For immediate removal, use the unsubscribe link in a BW Briefing email or contact admin@beyondwestminster.uk.');
  }catch(_){return html_('We could not confirm your request. Use the unsubscribe link in a newsletter or contact admin@beyondwestminster.uk.');}finally{lock.releaseLock();}
}
