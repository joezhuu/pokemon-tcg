// The Decks view: your decks and the built-in ones, shown under the shared top bar (was decks.html).
// topbar.js imports this module the first time /decks opens and calls show() each time the view is shown.
const root = document.getElementById('view-decks');
// The tabs stay put; only the decks under them scroll (data-scroll: topbar.js keeps its scroll spot per view).
root.innerHTML = '<div class="dv-main"><div id="decks-tabs" class="ftabs"></div>'
  + '<div class="dv-scroll" data-scroll><div id="decks-grid" class="grid-wrap"></div><p id="decks-status" class="empty"></p></div></div>'
  + '<div id="decks-modal"></div>';
const status = document.getElementById('decks-status');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const grid = document.getElementById('decks-grid');
const modal = document.getElementById('decks-modal');
let decks = [];

async function load() {
  await loadBuiltins().catch(() => {});
  loggedIn = !!(await (await fetch('/api/auth/me')).json().catch(() => ({}))).user;
  const res = await fetch('/api/decks');
  if (!res.ok) { status.textContent = 'Log in to see your decks.'; decks = []; }
  else { decks = await res.json(); status.textContent = ''; }
  // Keep the Play page's default deck as the active one, so the tick does not move when a star reorders the list.
  try { const a = activeDeck(); if (a && localStorage.getItem('tcg-mydeck') !== a) localStorage.setItem('tcg-mydeck', a); } catch { /* storage unavailable */ }
  render();
}

const CLONE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>';
const TRASH = '<svg viewBox="0 0 448 448" aria-hidden="true"><circle cx="224" cy="224" r="224" fill="#f44336"/><rect x="152" y="86" width="144" height="30" rx="15" fill="#fff"/><path d="M114 136h220l-10 190a24 24 0 0 1-24 24H148a24 24 0 0 1-24-24z" fill="#fff"/><g fill="#f44336"><rect x="152" y="170" width="18" height="150" rx="9"/><rect x="215" y="170" width="18" height="150" rx="9"/><rect x="278" y="170" width="18" height="150" rx="9"/></g></svg>';
const EXPORT = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7l5-2v13l-5-2z"/><path d="M8 5h6a1 1 0 0 1 1 1v3"/><path d="M8 18h6a1 1 0 0 0 1-1v-1"/><path d="M13 12h8"/><path d="M18 9l3 3-3 3"/></svg>';
const PENCIL = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

// ---------------- tabs: My Deck, Standard (later), Battle And Theme (the Play page's built-in decks)
let tab = 'mine';
let loggedIn = false;
let builtins = null;
let descriptions = {};
const TABS = [['mine', 'My Deck'], ['standard', 'Standard'], ['battle', 'Battle And Theme']];

