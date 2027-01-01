// Local server: serves the game and routes Brock's decisions to the chosen decision engine.
//
// Engines (switchable from the game's Settings window):
//   cpu   – rule-based player that runs in the browser; the server isn't involved.
//   pory  - PoryZero, the search player: it runs in the browser (public/search-ai.js); the server isn't involved.
//   local – an open decision model from Hugging Face, run by this server as a child process
//           (Kev via its own repo, Laya via uvx). Weights download on first start.
import { createServer } from 'node:http';
import { spawn, execFile } from 'node:child_process';
import { readFile, writeFile, readdir, stat, mkdir } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { homedir } from 'node:os';
import { promisify } from 'node:util';
import * as decks from './userdecks.js';
import * as rooms from './rooms.js';
import * as review from './cardreview.js';
import * as auth from './auth.js';
import { startRedownload, pictureStatus } from './pictures.js';
import { db } from './db.js';

const run = promisify(execFile);
if (existsSync('.env')) process.loadEnvFile('.env');

// The English text of a card as separate lines (name, ability, attacks, weakness...). The saved text is one run-on
// string, so it is split here; a card that does not fit the pattern (a Trainer, say) keeps its plain text.
function enLines(rules, codeJson, name) {
  if (!rules) return undefined;
  try {
    const code = codeJson ? JSON.parse(codeJson) : {};
    const h = /^(.*?) - (.*?) - (\d+) HP Pok.mon - (.*)$/s.exec(rules);
    const t = /\s*Weakness: (.*?) Resistance: (.*?) Retreat: (\S+)(?: Illustrated by (.*))?$/s.exec(rules);
    const tr = /^(.*?)\s*Trainer - (Supporter|Item|Stadium|Pok.mon Tool|Tool) (.*?)(?: Illustrated by (.*))?$/s.exec(rules);
    if (!h && tr) return [`${tr[1] || name} - Trainer - ${tr[2]}`, '', tr[3], ...(tr[4] ? ['', 'Illustrated by ' + tr[4]] : [])].join('\n');
    if (!h || !t) return rules;
    let body = h[4].slice(0, h[4].length - (rules.length - t.index) + (h.index || 0));
    body = rules.slice(rules.indexOf(h[4]), t.index);
    const parts = body.split(/(?:^|\s)([GRWLPFDMNC]+)\s+(?=[A-Z])/);
    let head = parts[0].trim();
    const out = [];
    let stage = head, evo = '';
    const ev = /^(.*?) - Evolves from (.*)$/s.exec(head);
    let evoAbility = '';
    if (ev) {
      stage = ev[1]; evo = ev[2]; head = '';
      // The Ability comes right after "Evolves from X": split it off so it gets its own lines.
      const ab = /^(.*?)\s+((?:Ability|Pok.-Power|Pok.-Body):.*)$/s.exec(evo);
      if (ab) { evo = ab[1]; evoAbility = ab[2]; }
    }
    if (!ev && parts.length > 1) head = '';
    if (!ev && parts.length === 1) { const a = /^(Basic|Stage \d)\b\s*(.*)$/s.exec(head); stage = a ? a[1] : head; head = a ? a[2] : ''; }
    let abilityText = '';
    if (parts.length > 1 && !ev) { const a = /^(Basic|Stage \d)\b\s*(.*)$/s.exec(parts[0].trim()); if (a) { stage = a[1]; abilityText = a[2]; } }
    else if (ev) abilityText = evoAbility;
    out.push(`${h[1]} - ${h[2]} - ${h[3]} HP - ${stage}${evo ? ' (evolves from ' + evo + ')' : ''}`);
    if (abilityText) {
      const ai = code.abilityInfo;
      const txt = ai?.text && abilityText.includes(ai.text) ? ai.text : '';
      out.push('', 'Ability: ' + (ai?.name || abilityText.replace(/^Ability:\s*/, '')) + (txt ? '\n' + txt : ''));
    } else if (head) out.push('', head);
    const names = (code.attacks || []).map((a) => String(a.name).replace(/\s+[\d×x+-]+$/, ''));
    for (let i = 1; i < parts.length; i += 2) {
      let seg = (parts[i + 1] || '').trim();
      const nm = names[(i - 1) / 2];
      let title = '', rest = seg;
      if (nm && seg.startsWith(nm)) { title = nm; rest = seg.slice(nm.length).trim(); }
      const dmg = /^(\d+[+×x-]?)\s*/.exec(rest);
      if (dmg) { title += ' ' + dmg[1]; rest = rest.slice(dmg[0].length); }
      out.push('', `[${parts[i]}] ${title.trim() || seg}` + (rest ? '\n' + rest : ''));
    }
    out.push('', 'Weakness: ' + t[1], 'Resistance: ' + t[2], 'Retreat: ' + t[3]);
    if (t[4]) out.push('', 'Illustrated by ' + t[4]);
    return out.join('\n');
  } catch { return rules; }
}
const { PORT = 8787, LOCAL_PORT = 8009 } = process.env;
const KEV_DIR = resolve(process.env.KEV_DIR || join(import.meta.dirname, '..', 'kev'));
const HF_HUB = join(process.env.HF_HOME || join(homedir(), '.cache', 'huggingface'), 'hub');
const CONFIG_FILE = join(import.meta.dirname, 'decision.json');
const LOCAL_URL = `http://127.0.0.1:${LOCAL_PORT}`;

