// Shared top bar for the Play, Decks and Cards pages: page tabs on the left, the site name in the middle,
// menu / full screen / account on the right. Each page has an empty <header class="site-bar" data-page="..."> and
// loads this script after it. On the Play page ui.js fills the account box and wires the menu and full screen buttons
// (ids btn-home-settings, btn-home-full, account); on the other pages this script does it.
(() => {
  const SVG = (d) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    menu: SVG('<path d="M4 6h16M4 12h16M4 18h16"/>'),
    max: SVG('<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>'),
    min: SVG('<path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3"/>'),
    user: SVG('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const bar = document.querySelector('header.site-bar');
  if (!bar) return;
  const page = bar.dataset.page;
  const tab = (key, href, label) => `<a href="${href}"${key === page ? ' class="on" aria-current="page"' : ''}>${label}</a>`;
  bar.innerHTML = `
    <nav class="sb-tabs">${tab('play', '/', 'Play')}${tab('decks', '/decks.html', 'Decks')}${tab('cards', '/pool.html', 'Cards')}</nav>
    <a class="sb-brand" href="/">Ninja Drake Academy</a>
    <div class="sb-tools">
      ${page === 'play' ? `<button type="button" class="sb-icon" id="btn-home-settings" title="Menu" aria-label="Menu">${ICON.menu}</button>` : ''}
      <button type="button" class="sb-icon" id="btn-home-full" title="Full screen" aria-label="Full screen">${ICON.max}</button>
      <div class="sb-account" id="account"></div>
    </div>`;
  window.siteBarIcon = (full) => (full ? ICON.min : ICON.max);
  if (page === 'play') return; // ui.js does the rest

  const full = document.getElementById('btn-home-full');
  full.onclick = () => (document.fullscreenElement ? document.exitFullscreen?.() : document.documentElement.requestFullscreen?.().catch(() => {}));
  document.addEventListener('fullscreenchange', () => {
    full.innerHTML = window.siteBarIcon(!!document.fullscreenElement);
    full.title = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
  });
  const acc = document.getElementById('account');
  const show = (me) => {
    acc.innerHTML = me
      ? `<span class="sb-user">${ICON.user}<b>${esc(me.name)}</b></span><button type="button" class="sb-link" id="sb-logout">Log out</button>`
      : '<a class="sb-link" href="/?login">Log in</a><a class="sb-link" href="/?signup">Sign up</a>';
    const out = document.getElementById('sb-logout');
    if (out) out.onclick = async () => { await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {}); location.reload(); };
  };
  fetch('/api/auth/me').then((r) => r.json()).then((j) => show(j.user)).catch(() => show(null));
})();
