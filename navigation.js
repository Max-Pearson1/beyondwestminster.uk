/* Native details menu works even with JavaScript disabled. */
(() => {
  const header = document.querySelector('.bw-site-header');
  if (!header) return;
  const menu = header.querySelector('.bw-directory');
  const summary = menu.querySelector('summary');
  const current = location.pathname === '/index.html' ? '/' : location.pathname;
  const article = current === '/article.html' || current.startsWith('/articles/');
  const opportunity = current === '/submit-opportunity.html';
  header.querySelectorAll('nav a[href^="/"]').forEach(link => {
    const url = new URL(link.href);
    if (url.hash) return;
    if (url.pathname === current) link.setAttribute('aria-current', 'page');
    else if ((article && url.pathname === '/articles.html') ||
             (opportunity && url.pathname === '/opportunities.html')) {
      link.setAttribute('aria-current', 'location');
    }
  });
  document.addEventListener('click', event => {
    if (menu.open && !menu.contains(event.target)) menu.open = false;
  });
  menu.querySelectorAll('a').forEach(link => link.addEventListener('click', () => { menu.open = false; }));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.open) {
      menu.open = false;
      summary.focus();
    }
  });
  const compact = () => {
    const active = header.classList.contains('bw-compact');
    if (!active && window.scrollY > 125) header.classList.add('bw-compact');
    else if (active && window.scrollY < 45) header.classList.remove('bw-compact');
  };
  window.addEventListener('scroll', compact, { passive: true });
  compact();
})();