// Local decision models this server knows how to download and run.
const MODELS = {
  'kev-0.8b': { name: 'Kev-0.8B', family: 'kev', run: 'jaredpalmer/kev-0.8b@v1.0', repos: ['jaredpalmer/kev-0.8b', 'Qwen/Qwen3.5-0.8B-Base'], accuracy: 0.70, speed: 'fast' },
  'kev-4b': { name: 'Kev-4B', family: 'kev', run: 'jaredpalmer/kev-4b@v1.0', repos: ['jaredpalmer/kev-4b', 'Qwen/Qwen3.5-4B-Base'], accuracy: 0.84, speed: 'medium' },
  'kev-9b': { name: 'Kev-9B', family: 'kev', run: 'jaredpalmer/kev-9b@v1.0', repos: ['jaredpalmer/kev-9b', 'Qwen/Qwen3.5-9B-Base'], accuracy: 0.85, speed: 'slow', recommended: true },
  laya: { name: 'Laya', family: 'laya', repos: ['convaiinnovations/laya', 'convaiinnovations/laya-multilingual', 'convaiinnovations/laya-typed-decisions'], accuracy: null, speed: 'instant' },
};

// ---------------------------------------------------------------- config (.env + decision.json)
let config = { engine: 'local', model: 'kev-9b' };
try { config = { ...config, ...JSON.parse(readFileSync(CONFIG_FILE, 'utf8')) }; } catch { /* first run */ }
if (config.engine === 'jev') config.engine = 'cpu'; // Jev was removed
const saveConfig = () => writeFile(CONFIG_FILE, JSON.stringify(config, null, 2) + '\n');

// ---------------------------------------------------------------- local model process
// `gen` increases on every start/stop, so an older start that is still awaiting something bails out instead of racing.
const local = { model: null, status: 'stopped', error: '', proc: null, total: 0, startedAt: 0, log: [], gen: 0 };

async function repoBytes(repo) {
  // Size of a repo's weight files in the Hugging Face cache, including partial downloads.
  const dir = join(HF_HUB, `models--${repo.replace('/', '--')}`, 'blobs');
  try {
    let sum = 0;
    for (const f of await readdir(dir)) sum += (await stat(join(dir, f))).size;
    return sum;
  } catch { return 0; }
}

async function expectedBytes(repo) {
  try {
    const r = await fetch(`https://huggingface.co/api/models/${repo}/tree/main?recursive=true`, { signal: AbortSignal.timeout(8000) });
    const files = await r.json();
    return files.filter((f) => /\.(safetensors|pt|bin|json|txt|jinja)$/.test(f.path)).reduce((s, f) => s + (f.lfs?.size || f.size || 0), 0);
  } catch { return 0; }
}

async function modelInfo(id) {
  const m = MODELS[id];
  const have = (await Promise.all(m.repos.map(repoBytes))).reduce((a, b) => a + b, 0);
  return { id, ...m, downloadedBytes: have, installed: have > 0 && !(await hasIncomplete(m)) && (m.size ? have >= m.size * 0.98 : have > 1e8) };
}

async function hasIncomplete(m) {
  for (const repo of m.repos) {
    const dir = join(HF_HUB, `models--${repo.replace('/', '--')}`, 'blobs');
    try { if ((await readdir(dir)).some((f) => f.endsWith('.incomplete'))) return true; } catch { /* not downloaded */ }
  }
  return false;
}

