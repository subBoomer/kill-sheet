'use strict';

/* ------------------------------------------------------------------
   Kill sheet · phase 1 · local mode
   No network, no AI, no framework. The rules are pure functions so
   the self-test (#selftest) can run them without the DOM.
------------------------------------------------------------------- */

const SCREENS = ['start', 'verbs', 'cost', 'own', 'derived', 'variants', 'tests', 'result'];
const SCREEN_SHORT = ['The sheet', 'Where you are', 'What you spend', 'What you bring', 'What it works out', 'What decides it', 'The five tests', 'Result'];
const SCREEN_NAMES = {
  start: 'Start', verbs: 'Four verbs', cost: 'Cost and value', own: 'What you own',
  derived: 'Derived', variants: 'Variants', tests: 'Five tests', result: 'Result'
};

const STORE = 'kill-sheet:';
const LAST = 'kill-sheet:last';
const USER = 'kill-sheet:user:';
const MIN_EVIDENCE = 20;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/* ---------- the rule table (static fallback for the live agent) ---------- */
const RULE_TABLE = [
  { costly: 'coordinate', paid: 'host', pattern: 'expose the expertise', model: 'Experience',
    idea: 'Sell the day as a fixed package; someone else absorbs the coordination' },
  { costly: 'coordinate', paid: 'design', pattern: 'data as a service', model: 'Maker',
    idea: 'Sell the programme library so others can run it' },
  { costly: 'design', paid: 'host', pattern: 'open the shelf', model: 'Exchange',
    idea: "Template the design; host other people's versions" },
  { costly: 'find', paid: 'host', pattern: 'connect your customers', model: 'Exchange',
    idea: 'Partners bring demand; you deliver' },
  { costly: 'host', paid: 'host', pattern: 'rent idle capacity', model: 'Exchange',
    idea: "Put other hosts' capacity behind your brand" },
  { costly: 'price', paid: 'coordinate', pattern: 'open the shelf', model: 'Exchange',
    idea: 'Fix the price; suppliers compete to fill it' }
];

const SIDE_WORDS = {
  payer: 'the side that pays',
  worker: 'the side that does the work',
  both: 'both sides',
  neither: 'nobody yet'
};

const SOURCE_LABELS = { customer: 'CUSTOMER', records: 'RECORDS', assumption: 'ASSUMPTION', none: 'NONE' };
const STATUS_WORDS = { PASS: 'Pass', WEAK: 'Weak', FAIL: 'Fail', 'NO EVIDENCE': 'No evidence' };

/* ---------- the five tests ---------- */
const TEST_DEFS = [
  {
    key: 'definition', name: 'Definition',
    question: 'Remove the founder. Does the value survive because two outside groups keep meeting?',
    hint: 'Two groups, still meeting, without you.',
    options: [['Yes', 'Yes'], ['No', 'No']], failing: 'No'
  },
  {
    key: 'core', name: 'Core interaction',
    question: 'Can the core interaction be written as producer, value unit, consumer, in one line?',
    hint: 'producer → value unit → consumer. No commas.',
    options: [['Complete', 'Complete'], ['Incomplete', 'Incomplete']], failing: 'Incomplete'
  },
  {
    key: 'first_side', name: 'First side',
    question: 'Which side exists today, with evidence?',
    hint: '"We would recruit them" is acquisition, not an asset. A side that already paid for something is a first side.',
    options: [['one', 'One side'], ['both', 'Both sides'], ['neither', 'Neither']], failing: 'neither'
  },
  {
    key: 'leakage', name: 'Leakage',
    question: 'After the first exchange, why do they not go direct?',
    hint: 'What survives the introduction: nothing, a process, or a contract?',
    options: [['nothing', 'Nothing survives'], ['process', 'A process survives'], ['contract', 'A contract survives']],
    failing: 'nothing'
  },
  {
    key: 'constraint', name: 'Your constraint',
    question: 'Does it remove the verb that costs hours every time?',
    hint: 'The verb you circled. Does the platform remove it, or add a layer to it?',
    options: [['no', 'No'], ['partly', 'Partly'], ['yes', 'Yes']], failing: 'no'
  }
];

const PATHS = {
  INCOMPLETE: {
    meaning: 'You have answers without reasons.',
    question: 'Which test can you prove in one sentence? Ask the person who would know.'
  },
  NOT_PLATFORM: {
    meaning: 'Removing you removes the value. A better tool, not a platform.',
    question: 'If you disappeared, who would your customers call? Ask three of them.'
  },
  NO_FIRST_SIDE: {
    meaning: 'You would have to acquire both sides from zero.',
    question: 'Who already pays for something like this? Ask what they bought.'
  },
  LEAKS: {
    meaning: 'The introduction ends the relationship.',
    question: 'What survives the introduction? Ask one customer who went direct.'
  },
  UNDEFINED: {
    meaning: 'You cannot write the core interaction in one line.',
    question: 'Say it to one person outside the business. Ask them to repeat it.'
  },
  WRONG_PROBLEM: {
    meaning: 'This is a platform, just not for you.',
    question: 'Ask whose hours you save which part of their week they would pay to lose.'
  },
  SURVIVES: {
    meaning: 'All five tests passed on your evidence.',
    question: 'Ask one buyer what would change your mind. Write it down before you build.'
  }
};

/* ==================================================================
   Pure rules
================================================================== */

const CANON = [
  ['coordinate', ['coordinat', 'organis', 'organiz', 'schedul', 'admin', 'chase', 'chas', 'dispatch', 'logist', 'arrang', 'manag', 'plan', 'project', 'support']],
  ['host', ['host', 'deliver', 'run', 'teach', 'facilitat', 'perform', 'serve', 'produce', 'execute', 'coach']],
  ['design', ['design', 'create', 'build', 'make', 'develop', 'craft', 'write', 'shape']],
  ['find', ['find', 'sell', 'market', 'acquire', 'source', 'prospect', 'recruit', 'reach', 'search']],
  ['price', ['price', 'quote', 'invoice', 'negotiat', 'bill', 'charge', 'cost']]
];

function canonVerb(v) {
  const s = String(v || '').trim().toLowerCase();
  if (!s) return '';
  const exact = CANON.find(([k, words]) => k === s || words.includes(s));
  if (exact) return exact[0];
  for (const [k, words] of CANON) if (words.some(w => s.includes(w))) return k;
  return s;
}

function baseRow(costly, paid) {
  return RULE_TABLE.find(r => r.costly === costly && r.paid === paid) || {
    pattern: 'no named pattern',
    model: 'unclear',
    idea: `The platform lets someone else do ${costly || 'the costly verb'} while you sell ${paid || 'the paid verb'}`
  };
}

/* The first side decides who you build for, and the pattern has to agree
   with it or the card pairs two different businesses in one line:
   selling to the payer is an Experience, licensing to the workers is a
   Maker, and only a two-sided reading stays an Exchange. */
const SIDE_SHAPE = {
  payer: { pattern: 'expose the expertise', model: 'Experience' },
  worker: { pattern: 'data as a service', model: 'Maker' }
};

function soldTo(idea, name) {
  if (!name) return idea;
  const cut = idea.indexOf('; ');
  return cut === -1 ? `${idea}, sold to ${name}` : `${idea.slice(0, cut)}, sold to ${name}; ${idea.slice(cut + 2)}`;
}

function derive(s) {
  const costly = canonVerb(s.costly) || 'the costly verb';
  const paid = canonVerb(s.payer) || 'the paid verb';
  const row = baseRow(costly, paid);
  const kind = (s.firstSide && s.firstSide.kind) || '';
  const name = ((s.firstSide && s.firstSide.name) || '').trim();
  const shape = SIDE_SHAPE[kind];
  const pattern = shape ? shape.pattern : row.pattern;
  const model = shape ? shape.model : row.model;
  const asset = String(s.asset || '').trim() || 'what you already own';

  let idea;
  if (kind === 'payer') {
    idea = soldTo(row.pattern === 'no named pattern'
      ? `Sell ${asset} to ${name || 'the side that pays'} as a fixed package`
      : row.idea, name || 'the side that pays');
  } else if (kind === 'worker') {
    idea = `Licence ${asset} to ${name || 'the side that does the work'}; they run it, you keep the standard`;
  } else if (kind === 'both') {
    idea = `${row.idea}, matched across both sides`;
  } else if (kind === 'neither') {
    idea = `${row.idea}, once you buy both sides`;
  } else {
    idea = row.idea;
  }

  return {
    costly, paid,
    pattern,
    model,
    baseModel: row.model,
    idea,
    productised: model === 'Experience'
  };
}

