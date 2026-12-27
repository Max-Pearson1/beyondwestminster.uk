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
    share.append(copy,status); article.append(share);
    update();
    // Use the existing public article archive; no additional external feed or private data.
    fetch('/articles.html').then(r=>{if(!r.ok)throw Error('Archive unavailable');return r.text();}).then(html=>{
      const doc=new DOMParser().parseFromString(html,'text/html');
      const section=document.getElementById('section').textContent.trim().toLowerCase();
      const current=new URL(url);
      const candidates=[...doc.querySelectorAll('#article-list article')].map(card=>{
        const a=card.querySelector('h2 a'); if(!a)return null;
        const link=new URL(a.getAttribute('href'),location.origin);
        if(link.origin!==location.origin||!/^\/articles\/\d+(?:\.\d+)?\.html$/.test(link.pathname)||link.pathname===current.pathname||link.pathname==='/articles/'+new URLSearchParams(location.search).get('id')+'.html')return null;
        return {link:link.href,title:a.textContent,credit:card.querySelector('p')?.textContent||''};
      }).filter(Boolean);
      candidates.sort((a,b)=>Number(b.credit.split(' · ')[0].trim().toLowerCase()===section)-Number(a.credit.split(' · ')[0].trim().toLowerCase()===section));
      if(!candidates.length)return;
      const related=document.createElement('section'); related.className='bw-related';
      const h=document.createElement('h2'); h.textContent='Read next'; related.append(h);
      for(const item of candidates.slice(0,3)){const a=document.createElement('a');a.href=item.link;a.textContent=item.title;related.append(a);}
      article.after(related);
    }).catch(()=>{});
  }
  document.addEventListener('bw:article-ready',init);
  init();
})();
