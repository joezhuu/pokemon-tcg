// The Cards view: every card the game knows, with search and filters, under the shared top bar (was pool.html).
// topbar.js imports this module the first time /cards opens and calls show() each time the view is shown.
const root = document.getElementById('view-cards');
root.innerHTML = `
  <div class="filters">
    <input id="cards-q" type="search" placeholder="Search by name" autocomplete="off">
    <select id="cards-lang">
      <option value="EN" selected>English</option>
      <option value="JP">Japanese (no English version)</option>
      <option value="">All</option>
    </select>
    <select id="cards-set"><option value="">All sets</option></select>
    <label class="std-toggle" title="Standard cards only"><span>Standard</span><input type="checkbox" id="cards-std" checked><i></i></label>
    <select id="cards-status" class="admin-only">
      <option value="">All cards</option>
      <option value="waiting">Waiting for approval</option>
    </select>
    <span id="cards-count"></span>
  </div>
  <div class="cards-scroll" data-scroll>
    <div id="cards-grid" class="cards-grid"></div>
    <div id="cards-end" style="height:1px"></div>
  </div>
  <div id="cards-big">
    <div class="big-box">
      <button id="cards-big-close" class="big-x" aria-label="Close">✕</button>
      <div class="big-row">
        <img alt="">
        <pre class="big-rules rules" hidden></pre>
        <pre class="big-en" hidden></pre>
      </div>
      <div class="big-admin">
        <textarea id="cards-big-note" rows="3" placeholder="Comment for the card (needed for rework)"></textarea>
        <div class="acts">
          <button id="cards-big-approve">Approve</button>
          <button id="cards-big-rework" class="alt">Rework</button>
        </div>
      </div>
    </div>
  </div>`;