async function loadBuiltins() {
  if (builtins) return;
  const idx = await (await fetch('/data/decks/index.json')).json();
  builtins = (idx.modern || []).filter((d) => d.group !== 'mine');
  // Short descriptions are in the English strings: deck.<key> = '...'
  const text = await (await fetch('/i18n/en.js')).text();
  for (const m of text.matchAll(/'deck\.([^']+)':\s*'((?:[^'\\]|\\.)*)'/g)) descriptions[m[1]] = m[2].replace(/\\'/g, "'");
}

function renderTabs() {
  document.getElementById('decks-tabs').innerHTML = TABS.map(([k, label]) =>
    `<button class="dtab ${k === tab ? 'on' : ''}" data-tab="${k}" aria-pressed="${k === tab}"><span class="era-text"><b>${esc(label)}</b></span></button>`).join('');
  document.querySelectorAll('#decks-tabs .dtab').forEach((b) => (b.onclick = () => { tab = b.dataset.tab; render(); }));
}

const chips = (types) => (types || []).map((t) => `<span class="chip"><span class="ei ei-${esc(t)}" style="--c:var(--${esc(t)})"><i></i></span>${esc(t)}</span>`).join('');
const colors = (types) => `--c1:var(--${esc((types || [])[0] || 'Colorless')});--c2:var(--${esc((types || [])[1] || (types || [])[0] || 'Colorless')})`;

// The active deck is the one the Play page plays with (tcg-mydeck, also set by its Choose deck window).
// With none picked yet, the Play page uses your first own deck, else the first Standard deck: so do we.
function activeDeck() {
  let k = null;
  try { k = localStorage.getItem('tcg-mydeck'); } catch { /* storage unavailable */ }
  if (k && (decks.some((d) => d.key === k) || (builtins || []).some((d) => d.key === k))) return k;
  return decks[0]?.key || (builtins || []).find((d) => d.standard)?.key || null;
}
// Top corners of a tile: the favourite star (your decks only) and Set Active, or the tick on the active deck.
function corners(d, mine) {
  const star = mine ? `<button class="fav-btn ${d.fav ? 'on' : ''}" data-act="fav" aria-pressed="${!!d.fav}" title="${d.fav ? 'Remove from favourites' : 'Add to favourites'}" aria-label="Favourite">${deckView.STAR(!!d.fav)}</button>` : '';
  const active = d.key === activeDeck()
    ? `<span class="active-tick" role="img" title="Active deck" aria-label="Active deck">${deckView.TICK}</span>`
    : '<button class="set-active" data-act="active">Set Active</button>';
  return star + active;
}

// A deck you made: your cover (3 pictures) or three card backs, last modified, and the buttons on hover.
function myTile(d) {
  const total = d.counts ? Object.values(d.counts).reduce((a, b) => a + b, 0) : 0;
  const art = d.cover?.length === 3
    ? `<div class="fan">${d.cover.map((src) => `<img src="${esc(src)}" alt="">`).join('')}</div>`
    : `<div class="fan">${'<img src="/img/card-back.jpg" alt="">'.repeat(3)}</div>`;
  const k = d.counts || {};
  return `<div class="deck mine-deck" data-key="${esc(d.key)}" style="${colors(d.types)}">
    <div class="deck-art">${art}</div>
    <div class="deck-body">
      <div class="d-name">${esc(d.name)}</div>
      <div class="d-sub">Last modified ${esc(fmtDate(d.updated || d.created))}</div>
      <div class="d-types">${chips(d.types)}</div>
      <div class="d-stats"><span><b>${k.pokemon || 0}</b> Pokémon</span><span><b>${k.trainer || 0}</b> Trainers</span><span><b>${k.energy || 0}</b> Energy</span></div>
    </div>
    ${corners(d, true)}
    <div class="actions"><div class="act-row">
      <button class="act-btn del" title="Delete" aria-label="Delete" data-act="delete">${TRASH}</button>
      <button class="act-btn" title="Clone" aria-label="Clone" data-act="duplicate">${CLONE}</button>
      <button class="act-btn" title="Export" aria-label="Export" data-act="export">${EXPORT}</button>
      <button class="act-btn" title="Edit" aria-label="Edit" data-act="edit">${PENCIL}</button>
    </div></div>
  </div>`;
}

// A built-in deck: read only. Clone and Export on hover; Set Active like your own decks.
function builtinTile(d) {
  const art = `<div class="fan">${(d.featured || []).slice(0, 3).map((f) => `<img src="/${esc(f.img)}" alt="" loading="lazy">`).join('')}</div>`;
  const k = d.counts || {};
  return `<div class="deck builtin" data-key="${esc(d.key)}" style="${colors(d.types)}">
    ${corners(d, false)}
    <div class="actions"><div class="act-row">
      <button class="act-btn" title="Clone" aria-label="Clone" data-act="duplicate">${CLONE}</button>
      <button class="act-btn" title="Export" aria-label="Export" data-act="export">${EXPORT}</button>
    </div></div>
    <div class="deck-art">${art}</div>
    <div class="deck-body">
      <div class="d-name">${esc(d.name)}</div>
      <div class="d-sub">${esc(descriptions[d.key] || '')}</div>
      <div class="d-types">${chips(d.types)}</div>
      <div class="d-stats"><span><b>${k.pokemon || 0}</b> Pokémon</span><span><b>${k.trainer || 0}</b> Trainers</span><span><b>${k.energy || 0}</b> Energy</span></div>
    </div>
  </div>`;
}

function render() {
  renderTabs();
  const createTile = loggedIn
    ? '<button class="deck create-tile" id="create"><div class="plus">+</div><div class="label">Create a Deck</div></button>'
    : '<button class="deck create-tile" id="create" disabled aria-disabled="true"><div class="plus">+</div><div class="label">Log in to create your own deck</div></button>';
  if (tab === 'mine') {
    grid.innerHTML = `<div class="deck-group"><span>My decks</span></div>`
      + `<div class="deck-grid">${createTile}${decks.map(myTile).join('')}</div>`;
    if (loggedIn) document.getElementById('create').onclick = openCreate;
    bindTiles(false);
  } else if (tab === 'battle') {
    grid.innerHTML = `<div class="deck-group"><span>Battle And Theme</span></div>`
      + `<div class="deck-grid">${(builtins || []).map(builtinTile).join('')}</div>`;
    bindTiles(true);
  } else {
    grid.innerHTML = '<div class="deck-group"><span>Standard</span><small>Coming later</small></div>';
  }
}

// The tile buttons; a right-click on a tile shows its cards (the deck view).
function bindTiles(builtin) {
  grid.querySelectorAll('.deck[data-key]').forEach((t) => {
    const key = t.dataset.key;
    t.onclick = (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'delete') confirmDelete(key);
      if (act === 'edit') openEdit(key);
      if (act === 'duplicate') openDuplicate(key, builtin);
      if (act === 'export') openExport(key, e.target.closest('[data-act]'));
      if (act === 'fav') toggleFavourite(key);
      if (act === 'active') { try { localStorage.setItem('tcg-mydeck', key); } catch { /* storage unavailable */ } render(); }
    };
    t.oncontextmenu = (e) => { e.preventDefault(); openView(key, builtin); };
  });
}
// Star or unstar: favourites come first in My Deck, newest change first (the server sorts the list).
async function toggleFavourite(key) {
  const d = decks.find((x) => x.key === key);
  if (!d) return;
  const r = await fetch('/api/decks/' + key + '/fav', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fav: !d.fav }) });
  if (!r.ok) return;
  decks = await (await fetch('/api/decks')).json();
  render();
}

