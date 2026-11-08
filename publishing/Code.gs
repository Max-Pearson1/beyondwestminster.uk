/**
 * Paste into Extensions > Apps Script in a NEW, PRIVATE Google Sheet.
 * Only trusted publishing editors should have access to this Sheet/script.
 * Do not place real tokens in this file or in GitHub.
 */
const FIELDS = ['Headline','Author name','Category','Summary','Article text','Sources','Image Drive URL','Image description'];
const CONTROL = ['Article ID','Publication status','Published URL'];
function onOpen(){
 SpreadsheetApp.getUi().createMenu('Publication')
 .addItem('Create submission form (once)','setupForm')
 .addItem('Publish selected article','publishSelected')
 .addItem('Unpublish selected article','unpublishSelected').addToUi();
}
function setupForm(){
 const p=PropertiesService.getScriptProperties();
 if(p.getProperty('FORM_ID'))throw new Error('A form already exists. See FORM_URL in script properties.');
 const sheet=SpreadsheetApp.getActiveSpreadsheet();
 const form=FormApp.create('Beyond Westminster — Submit an article');
 form.setDescription('Submit your article for editorial review. Submission does not publish it. Your email is private; your author name, approved text and approved image will be public. Only submit content and images you have permission to publish.');
 form.setCollectEmail(true);
 form.addTextItem().setTitle('Headline').setRequired(true);
 form.addTextItem().setTitle('Author name').setRequired(true);
 form.addListItem().setTitle('Category').setChoiceValues(['UK politics','World affairs','Economy','Society','Explainers','Opinion']).setRequired(true);
 form.addParagraphTextItem().setTitle('Summary').setHelpText('One or two sentences for the article feed.').setRequired(true);
 form.addParagraphTextItem().setTitle('Article text').setHelpText('Separate paragraphs with a blank line. Start a subheading with ## followed by a space. Other text is published as plain text.').setRequired(true);
 form.addParagraphTextItem().setTitle('Sources').setHelpText('List sources, links and image credits.');
 form.addTextItem().setTitle('Image Drive URL').setHelpText('Optional: link to a JPG, PNG or WebP file in Google Drive, under 3 MB. Share it with the publication editor. It will be copied publicly when approved.');
 form.addTextItem().setTitle('Image description').setHelpText('Describe what the image shows for readers using screen readers.');
 form.addCheckboxItem().setTitle('Permission to publish').setChoiceValues(['I confirm I have permission to submit this text and any image for public publication.']).setRequired(true);
 form.setDestination(FormApp.DestinationType.SPREADSHEET,sheet.getId());
 p.setProperties({FORM_ID:form.getId(),FORM_URL:form.getPublishedUrl()});
 SpreadsheetApp.getUi().alert('Form created. Find FORM_URL in Project Settings > Script properties. Submit a test response before publishing.');
}
function config_(){
 const p=PropertiesService.getScriptProperties();
 const token=p.getProperty('GITHUB_TOKEN'),repo=p.getProperty('GITHUB_REPO'),branch=p.getProperty('GITHUB_BRANCH'),site=p.getProperty('SITE_URL');
 if(!token||!repo||!branch||!site)throw new Error('Set GITHUB_TOKEN, GITHUB_REPO, GITHUB_BRANCH and SITE_URL in script properties.');
 if(!/^[\w.-]+\/[\w.-]+$/.test(repo)||!/^https:\/\/[a-z0-9.-]+\/?$/i.test(site))throw new Error('Invalid repository or website URL.');
 return {token,repo,branch,site:site.replace(/\/$/,'')};
}
function api_(c,path,method,body){
 const response=UrlFetchApp.fetch('https://api.github.com/repos/'+c.repo+path,{
 method:method||'get',headers:{Authorization:'Bearer '+c.token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},
 contentType:'application/json',payload:body===undefined?undefined:JSON.stringify(body),muteHttpExceptions:true});
 const code=response.getResponseCode();
 if(code<200||code>=300)throw new Error('GitHub request failed ('+code+'). Check token permissions, expiry and branch. No private response content has been logged.');
 return JSON.parse(response.getContentText());
}
function selection_(){
 const ss=SpreadsheetApp.getActiveSpreadsheet(),sheet=ss.getActiveSheet(),range=sheet.getActiveRange();
 if(!range||range.getRow()<2||range.getNumRows()!==1)throw new Error('Select exactly one submission row, below the header.');
 let headers=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0];
 FIELDS.forEach(h=>{if(!headers.includes(h))throw new Error('This is not the form response sheet: missing '+h);});
 CONTROL.forEach(h=>{if(!headers.includes(h)){sheet.getRange(1,headers.length+1).setValue(h);headers.push(h);}});
 const values=sheet.getRange(range.getRow(),1,1,headers.length).getDisplayValues()[0];
 const data={};headers.forEach((h,i)=>data[h]=values[i]);
 return {sheet,row:range.getRow(),headers,data};
}
function cell_(s,key,value){s.sheet.getRange(s.row,s.headers.indexOf(key)+1).setValue(value);}
function esc_(value){return String(value||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function body_(text){
 return String(text).split(/\r?\n\s*\r?\n/).filter(Boolean).map(block=>{
 if(block.startsWith('## '))return '<h2>'+esc_(block.slice(3))+'</h2>';
 return '<p>'+esc_(block)+'</p>';
 }).join('\n');
}
function page_(a,text,sources,site){
 const image=a.image?'<img class="article-image" src="../'+esc_(a.image)+'" alt="'+esc_(a.imageAlt)+'">':'';
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
 '<title>'+esc_(a.title)+' | Beyond Westminster</title><meta name="description" content="'+esc_(a.summary)+'">'+
 '<link rel="canonical" href="'+site+'/articles/'+a.slug+'.html"><link rel="stylesheet" href="../assets/site.css"></head><body>'+
 '<header class="nav wrap"><a class="brand" href="../">BEYOND<br>WESTMINSTER</a><nav aria-label="Main navigation"><a href="../#articles">All articles</a></nav></header>'+
 '<main class="article wrap"><a class="back" href="../#articles">← Back to articles</a><article><p class="eyebrow">'+esc_(a.category)+'</p>'+
 '<h1>'+esc_(a.title)+'</h1><p class="summary">'+esc_(a.summary)+'</p><p>By '+esc_(a.author)+' · <time datetime="'+esc_(a.publishedAt)+'">'+esc_(new Date(a.publishedAt).toLocaleDateString('en-GB'))+'</time></p>'+
 image+'<div class="article-body">'+body_(text)+'</div>'+(sources?'<aside class="sources"><h2>Sources & credits</h2><p>'+esc_(sources)+'</p></aside>':'')+
 '</article></main><footer class="wrap"><strong>BEYOND WESTMINSTER</strong><a href="../">Return home</a></footer></body></html>';
}
function start_(c){
 const head=api_(c,'/git/ref/heads/'+c.branch.split('/').map(encodeURIComponent).join('/')).object.sha;
 const commit=api_(c,'/git/commits/'+head);
 const file=api_(c,'/contents/data/articles.json?ref='+encodeURIComponent(head));
 const feed=JSON.parse(Utilities.newBlob(Utilities.base64Decode(file.content.replace(/\s/g,''))).getDataAsString('UTF-8'));
 if(!Array.isArray(feed))throw new Error('Article index is invalid.');
 return {head,tree:commit.tree.sha,feed};
}
function commit_(c,state,entries,message){
 const tree=api_(c,'/git/trees','post',{base_tree:state.tree,tree:entries});
 const commit=api_(c,'/git/commits','post',{message,tree:tree.sha,parents:[state.head]});
 // Fast-forward only: concurrent changes reject safely; editor can retry.
 api_(c,'/git/refs/heads/'+c.branch.split('/').map(encodeURIComponent).join('/'),'patch',{sha:commit.sha,force:false});
}
function textEntry_(path,content){return {path,mode:'100644',type:'blob',content};}
function publishSelected(){
 const ui=SpreadsheetApp.getUi();
 if(ui.alert('Publish article?','This makes the selected article and approved image public. Confirm that you have reviewed the content and permission to publish.',ui.ButtonSet.YES_NO)!==ui.Button.YES)return;
 const lock=LockService.getScriptLock();lock.waitLock(30000);
 try{
 const s=selection_(),d=s.data,c=config_();
 ['Headline','Author name','Category','Summary','Article text'].forEach(k=>{if(!d[k].trim())throw new Error('Missing '+k);});
 if(d['Article text'].length>100000||d.Headline.length>250||d.Summary.length>1000)throw new Error('Article, title or summary is too long.');
 let id=d['Article ID'];
 if(!id){id=Utilities.getUuid();cell_(s,'Article ID',id);SpreadsheetApp.flush();}
 if(!/^[a-f0-9-]{36}$/.test(id))throw new Error('Invalid article ID.');
 const state=start_(c),old=state.feed.find(a=>a.id===id);
 const a={id,slug:old?old.slug:'article-'+id,title:d.Headline.trim(),author:d['Author name'].trim(),category:d.Category.trim(),summary:d.Summary.trim(),publishedAt:old?old.publishedAt:new Date().toISOString(),image:'',imageAlt:d['Image description'].trim()};
 const entries=[];
 if(d['Image Drive URL'].trim()){
 const match=d['Image Drive URL'].match(/https:\/\/drive\.google\.com\/(?:file\/d\/|open\?id=)([-\w]+)/);
 if(!match)throw new Error('Use a Google Drive file link for the image.');
 if(!a.imageAlt)throw new Error('Add an image description before publishing.');
 const blob=DriveApp.getFileById(match[1]).getBlob(),mime=blob.getContentType(),ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[mime];
 if(!ext||blob.getBytes().length>3*1024*1024)throw new Error('Image must be JPG, PNG or WebP under 3 MB.');
 const imageBlob=api_(c,'/git/blobs','post',{content:Utilities.base64Encode(blob.getBytes()),encoding:'base64'});
 a.image='assets/images/'+id+'.'+ext;
 entries.push({path:a.image,mode:'100644',type:'blob',sha:imageBlob.sha});
 }
 state.feed=state.feed.filter(item=>item.id!==id);state.feed.push(a);
 state.feed.sort((x,y)=>new Date(y.publishedAt)-new Date(x.publishedAt));
 entries.push(textEntry_('data/articles.json',JSON.stringify(state.feed,null,2)),textEntry_('articles/'+a.slug+'.html',page_(a,d['Article text'],d.Sources,c.site)));
 commit_(c,state,entries,'Publish article: '+a.title);
 cell_(s,'Publication status','Published');cell_(s,'Published URL',c.site+'/articles/'+a.slug+'.html');
 ui.alert('Published to the repository. GitHub Pages will deploy the update shortly.');
 }catch(e){ui.alert('Publication stopped: '+e.message);}finally{lock.releaseLock();}
}
function unpublishSelected(){
 const ui=SpreadsheetApp.getUi();
 if(ui.alert('Unpublish article?','Remove its page and feed entry? Copies in Git history, caches and shared images can remain public.',ui.ButtonSet.YES_NO)!==ui.Button.YES)return;
 const lock=LockService.getScriptLock();lock.waitLock(30000);
 try{
 const s=selection_(),c=config_(),state=start_(c),a=state.feed.find(a=>a.id===s.data['Article ID']);
 if(!a)throw new Error('No published article found for this row.');
 state.feed=state.feed.filter(item=>item.id!==a.id);
 commit_(c,state,[textEntry_('data/articles.json',JSON.stringify(state.feed,null,2)),{path:'articles/'+a.slug+'.html',mode:'100644',type:'blob',sha:null}],'Unpublish article: '+a.title);
 cell_(s,'Publication status','Unpublished');cell_(s,'Published URL','');ui.alert('Removed from the current site. Deployment will follow.');
 }catch(e){ui.alert('Unpublishing stopped: '+e.message);}finally{lock.releaseLock();}
}
