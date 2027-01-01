// The site's one page: a shared top bar (page tabs on the left, the site name in the middle, menu / full screen /
// account on the right) and three views under it: Play (/), Decks (/decks) and Cards (/cards).
// A tab click swaps only the view under the bar, with a clean address (no reload); Back, Forward and refresh work.
// ui.js (the Play view) fills the account box and wires the menu and full screen buttons
// (ids btn-home-settings, btn-home-full, account). views/decks.js and views/cards.js load the first time they open.
(() => {
  const SVG = (d) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    menu: SVG('<path d="M4 6h16M4 12h16M4 18h16"/>'),
    max: SVG('<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>'),
    min: SVG('<path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3"/>'),
  };
  const bar = document.querySelector('header.site-bar');
  if (!bar) return;

  // ---- routes: path -> view
  const ROUTES = { '/': 'play', '/decks': 'decks', '/cards': 'cards' };
  const TITLES = { play: 'Ninja Drake Academy', decks: 'Decks · Ninja Drake Academy', cards: 'Cards · Ninja Drake Academy' };
  const viewOf = (path) => ROUTES[path.replace(/\/+$/, '') || '/'] || 'play';
  history.scrollRestoration = 'manual';
  // Set at once, so the right view shows from the first frame (style.css reads body[data-view]).
  document.body.dataset.view = viewOf(location.pathname);

  const tab = (key, href, label) => `<a href="${href}" data-view="${key}">${label}</a>`;
  bar.innerHTML = `
    <nav class="sb-tabs">${tab('play', '/', 'Play')}${tab('decks', '/decks', 'Decks')}${tab('cards', '/cards', 'Cards')}</nav>
    <a class="sb-brand" href="/">Ninja Drake Academy</a>
    <div class="sb-tools">
      <button type="button" class="sb-icon" id="btn-home-settings" title="Menu" aria-label="Menu">${ICON.menu}</button>
      <button type="button" class="sb-icon" id="btn-home-full" title="Full screen" aria-label="Full screen">${ICON.max}</button>
      <div class="sb-account" id="account"></div>
    </div>`;
  window.siteBarIcon = (full) => (full ? ICON.min : ICON.max);

  // ---- showing a view
  const scrolls = {}; // each view keeps its own scroll position
  const mods = {};
  const load = (v) => (mods[v] ||= v === 'decks' ? import('./views/decks.js') : import('./views/cards.js'));
  // What scrolls in a view: its own [data-scroll] box (Decks, Cards), else the start screen (Play).
  const scroller = (v) => (v === 'play' ? null : document.querySelector(`#view-${v} [data-scroll]`)) || document.getElementById('start');
  async function show(view) {
    const prev = document.body.dataset.shown;
    if (prev) { const s = scroller(prev); if (s) scrolls[prev] = s.scrollTop; }
    document.body.dataset.view = document.body.dataset.shown = view;
    document.title = TITLES[view];
    bar.querySelectorAll('.sb-tabs a').forEach((a) => {
      const on = a.dataset.view === view;
      a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    for (const v of ['decks', 'cards']) { const el = document.getElementById('view-' + v); if (el) el.hidden = v !== view; }
    if (view !== 'play') {
      try { (await load(view)).show?.(); } catch (err) { console.error('view failed to load', err); }
    }
    const s = scroller(view); // after show(): the view's box exists once its module has run
    if (s) s.scrollTop = scrolls[view] || 0;
    window.dispatchEvent(new CustomEvent('tcg:view', { detail: view }));
  }
  // Go to a path without reloading the page (a link on any view may call it too: window.siteGo('/decks')).
  window.siteGo = (path) => {
    if (location.pathname + location.search !== path) history.pushState(null, '', path);
    show(viewOf(new URL(path, location.origin).pathname));
  };
  // Links to the three views (the bar, the brand, links inside a view) change the view in place.
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || !(url.pathname.replace(/\/+$/, '') in ROUTES || url.pathname === '/')) return;
    if (url.search && url.pathname === '/') return; // /?login and the like: a real load, ui.js reads them
    e.preventDefault();
    window.siteGo(url.pathname + url.search);
  });
  addEventListener('popstate', () => show(viewOf(location.pathname)));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => show(viewOf(location.pathname)));
  else show(viewOf(location.pathname));
})();