async function localReady() {
  try { return (await fetch(`${LOCAL_URL}/v1/models`, { signal: AbortSignal.timeout(1500) })).ok; } catch { return false; }
}

function pushLog(line) {
  local.log.push(line);
  if (local.log.length > 40) local.log.shift();
}

async function ensureKevRuntime() {
  if (existsSync(join(KEV_DIR, 'pyproject.toml'))) return;
  local.status = 'installing';
  await run('git', ['clone', '--depth', '1', 'https://github.com/jaredpalmer/kev.git', KEV_DIR]);
  await run('uv', ['sync', '--extra', 'serve'], { cwd: KEV_DIR, maxBuffer: 1 << 26 });
}

// The model server runs in its own process group (uv/uvx start a Python child), so stop the whole group.
function killGroup(proc, sig = 'SIGTERM') {
  try { process.kill(-proc.pid, sig); } catch { try { proc.kill(sig); } catch { /* already gone */ } }
}

function stopLocal() {
  local.gen++;
  if (local.proc) {
    const proc = local.proc;
    killGroup(proc);
    setTimeout(() => { if (proc.exitCode === null) killGroup(proc, 'SIGKILL'); }, 5000);
    local.proc = null;
  }
  local.status = 'stopped';
  local.model = null;
}

async function waitPortFree(ms = 15000) {
  for (const end = Date.now() + ms; Date.now() < end;) {
    if (!(await localReady())) return true;
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

async function startLocal(id) {
  const m = MODELS[id];
  if (!m) throw new Error('unknown model');
  if (local.model === id && ['downloading', 'starting', 'ready', 'installing'].includes(local.status)) return;
  stopLocal();
  const gen = local.gen;
  const stale = () => gen !== local.gen;
  Object.assign(local, { model: id, status: 'starting', error: '', log: [], startedAt: Date.now(), total: 0 });
  if (!(await waitPortFree())) {
    if (stale()) return;
    local.status = 'error';
    local.error = `port ${LOCAL_PORT} is already in use by another program`;
    return;
  }
  let total = 0;
  for (const r of m.repos) total += await expectedBytes(r);
  if (stale()) return;
  local.total = total;
  if (total) m.size = total;
  try {
    let cmd, args, env = { ...process.env };
    if (m.family === 'kev') {
      await ensureKevRuntime();
      if (stale()) return;
      cmd = 'uv';
      args = ['run', '--directory', KEV_DIR, '--extra', 'serve', 'python', '-m', 'kev.serve', '--run', m.run, '--port', String(LOCAL_PORT)];
    } else {
      cmd = 'uvx';
      args = ['--python', '3.12', '--from', 'laya[serve]', 'laya-serve'];
      Object.assign(env, { LAYA_HOST: '127.0.0.1', LAYA_PORT: String(LOCAL_PORT), LAYA_DEVICE: 'mps', LAYA_PRELOAD: '1' });
    }
    local.status = 'downloading';
    const proc = spawn(cmd, args, { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true, windowsHide: true });
    local.proc = proc;
    // A missing `uv`/`uvx` must not crash the whole server: report it as an engine error instead.
    proc.on('error', (err) => {
      if (local.proc !== proc) return;
      local.proc = null;
      local.status = 'error';
      local.error = err.code === 'ENOENT' ? `${cmd} is not installed (needed for local models)` : String(err.message);
    });
    const onData = (d) => String(d).split(/[\r\n]+/).filter(Boolean).forEach(pushLog);
    proc.stdout.on('data', onData);
    proc.stderr.on('data', onData);
    proc.on('exit', (code) => {
      if (local.proc !== proc) return;
      local.proc = null;
      if (local.status !== 'stopped') {
        local.status = 'error';
        local.error = `model server exited (code ${code}): ${local.log.slice(-3).join(' | ')}`;
      }
    });
    // Wait for the server to answer, up to an hour for big first downloads.
    for (let i = 0; i < 3600 && local.proc === proc; i++) {
      if (await localReady()) { if (!stale()) local.status = 'ready'; return; }
      const have = (await Promise.all(m.repos.map(repoBytes))).reduce((a, b) => a + b, 0);
      if (local.total && have >= local.total * 0.99) local.status = 'starting';
      await new Promise((r) => setTimeout(r, 1000));
    }
  } catch (err) {
    if (stale()) return;
    local.status = 'error';
    local.error = err.message;
  }
}

async function engineState() {
  const have = local.model ? (await Promise.all(MODELS[local.model].repos.map(repoBytes))).reduce((a, b) => a + b, 0) : 0;
  return {
    engine: config.engine, model: config.model,
    models: await Promise.all(Object.keys(MODELS).map(modelInfo)),
    local: { model: local.model, status: local.status, error: local.error, downloadedBytes: have, totalBytes: local.total, log: local.log.slice(-1)[0] || '' },
  };
}

// ---------------------------------------------------------------- HTTP
const PUBLIC = join(import.meta.dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.woff2': 'font/woff2',
};
const CACHED = new Set(['.png', '.jpg', '.webp', '.woff2']); // card images and fonts never change once downloaded

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8` });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

async function readBody(req, limit = 256 * 1024) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('Request too large');
    chunks.push(chunk);
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
}

async function proxyDecision(req, res) {
  let input;
  try { input = await readBody(req); } catch (err) { return send(res, 400, { error: err.message }); }
  let url, model, headers = { 'Content-Type': 'application/json' };
  if (config.engine === 'local') {
    if (local.status !== 'ready') return send(res, 503, { error: `local model is ${local.status}` });
    url = LOCAL_URL;
    model = MODELS[local.model].family === 'kev' ? 'kev-latest' : undefined;
  } else {
    return send(res, 409, { error: 'the CPU engine and PoryZero run in the browser' });
  }
  try {
    const upstream = await fetch(`${url}/v1/systemone`, {
      method: 'POST', headers,
      body: JSON.stringify({ model, state: input.state, questions: input.questions }),
      signal: AbortSignal.timeout(60000),
    });
    send(res, upstream.status, await upstream.text());
  } catch (err) {
    send(res, 502, { error: err.name === 'TimeoutError' ? 'timed out' : 'decision server not reachable' });
  }
}

async function setEngine(req, res) {
  let input;
  try { input = await readBody(req); } catch (err) { return send(res, 400, { error: err.message }); }
  if (input.engine && !['cpu', 'pory', 'local'].includes(input.engine)) return send(res, 400, { error: 'unknown engine' });
  if (input.model && !MODELS[input.model]) return send(res, 400, { error: 'unknown model' });
  if (input.engine) config.engine = input.engine;
  if (input.model) config.model = input.model;
  await saveConfig();
  if (config.engine === 'local') startLocal(config.model); // runs in the background; poll GET /api/engine
  else if (input.stopLocal) stopLocal();
  send(res, 200, await engineState());
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/decide' && req.method === 'POST') return proxyDecision(req, res);
  if (url.pathname === '/api/engine' && req.method === 'GET') return send(res, 200, await engineState());
  // Visitors from the internet come through Cloudflare (it adds cf-connecting-ip): they may not change the
  // engine, or start a model on this computer. Only this PC (localhost) can.
  const remote = Boolean(req.headers['cf-connecting-ip']);
  if (url.pathname === '/api/feedback' && req.method === 'POST') {
    if (remote && !auth.currentUser(req)) return send(res, 403, { error: 'Log in to save feedback.' });
    try {
      const data = await readBody(req, 5 * 1024 * 1024);
      const dir = join(import.meta.dirname, 'feedback');
      await mkdir(dir, { recursive: true });
      const d = new Date(); const pad = (n) => String(n).padStart(2, '0');
      const slug = (s) => String(s || 'deck').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'deck';
      const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
      const name = `${stamp}-${slug(data.decks?.[0]?.name)}-vs-${slug(data.decks?.[1]?.name)}.json`;
      await writeFile(join(dir, name), JSON.stringify(data, null, 2));
      return send(res, 200, { ok: true, file: name });
    } catch (err) { return send(res, 400, { error: err.message }); }
  }
  if (remote && url.pathname.startsWith('/api/engine') && req.method === 'POST') return send(res, 403, { error: 'The engine can only be changed on the host computer.' });
  if (url.pathname === '/api/engine' && req.method === 'POST') return setEngine(req, res);
  if (url.pathname === '/api/engine/stop' && req.method === 'POST') { stopLocal(); return send(res, 200, await engineState()); }

  // Accounts (auth.js): sign up with an invite code, log in, log out, who am I.
  const ip = req.headers['cf-connecting-ip'] || req.socket.remoteAddress || '';
  const user = auth.currentUser(req);
  const isAdmin = user?.role === 'admin';
  const reply = (r) => { if (r.cookie) res.setHeader('Set-Cookie', r.cookie); return send(res, r.status, r.body); };
  if (url.pathname === '/api/auth/me' && req.method === 'GET') return reply(auth.me(req, { local: !remote }));
  if (url.pathname === '/api/auth/logout' && req.method === 'POST') return reply(auth.logout(req));
  if ((url.pathname === '/api/auth/login' || url.pathname === '/api/auth/register') && req.method === 'POST') {
    let input; try { input = await readBody(req, 8 * 1024); } catch (err) { return send(res, 400, { error: err.message }); }
    return reply(url.pathname.endsWith('login') ? await auth.login(req, input, { ip }) : await auth.register(req, input, { ip, local: !remote }));
  }
  // Card pool (cards.db table): the English prints, by name and set. Pictures: the local copy if saved, else Limitless.
  // lang: EN, JP, or empty for both.
  // EN: English prints. JP: Japanese prints that have no English version (no English print to link to).
  // All: English prints, plus Japanese prints with no English version.
  const langWhere = (lang) => (lang === 'EN' ? "c.lang = 'EN'" : lang === 'JP' ? "c.lang = 'JP' AND c.rules_id IS NULL" : "(c.lang = 'EN' OR c.rules_id IS NULL)");
  // standard=1: only Standard-legal cards, and only the sets that have at least one of them.
  const standardOnly = (url) => (url.searchParams.get('standard') === '1' ? ` AND ${decks.STANDARD_SQL}` : '');
  if (url.pathname === '/api/cards/sets' && req.method === 'GET') {
    const lang = (url.searchParams.get('lang') || '').toUpperCase();
    return send(res, 200, db.prepare(`SELECT DISTINCT c.set_code AS code, c.lang, c.set_name AS name, c.set_date AS date FROM cards c
      WHERE ${langWhere(lang)}${standardOnly(url)} ORDER BY c.set_date IS NULL, c.set_date DESC, c.set_code, c.lang`).all());
  }
  // status=waiting: cards not approved yet (admins only).
  if (url.pathname === '/api/cards' && req.method === 'GET') {
    const q = `%${(url.searchParams.get('q') || '').trim()}%`;
    const set = url.searchParams.get('set') || '';
    const lang = (url.searchParams.get('lang') || '').toUpperCase();
    const status = url.searchParams.get('status') || '';
    if (status === 'waiting' && !isAdmin) return send(res, 403, { error: 'Admins only.' });
    const waiting = status === 'waiting' ? "('new','review','needs code','recheck')" : "('new','review','approved','needs code','recheck')";
    // rules: the card text for review (admins only). A reprint shows the rules of the print that owns them.
    // A print that shares rules (a JP print, or a reprint) follows the review of the print that owns them.
    // Paged: `offset` is where this page starts; the page holds at most PAGE cards. `total` counts every match.
    const PAGE = 120;
    const offset = Math.max(0, Math.min(1e6, parseInt(url.searchParams.get('offset'), 10) || 0));
    const from = `FROM cards c LEFT JOIN cards o ON o.id = c.rules_id
      WHERE c.name LIKE ? AND (? = '' OR c.set_code = ?) AND ${langWhere(lang)}${standardOnly(url)} AND COALESCE(o.status, c.status) IN ${waiting}`;
    const rows = db.prepare(`SELECT c.id, c.set_code, c.number, c.lang, c.name, c.set_name, c.img, c.local_img,
        COALESCE(o.status, c.status) AS status, c.review_note,
        COALESCE(c.rules, o.rules) AS rules, COALESCE(c.code, o.code) AS code
      ${from}
      ORDER BY c.set_date IS NULL, c.set_date DESC, c.set_code, c.lang, CAST(c.number AS INTEGER), c.id LIMIT ${PAGE} OFFSET ?`).all(q, set, set, offset);
    const total = db.prepare(`SELECT COUNT(*) AS n ${from}`).get(q, set, set).n;
    const cards = rows.map((r) => ({ ...r, pic: r.local_img || r.img, rules: isAdmin ? r.rules : undefined, en: r.lang === 'JP' ? enLines(r.rules, r.code, r.name) : undefined, code: isAdmin && r.code ? JSON.parse(r.code) : undefined }));
    return send(res, 200, { cards, total, offset, next: offset + rows.length < total ? offset + rows.length : null });
  }
  // Admin review: approve, or send back for rework with a note.
  const reviewHit = /^\/api\/cards\/(\d+)\/review$/.exec(url.pathname);
  if (reviewHit && req.method === 'POST') {
    return send(res, 410, { error: 'Card review is off.' });
    if (!isAdmin) return send(res, 403, { error: 'Admins only.' });
    let input; try { input = await readBody(req, 4 * 1024); } catch (err) { return send(res, 400, { error: err.message }); }
    if (input.action === 'approve') db.prepare("UPDATE cards SET status = 'approved', review_note = NULL WHERE id = ?").run(Number(reviewHit[1]));
    else if (input.action === 'rework') db.prepare("UPDATE cards SET status = 'recheck', review_note = ? WHERE id = ?").run(String(input.note || '').slice(0, 500), Number(reviewHit[1]));
    else return send(res, 400, { error: 'Unknown action.' });
    return send(res, 200, { ok: true });
  }
  if (url.pathname === '/api/admin/invites' && isAdmin) {
    if (req.method === 'GET') return reply(auth.listInvites());
    if (req.method === 'POST') { let input; try { input = await readBody(req, 4 * 1024); } catch { input = {}; } return reply(auth.createInvite(user, input.note)); }
  }
  if (url.pathname === '/api/admin/users' && isAdmin && req.method === 'GET') return reply(auth.listUsers());
  if (url.pathname === '/api/admin/pictures' && isAdmin) {
    if (req.method === 'GET') return send(res, 200, pictureStatus());
    if (req.method === 'POST') return send(res, 200, startRedownload());
  }
  if (url.pathname.startsWith('/api/admin/')) return send(res, 403, { error: 'Admins only.' });

  // Rooms (rooms.js): create, join, send a message, leave, and each player's event stream.
  // Hosting and joining need a login (the token per seat then guards each message).
  if (url.pathname === '/api/rooms/mine' && req.method === 'GET') { const r = rooms.mine(user?.id); return send(res, r.status, r.body); }
  if (url.pathname.startsWith('/api/rooms')) {
    const m = url.pathname.match(/^\/api\/rooms(?:\/([A-Za-z0-9]{6})(?:\/(join|send|leave|events))?)?$/);
    if (!m) return send(res, 404, { error: 'not found' });
    const [, code, act] = m;
    if (act === 'events' && req.method === 'GET') return rooms.events(code, url.searchParams.get('token'), req, res);
    if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' });
    if ((!code || act === 'join') && !user) return send(res, 401, { error: 'Log in to play with a friend.' });
    let input; try { input = await readBody(req, 2 * 1024 * 1024); } catch (err) { return send(res, 400, { error: err.message }); }
    if (!code || act === 'join') { input.name = user.name; input.user = user.id; }
    const r = !code ? rooms.create(input) : act === 'join' ? rooms.join(code, input) : act === 'send' ? rooms.send(code, input)
      : act === 'leave' ? rooms.leave(code, input) : { status: 404, body: { error: 'not found' } };
    return send(res, r.status, r.body);
  }

  // Imported decks (userdecks.js): each user's own list. Saving and checking need a login.
  const xm = url.pathname.match(/^\/api\/decks\/export\/([a-z0-9-]+)$/);
  if (xm && req.method === 'GET') { const x = await decks.exportDeck(xm[1]); return x ? send(res, 200, x) : send(res, 404, { error: 'no such deck' }); }
  if (url.pathname === '/api/decks/pool' && req.method === 'GET') return send(res, 200, await decks.poolCards());
  if (url.pathname === '/api/decks' && req.method === 'GET') return send(res, 200, await decks.listDecks(user));
  if (url.pathname.startsWith('/api/decks') && req.method !== 'GET' && url.pathname !== '/api/decks/check' && !user) return send(res, 401, { error: 'Log in to import a deck.' });
  if (url.pathname === '/api/decks/check' && req.method === 'POST') {
    let input; try { input = await readBody(req, 64 * 1024); } catch (err) { return send(res, 400, { error: err.message }); }
    const r = await decks.parseList(input.text || '');
    return send(res, 200, { ...r, problems: [...r.problems, ...decks.checkDeck(r.found)], found: r.found.map((f) => ({ count: f.count, id: f.card.id, name: f.card.name, kind: f.card.kind, img: f.card.img })) });
  }
  if (url.pathname === '/api/decks' && req.method === 'POST') {
    let input; try { input = await readBody(req, 64 * 1024); } catch (err) { return send(res, 400, { error: err.message }); }
    const r = await decks.saveDeck(input, user);
    return send(res, r.error ? 400 : 200, r);
  }
  const cm = url.pathname.match(/^\/api\/decks\/clone\/([a-z0-9-]+)$/);
  if (cm && req.method === 'POST') {
    let input; try { input = await readBody(req, 4 * 1024); } catch (err) { return send(res, 400, { error: err.message }); }
    const r = await decks.cloneBuiltin(cm[1], input, user);
    return send(res, r.error ? 400 : 200, r);
  }
  const um = url.pathname.match(/^\/api\/decks\/(u-[0-9a-f]{10})$/);
  if (um && req.method === 'PUT') {
    let input; try { input = await readBody(req, 64 * 1024); } catch (err) { return send(res, 400, { error: err.message }); }
    const r = await decks.updateDeck(um[1], input, user);
    return send(res, r.error ? 400 : 200, r);
  }
  const fm = url.pathname.match(/^\/api\/decks\/(u-[0-9a-f]{10})\/fav$/);
  if (fm && req.method === 'PUT') {
    let input; try { input = await readBody(req, 1024); } catch (err) { return send(res, 400, { error: err.message }); }
    return send(res, (await decks.setFavourite(fm[1], !!input.fav, user)) ? 200 : 404, {});
  }
  const dm = url.pathname.match(/^\/api\/decks\/(u-[0-9a-f]{10})(\/info)?$/);
  if (dm && req.method === 'GET') {
    const d = dm[2] ? await decks.deckInfo(dm[1]) : await decks.getDeck(dm[1]);
    return d ? send(res, 200, d) : send(res, 404, { error: 'no such deck' });
  }
  if (dm && !dm[2] && req.method === 'DELETE') return send(res, (await decks.deleteDeck(dm[1], user)) ? 200 : 404, {});

  // New cards made by AI (cardreview.js): anyone may see the list; only an admin approves.
  if (url.pathname === '/api/me' && req.method === 'GET') return send(res, 200, { owner: isAdmin });
  if (url.pathname === '/api/cards/review' && req.method === 'GET') return send(res, 200, await review.list());
  const rm = url.pathname.match(/^\/api\/cards\/review\/([0-9a-f]{8})\/(approve|reject|retry)$/);
  if (rm && req.method === 'POST') {
    if (!isAdmin) return send(res, 403, { error: 'Only an admin can approve cards.' });
    const r = rm[2] === 'retry' ? await review.retry(rm[1]) : await review.decide(rm[1], rm[2] === 'approve');
    if (r.changed) decks.resetPool();
    return send(res, r.status, r.body);
  }

  // One page, three views: /, /decks and /cards all serve index.html (topbar.js shows the view the path names).
  // The old page addresses, and a trailing slash, go to the clean address.
  const OLD = { '/decks.html': '/decks', '/pool.html': '/cards', '/decks/': '/decks', '/cards/': '/cards', '/index.html': '/' };
  if (OLD[url.pathname]) { res.writeHead(301, { Location: OLD[url.pathname] + url.search }); return res.end(); }
  const page = url.pathname === '/' || url.pathname === '/decks' || url.pathname === '/cards';
  const path = normalize(join(PUBLIC, page ? 'index.html' : url.pathname));
  if (!path.startsWith(PUBLIC)) return send(res, 403, 'Forbidden', 'text/plain');
  try {
    const ext = extname(path);
    const body = await readFile(path); // bytes as they are on disk: fonts and images are binary
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', ...(CACHED.has(ext) && { 'Cache-Control': 'public, max-age=604800' }) });
    res.end(body);
  } catch {
    send(res, 404, 'Not found', 'text/plain');
  }
});

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopLocal(); process.exit(0); });
process.on('exit', () => { if (local.proc) killGroup(local.proc); });

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Pokémon TCG Academy → http://localhost:${PORT}`);
  console.log(`Decision engine: ${config.engine}${config.engine === 'local' ? ` (${config.model})` : ''}`);
  if (config.engine === 'local') startLocal(config.model);
});