// ---------------- view: a read-only deck list with card pictures, grouped like Limitless
// deck-view.js draws it; the Play page's deck picker uses the same code.
function openView(key, builtin) {
  deckView.open(key, { builtin, name: builtin ? (builtins.find((b) => b.key === key) || {}).name : '' });
}
// ---------------- export: the 60 cards as text for Limitless TCG or Pokémon TCG Live
// Export copies the list straight to the clipboard and says so in the middle of the screen (no window).
async function openExport(key, from) {
  const at = from?.getBoundingClientRect(); // the notice shows just above the button that was clicked
  const r = await fetch('/api/decks/export/' + key).catch(() => null);
  if (!r?.ok) return toast('Could not read this deck.', true, at);
  const d = await r.json();
  let ok = true;
  try { await navigator.clipboard.writeText(d.text); } catch {
    // Older browsers, or the page not focused: copy from a hidden text box.
    const ta = Object.assign(document.createElement('textarea'), { value: d.text });
    ta.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
  }
  toast(ok ? 'Deck list exported to the clipboard' : 'Could not copy to the clipboard.', !ok, at);
}
let toastTimer = 0;
// A short notice above `at` (a button's box), kept on screen; without `at`, in the middle of the screen.
function toast(text, bad = false, at = null) {
  let el = document.getElementById('decks-toast');
  if (!el) { el = document.createElement('div'); el.id = 'decks-toast'; el.setAttribute('role', 'status'); root.appendChild(el); }
  el.textContent = text;
  el.classList.toggle('bad', bad);
  el.classList.toggle('above', !!at);
  if (at) {
    const half = el.offsetWidth / 2 + 8;
    el.style.left = Math.min(Math.max(at.left + at.width / 2, half), innerWidth - half) + 'px';
    el.style.top = Math.max(at.top - 12, el.offsetHeight + 8) + 'px';
  } else { el.style.left = ''; el.style.top = ''; }
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

// ---------------- right-click menu: Edit, Delete
let menuEl = null;
function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }
function openMenu(x, y, key) {
  closeMenu();
  menuEl = document.createElement('div');
  menuEl.className = 'menu';
  menuEl.style.left = Math.min(x, innerWidth - 170) + 'px';
  menuEl.style.top = Math.min(y, innerHeight - 100) + 'px';
  menuEl.innerHTML = '<button data-act="edit">Edit</button><button class="danger" data-act="delete">Delete</button>';
  root.appendChild(menuEl);
  menuEl.querySelector('[data-act="edit"]').onclick = () => { closeMenu(); openEdit(key); };
  menuEl.querySelector('[data-act="delete"]').onclick = () => { closeMenu(); confirmDelete(key); };
}
document.addEventListener('click', closeMenu);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.dataset.view === 'decks') { closeMenu(); closeModal(); } });