/* Editorial reading tools: no tracking or third-party sharing scripts. */
(() => {
  const header = document.querySelector('.bw-site-header');
  if (!header) return;
  const top = document.createElement('button');
  top.type = 'button'; top.className = 'bw-back-top'; top.textContent = '↑';
  top.setAttribute('aria-label','Back to top'); top.hidden = true;
  document.body.append(top);
  top.addEventListener('click', () => window.scrollTo({top:0, behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'}));
  const article = document.getElementById('article-detail');
  let bar;
  function update() {
    top.hidden = window.scrollY < 700;
    if (bar && article && !article.hidden) {
      const rect = article.getBoundingClientRect();
      const start = header.getBoundingClientRect().bottom;
      const distance = Math.max(1,rect.height - innerHeight + start);
      bar.style.transform = 'scaleX(' + Math.max(0,Math.min(1,(start-rect.top)/distance)) + ')';
    }
  }
  window.addEventListener('scroll',update,{passive:true});
  window.addEventListener('resize',update);
  update();
  if (!article) return;
  function init() {
    if (article.hidden || article.dataset.bwReading) return;
    article.dataset.bwReading = '1';
    const body = document.getElementById('body');
    const words = (body.textContent.trim().match(/\S+/g)||[]).length;
    const time = document.createElement('p');
    time.className = 'bw-reading-time'; time.textContent = Math.max(1,Math.ceil(words/220)) + ' min read';
    document.getElementById('byline').after(time);
    const track = document.createElement('div');
    track.className = 'bw-reading-track'; track.setAttribute('aria-hidden','true');
    bar = document.createElement('span'); track.append(bar); header.append(track);
    const share = document.createElement('div'); share.className = 'bw-share';
    const label = document.createElement('strong'); label.textContent = 'Share this article'; share.append(label);
    const url = document.querySelector('link[rel="canonical"]')?.href || location.origin + location.pathname + (location.pathname==='/article.html' ? '?'+new URLSearchParams({id:new URLSearchParams(location.search).get('id')||''}) : '');
    for (const [name,href] of [['WhatsApp','https://wa.me/?text='+encodeURIComponent(url)],['LinkedIn','https://www.linkedin.com/sharing/share-offsite/?url='+encodeURIComponent(url)]]) {
      const a=document.createElement('a'); a.className='opp-secondary'; a.textContent=name; a.href=href; a.target='_blank'; a.rel='noopener noreferrer'; share.append(a);
    }
    const copy=document.createElement('button'); copy.type='button'; copy.className='opp-secondary'; copy.textContent='Copy link';
    const status=document.createElement('span'); status.setAttribute('role','status'); status.className='bw-share-status';
    copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(url); status.textContent='Link copied';}catch{status.textContent='Copy this link: '+url;}});
    share.append(copy,status); time.after(share);
    const sidebar=document.createElement('aside'); sidebar.className='bw-article-sidebar'; sidebar.setAttribute('aria-label','Explore Beyond Westminster');
    const related=document.createElement('section'); related.className='bw-related';
    const heading=document.createElement('h2'); heading.textContent='Read next'; related.append(heading);
    const archive=document.createElement('a'); archive.href='/articles.html'; archive.textContent='Explore all articles →'; related.append(archive);
    const opp=document.createElement('section'); opp.className='bw-sidebar-opportunities';
    const oh=document.createElement('h2'); oh.textContent='Opportunities'; opp.append(oh);
    const all=document.createElement('a'); all.href='/opportunities.html'; all.textContent='View all opportunities →'; opp.append(all);
    const newsletter=document.createElement('section'); newsletter.className='bw-sidebar-newsletter';
    const nh=document.createElement('h2'); nh.textContent='The BW Briefing';
    const np=document.createElement('p'); np.textContent='Independent political journalism, straight to your inbox.';
    const na=document.createElement('a'); na.href='/newsletter.html'; na.className='opp-primary'; na.textContent='Subscribe';
    newsletter.append(nh,np,na); sidebar.append(related,opp,newsletter);
    article.after(sidebar); article.closest('main').classList.add('bw-article-layout');
    if (window.bwPublishedOpportunities) window.bwPublishedOpportunities().then(rows=>{
      for(const row of rows.slice(0,3)){
        const item=document.createElement('div'); item.className='bw-sidebar-item';
        const tag=document.createElement('small'); tag.textContent=row.Category;
        const link=document.createElement('a'); link.href='/opportunities.html'; link.textContent=row.Title;
        const meta=document.createElement('p'); meta.textContent=row.Organisation+' · '+(row.Deadline==='Rolling'?'Ongoing':new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(row.Deadline)));
        item.append(tag,link,meta); opp.insertBefore(item,all);
      }
    }).catch(()=>{});
    update();
    // Use the existing public article archive; no additional external feed or private data.
    fetch('/articles.html').then(r=>{if(!r.ok)throw Error('Archive unavailable');return r.text();}).then(html=>{
      const doc=new DOMParser().parseFromString(html,'text/html');
      const section=document.getElementById('section').textContent.trim().toLowerCase();
      const current=new URL(url);
      const candidates=[...doc.querySelectorAll('#article-list article')].map(card=>{
        const a=card.querySelector('h2 a'); if(!a)return null;
        const link=new URL(a.getAttribute('href'),location.origin);
        if(link.origin!==location.origin||!/^\/articles\/(?:\d+(?:\.\d+)?|[a-z0-9]+(?:-[a-z0-9]+)*)\.html$/.test(link.pathname)||link.pathname===current.pathname||link.pathname==='/articles/'+new URLSearchParams(location.search).get('id')+'.html')return null;
        return {link:link.href,title:a.textContent,credit:card.querySelector('p')?.textContent||'',image:card.querySelector('img')?.getAttribute('src')};
      }).filter(Boolean);
      candidates.sort((a,b)=>Number(b.credit.split(' · ')[0].trim().toLowerCase()===section)-Number(a.credit.split(' · ')[0].trim().toLowerCase()===section));
      for(const item of candidates.slice(0,3)){
        const link=document.createElement('a'); link.className='bw-sidebar-story'; link.href=item.link;
        if(item.image){const src=new URL(item.image,location.origin); if(src.origin===location.origin){const img=document.createElement('img'); img.src=src.href; img.alt=''; img.loading='lazy'; link.append(img);}}
        const title=document.createElement('span'); title.textContent=item.title; link.append(title); related.insertBefore(link,archive);
      }
    }).catch(()=>{});
  }
  document.addEventListener('bw:article-ready',init);
  init();
})();