function statusFor(key, answer, evidence, source) {
  const ev = String(evidence || '').trim();
  if (ev.length < MIN_EVIDENCE || !source || source === 'none') return 'NO EVIDENCE';
  const def = TEST_DEFS.find(d => d.key === key);
  const failed = def && answer === def.failing;
  if (failed) return 'FAIL';
  if (source === 'assumption') return 'WEAK';
  return 'PASS';
}

function pathFor(tests) {
  const st = k => (tests[k] && tests[k].status) || 'NO EVIDENCE';
  if (TEST_DEFS.some(d => st(d.key) === 'NO EVIDENCE')) return 'INCOMPLETE';
  if (st('definition') === 'FAIL') return 'NOT_PLATFORM';
  if (st('first_side') === 'FAIL') return 'NO_FIRST_SIDE';
  if (st('leakage') === 'FAIL') return 'LEAKS';
  if (st('core') === 'FAIL') return 'UNDEFINED';
  if (st('constraint') === 'FAIL') return 'WRONG_PROBLEM';
  return 'SURVIVES';
}

function verdictFor(tests, candidate) {
  const statuses = TEST_DEFS.map(d => (tests[d.key] && tests[d.key].status) || 'NO EVIDENCE');
  if (statuses.includes('NO EVIDENCE')) return 'INCOMPLETE';
  if (tests.definition && tests.definition.status === 'FAIL' && candidate && candidate.productised) return 'NOT A PLATFORM YET';
  if (statuses.includes('FAIL')) return 'KILLED';
  if (statuses.includes('WEAK')) return 'HYPOTHESIS WITH ASSUMPTIONS';
  return 'HYPOTHESIS WITH NO ASSUMPTIONS';
}

function scoreTests(raw, candidate) {
  const tests = {};
  for (const d of TEST_DEFS) {
    const t = raw[d.key] || {};
    tests[d.key] = {
      answer: t.answer || '',
      evidence: t.evidence || '',
      source: t.source || 'none',
      status: statusFor(d.key, t.answer || '', t.evidence || '', t.source || 'none')
    };
  }
  const path = pathFor(tests);
  const verdict = verdictFor(tests, candidate);
  return {
    tests, path, verdict,
    weak: TEST_DEFS.filter(d => tests[d.key].status === 'WEAK').map(d => d.name.toLowerCase()),
    pass: TEST_DEFS.filter(d => tests[d.key].status === 'PASS').length
  };
}

function nextVerb(v, verbs) {
  const list = [...new Set(verbs.map(x => String(x).trim()).filter(Boolean))];
  if (!list.length) return v;
  const i = list.indexOf(v);
  return i === -1 ? list[0] : list[(i + 1) % list.length];
}

function flipLabel(key, value) {
  if (key === 'firstSide') return SIDE_WORDS[value] || value;
  return value;
}

function makeFlip(key, label, from, to, base, alt) {
  return {
    key, label,
    from, to,
    fromLabel: flipLabel(key, from),
    toLabel: flipLabel(key, to),
    modelChanged: alt.model !== base.model,
    patternChanged: alt.pattern !== base.pattern,
    ideaChanged: alt.idea !== base.idea,
    alt
  };
}

/* Re-run the derivation with one input flipped at a time.
   The load-bearing input is the one that changes the MODEL (the kind
   of platform), not just the wording. Priority: first side, paid, costly. */
function vary(s) {
  const base = derive(s);
  const verbs = s.verbs || [];
  const side = (s.firstSide && s.firstSide.kind) || '';
  const altSide = side === 'worker' ? 'payer' : 'worker';

  const flips = [
    makeFlip('costly', 'Costly verb', s.costly, nextVerb(s.costly, verbs), base, derive({ ...s, costly: nextVerb(s.costly, verbs) })),
    makeFlip('payer', 'Paid-for verb', s.payer, nextVerb(s.payer, verbs), base, derive({ ...s, payer: nextVerb(s.payer, verbs) })),
    makeFlip('firstSide', 'First side', side, altSide, base, derive({ ...s, firstSide: { kind: altSide, name: (s.firstSide && s.firstSide.name) || '' } }))
  ];

  const priority = ['firstSide', 'payer', 'costly'];
  const changed = flips.filter(f => f.modelChanged);
  const byPattern = flips.filter(f => f.patternChanged);
  const pick = (list) => list.sort((a, b) => priority.indexOf(a.key) - priority.indexOf(b.key))[0];
  const lb = pick(changed) || pick(byPattern) || null;

  return { base, flips, loadBearing: lb ? lb.key : null };
}

function article(word) {
  return /^[AEIOU]/i.test(String(word || '')) ? 'an' : 'a';
}

function variantSentence(v) {
  if (!v.loadBearing) {
    return 'Nothing you can flip changes the kind of platform. Either it is robust, or it is too generic to be wrong. Both are worth knowing.';
  }
  const f = v.flips.find(x => x.key === v.loadBearing);
  if (f.key === 'firstSide') {
    return `Your first side decides the kind of platform: with ${f.fromLabel} you are ${article(v.base.model)} ${v.base.model} platform; flip to ${f.toLabel} and you become ${article(f.alt.model)} ${f.alt.model} platform. That is the one to check.`;
  }
  return `Your ${f.label.toLowerCase()} decides what you open: ${f.fromLabel} gives “${v.base.pattern}”, ${f.toLabel} gives “${f.alt.pattern}”. That is the one to check.`;
}

/* ==================================================================
   Small utilities
================================================================== */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function randomBytes(n) {
  const a = new Uint8Array(n);
  if (globalThis.crypto && crypto.getRandomValues) crypto.getRandomValues(a);
  else for (let i = 0; i < n; i++) a[i] = Math.floor(Math.random() * 256);
  return a;
}