// ---------------- modal helpers
function openModal(html, setup) {
  modal.innerHTML = `<div class="modal-bg" id="mbg"><div class="modal">${html}</div></div>`;
  document.getElementById('mbg').onclick = (e) => { if (e.target.id === 'mbg') closeModal(); };
  setup?.();
}
function closeModal() { modal.innerHTML = ''; }

// ---------------- create: import or card pool
function openCreate() {
  openModal(`<h2>Create a Deck</h2>
    <button class="opt" id="opt-import"><b>Import</b><small>Paste a deck list from your clipboard</small></button>
    <button class="opt" id="opt-pool"><b>Create from card pool</b><small>Pick cards from the card library</small></button>
    <div class="row"><button id="c-close">Close</button></div>`,
  () => {
    document.getElementById('c-close').onclick = closeModal;
    document.getElementById('opt-import').onclick = () => openEditor(null);
    document.getElementById('opt-pool').onclick = () => openBuilder(null);
  });
}

// ---------------- import / edit (one editor for both)
// Import: paste a deck list. Import checks it and shows what is wrong, or opens the deck builder with the cards chosen.
function openEditor() {
  openModal(`<h2>Import a deck</h2>
    <label>Deck list (PTCG Live format, e.g. <code>4 Dragapult ex TWM 130</code>)
      <textarea id="e-text" rows="12"></textarea></label>
    <div id="e-result" class="msg"></div>
    <div class="row"><button id="e-cancel">Cancel</button><button class="primary" id="e-import">Import</button></div>`,
  () => {
    const out = document.getElementById('e-result');
    document.getElementById('e-cancel').onclick = closeModal;
    document.getElementById('e-import').onclick = async () => {
      const text = document.getElementById('e-text').value;
      if (!text.trim()) { out.className = 'msg bad'; out.textContent = 'Paste a deck list first.'; return; }
      out.className = 'msg';
      out.textContent = 'Checking.';
      const r = await (await fetch('/api/decks/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) })).json();
      const total = r.found.reduce((a, f) => a + f.count, 0);
      if (!r.missing.length && !r.problems.length) { openBuilder({ list: text, name: '', coverIds: [] }); return; }
      out.className = 'msg bad';
      out.innerHTML = `${total} cards found.`
        + (r.missing.length ? `<br>Not supported yet: ${esc(r.missing.map((m) => m.count + ' ' + m.name).join(', '))}` : '')
        + r.problems.map((p) => `<br>${esc(p)}`).join('')
        + r.notes.map((p) => `<br>${esc(p)}`).join('');
    };
  });
}

// Duplicate: the editor opens with the same cards, no name, no cover, and saves as a new deck.
async function openDuplicate(key, builtin) {
  let list;
  if (builtin) {
    const d = await (await fetch('/data/decks/' + key + '/cards.json')).json();
    list = d.cards.map((c) => `${c.count} ${c.name} ${c.set} ${String(c.id).split('-').pop()}`).join('\n');
  } else list = (await (await fetch('/api/decks/' + key + '/info')).json()).list;
  openBuilder({ list, name: '', coverIds: [] });
}

async function openEdit(key) {
  const deck = await (await fetch('/api/decks/' + key + '/info')).json();
  openBuilder(deck);
}

// ---------------- Deck Cover picker: a window over the editor. Pick exactly 3 cards of the deck.
function openCoverPicker(state, byId, current, done) {
  const cards = [...state.entries()].filter(([, n]) => n > 0).map(([id]) => byId.get(id)).filter(Boolean);
  const picked = new Set(current.filter((id) => state.get(id) > 0));
  const bg = document.createElement('div');
  bg.className = 'cover-bg';
  bg.innerHTML = `<div class="cover-win" role="dialog" aria-label="Deck Cover">
      <h2>Deck Cover</h2>
      <p class="cover-help">Choose exactly 3 cards from this deck. <span id="cv-count"></span></p>
      <div class="cover-grid">${cards.map((c) => `<button class="cv-card" data-id="${esc(c.id)}" title="${esc(c.name)}">
          ${c.img ? `<img src="${esc(c.img)}" alt="">` : `<span class="nimg">${esc(c.name)}</span>`}</button>`).join('')
        || '<p class="empty-s">Add cards to the deck first.</p>'}</div>
      <div class="row"><button id="cv-cancel">Cancel</button><button class="primary" id="cv-ok">Confirm</button></div>
    </div>`;
  root.appendChild(bg); // inside the view, so its scoped styles apply
  const refresh = () => {
    bg.querySelectorAll('.cv-card').forEach((b) => b.classList.toggle('on', picked.has(b.dataset.id)));
    bg.querySelector('#cv-count').textContent = `${picked.size}/3 chosen`;
    bg.querySelector('#cv-ok').disabled = picked.size !== 3;
  };
  bg.querySelectorAll('.cv-card').forEach((b) => (b.onclick = () => {
    const id = b.dataset.id;
    if (picked.has(id)) picked.delete(id);
    else if (picked.size < 3) picked.add(id);
    refresh();
  }));
  bg.querySelector('#cv-cancel').onclick = () => bg.remove();
  bg.querySelector('#cv-ok').onclick = () => { done([...picked]); bg.remove(); };
  refresh();
}

// ---------------- deck editor: card library on the left, the deck on the right
const BASIC_ENERGY = /^(Basic )?(Grass|Fire|Water|Lightning|Psychic|Fighting|Darkness|Metal|Fairy) Energy$/i;
const isBasic = (c) => c.kind === 'energy' && BASIC_ENERGY.test(c.name);
const KIND_LABEL = { pokemon: 'Pokémon', trainer: 'Trainers', energy: 'Energy' };
let pool = null;

const showBig = (src) => deckView.showBig(src); // the same large picture as the deck view (deck-view.js)

async function openBuilder(deck) {
  if (!pool) pool = await (await fetch('/api/decks/pool')).json();
  const byId = new Map(pool.map((c) => [c.id, c]));
  const state = new Map(); // card id -> copies
  if (deck?.list) {
    const r = await (await fetch('/api/decks/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: deck.list }) })).json();
    for (const f of r.found) state.set(f.id, f.count);
  }
  const isEdit = !!deck?.key;
  let q = '';
  openModal(`<div class="builder">
      <div class="lib">
        <input id="b-q" placeholder="Search card library" value="">
        <div id="b-lib" class="lib-grid"></div>
      </div>
      <div class="side">
        <div class="side-head"><input id="b-name" maxlength="40" placeholder="Deck name" value="${esc(deck?.name || '')}"><button id="b-cover" class="cover-btn">Deck Cover</button><span id="b-total" class="total-tag"></span></div>
        <div id="b-tabs" class="tabs"></div>
        <div id="b-list" class="deck-imgs"></div>
        <div id="b-msg" class="msg"></div>
        <div class="row"><button id="b-cancel">Cancel</button><button class="primary" id="b-save">Save deck</button></div>
      </div>
    </div>`,
  () => {
    const total = () => [...state.values()].reduce((a, b) => a + b, 0);
    const copiesOk = (c) => isBasic(c) || (state.get(c.id) || 0) < 4;
    const msg = (t, bad) => { const el = document.getElementById('b-msg'); el.className = 'msg ' + (bad ? 'bad' : ''); el.textContent = t || ''; };

    // Deck Cover: exactly 3 cards of the deck. Shown as three fanned pictures; none shows three card backs.
    let coverIds = (deck?.coverIds || []).slice();
    const coverNote = () => {
      const b = document.getElementById('b-cover');
      b.classList.toggle('set', coverIds.length === 3);
      b.title = coverIds.length === 3 ? 'Cover set: 3 cards' : 'No cover: card backs are shown';
    };
    coverNote();
    document.getElementById('b-cover').onclick = () => openCoverPicker(state, byId, coverIds, (ids) => { coverIds = ids; coverNote(); });

    let kindFilter = 'pokemon';
    function renderLib() {
      const term = q.trim().toLowerCase();
      const hits = pool.filter((c) => !c.hidden && c.kind === kindFilter && (!term || c.name.toLowerCase().includes(term) || `${c.set} ${String(c.id).slice(String(c.id).lastIndexOf('-') + 1)}`.toLowerCase().includes(term))).slice(0, 300); // the name, or the set and number like "tef 123"
      // Keep the scroll position: rebuilding the grid must not jump the list.
      const libEl = document.getElementById('b-lib');
      const keepTop = libEl.scrollTop;
      libEl.innerHTML = hits.map((c) => `<button class="pc" data-id="${esc(c.id)}" title="${esc(c.name)}">
          ${c.img ? `<img src="${esc(c.img)}" alt="" loading="lazy">` : `<span class="nimg">${esc(c.name)}</span>`}
          </button>`).join('')
        + (pool.length && !hits.length ? '<p class="empty-s">No card has that name.</p>' : '');
      document.querySelectorAll('#b-lib .pc').forEach((b) => (b.onclick = () => add(byId.get(b.dataset.id))));
      libEl.scrollTop = keepTop;
    }

    function renderSide() {
      const counts = { pokemon: 0, trainer: 0, energy: 0 };
      for (const [id, n] of state) { const c = byId.get(id); if (c) counts[c.kind] = (counts[c.kind] || 0) + n; }
      document.getElementById('b-total').textContent = `${total()}/60`;
      document.getElementById('b-tabs').innerHTML = ['pokemon', 'trainer', 'energy'].map((k) =>
        `<button class="tab ${k === kindFilter ? 'on' : ''}" data-kind="${k}">${KIND_LABEL[k]} <b>${counts[k] || 0}</b></button>`).join('');
      document.querySelectorAll('#b-tabs .tab').forEach((b) => (b.onclick = () => {
        kindFilter = b.dataset.kind;
        q = ''; document.getElementById('b-q').value = '';
        renderLib(); renderSide();
      }));
      const rows = [...state.entries()].filter(([, n]) => n > 0).map(([id, n]) => [byId.get(id), n]).filter(([c]) => c)
        .sort((a, b) => a[0].kind.localeCompare(b[0].kind) || a[0].name.localeCompare(b[0].name));
      // Order: Basic, Stage 1, Stage 2 Pokémon (by type, then evolution line), then Item, Tool, Stadium, Supporter,
      // Special Energy, Basic Energy. Same group: alphabetical.
      const TRAINER_ORDER = { item: 0, tool: 1, stadium: 2, supporter: 3 };
      const byName = new Map(pool.map((c) => [c.name, c]));
      const lineRoot = (c) => { let n = c.name; for (let i = 0; i < 5 && byName.get(n)?.evolvesFrom; i++) n = byName.get(n).evolvesFrom; return n; };
      const rank = (c) => {
        if (c.kind === 'pokemon') return [Math.min(c.stage || 0, 2), 0];
        if (c.kind === 'trainer') return [3, TRAINER_ORDER[c.ttype] ?? 9];
        if (c.kind === 'energy') return [isBasic(c) ? 5 : 4, 0];
        return [6, 0];
      };
      // Some names have prints of different types (Dreepy is Dragon or Psychic). Use the type most prints have,
      // ties broken alphabetically, so one name stays in one group.
      const typeOfName = new Map();
      const typeCount = new Map();
      for (const c of pool) {
        if (c.kind !== 'pokemon' || !c.type) continue;
        const m = typeCount.get(c.name) || new Map();
        m.set(c.type, (m.get(c.type) || 0) + 1);
        typeCount.set(c.name, m);
      }
      for (const [name, m] of typeCount) {
        const best = [...m.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0][0];
        typeOfName.set(name, best);
      }
      const groupType = (c) => typeOfName.get(c.name) || c.type || '';
      const cmpCard = (a, b) => {
        const ra = rank(a), rb = rank(b);
        return ra[0] - rb[0] || ra[1] - rb[1]
          || (a.kind === 'pokemon' ? groupType(a).localeCompare(groupType(b)) || lineRoot(a).localeCompare(lineRoot(b)) : 0)
          || a.name.localeCompare(b.name);
      };
      const ordered = rows.map(([c, n]) => [c, n]).sort((x, y) => cmpCard(x[0], y[0]));
      // One picture per card, with its copy count. Click one to remove a copy.
      document.getElementById('b-list').innerHTML = ordered.map(([c, n]) => `<div class="pc" data-remove="${esc(c.id)}" data-id="${esc(c.id)}" title="${esc(c.name)}">
          ${c.img ? `<img src="${esc(c.img)}" alt="" loading="lazy">` : `<span class="nimg">${esc(c.name)}</span>`}
          <span class="cnt">${n}</span><button class="adj minus" data-minus="${esc(c.id)}" aria-label="Remove one">&minus;</button><button class="adj plus" data-plus="${esc(c.id)}" aria-label="Add one">+</button></div>`).join('')
        || '<p class="empty-s">Click cards on the left to add them.</p>';
      document.querySelectorAll('#b-list [data-minus]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); change(b.dataset.minus, -1); }));
      document.querySelectorAll('#b-list [data-plus]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); change(b.dataset.plus, +1); }));
    }

    function change(id, d) {
      const c = byId.get(id);
      const n = (state.get(id) || 0) + d;
      if (d > 0 && (!copiesOk(c) || total() >= 60)) { msg(total() >= 60 ? 'A deck has 60 cards.' : 'At most 4 copies of a card.', true); return; }
      if (n <= 0) state.delete(id); else state.set(id, n);
      msg('');
      renderLib(); renderSide();
    }
    const add = (c) => change(c.id, +1);

    document.getElementById('b-q').oninput = (e) => { q = e.target.value; renderLib(); };
    document.getElementById('b-cancel').onclick = closeModal;
    document.getElementById('b-save').onclick = async () => {
      const name = document.getElementById('b-name').value.trim();
      if (!name) { msg('Give the deck a name.', true); return; }
      const lines = [...state.entries()].filter(([, n]) => n > 0).map(([id, n]) => {
        const c = byId.get(id) || { name: id };
        const i = id.lastIndexOf('-');
        return `${n} ${c.name} ${c.set || id.slice(0, i)} ${id.slice(i + 1)}`;
      });
      const text = lines.join('\n');
      const cover = coverIds.filter((id) => state.get(id) > 0);
      const res = isEdit
        ? await fetch('/api/decks/' + deck.key, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, text, cover }) })
        : await fetch('/api/decks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, text, cover }) });
      const r = await res.json();
      if (!res.ok) { msg([r.error, ...(r.problems || []), ...(r.missing || []).map((m) => m.count + ' ' + m.name + ' not supported')].filter(Boolean).join(' '), true); return; }
      closeModal();
      load();
    };
    // Right-click a card for a large picture.
    document.querySelector('.builder').addEventListener('contextmenu', (e) => {
      const tile = e.target.closest('.pc');
      const img = tile?.querySelector('img');
      if (!img) return;
      e.preventDefault();
      const id = tile.dataset.id || tile.dataset.remove;
      showBig(byId.get(id)?.imgLarge || img.src);
    });
    renderLib(); renderSide();
  });
}

// ---------------- delete
function confirmDelete(key) {
  const d = decks.find((x) => x.key === key);
  openModal(`<h2>Delete ${esc(d?.name || 'this deck')}?</h2><p>It cannot be undone.</p>
    <div class="row"><button id="d-cancel">Cancel</button><button class="danger" id="d-ok">Delete</button></div>`,
  () => {
    document.getElementById('d-cancel').onclick = closeModal;
    document.getElementById('d-ok').onclick = async () => {
      const r = await fetch('/api/decks/' + key, { method: 'DELETE' });
      closeModal();
      if (r.ok) load(); else alert('Could not delete the deck.');
    };
  });
}

// Logging in or out (from the top bar) changes "My Deck".
window.addEventListener('tcg:auth', () => { if (document.body.dataset.view === 'decks') load(); });
// Each time the view opens, read the decks again: the Play page may have made one or picked the active deck.
export function show() { load(); }
