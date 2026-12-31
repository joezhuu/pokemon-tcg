// The deck view, shared by the Decks page and the Play page's deck picker: every card of a deck as a wall of
// pictures (Pokémon, then Trainers, then Energy) with a red count badge. Right-click a card for a large picture.
// A classic script, so both pages get it as window.deckView.
(() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const EYE = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  let pool = null; // every card with its large picture, read once
  let shown = 0; // which open() call is on screen, so a slow load does not replace a newer one
  const loadPool = async () => (pool ||= await (await fetch('/api/decks/pool')).json());

  function overlay() {
    let el = document.getElementById('deck-view');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'deck-view';
    el.className = 'overlay';
    el.hidden = true;
    el.innerHTML = '<div class="view-win" role="dialog" aria-modal="true" aria-label="Deck list"></div>';
    el.addEventListener('click', (e) => { if (e.target === el) close(); });
    el.addEventListener('contextmenu', async (e) => {
      const tile = e.target.closest('.view-card');
      const img = tile?.querySelector('img');
      if (!img) return;
      e.preventDefault();
      let src = img.src;
      try { src = (await loadPool()).find((c) => c.id === tile.dataset.id)?.imgLarge || src; } catch { /* the small picture will do */ }
      showBig(src);
    });
    document.body.appendChild(el);
    return el;
  }

  function showBig(src) {
    const bg = document.createElement('div');
    bg.className = 'big-preview';
    bg.innerHTML = `<img src="${esc(src)}" alt="">`;
    bg.onclick = () => bg.remove();
    document.body.appendChild(bg);
  }

  // key: a built-in deck (builtin true, read from /data/decks) or one of yours (from the server). name: the heading.
  async function open(key, { builtin = false, name = '' } = {}) {
    const el = overlay(), win = el.firstElementChild, id = ++shown;
    const head = (n) => `<div class="view-head"><h2>${esc(n || key)}</h2></div>`;
    win.innerHTML = `<div class="view">${head(name)}<p>Loading…</p></div>`;
    el.hidden = false;
    try {
      let text;
      if (builtin) {
        const d = await (await fetch('/data/decks/' + key + '/cards.json')).json();
        name ||= d.name;
        text = d.cards.map((c) => `${c.count} ${c.name} ${c.set} ${String(c.id).split('-').pop()}`).join('\n');
      } else {
        const info = await (await fetch('/api/decks/' + key + '/info')).json();
        name ||= info.name;
        text = info.list || '';
      }
      const r = await (await fetch('/api/decks/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) })).json();
      if (id !== shown || el.hidden) return; // closed or replaced while loading
      // Like Limitless: one wall of big cards, Pokémon then Trainers then Energy, a red badge with the count.
      const order = { pokemon: 0, trainer: 1, energy: 2 };
      const list = r.found.slice().sort((a, b) => (order[a.kind] ?? 1) - (order[b.kind] ?? 1) || b.count - a.count || a.name.localeCompare(b.name));
      win.innerHTML = `<div class="view">${head(name)}
        <div class="view-grid">${list.map((f) => `<div class="view-card" data-id="${esc(f.id)}">
          ${f.img ? `<img src="${esc(f.img)}" alt="${esc(f.name)}" loading="lazy">` : `<span class="nimg">${esc(f.name)}</span>`}
          <span class="cnt">${f.count}</span></div>`).join('')}</div></div>`;
    } catch {
      if (id === shown) win.querySelector('p').textContent = 'Could not read this deck.';
    }
  }

  function close() { const el = document.getElementById('deck-view'); if (el) el.hidden = true; }
  const isOpen = () => !!document.getElementById('deck-view') && !document.getElementById('deck-view').hidden;

  // Esc closes the large picture first, then the view, before the page's own Esc handling (the picker or a modal).
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const big = document.querySelector('.big-preview');
    if (big) big.remove();
    else if (isOpen()) close();
    else return;
    e.stopImmediatePropagation();
  }, true);

  window.deckView = { open, close, isOpen, showBig, loadPool, EYE };
})();