const $id = (id) => document.getElementById(id);
const grid = $id('cards-grid');
const count = $id('cards-count');
const langSel = $id('cards-lang');
const setSel = $id('cards-set');
const statusSel = $id('cards-status');
const stdSel = $id('cards-std');
const big = $id('cards-big');
let isAdmin = false;
let timer = null;
// The review as plain questions: one per effect, and one for an Ability or an unknown effect.
function codeText(code) {
  if (!code) return 'No code yet.';
  const q = [];
  if (code.ability) {
    const ac = code.abilityCode;
    q.push('Ability "' + (code.abilityInfo?.name || '') + '": ' + (ac ? 'Code: ' + JSON.stringify(ac) + ' Does this work?' : 'no code yet. How should it be coded?'));
  }
  for (const a of code.attacks || []) {
    // A plain damage attack with no effect text needs no question.
    for (const e of a.effects) {
      const say = e.op === 'draw' ? 'Draw ' + e.n + ' cards.'
        : e.op === 'self_damage' ? 'It does ' + e.n + ' damage to itself.'
        : e.op === 'heal_self' ? 'Heal ' + e.n + ' damage from itself.'
        : e.op === 'damage' ? 'Does ' + e.n + ' damage to 1 opponent Pokémon.'
        : e.op === 'bonus_per' ? 'Adds ' + e.n + ' damage for each ' + e.per.replace(/_/g, ' ') + '.'
        : e.op === 'unknown' ? null
        : 'Coded as ' + e.op.replace(/_/g, ' ') + '.';
      if (say) q.push('"' + say + '" Is that right?');
      else q.push('How should this be coded? "' + e.text + '"');
    }
  }
  return q.join('\n');
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

async function loadSets() {
  const sets = await (await fetch('/api/cards/sets?lang=' + encodeURIComponent(langSel.value) + '&standard=' + (stdSel.checked ? '1' : '0'))).json();
  const keep = setSel.value;
  setSel.innerHTML = '<option value="">All sets</option>' + sets.map((s) =>
    '<option value="' + esc(s.code) + '">' + esc(s.code) + ' · ' + esc(s.name || '') + ' (' + esc(s.lang) + ')</option>').join('');
  if (sets.some((s) => s.code === keep)) setSel.value = keep;
}
// Cards come in pages. The first page replaces the grid; when the end of the grid scrolls into view,
// the next page is added. `run` drops a page that arrives after the search changed.
let next = null, busy = false, run = 0, params = '';
async function load() {
  const q = $id('cards-q').value.trim();
  params = 'q=' + encodeURIComponent(q) + '&set=' + encodeURIComponent(setSel.value)
    + '&lang=' + encodeURIComponent(langSel.value) + '&status=' + encodeURIComponent(isAdmin ? statusSel.value : '')
    + '&standard=' + (stdSel.checked ? '1' : '0');
  run++; next = 0; busy = false;
  grid.innerHTML = '';
  await more();
}
async function more() {
  if (busy || next === null) return;
  busy = true;
  const mine = run;
  let page = null;
  try {
    const res = await fetch('/api/cards?' + params + '&offset=' + next);
    page = res.ok ? await res.json() : null;
  } catch { /* offline: try again on the next scroll */ }
  if (mine !== run) return;
  busy = false;
  if (!page) return;
  next = page.next;
  grid.insertAdjacentHTML('beforeend', cardsHtml(page.cards));
  count.textContent = page.total + ' cards';
  // Still room on screen (a tall window): fetch the next page now.
  if (next !== null && endSeen()) more();
}
const end = $id('cards-end');
// Hidden (another view is open) counts as not seen, so no pages load in the background.
const endSeen = () => !root.hidden && end.getBoundingClientRect().top < innerHeight + 600;
// Only the cards scroll (the filters above stay put), so the end is watched inside that box.
new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) more(); }, { root: root.querySelector('.cards-scroll'), rootMargin: '600px' }).observe(end);
function cardsHtml(rows) {
  return rows.map((c) => '<div class="card" data-id="' + c.id + '">'
    + (c.pic ? '<img loading="lazy" src="' + esc(c.pic) + '" alt="" data-big="' + esc(c.pic) + '" data-rules="' + esc(isAdmin ? (c.rules || 'No rules text yet.') : '') + '" data-code="' + esc(isAdmin ? codeText(c.code) : '') + '" data-en="' + esc(c.en || '') + '">' : '<div style="min-height:200px"></div>')
    + '<b>' + esc(c.name) + '</b><small>' + esc(c.set_code) + ' #' + esc(c.number) + ' · ' + esc(c.set_name || '') + ' · ' + esc(c.lang) + '</small><br>'
    + (c.review_note ? '<p class="note">Feedback: ' + esc(c.review_note) + '</p>' : '')
    + '</div>').join('');
}
grid.addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const id = btn.closest('.card').dataset.id;
  let body;
  if (btn.dataset.act === 'approve') body = { action: 'approve' };
  else {
    const note = window.prompt('What must change? (feedback for the rework)');
    if (!note) return;
    body = { action: 'rework', note };
  }
  await fetch('/api/cards/' + id + '/review', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  load();
});
// Click a picture to see it big.
grid.addEventListener('click', (e) => {
  const img = e.target.closest('img[data-big]');
  if (!img) return;
  e.preventDefault();
  big.dataset.id = img.closest('.card').dataset.id;
  big.querySelector('img').src = img.dataset.big;
  const rules = big.querySelector('.big-rules');
  rules.textContent = img.dataset.code || 'No code yet.';
  rules.hidden = !img.dataset.rules;
  const en = big.querySelector('.big-en');
  en.textContent = img.dataset.en ? img.dataset.en + '\n\nEnglish translation (fan translation)' : '';
  en.hidden = !img.dataset.en;
  $id('cards-big-note').value = '';
  big.querySelector('.big-admin').style.display = isAdmin ? 'block' : 'none';
  big.style.display = 'flex';
});
// Close with the ✕ button, Esc, or a click anywhere (the card picture too, not the admin comment box).
$id('cards-big-close').addEventListener('click', () => { big.style.display = 'none'; });
big.addEventListener('click', (e) => { if (!e.target.closest('.big-admin')) big.style.display = 'none'; });
async function reviewCard(body) {
  await fetch('/api/cards/' + big.dataset.id + '/review', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  big.style.display = 'none';
  load();
}
$id('cards-big-approve').addEventListener('click', () => reviewCard({ action: 'approve' }));
$id('cards-big-rework').addEventListener('click', () => {
  const note = $id('cards-big-note').value.trim();
  if (!note) { alert('Write a comment first. It tells the owner what to change.'); return; }
  reviewCard({ action: 'rework', note });
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') big.style.display = 'none'; });

$id('cards-q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(load, 250); });
setSel.addEventListener('change', load);
statusSel.addEventListener('change', load);
stdSel.addEventListener('change', async () => { setSel.value = ''; await loadSets(); load(); });
langSel.addEventListener('change', async () => { setSel.value = ''; await loadSets(); load(); });

async function start() {
  try { isAdmin = (await (await fetch('/api/auth/me')).json()).user?.role === 'admin'; } catch { /* offline: players view */ }
  await loadSets();
  load();
}
let started = null;
// Logging in or out (from the top bar) can turn the admin view on or off.
window.addEventListener('tcg:auth', () => { if (started) started = start(); });
// The first show loads the cards; later shows keep the search and the scroll where they were.
export function show() { started ||= start(); }
