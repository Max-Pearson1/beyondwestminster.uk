'use strict';
(async function(){
 const feed=document.querySelector('#feed'), status=document.querySelector('#feed-status'), search=document.querySelector('#search'), category=document.querySelector('#category');
 const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
 const date=s=>{const d=new Date(s);return Number.isNaN(d.valueOf())?'':d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});};
 let articles=[];
 function render(){
  const q=search.value.toLowerCase().trim();
  const matches=articles.filter(a=>(!category.value||a.category===category.value)&&[a.title,a.summary,a.author,a.category].join(' ').toLowerCase().includes(q));
  feed.replaceChildren();
  status.textContent=articles.length?(matches.length?matches.length+' article'+(matches.length===1?'':'s'):'No articles match your search.'):'Our first articles are on their way. Come back soon for new perspectives.';
  for(const a of matches){
   if(!/^[a-z0-9-]+$/.test(a.slug))continue;
   const url='./articles/'+a.slug+'.html',card=node('article',null,'card'),cover=node('a',null,'cover');cover.href=url;cover.setAttribute('aria-label',a.title);
   if(/^assets\/images\/[a-z0-9-]+\.(jpg|png|webp)$/.test(a.image||'')){const img=node('img');img.src='./'+a.image;img.alt=a.imageAlt||'';img.loading='lazy';cover.append(img);}else{cover.classList.add('placeholder');cover.textContent='BW';}
   const heading=node('h3'),link=node('a',a.title);link.href=url;heading.append(link);
   const more=node('a','Read article →','read');more.href=url;
   card.append(cover,node('div',a.category+' / '+date(a.publishedAt),'meta'),heading,node('p',a.summary),node('p','By '+a.author,'byline'),more);feed.append(card);
  }
 }
 try{const r=await fetch('./data/articles.json');if(!r.ok)throw new Error();articles=await r.json();if(!Array.isArray(articles))throw new Error();articles.sort((a,b)=>new Date(b.publishedAt)-new Date(a.publishedAt));for(const c of [...new Set(articles.map(a=>a.category))].sort()){const o=node('option',c);o.value=c;category.append(o);}search.addEventListener('input',render);category.addEventListener('change',render);render();}
 catch(e){status.textContent='Articles could not be loaded. Please refresh to try again.';}
})();