function makeCode() {
  return [...randomBytes(6)].map(b => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

function makeKey() {
  return [...randomBytes(16)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function statusClass(st) {
  return st === 'PASS' ? 'pass' : st === 'WEAK' ? 'weak' : st === 'FAIL' ? 'fail' : 'none';
}

/* ==================================================================
   State, storage, URL
================================================================== */

let S = null;
let USER_KEY = null;
let saveTimer = null;

function blankState() {
  return {
    v: 1,
    code: makeCode(),
    agentKey: makeKey(),
    state: 'S0',
    starting: null,
    stage: 'setup',
    concept: '',
    verbs: ['', '', '', ''],
    costly: '',
    payer: '',
    asset: '',
    firstSide: { kind: '', name: '' },
    costPerTxn: null,
    derived: null,
    variation: null,
    confirmed: false,
    ideaSource: 'derived',
    testIndex: 0,
    tests: {},
    updatedAt: Date.now()
  };
}

function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* keep going in memory */ } }

function ensureUserKey(code) {
  let k = lsGet(USER + code);
  if (!k) { k = makeKey(); lsSet(USER + code, k); }
  return k;
}

function hashCode() {
  const h = (location.hash || '').replace(/^#/, '').trim().toUpperCase();
  return /^[A-Z2-9]{6}$/.test(h) ? h : null;
}

let RESUMED = false;

function loadState() {
  const h = hashCode();
  if (h) {
    try {
      const raw = lsGet(STORE + h);
      if (raw) {
        const s = JSON.parse(raw);
        if (s && s.code === h) { RESUMED = true; return s; }
      }
    } catch (e) { /* fall through to a remote view */ }
    /* A code with no local copy: watch that session, do not invent a new one. */
    const remote = blankState();
    remote.code = h;
    remote.agentKey = '';
    remote.remoteOnly = true;
    return remote;
  }
  const last = lsGet(LAST);
  if (last) {
    try {
      const raw = lsGet(STORE + last);
      if (raw) {
        const s = JSON.parse(raw);
        if (s && s.code === last) { RESUMED = true; return s; }
      }
    } catch (e) { /* fall through to a new session */ }
  }
  return blankState();
}

function save() {
  S.updatedAt = Date.now();
  if (S.demo) return;
  lsSet(STORE + S.code, JSON.stringify(S));
  lsSet(LAST, S.code);
  if (!String(location.hash).startsWith('#selftest')) {
    try { history.replaceState(null, '', '#' + S.code); } catch (e) { /* file:// may refuse */ }
  }
}

function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 200);
}

function resumeScreen() {
  if (!S.starting) return 'start';
  if (S.verbs.filter(v => String(v).trim()).length < 4) return 'verbs';
  if (S.starting === 'idea' && !String(S.concept || '').trim()) return 'verbs';
  if (!S.costly || !S.payer) return 'cost';
  if (!String(S.asset).trim() || !S.firstSide.kind) return 'own';
  if (!S.confirmed) return 'derived';
  if (!S.variation) return 'variants';
  const done = TEST_DEFS.every(d => S.tests[d.key] && S.tests[d.key].answer);
  return done ? 'result' : 'tests';
}

/* The two-key rule, expressed locally. Phase 2 enforces it in Postgres. */
function confirmGate(key, userKey) {
  return key && userKey && key === userKey
    ? { ok: true }
    : { ok: false, error: 'only the person can confirm this' };
}

/* ==================================================================
   Sync · Supabase REST + RPC
   Every write goes to localStorage first. The row is a mirror. If the
   network fails twice, the app stops trying and keeps working.
================================================================== */

/* Paste the project URL and the public anon key here after the project
   is restored. The anon key is public by design; the gates are in the
   database, and the person's key is never in this file. */
const SUPABASE_URL = 'https://spavtamdpbtailwctluh.supabase.co';
const SUPABASE_ANON = 'sb_publishable_dJTFKMgoRdU8auXmXbR-WA_ZKXCoIi9';

const CONFIG = Object.assign(
  { url: SUPABASE_URL, anonKey: SUPABASE_ANON },
  (typeof window !== 'undefined' && window.KILL_SHEET_CONFIG) || {}
);

const SYNC = {
  url: CONFIG.url,
  key: CONFIG.anonKey,
  enabled: Boolean(CONFIG.url && CONFIG.anonKey),
  offline: false,
  failures: 0,
  pending: 0,
  timer: null,
  readOnly: false,
  roleKnown: false,  queue: Promise.resolve(),
  lastWriteOk: true
};

async function rest(path, opts = {}) {
  const res = await fetch(`${SYNC.url}/rest/v1/${path}`, {
    ...opts,
    headers: {
      apikey: SYNC.key,
      authorization: `Bearer ${SYNC.key}`,
      'content-type': 'application/json',
      ...(opts.headers || {})
    }
  });
  if (!res.ok) throw new Error('http ' + res.status);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

async function rpc(name, body) {
  if (!SYNC.enabled || SYNC.offline) return { ok: false, offline: true };
  try {
    const out = await rest('rpc/' + name, { method: 'POST', body: JSON.stringify(body) });
    SYNC.failures = 0;
    return out || { ok: true };
  } catch (e) {
    SYNC.failures += 1;
    if (SYNC.failures >= 2) goLocal();
    return { ok: false, offline: SYNC.offline, error: String(e) };
  }
}

/* Calls are queued so the database sees them in the order the person did them. */
function mirror(name, body) {
  if (!SYNC.enabled || SYNC.offline || SYNC.readOnly) return SYNC.queue;
  SYNC.pending += 1;
  SYNC.queue = SYNC.queue.then(async () => {
    const out = await rpc(name, body);
    SYNC.lastWriteOk = Boolean(out && out.ok);
    if (out && out.ok === false) console.warn('kill sheet gate:', out);
  }).catch(() => {}).finally(() => { SYNC.pending -= 1; });
  return SYNC.queue;
}

function goLocal() {
  SYNC.offline = true;
  clearInterval(SYNC.timer);
  badge('local', 'The network is not answering. Everything stays on this device.');
}

function badge(text, title) {
  const el = $('#netBadge');
  if (!el) return;
  el.hidden = !text;
  el.textContent = text || '';
  el.title = title || '';
}

async function checkRole() {
  if (!SYNC.enabled || SYNC.roleKnown) return;
  const out = await rpc('session_role', { p_code: S.code, p_key: USER_KEY || '', p_agent_key: S.agentKey || '' });
  if (out && out.ok) {
    SYNC.roleKnown = true;
    SYNC.readOnly = !out.user;
    if (SYNC.readOnly) badge('view only', 'This device does not hold the person’s key. Changes stay on this device.');
  }
}

function startPolling() {
  clearInterval(SYNC.timer);
  SYNC.timer = setInterval(poll, 2000);
}

function stateRank(st) {
  const n = parseInt(String(st || '').replace(/^S/, ''), 10);
  return Number.isFinite(n) ? n : 0;
}

async function poll() {
  if (!SYNC.enabled || SYNC.offline || !S || !S.code) return;
  if (document.hidden || SYNC.pending > 0) return;
  /* A forgotten tab is the only realistic way to burn the free egress:
     ~40 KB/minute per client. Ninety minutes is twice the session. */
  if (Date.now() - SYNC.startedAt > 90 * 60 * 1000) {
    clearInterval(SYNC.timer);
    badge('local', 'This tab has been open a long time. Reload to reconnect.');
    return;
  }
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
  try {
    const row = await rpc('get_session', { p_code: S.code });
    SYNC.failures = 0;
    if (!row || !row.code) return;
    const ahead = stateRank(row.state) > stateRank(S.state);
    const newer = Date.parse(row.updated_at || 0) >= (S.updatedAt || 0);
    /* Only take the server's word when it is genuinely ahead of us: an agent
       moved the row, or this device has no local copy at all. */
    if (S.remoteOnly || SYNC.readOnly || (ahead && newer)) adopt(row);
  } catch (e) {
    SYNC.failures += 1;
    if (SYNC.failures >= 2) goLocal();
  }
}

function adopt(row) {
  const data = row.data || {};
  S = Object.assign({}, S, data);
  S.code = row.code || S.code;
  S.state = row.state || S.state;
  S.updatedAt = Date.parse(row.updated_at) || S.updatedAt;
  lsSet(STORE + S.code, JSON.stringify(S));
  show(resumeScreen());
}

async function initSync() {
  if (!SYNC.enabled) return;
  SYNC.startedAt = Date.now();
  await checkRole();
  await poll();
  startPolling();
}

/* ==================================================================
   The handoff · a prompt out, a candidate back, nothing judged by the model
================================================================== */

const HANDOFF_PATTERNS = [
  'open the shelf', 'rent idle capacity', 'connect your customers',
  'expose the expertise', 'data as a service', 'agents as participants'
];
const HANDOFF_MODELS = ['Exchange', 'Maker', 'Experience', 'AI agent'];

function handoffPrompt() {
  const verbs = S.verbs.map(v => String(v).trim()).filter(Boolean);
  const side = S.firstSide.kind === 'payer' ? 'the side that pays'
    : S.firstSide.kind === 'worker' ? 'the side that does the work'
      : S.firstSide.kind === 'both' ? 'both sides' : 'nobody yet yet';
  return [
    'You are helping fill in a rule-based form. Do not decide whether anything passes.',
    '',
    'The work, as four verbs: ' + (verbs.join(', ') || 'not given'),
    'The verb that costs hours every time: ' + (S.costly || 'not given'),
    'The verb the customer pays for: ' + (S.payer || 'not given'),
    'What I already own: ' + (S.asset || 'not given'),
    'The side I already have: ' + (S.firstSide.name || 'nobody') + ' (' + side + ')',
    '',
    'Propose ONE platform idea, using exactly one pattern and one model from these lists.',
    'Patterns: ' + HANDOFF_PATTERNS.join(', ') + '.',
    'Models: ' + HANDOFF_MODELS.join(', ') + '.',
    '',
    'Reply with JSON only, no prose, in exactly this shape:',
    '{"idea": "one sentence under 120 characters", "pattern": "<one of the patterns>", "model": "<one of the models>"}'
  ].join('\n');
}

/* Strict on input: anything the model returns is a suggestion, not a fact. */
function parseCandidate(text) {
  let raw;
  try { raw = JSON.parse(String(text || '').trim()); }
  catch (e) { return { error: 'That is not JSON. Ask for JSON only, with no prose around it.' }; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { error: 'The answer must be one JSON object, not a list or a sentence.' };
  }
  const idea = typeof raw.idea === 'string' ? raw.idea.trim() : '';
  if (idea.length < 12) return { error: 'The "idea" field is missing or too short to be a sentence.' };
  if (idea.length > 240) return { error: 'The "idea" field is too long for one sentence.' };

  const pattern = HANDOFF_PATTERNS.find(p => p === String(raw.pattern || '').trim().toLowerCase());
  if (!pattern) return { error: 'The "pattern" must be exactly one of: ' + HANDOFF_PATTERNS.join(', ') + '.' };

  const model = HANDOFF_MODELS.find(m => m === String(raw.model || '').trim());
  if (!model) return { error: 'The "model" must be exactly one of: ' + HANDOFF_MODELS.join(', ') + '.' };

  return { idea, pattern, model };
}

function applyCandidate() {
  const box = $('#pasteMsg');
  const parsed = parseCandidate($('#pasteBox').value);
  if (parsed.error) {
    box.hidden = false;
    box.textContent = parsed.error;
    return;
  }
  S.derived = {
    costly: canonVerb(S.costly) || 'the costly verb',
    paid: canonVerb(S.payer) || 'the paid verb',
    idea: parsed.idea,
    pattern: parsed.pattern,
    model: parsed.model,
    productised: parsed.model === 'Experience'
  };
  S.ideaSource = 'generated';
  save();
  renderDerived();
  box.hidden = false;
  box.textContent = 'Added, and marked generated. The rules will judge it like any other idea.';
  $('#acceptDerived').focus();
}

/* ==================================================================
   Setup on the landing screen · one block per client, no assumptions
================================================================== */

const MCP_URL = SUPABASE_URL + '/functions/v1/mcp';

const SETUP = {
  'claude-code': {
    lead: 'Run this in a terminal. It adds the server and the header for you, then restart the session.',
    snippet: (u, k) => 'claude mcp add --transport http kill-sheet ' + u + ' --header "apikey: ' + k + '"'
  },
  desktop: {
    lead: 'Put this in claude_desktop_config.json, then quit and reopen Claude. The bridge is what lets Desktop speak to a remote server.',
    snippet: (u, k) => [
      '{',
      '  "mcpServers": {',
      '    "kill-sheet": {',
      '      "command": "npx",',
      '      "args": ["-y", "mcp-remote", "' + u + '", "--header", "apikey: ' + k + '"]',
      '    }',
      '  }',
      '}'
    ].join('\n')
  },
  cursor: {
    lead: 'Add this to ~/.cursor/mcp.json (or the file for this project), then reload the window.',
    snippet: (u, k) => [
      '{',
      '  "mcpServers": {',
      '    "kill-sheet": {',
      '      "url": "' + u + '",',
      '      "headers": { "apikey": "' + k + '" }',
      '    }',
      '  }',
      '}'
    ].join('\n')
  },
  vscode: {
    lead: 'Add this to .vscode/mcp.json in the folder you have open, then start the server from the MCP panel.',
    snippet: (u, k) => [
      '{',
      '  "servers": {',
      '    "kill-sheet": {',
      '      "type": "http",',
      '      "url": "' + u + '",',
      '      "headers": { "apikey": "' + k + '" }',
      '    }',
      '  }',
      '}'
    ].join('\n')
  },
  other: {
    lead: 'Any client that accepts a remote HTTP MCP server and custom headers. The header is the public project key; the agent key is passed to each tool call.',
    snippet: (u, k) => 'URL:     ' + u + '\nHeader:  apikey: ' + k
  },
  none: {
    lead: 'Nothing to set up. Fill the sheet yourself. If you want an assistant later, section 5 has a prompt you can paste into any chat window and an answer to paste back.',
    snippet: () => ''
  }
};

let setupClient = 'claude-code';

function setupKeys() {
  const code = S.starting || S.code ? S.code : '—';
  const key = S.agentKey ? S.agentKey : 'not on this device';
  return { code, key };
}

function setupText() {
  const { code, key } = setupKeys();
  const def = SETUP[setupClient];
  const body = def.snippet(MCP_URL, SUPABASE_ANON);
  if (setupClient === 'none') return body;
  return body + '\n\nSession code: ' + code + '\nAgent key:   ' + key;
}

function renderSetup() {
  const box = $('#setupBody');
  if (!box) return;
  const { code, key } = setupKeys();
  const def = SETUP[setupClient];
  const hasSnippet = setupClient !== 'none';
  box.innerHTML =
    (hasSnippet
      ? '<div class="setup-keys"><span>Session <b>' + esc(code) + '</b></span><span>Agent key <b>' + esc(key) + '</b></span></div>'
      : '') +
    '<p class="setup-lead">' + esc(def.lead) + '</p>' +
    (hasSnippet
      ? '<details class="setup-more"><summary>Show the config</summary><pre class="snippet">' + esc(def.snippet(MCP_URL, SUPABASE_ANON)) + '</pre></details>' +
        '<div class="setup-actions"><button type="button" class="primary setup-copy" data-copy="setup">Copy the setup</button>' +
        '<button type="button" class="ghost setup-check" data-check="1">Check the connection</button></div>' +
        '<p class="setup-lead">Then say: <b>“Session ' + esc(code) + ', agent key ' + esc(key) + '.”</b> It proposes; it cannot confirm.</p>'
      : '');
}

/* ==================================================================
   The agent panel · how a person connects their own assistant
================================================================== */

function agentSnippet() {
  const started = Boolean(S.starting);
  const code = started ? S.code : '(choose a starting point first)';
  const key = S.agentKey || '(this device does not hold the agent key)';
  const anon = SUPABASE_ANON;
  const lines = [
    '1. Add the server to your assistant',
    '',
    'claude mcp add --transport http kill-sheet ' + MCP_URL + ' --header "apikey: ' + anon + '"',
    '',
    'Claude Desktop, Cursor, Codex: add an HTTP MCP server named "kill-sheet"',
    'with the URL above and the header  apikey: ' + anon,
    '',
    '2. Then say:',
    '',
    '"Use the kill-sheet tools. Session code ' + code + '. My agent key is ' + key + '.',
    ' Call session_state first, then interpret_work with the four verbs you read from my work."',
    '',
    '3. Confirm in this app when it proposes.',
    '   It cannot confirm, choose or attach evidence for you.'
  ];
  if (!started) {
    lines.unshift('Pick a starting point on section 1 first: your session is created there.', '');
  }
  return lines.join('\n');
}

function openAgent() {
  $('#agCode').textContent = S.starting ? S.code : 'created when you start';
  $('#agUrl').textContent = MCP_URL;
  $('#agAnon').textContent = SUPABASE_ANON;
  $('#agKey').textContent = S.agentKey || 'not on this device';
  $('#agSnippet').textContent = agentSnippet();
  const dlg = $('#agentDlg');
  if (typeof dlg.showModal === 'function') dlg.showModal();
  else dlg.setAttribute('open', '');
}

/* ==================================================================
   UI
================================================================== */

function show(name) {
  const renderers = {
    start: renderStart, verbs: renderVerbs, cost: renderCost, own: renderOwn,
    derived: renderDerived, variants: renderVariants, tests: renderTests, result: renderResult
  };
  $$('.screen').forEach(el => el.classList.toggle('active', el.dataset.screen === name));
  const at = SCREENS.indexOf(name);
  $('#stepLabel').textContent = `Section ${at + 1} of 8`;
  $$('#ticks i').forEach((el, n) => {
    el.classList.toggle('on', n < at);
    el.classList.toggle('now', n === at);
  });
  renderRail(at);
  renderers[name]();
  save();
  const head = $('.screen.active h1, .screen.active h2');
  if (head) { head.setAttribute('tabindex', '-1'); head.focus({ preventScroll: true }); }
  const scroller = $('.screen.active');
  if (scroller) scroller.scrollTop = 0;
}

function renderStart() {
  stageStart();
  renderSetup();
  const note = $('#resumeNote');
  const showResume = RESUMED && !S.remoteOnly;
  note.hidden = !showResume;
  if (showResume) $('#resumeCode').textContent = S.code;
}

/* The cover has two jobs; showing one at a time keeps it on one screen. */
function stageStart() {
  const stage = S.stage === 'start' ? 'start' : 'setup';
  $('#stackSetup').hidden = stage !== 'setup';
  $('#startChoices').hidden = stage !== 'start';
}

function renderVerbs() {
  const idea = S.starting === 'idea';
  $('#verbsTitle').textContent = idea ? 'Four verbs the idea needs.' : 'Four verbs.';
  $('#verbsIntro').textContent = idea
    ? 'What would have to happen for it to deliver? The work, not the pitch.'
    : S.starting === 'neither'
      ? 'Use the business you know best. What does it actually do?'
      : 'What do you actually do? Not what you sell. The work.';
  $('#conceptWrap').hidden = !idea;
  $('#conceptInput').value = S.concept || '';
  $$('[data-verb]').forEach(inp => { inp.value = S.verbs[+inp.dataset.verb] || ''; });
  updateVerbsNext();
}

function updateVerbsNext() {
  const four = S.verbs.filter(v => String(v).trim()).length === 4;
  const hasConcept = S.starting !== 'idea' || String(S.concept || '').trim().length > 0;
  $('#verbsNext').disabled = !(four && hasConcept);
}

function renderCost() {
  const idea = S.starting === 'idea';
  $('#costTitle').innerHTML = idea ? 'What would cost you,<br>what would pay you.' : 'What costs you,<br>what pays you.';
  $('#costlyQ').textContent = idea
    ? 'Tick the verb that would cost you hours every time.'
    : 'Tick the verb that costs human hours every time.';
  $('#payerQ').textContent = idea
    ? 'Now tick the verb the customer would pay for.'
    : 'Now tick the verb the customer actually pays for.';
  const verbs = S.verbs.map(v => String(v).trim()).filter(Boolean);
  if (!verbs.includes(S.costly)) S.costly = '';
  if (!verbs.includes(S.payer)) S.payer = '';
  const cell = (pick, v, on) => `<button type="button" class="mx-cell" data-pick="${pick}" data-value="${esc(v)}" aria-pressed="${on}" aria-label="${esc(v)} ${pick === 'costly' ? 'costs hours' : 'is paid for'}"><span class="tick" aria-hidden="true"></span></button>`;
  $('#verbMatrix').innerHTML = `
    <div class="mx-head"><span>Verb</span><span>Costs hours</span><span>Pays</span></div>
    ${verbs.map(v => `<div class="mx-row">
      <span class="mx-verb">${esc(v)}</span>
      ${cell('costly', v, S.costly === v)}
      ${cell('payer', v, S.payer === v)}
    </div>`).join('')}`;
  updateGap();
}

function updateGap() {
  const el = $('#gapLine');
  if (S.costly && S.payer) {
    el.hidden = false;
    el.innerHTML = `<div class="office-head">Office use only</div>` + (S.costly === S.payer
      ? `<p class="office-note"><b>The gap is missing</b>You spend hours on ${esc(S.costly)} and the customer pays for the same verb. The sheet has nothing to move: the work you would open is the work you already sell.</p>`
      : `<p class="office-note"><b>The gap</b>You spend hours on ${esc(S.costly)}. The customer pays for ${esc(S.payer)}. Someone else does ${esc(S.costly)} while you sell ${esc(S.payer)}.</p>`);
  } else {
    el.hidden = true;
    el.innerHTML = '';
  }
  $('#costNext').disabled = !(S.costly && S.payer);
}

function renderOwn() {
  const idea = S.starting === 'idea';
  $('#ownTitle').textContent = idea ? 'What you bring to the idea.' : 'The only honest starting point.';
  $('#assetLabel').textContent = idea ? 'What do you already own that this idea could use?' : 'What do you already own that someone would pay to use?';
  $('#sideLegend').textContent = idea ? 'Who could you get first?' : 'Who is already on your side?';
  $('#costLabel').innerHTML = idea ? 'What would one transaction cost you? <em>optional</em>' : 'What does one transaction cost you? <em>optional</em>';
  $('#assetInput').value = S.asset;
  $('#sideNameInput').value = S.firstSide.name;
  $('#costInput').value = S.costPerTxn == null ? '' : S.costPerTxn;
  $('#sideNameWrap').hidden = !S.firstSide.kind || S.firstSide.kind === 'neither';
  $$('#sideSeg [data-side]').forEach(b => {
    const on = b.dataset.side === S.firstSide.kind;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
  updateOwnNext();
}

function updateOwnNext() {
  const named = S.firstSide.kind === 'neither' || !S.firstSide.kind || String(S.firstSide.name).trim();
  $('#ownNext').disabled = !(String(S.asset).trim() && S.firstSide.kind && named);
}

function snapshotOf(d, st) {
  const s = st || S;
  return { idea: d.idea, pattern: d.pattern, model: d.model, costly: s.costly, payer: s.payer, side: s.firstSide.kind };
}

function describeChanges(prev, d) {
  if (!prev) return [];
  const out = [];
  if (prev.side !== S.firstSide.kind) {
    out.push({ text: `first side from ${SIDE_WORDS[prev.side] || 'nothing'} to ${SIDE_WORDS[S.firstSide.kind] || 'nothing'}`, test: 'first side' });
  }
  if (prev.costly !== S.costly) {
    out.push({ text: `the costly verb from ${prev.costly || 'nothing'} to ${S.costly || 'nothing'}`, test: 'constraint' });
  }
  if (prev.payer !== S.payer) {
    out.push({ text: `the paid-for verb from ${prev.payer || 'nothing'} to ${S.payer || 'nothing'}`, test: 'core interaction' });
  }
  return out;
}

function renderDerived() {
  /* A rule-derived idea is recomputed from the answers. A pasted one is not:
     it stays exactly as the person accepted it, and the rules judge it later. */
  if (!S.ideaSource || S.ideaSource === 'derived') {
    S.derived = derive(S);
  }
  const concept = String(S.concept || '').trim();
  const conceptLine = $('#derivedConcept');
  conceptLine.hidden = !concept;
  if (concept) conceptLine.innerHTML = `You came with <b>${esc(concept)}</b> <span class="prov">STATED</span>`;
  $('#derivedIdea').textContent = S.derived.idea;

  const tag = $('#ideaTag');
  tag.hidden = !S.ideaSource || S.ideaSource === 'derived';
  tag.textContent = S.ideaSource === 'generated' ? 'Generated' : 'Stated';
  $('#acceptDerived').textContent = S.ideaSource === 'generated' ? 'Use this idea' : 'That is my business';

  const prompt = $('#promptBox');
  if (prompt) prompt.value = handoffPrompt();

  /* The loop, not a line: if an input moved after this was confirmed, say so. */
  const changes = describeChanges(S.snapshot, S.derived);
  const banner = $('#changeLine');
  if (changes.length) {
    S.recheck = TEST_DEFS.some(d => S.tests[d.key] && S.tests[d.key].answer);
    const moved = S.snapshot.model !== S.derived.model
      ? ` The model moved from ${esc(S.snapshot.model)} to ${esc(S.derived.model)}.`
      : '';
    const tests = [...new Set(changes.map(c => c.test))];
    const which = tests.length > 1 ? `${tests.slice(0, -1).join(', ')} and ${tests[tests.length - 1]} tests` : `the ${tests[0]} test`;
    banner.hidden = false;
    banner.innerHTML = `<b>What changed</b>You moved ${esc(changes.map(c => c.text).join(', '))}.${moved} ${S.recheck ? `The tests were written before this. Re-check the ${esc(which)} before you trust the result.` : 'This is the new reading.'}`;
  } else {
    banner.hidden = true;
    banner.innerHTML = '';
  }
  $('#derivedPattern').textContent = S.derived.pattern;
  $('#derivedModel').textContent = S.derived.model;
}

function renderVariants() {
  S.variation = vary(S);
  const v = S.variation;
  $('#variantSentence').textContent = variantSentence(v);
  $('#flipList').innerHTML = v.flips.map(f => `<li>
    <span><span class="flip-label">${esc(f.label)}</span>${esc(f.fromLabel)} → ${esc(f.toLabel)}</span>
    <span class="tag ${f.modelChanged ? 'model' : ''}">${f.modelChanged ? 'model changes' : f.patternChanged ? 'pattern changes' : 'no change'}</span>
  </li>`).join('');
  const lb = v.loadBearing ? v.flips.find(f => f.key === v.loadBearing) : null;
  const box = $('#loadBearingLine');
  box.hidden = !lb;
  if (lb) {
    box.innerHTML = `<b>Check this one first</b>${esc(lb.label)}. ${lb.key === 'firstSide' ? 'That is a phone call, not a spreadsheet.' : 'That is an answer you can check today.'}`;
  }
}

function renderTests() {
  const def = TEST_DEFS[S.testIndex] || TEST_DEFS[0];
  if (!S.tests[def.key]) S.tests[def.key] = { answer: '', evidence: '', source: 'none' };
  const t = S.tests[def.key];
  $('#testCounter').textContent = `Test ${S.testIndex + 1} of 5`;
  $('#testName').textContent = def.name;
  $('#testQuestion').textContent = def.question;
  $('#testHint').textContent = def.key === 'constraint'
    ? `You circled ${S.costly || 'nothing yet'}. Does the platform remove that cost, or add a layer to it?`
    : def.hint;
  $('#testAnswers').innerHTML = def.options.map(([val, label]) =>
    `<button type="button" class="opt" data-answer="${esc(val)}" aria-pressed="${t.answer === val}"><span class="tick" aria-hidden="true"></span><span class="opt-t">${esc(label)}</span></button>`).join('');
  $('#evidenceInput').value = t.evidence;
  $('#sourceSelect').value = t.source;
  $('#nextTest').textContent = S.testIndex === TEST_DEFS.length - 1 ? 'Score the tests' : 'Next test';
  $('#prevTest').textContent = S.testIndex === 0 ? 'Back' : 'Previous test';
  updateTestStatus();
}

function updateTestStatus() {
  const def = TEST_DEFS[S.testIndex];
  const t = S.tests[def.key] || { answer: '', evidence: '', source: 'none' };
  const st = statusFor(def.key, t.answer, t.evidence, t.source);
  const el = $('#testStatus');
  el.textContent = STATUS_WORDS[st] || st;
  el.className = 'mark ' + statusClass(st);
  const n = String(t.evidence || '').trim().length;
  const c = $('#evidenceCounter');
  c.textContent = n >= MIN_EVIDENCE ? `${n} characters, enough` : `${n} characters, ${MIN_EVIDENCE} needed`;
  c.classList.toggle('ok', n >= MIN_EVIDENCE);
}

function sideText() {
  const k = S.firstSide.kind;
  const n = String(S.firstSide.name || '').trim();
  if (!k) return 'not stated';
  if (k === 'both') return n ? `${n} · both sides` : 'both sides';
  if (k === 'neither') return 'nobody yet';
  const tag = k === 'payer' ? 'pays' : 'works';
  return n ? `${n} · ${tag}` : SIDE_WORDS[k];
}

function statusCounts(sc) {
  const of = st => TEST_DEFS.filter(d => sc.tests[d.key].status === st).length;
  return { pass: of('PASS'), weak: of('WEAK'), fail: of('FAIL'), none: of('NO EVIDENCE') };
}

function countsLine(sc) {
  const c = statusCounts(sc);
  const bits = [`${c.pass} of 5 evidenced`];
  if (c.weak) bits.push(`${c.weak} assumed`);
  if (c.fail) bits.push(`${c.fail} failed`);
  if (c.none) bits.push(`${c.none} with no evidence`);
  return bits.join(', ');
}

function renderResult() {
  const candidate = S.derived || derive(S);
  const sc = scoreTests(S.tests, candidate);
  const v = S.variation || vary(S);
  const firstSideTest = sc.tests.first_side;
  const verified = firstSideTest.source === 'customer' || firstSideTest.source === 'records';
  const consSrc = sc.tests.constraint.source;
  const constraintProv = consSrc === 'customer' || consSrc === 'records' ? 'EVIDENCE' : 'ASSUMED';
  const lb = v.loadBearing ? v.flips.find(f => f.key === v.loadBearing) : null;
  const loadBearingText = lb
    ? `${lb.label.toLowerCase()} (${lb.fromLabel} → ${lb.toLabel})`
    : 'nothing flips the model on these answers';
  const cost = S.costPerTxn == null
    ? 'unknown, so no take rate is tested'
    : `${S.costPerTxn} per transaction, so a take rate above that is a hypothesis`;
  const n = sc.weak.length;
  const ideaProv = S.ideaSource === 'stated' ? 'Stated, from your agent'
    : S.ideaSource === 'generated' ? 'Generated' : 'Derived';

  $('#resultCard').innerHTML = `
    <div class="res-head">
      <span>Result</span>
      <span class="res-code">KS-2 / ${esc(S.code || 'LOCAL')}</span>
    </div>

    <div class="res-claim">
      <div class="res-claim-head"><span class="prov">${esc(ideaProv)}</span></div>
      <p>${esc(candidate.idea)}</p>
    </div>

    <dl class="res-rows">
      <div><dt>Platform</dt><dd>${esc(candidate.pattern)}, ${esc(candidate.model)}</dd><span class="prov">Derived</span></div>
      <div><dt>First side</dt><dd>${esc(sideText())}</dd><span class="prov">Stated${verified ? ', verified' : ''}</span></div>
      <div class="row-constraint"><dt>Constraint</dt><dd>${esc(S.costly || 'the costly verb')} drops per transaction</dd><span class="prov">${constraintProv === 'EVIDENCE' ? 'Evidence' : 'Assumed'}</span></div>
    </dl>

    <div class="res-tests">
      <div class="res-tests-head"><span>Five tests</span><span>${esc(countsLine(sc))}</span></div>
      <ol>
        ${TEST_DEFS.map((d, i) => {
          const t = sc.tests[d.key];
          const showEv = t.status === 'FAIL' && t.evidence;
          return `<li>
            <div class="ct-row">
              <span class="n">${String(i + 1).padStart(2, '0')}</span>
              <span class="nm">${esc(d.name.toLowerCase())}</span>
              <span class="mark ${statusClass(t.status)}">${esc(STATUS_WORDS[t.status] || t.status)}</span>
              <span class="src">${SOURCE_LABELS[t.source]}</span>
            </div>
            ${showEv ? `<p class="res-ev">${esc(t.evidence)}</p>` : ''}
          </li>`;
        }).join('')}
      </ol>
    </div>

    <div class="verdict-block">
      <p class="verdict">${esc(sc.verdict)}</p>
      <p class="verdict-sub">${n ? `${n} assumption${n === 1 ? '' : 's'}: ${esc(sc.weak.join(', '))}. ` : ''}Path ${esc(sc.path)}</p>
      <dl class="verdict-rows">
        ${S.recheck ? `<div><dt>Changed</dt><dd class="warn">Inputs moved after these tests were written. Re-check ${esc(loadBearingText)}.</dd></div>` : ''}
        <div><dt>Turns on</dt><dd>${esc(loadBearingText)}</dd></div>
        <div><dt>Ask next</dt><dd class="ask-next">${esc(PATHS[sc.path].question)}</dd></div>
        ${S.costPerTxn == null ? '' : `<div><dt>Per txn</dt><dd>${esc(cost)}</dd></div>`}
      </dl>
      <p class="promise">Tested against five structural conditions on your evidence. Not tested against a market.</p>
    </div>`;
}

/* ---------- bindings, once ---------- */
/* The rail is the sheet's contents. You can go back to a section you have
   already reached; the ones ahead stay shut, because the gates do. */
function renderRail(at) {
  const rail = $('#rail');
  if (!rail) return;
  rail.innerHTML = `<p class="rail-title">Sections</p><ol>` + SCREENS.map((s, i) => {
    const cls = i === at ? 'now' : i < at ? 'done' : 'locked';
    return `<li class="${cls}"><button type="button" data-rail="${s}"${i > at ? ' disabled' : ''}><span class="n">${String(i + 1).padStart(2, '0')}</span><span>${SCREEN_SHORT[i]}</span></button></li>`;
  }).join('') + '</ol>';
}

function bindStatic() {
  $('#ticks').innerHTML = SCREENS.map(() => '<i></i>').join('');
  $('#rail').addEventListener('click', e => {
    const b = e.target.closest('[data-rail]');
    if (!b || b.disabled) return;
    show(b.dataset.rail);
  });
  document.addEventListener('click', e => {
    const go = e.target.closest('[data-go]');
    if (go && !go.disabled) { show(go.dataset.go); return; }
  });

  $('.choices').addEventListener('click', e => {
    const b = e.target.closest('[data-starting]');
    if (!b) return;
    S.starting = b.dataset.starting;
    save();
    mirror('create_session', { p_code: S.code, p_starting: S.starting, p_user_key: USER_KEY, p_agent_key: S.agentKey });
    show('verbs');
  });

  $('#exampleBtn').addEventListener('click', loadExample);

  $('.verbgrid').addEventListener('input', e => {
    const inp = e.target.closest('[data-verb]');
    if (!inp) return;
    S.verbs[+inp.dataset.verb] = inp.value;
    updateVerbsNext();
    saveSoon();
  });

  $('#conceptInput').addEventListener('input', e => {
    S.concept = e.target.value;
    updateVerbsNext();
    saveSoon();
  });

  /* Each gate transition is mirrored after the local state is written. */
  $('#verbsNext').addEventListener('click', () => {
    S.ideaSource = 'derived';
    mirror('interpret_ok', { p_code: S.code, p_agent_key: S.agentKey, p_verbs: S.verbs });
  });

  $('#costNext').addEventListener('click', () => {
    S.ideaSource = 'derived';
    mirror('confirm_verbs', { p_code: S.code, p_key: USER_KEY, p_verbs: S.verbs, p_costly: S.costly });
  });

  $('#ownNext').addEventListener('click', () => {
    S.ideaSource = 'derived';
    mirror('set_answers', {
      p_code: S.code, p_key: USER_KEY,
      p_answers: { payer: S.payer, asset: S.asset, firstSide: S.firstSide, costPerTxn: S.costPerTxn, concept: S.concept }
    });
    mirror('generate_candidates', { p_code: S.code, p_agent_key: S.agentKey, p_candidates: [derive(S)] });
  });

  $('#verbMatrix').addEventListener('click', e => {
    const b = e.target.closest('[data-pick]');
    if (!b) return;
    if (b.dataset.pick === 'costly') S.costly = b.dataset.value;
    else S.payer = b.dataset.value;
    renderCost();
    save();
  });

  $('#assetInput').addEventListener('input', e => { S.asset = e.target.value; updateOwnNext(); saveSoon(); });
  $('#sideNameInput').addEventListener('input', e => { S.firstSide.name = e.target.value; updateOwnNext(); saveSoon(); });
  $('#costInput').addEventListener('input', e => {
    S.costPerTxn = e.target.value === '' ? null : Number(e.target.value);
    saveSoon();
  });

  $('#sideSeg').addEventListener('click', e => {
    const b = e.target.closest('[data-side]');
    if (!b) return;
    S.firstSide.kind = b.dataset.side;
    renderOwn();
    save();
  });

  $('#clientTabs').addEventListener('click', e => {
    const b = e.target.closest('[data-client]');
    if (!b) return;
    setupClient = b.dataset.client;
    $$('#clientTabs button').forEach(x => x.setAttribute('aria-selected', String(x === b)));
    renderSetup();
  });

  $('#setupBody').addEventListener('click', async e => {
    const chk = e.target.closest('[data-check]');
    if (chk) {
      chk.textContent = 'Checking…';
      try {
        const r = await fetch(SUPABASE_URL + '/rest/v1/sessions?code=eq.' + encodeURIComponent(S.code) + '&select=code,state', { headers: { apikey: SUPABASE_ANON } });
        const rows = await r.json();
        chk.textContent = rows && rows[0] ? 'Ready: session ' + rows[0].code : 'No session yet, try again in a second';
      } catch (err) {
        chk.textContent = 'Cannot reach the project';
      }
      return;
    }
    const b = e.target.closest('[data-copy]');
    if (!b) return;
    const text = setupText();
    try {
      await navigator.clipboard.writeText(text);
      b.textContent = 'Copied';
      setTimeout(() => { b.textContent = 'Copy this'; }, 1600);
    } catch (err) {
      const pre = $('#setupBody .snippet');
      if (pre) {
        const r = document.createRange();
        r.selectNodeContents(pre);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(r);
        b.textContent = 'Press Ctrl+C';
      }
    }
  });

  $('#setupContinue').addEventListener('click', () => {
    S.stage = 'start';
    save();
    stageStart();
    const first = $('#startChoices [data-starting]');
    if (first) first.focus({ preventScroll: true });
  });

  $('#backToSetup').addEventListener('click', () => {
    S.stage = 'setup';
    save();
    stageStart();
    $('#setupContinue').focus({ preventScroll: true });
  });

  $('#newSheet').addEventListener('click', () => {
    S = blankState();
    USER_KEY = ensureUserKey(S.code);
    RESUMED = false;
    save();
    ensureRemoteSession();
    show('start');
  });

  $('#agentBtn').addEventListener('click', openAgent);
  $('#agentDlg').addEventListener('close', () => $('#agentBtn').focus());  $('#agClose').addEventListener('click', () => $('#agentDlg').close());
  $('#agCopy').addEventListener('click', async () => {
    const text = $('#agSnippet').textContent;
    const btn = $('#agCopy');
    try {
      await navigator.clipboard.writeText(text);
      btn.textContent = 'Copied';
      setTimeout(() => { btn.textContent = 'Copy the setup'; }, 1600);
    } catch (e) {
      const r = document.createRange();
      r.selectNodeContents($('#agSnippet'));
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      btn.textContent = 'Press Ctrl+C';
    }
  });

  $('#copyPrompt').addEventListener('click', async () => {    const box = $('#promptBox');
    const msg = $('#pasteMsg');
    try {
      await navigator.clipboard.writeText(box.value);
      msg.hidden = false;
      msg.textContent = 'Prompt copied. Paste it into your assistant.';
    } catch (e) {
      box.focus();
      box.select();
      msg.hidden = false;
      msg.textContent = 'Press Ctrl+C to copy the selected prompt.';
    }
  });

  $('#applyPaste').addEventListener('click', applyCandidate);

  $('#acceptDerived').addEventListener('click', () => {    const gate = confirmGate(USER_KEY, USER_KEY);
    if (!gate.ok) { alert(gate.error); return; }
    S.confirmed = true;
    if (S.ideaSource === 'generated') S.ideaSource = 'stated';
    S.snapshot = snapshotOf(S.derived || derive(S));
    if (!S.recheck) S.recheck = false;
    mirror('choose_candidate', { p_code: S.code, p_key: USER_KEY, p_candidate: S.derived || derive(S) });
    show('variants');
  });

  $('[data-go="tests"]').addEventListener('click', () => {
    mirror('record_variation', { p_code: S.code, p_agent_key: S.agentKey, p_variation: S.variation || vary(S) });
  });

  $('#testAnswers').addEventListener('click', e => {
    const b = e.target.closest('[data-answer]');
    if (!b) return;
    const def = TEST_DEFS[S.testIndex];
    if (!S.tests[def.key]) S.tests[def.key] = { answer: '', evidence: '', source: 'none' };
    S.tests[def.key].answer = b.dataset.answer;
    renderTests();
    save();
  });

  $('#evidenceInput').addEventListener('input', e => {
    const def = TEST_DEFS[S.testIndex];
    if (!S.tests[def.key]) S.tests[def.key] = { answer: '', evidence: '', source: 'none' };
    S.tests[def.key].evidence = e.target.value;
    updateTestStatus();
    saveSoon();
  });

  $('#sourceSelect').addEventListener('change', e => {
    const def = TEST_DEFS[S.testIndex];
    if (!S.tests[def.key]) S.tests[def.key] = { answer: '', evidence: '', source: 'none' };
    S.tests[def.key].source = e.target.value;
    updateTestStatus();
    save();
  });

  $('#nextTest').addEventListener('click', () => {
    const def = TEST_DEFS[S.testIndex];
    const t = S.tests[def.key] || {};
    mirror('attach_evidence', {
      p_code: S.code, p_key: USER_KEY, p_test: def.key,
      p_answer: t.answer || '', p_evidence: t.evidence || '', p_source: t.source || 'none'
    });
    if (S.testIndex === TEST_DEFS.length - 1) {
      mirror('score_tests', { p_code: S.code });
      mirror('publish_result', { p_code: S.code, p_agent_key: S.agentKey });
      show('result');
      return;
    }
    S.testIndex += 1;
    renderTests();
    save();
  });

  $('#prevTest').addEventListener('click', () => {
    if (S.testIndex === 0) { show('variants'); return; }
    S.testIndex -= 1;
    renderTests();
    save();
  });

  $('#editTests').addEventListener('click', () => { S.testIndex = 0; show('tests'); });
  $('#printBtn').addEventListener('click', () => window.print());
  $('#restartBtn').addEventListener('click', restart);
}

function loadExample() {
  Object.assign(S, {
    starting: 'business',
    concept: '',
    verbs: ['design', 'price', 'coordinate', 'host'],
    costly: 'coordinate',
    payer: 'host',
    asset: 'the programme library',
    firstSide: { kind: 'payer', name: 'companies' },
    costPerTxn: null,
    derived: null,
    variation: null,
    confirmed: false,
    ideaSource: 'derived',
    testIndex: 0,
    tests: {}
  });
  S.derived = derive(S);
  S.snapshot = snapshotOf(S.derived);
  save();
  const d = S.derived;
  mirror('create_session', { p_code: S.code, p_starting: S.starting, p_user_key: USER_KEY, p_agent_key: S.agentKey });
  mirror('interpret_ok', { p_code: S.code, p_agent_key: S.agentKey, p_verbs: S.verbs });
  mirror('confirm_verbs', { p_code: S.code, p_key: USER_KEY, p_verbs: S.verbs, p_costly: S.costly });
  mirror('set_answers', { p_code: S.code, p_key: USER_KEY, p_answers: { payer: S.payer, asset: S.asset, firstSide: S.firstSide, costPerTxn: S.costPerTxn, concept: S.concept } });
  mirror('generate_candidates', { p_code: S.code, p_agent_key: S.agentKey, p_candidates: [d] });
  show('derived');
}

function restart() {
  if (!confirm('Start a new session? The current answers stay saved under their code.')) return;
  S = blankState();
  USER_KEY = ensureUserKey(S.code);
  save();
  show('start');
}

/* ==================================================================
   Self-test · open index.html#selftest
================================================================== */

function runSelfTest() {
  const out = [];
  const ok = (name, cond, detail = '') => out.push({ name, ok: Boolean(cond), detail });

  const base = (over = {}) => {
    const s = blankState();
    Object.assign(s, {
      starting: 'business',
      verbs: ['design', 'price', 'coordinate', 'host'],
      costly: 'coordinate',
      payer: 'host',
      asset: 'the programme library',
      firstSide: { kind: 'payer', name: 'companies' },
      costPerTxn: null
    }, over);
    if (over.firstSide) s.firstSide = { kind: 'payer', name: 'companies', ...over.firstSide };
    return s;
  };

  const d = derive(base());
  ok('Pasāciens derives a fixed package',
    d.idea.includes('fixed package') && d.model === 'Experience' && d.pattern === 'expose the expertise', d.idea);

  const v = vary(base());
  ok('first side is the load-bearing input', v.loadBearing === 'firstSide', 'got ' + v.loadBearing);
  ok('flipping first side changes the model', derive(base({ firstSide: { kind: 'worker' } })).model !== d.model,
    d.model + ' → ' + derive(base({ firstSide: { kind: 'worker' } })).model);

  ok('five characters of evidence refuse to score',
    statusFor('definition', 'Yes', 'yes!', 'customer') === 'NO EVIDENCE');
  ok('a pass on an assumption is WEAK',
    statusFor('definition', 'Yes', 'a sentence long enough to check', 'assumption') === 'WEAK');
  ok('a failing answer fails even with evidence',
    statusFor('definition', 'No', 'a sentence long enough to check', 'customer') === 'FAIL');

  ok('no evidence outranks a fail on the path', pathFor({
    definition: { status: 'FAIL' }, core: { status: 'NO EVIDENCE' }, first_side: { status: 'PASS' },
    leakage: { status: 'PASS' }, constraint: { status: 'PASS' }
  }) === 'INCOMPLETE');

  const full = scoreTests({
    definition: { answer: 'Yes', evidence: 'Removing us, providers and companies still meet', source: 'customer' },
    core: { answer: 'Complete', evidence: 'provider → package → company', source: 'records' },
    first_side: { answer: 'one', evidence: '12 companies, 4 booked twice', source: 'records' },
    leakage: { answer: 'contract', evidence: 'combined itineraries are hard to reassemble', source: 'assumption' },
    constraint: { answer: 'yes', evidence: 'fixed price removes the bespoke quote', source: 'records' }
  }, d);
  ok('Pasāciens run ends in HYPOTHESIS WITH ASSUMPTIONS', full.verdict === 'HYPOTHESIS WITH ASSUMPTIONS', full.verdict);
  ok('Pasāciens leakage is WEAK or FAIL', ['WEAK', 'FAIL'].includes(full.tests.leakage.status), full.tests.leakage.status);
  ok('the next question asks a person', /^Ask/.test(PATHS[full.path].question), PATHS[full.path].question);

  const counts = countsLine(full);
  ok('the card counts add up', counts === '4 of 5 evidenced, 1 assumed', counts);

  const worker = derive(base({ firstSide: { kind: 'worker' } }));
  ok('pattern and model agree after a flip', worker.pattern === 'data as a service' && worker.model === 'Maker',
    worker.pattern + ' / ' + worker.model);
  ok('definition fail on a productised move is NOT A PLATFORM YET', verdictFor({
    definition: { status: 'FAIL' }, core: { status: 'PASS' }, first_side: { status: 'PASS' },
    leakage: { status: 'PASS' }, constraint: { status: 'PASS' }
  }, d) === 'NOT A PLATFORM YET');

  ok('an agent key cannot confirm', confirmGate('agent-key', 'user-key').ok === false);
  ok('a user key can confirm', confirmGate('user-key', 'user-key').ok === true);

  const fixture = base();
  lsSet('kill-sheet:selftest', JSON.stringify(fixture));
  ok('a refresh keeps the answers', lsGet('kill-sheet:selftest') === JSON.stringify(fixture));

  return out;
}

function renderSelfTest() {
  const results = runSelfTest();
  const pass = results.filter(r => r.ok).length;
  const html = results.map(r =>
    `${r.ok ? 'PASS' : 'FAIL'}  ${esc(r.name)}${r.detail ? '  — ' + esc(r.detail) : ''}`).join('\n');
  $('#app').innerHTML = `<section class="screen active">
    <h2>Self-test</h2>
    <pre class="selftest">${html}\n\n${pass}/${results.length} passed</pre>
  </section>`;
  $('.step').textContent = 'selftest';
}

/* ==================================================================
   Boot
================================================================== */

/* #demo opens a completed sheet, for a look at the result without filling a form. */
function demoState() {
  const s = blankState();
  s.code = 'DEMO01';
  s.demo = true;
  s.state = 'S8';
  Object.assign(s, {
    starting: 'business',
    concept: '',
    verbs: ['design', 'price', 'coordinate', 'host'],
    costly: 'coordinate',
    payer: 'host',
    asset: 'the programme library',
    firstSide: { kind: 'payer', name: 'companies' },
    costPerTxn: null,
    confirmed: true,
    testIndex: 0,
    tests: {
      definition: { answer: 'Yes', evidence: 'Removing us, providers and companies still meet', source: 'customer' },
      core: { answer: 'Complete', evidence: 'provider, package, company', source: 'records' },
      first_side: { answer: 'one', evidence: '12 companies, 4 booked twice', source: 'records' },
      leakage: { answer: 'contract', evidence: 'combined itineraries are hard to reassemble', source: 'assumption' },
      constraint: { answer: 'yes', evidence: 'fixed price removes the bespoke quote', source: 'records' }
    }
  });
  s.derived = derive(s);
  s.variation = vary(s);
  s.snapshot = snapshotOf(s.derived, s);
  return s;
}

/* The session must exist before an agent can read it, so it is created on
   open rather than when the person picks a starting point. */
function ensureRemoteSession() {
  if (!S || S.remoteOnly || S.demo) return;
  mirror('create_session', {
    p_code: S.code,
    p_starting: S.starting || 'business',
    p_user_key: USER_KEY,
    p_agent_key: S.agentKey
  });
}

function boot() {  if ((location.hash || '').replace(/^#/, '') === 'selftest') { renderSelfTest(); return; }
  if ((location.hash || '').replace(/^#/, '') === 'DEMO01') {
    S = demoState();
    USER_KEY = null;
    bindStatic();
    show('result');
    return;
  }
  S = loadState();
  USER_KEY = S.remoteOnly ? null : ensureUserKey(S.code);
  bindStatic();
  ensureRemoteSession();
  show(resumeScreen());
  initSync();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
