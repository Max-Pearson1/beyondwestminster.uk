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
