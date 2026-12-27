// Beyond Westminster newsletter. Run setupNewsletter once, then deploy as web app.
const BW_REQUESTS = ['Request ID','Received UTC','First name','Email','Consent','Consent version','Placement','Status','Token hash','Expires UTC','Confirmed UTC'];
const BW_CONFIRMED = ['Request ID','Confirmed UTC','First name','Email','Consent version','Placement'];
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
  return {requests, confirmed};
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
function html_(message, token) {
  const url = ScriptApp.getService().getUrl();
  const confirm = token ? '<form method="post" target="_top" action="'+url+'"><input type="hidden" name="action" value="confirm"><input type="hidden" name="token" value="'+token+'"><button type="submit">Confirm subscription</button></form>' : '';
  return HtmlService.createHtmlOutput('<!doctype html><html lang="en-GB"><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>BW Briefing</title><style>body{font:16px/1.6 system-ui;color:#201e20;background:#faf9f6;max-width:38rem;margin:3rem auto;padding:1.5rem}h1{font-family:Georgia,serif}button{background:#842546;color:white;border:0;padding:1rem;font:inherit;cursor:pointer}a{color:#842546}</style></head><body><h1>BW Briefing</h1><p>'+message+'</p>'+confirm+'<p><a target="_top" href="https://beyondwestminster.uk/">Return to Beyond Westminster</a></p></body></html>');
}
function doGet(e) {
  const token = String(e?.parameter?.token || '');
  if (!token) return ContentService.createTextOutput(JSON.stringify({kind:'bw-newsletter-health',version:1})).setMimeType(ContentService.MimeType.JSON);
  if (!/^[a-f0-9]{64}$/.test(token)) return html_('This confirmation link is invalid or has expired.');
  // A link preview or automated scanner must not itself confirm a subscription.
  try {
    const {requests} = sheets_();
    const found = records_(requests,9,hash_(token))[0];
    if (!found) return html_('This confirmation link is invalid or has expired.');
    const row = requests.getRange(found.getRow(),1,1,BW_REQUESTS.length).getValues()[0];
    if (row[7]!=='Pending confirmation' || Date.parse(row[9])<Date.now()) return html_('This confirmation link has expired or already been used.');
    return html_('Click below to confirm that you want to receive the BW Briefing by email.',token);
  } catch (_) { return html_('Confirmation is temporarily unavailable. Please try again later.'); }
}
function doPost(e) {
  const p = e?.parameter || {};
  if (p.action==='confirm') return confirm_(String(p.token || ''));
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
    const {requests,confirmed} = sheets_();
    // Never disclose whether the address is already on file.
    if (records_(confirmed,4,email).length) return json_(true);
    const now = Date.now();
    for (const cell of records_(requests,4,email)) {
      const r = requests.getRange(cell.getRow(),1,1,BW_REQUESTS.length).getValues()[0];
      if (r[7]==='Confirmed' || (r[7]==='Pending confirmation' && Date.parse(r[9])>now)) return json_(true);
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
    const {requests,confirmed} = sheets_();
    const match = records_(requests,9,hash_(token))[0];
    if (!match) return html_('This confirmation link is invalid or has already been used.');
    const line = match.getRow();
    const r = requests.getRange(line,1,1,BW_REQUESTS.length).getValues()[0];
    if (r[7]!=='Pending confirmation' || Date.parse(r[9])<Date.now()) return html_('This confirmation link is invalid or has expired.');
    const now = new Date().toISOString();
    if (!records_(confirmed,4,String(r[3])).length) {
      // This is the sole tab Zapier should monitor. No unconfirmed addresses.
      confirmed.appendRow([r[0],now,literal_(String(r[2])),r[3],r[5],r[6]]);
      SpreadsheetApp.flush();
    }
    requests.getRange(line,8,1,4).setValues([['Confirmed','','',now]]);
    SpreadsheetApp.flush();
    return html_('Thank you. Your subscription is confirmed. You can unsubscribe at any time.');
  } catch (_) { return html_('Confirmation is temporarily unavailable. Please try again later.'); }
  finally { lock.releaseLock(); }
}
