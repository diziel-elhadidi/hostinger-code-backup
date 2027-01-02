'use strict';
// السند القانوني للعربية — منفصل تمامًا عن الإدارة في السوفت.
// قرار محمد 2026-12-15: «ورق الحكومة غير الإدارة في السوفت».
//   managed_by      = صلاحية عرض وإدارة داخل ديزل. علاقة داخلية، لا سلطة تعاقد.
//   legal_authority = رخصة باسمه أو توكيل شهر عقاري. هو الذي يمكّن أحدًا من التعاقد.
// معيار الاعتماد: اسم الرخصة = اسم صاحب الحساب (بمطابقة عربي متسامحة)، أو توكيل شهر عقاري بالإدارة.
// توكيل البيع يُسجل ويُعلَّم ويُرفع للأدمن، ولا يُحسب سندًا. التوكيل العرفي ليس سندًا.
const D = require('./db');
const AL = require('./actionlog');

const BASIS = { licence: 'licence_name', poa: 'poa', none: 'none' };
const STATE = { verified: 'verified', pending: 'pending_review', flagged: 'flagged', unverified: 'unverified' };
const SCOPE = { management: 'management', sale: 'sale' };
const U = (v) => String(v == null ? '' : v).toUpperCase();
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
const now = () => new Date().toISOString();
const alog = (o) => { try { AL.log(o); } catch (e) { console.error('ALOG truck_authority:', e && e.message); } };
const bump = () => { try { if (typeof D.bump === 'function') D.bump(); } catch (e) {} };

function addCol(table, name, type) {
  try {
    const has = D.db.prepare('PRAGMA table_info(' + table + ')').all().some((c) => c.name === name);
    if (!has) D.db.exec('ALTER TABLE ' + table + ' ADD COLUMN ' + name + ' ' + type);
  } catch (e) { console.error('addCol ' + table + '.' + name + ':', e.message); }
}
function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS truck_authority (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    truck TEXT NOT NULL UNIQUE,
    managed_by_user INTEGER,
    managed_since TEXT,
    basis TEXT DEFAULT 'none',
    verified INTEGER DEFAULT 0,
    state TEXT DEFAULT 'unverified',
    verified_by TEXT,
    verified_at TEXT,
    account_name TEXT,
    licence_name TEXT,
    name_state TEXT,
    poa_doc_id INTEGER,
    poa_notary TEXT,
    poa_scope TEXT,
    poa_number TEXT,
    poa_agent_code TEXT,
    note TEXT,
    updated_at TEXT)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS truck_poa (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    truck TEXT NOT NULL,
    doc_id INTEGER,
    notary TEXT,
    scope TEXT NOT NULL,
    number TEXT,
    granted_by TEXT,
    agent_code TEXT,
    note TEXT,
    created_at TEXT,
    created_by TEXT)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS ix_truck_poa_truck ON truck_poa(truck, id DESC)');
  addCol('truck_poa', 'agent_code', 'TEXT');
  addCol('truck_authority', 'poa_agent_code', 'TEXT');
}
ensure();

// مطابقة الأسماء العربي: همزات · تشكيل · تطويل · ى/ي · ة/ه · «ال» التعريف · مسافات · ترتيب
function normTokens(s) {
  let t = String(s == null ? '' : s).trim();
  t = t.replace(/[\u064B-\u0652\u0670\u0640]/g, '');
  t = t.replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ئ/g, 'ي').replace(/ؤ/g, 'و').replace(/ة/g, 'ه');
  t = t.replace(/[^\p{L}\p{N}\s]/gu, ' ');
  t = t.replace(/(^|\s)(عبد|ابو|أبو|ام|أم|بن)ال/g, '$1$2 ال');
  t = t.replace(/\s+/g, ' ').trim();
  return t.split(' ').filter(Boolean).map((w) => (w.length > 3 && w.indexOf('ال') === 0 ? w.slice(2) : w));
}
function nameMatch(a, b) {
  const ta = normTokens(a), tb = normTokens(b);
  if (!ta.length || !tb.length) return { state: 'different', a: ta, b: tb };
  const ja = ta.join(''), jb = tb.join('');
  const sa = ta.slice().sort().join('|'), sb = tb.slice().sort().join('|');
  if (ja === jb || sa === sb) return { state: 'exact', a: ta, b: tb };
  const setA = new Set(ta), setB = new Set(tb);
  let common = 0;
  for (const w of setA) if (setB.has(w)) common++;
  const jaccard = common / (setA.size + setB.size - common);
  const subset = [...setA].every((w) => setB.has(w)) || [...setB].every((w) => setA.has(w));
  if (subset || jaccard >= 0.5) return { state: 'partial', a: ta, b: tb, jaccard: Math.round(jaccard * 100) / 100 };
  return { state: 'different', a: ta, b: tb, jaccard: Math.round(jaccard * 100) / 100 };
}

function currentAgent(truck) {
  try { return String(require('./linking').activeAgentOf(String(truck || '')) || ''); } catch (e) { return ''; }
}

const rowOf = (truck) => D.db.prepare('SELECT * FROM truck_authority WHERE UPPER(truck)=?').get(U(truck)) || null;
const poaOf = (truck) => D.db.prepare('SELECT * FROM truck_poa WHERE UPPER(truck)=? ORDER BY id DESC LIMIT 1').get(U(truck)) || null;

function upsert(truck, patch) {
  const cur = rowOf(truck);
  const ts = now();
  if (!cur) {
    D.db.prepare(`INSERT INTO truck_authority(truck, managed_by_user, managed_since, basis, verified, state, verified_by, verified_at, account_name, licence_name, name_state, poa_doc_id, poa_notary, poa_scope, poa_number, poa_agent_code, note, updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(U(truck), patch.managed_by_user == null ? null : patch.managed_by_user, patch.managed_since || null,
      patch.basis || BASIS.none, patch.verified ? 1 : 0, patch.state || STATE.unverified, patch.verified_by || null, patch.verified_at || null,
      patch.account_name || null, patch.licence_name || null, patch.name_state || null, patch.poa_doc_id == null ? null : patch.poa_doc_id,
      patch.poa_notary || null, patch.poa_scope || null, patch.poa_number || null, patch.poa_agent_code || null, patch.note || null, ts);
  } else {
    D.db.prepare(`UPDATE truck_authority SET managed_by_user=?, managed_since=?, basis=?, verified=?, state=?, verified_by=?, verified_at=?, account_name=?, licence_name=?, name_state=?, poa_doc_id=?, poa_notary=?, poa_scope=?, poa_number=?, poa_agent_code=?, note=?, updated_at=? WHERE id=?`)
      .run(patch.managed_by_user == null ? cur.managed_by_user : patch.managed_by_user, patch.managed_since || cur.managed_since,
      patch.basis || BASIS.none, patch.verified ? 1 : 0, patch.state || STATE.unverified, patch.verified_by || null, patch.verified_at || null,
      patch.account_name || null, patch.licence_name || null, patch.name_state || null, patch.poa_doc_id == null ? null : patch.poa_doc_id,
      patch.poa_notary || null, patch.poa_scope || null, patch.poa_number || null, (patch.poa_agent_code == null ? cur.poa_agent_code : patch.poa_agent_code), patch.note || null, ts, cur.id);
  }
  bump();
  return rowOf(truck);
}

// الإدارة في السوفت — ليست سلطة تعاقد
function setManaged(truck, userId, actor) {
  const t = D.getRow('trucks', String(truck || '')); if (!t) return null;
  const r = upsert(t.code, { managed_by_user: userId == null ? null : Number(userId), managed_since: now() });
  alog({ action: 'truck_managed_set', entity: 'trucks', entity_id: t.code, after: { managed_by_user: userId }, username: actor && actor.username, role: actor && actor.role, surface: 'dashboard' });
  return r;
}

// تسجيل توكيل — إدارة أو بيع. البيع يُسجل ويُعلَّم ولا يُحسب سندًا.
function addPoa(truck, body, actor) {
  const t = D.getRow('trucks', String(truck || '')); if (!t) return null;
  const scope = String(body.scope || '') === SCOPE.sale ? SCOPE.sale : (String(body.scope || '') === SCOPE.management ? SCOPE.management : null);
  if (!scope) { const e = new Error('نطاق التوكيل لازم يكون إدارة أو بيع'); e.code = 'POA_SCOPE'; throw e; }
  const notary = clip(body.notary, 120);
  if (!notary) { const e = new Error('التوكيل لازم يكون موثّق في الشهر العقاري — اكتب مكتب الشهر العقاري'); e.code = 'POA_NOTARY'; throw e; }
  const agentCode = clip(body.agent_code, 40) || currentAgent(t.code);
  const id = Number(D.db.prepare('INSERT INTO truck_poa(truck,doc_id,notary,scope,number,granted_by,agent_code,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(U(t.code), body.doc_id == null ? null : Number(body.doc_id), notary, scope, clip(body.number, 60) || null, clip(body.granted_by, 120) || null, agentCode || null, clip(body.note, 300) || null, now(), actor && actor.username).lastInsertRowid);
  alog({ action: 'truck_poa_add', entity: 'trucks', entity_id: t.code, after: { poa_id: id, scope: scope, notary: notary }, username: actor && actor.username, role: actor && actor.role, surface: 'dashboard' });
  const cur = rowOf(t.code) || {};
  const patch = { poa_doc_id: body.doc_id == null ? null : Number(body.doc_id), poa_notary: notary, poa_scope: scope, poa_number: clip(body.number, 60) || null, poa_agent_code: agentCode || null };
  if (scope === SCOPE.sale) {
    patch.state = STATE.flagged;
    patch.verified = 0;
    patch.basis = BASIS.none;
    patch.note = 'توكيل بيع — ميتحسبش سند. اتعلّم واترفع للأدمن.';
    if (cur.basis === BASIS.poa) { patch.basis = BASIS.none; }
  }
  bump();
  return { poa_id: id, scope: scope, row: upsert(t.code, patch) };
}

// الفحص: اسم الرخصة مقابل اسم صاحب الحساب، وإلا توكيل شهر عقاري بالإدارة
function evaluate(truck, opts, actor) {
  const t = D.getRow('trucks', String(truck || '')); if (!t) return null;
  const accountName = clip(opts && opts.account_name, 160);
  const licenceName = clip(opts && opts.licence_name, 160);
  const m = nameMatch(licenceName, accountName);
  const poa = poaOf(t.code);
  const patch = { account_name: accountName, licence_name: licenceName, name_state: m.state };
  if (m.state === 'exact') {
    patch.basis = BASIS.licence;
    patch.verified = 1;
    patch.state = STATE.verified;
    patch.verified_by = (actor && actor.username) || 'system';
    patch.verified_at = now();
    patch.note = 'اسم الرخصة مطابق لاسم صاحب الحساب';
  } else if (m.state === 'partial') {
    patch.basis = BASIS.none;
    patch.verified = 0;
    patch.state = STATE.pending;
    patch.verified_by = null;
    patch.verified_at = null;
    patch.note = 'الاسم قريب غير مطابق — يحتاج مراجعة يدوية بسبب مكتوب';
  } else if (poa && poa.scope === SCOPE.management && (!poa.agent_code || !currentAgent(t.code) || String(poa.agent_code) === currentAgent(t.code))) {
    patch.basis = BASIS.poa;
    patch.verified = 1;
    patch.state = STATE.verified;
    patch.verified_by = (actor && actor.username) || 'system';
    patch.verified_at = now();
    patch.poa_doc_id = poa.doc_id;
    patch.poa_notary = poa.notary;
    patch.poa_scope = poa.scope;
    patch.poa_number = poa.number;
    patch.note = 'الاسم مختلف — السند توكيل شهر عقاري بالإدارة';
  } else if (poa && poa.scope === SCOPE.management && poa.agent_code && currentAgent(t.code) && String(poa.agent_code) !== currentAgent(t.code)) {
    patch.basis = BASIS.none;
    patch.verified = 0;
    patch.state = STATE.unverified;
    patch.note = 'التوكيل مكتوب لوكيل تاني — الوكيل اتغيّر فالسند بلا قيمة';
  } else if (poa && poa.scope === SCOPE.sale) {
    patch.basis = BASIS.none;
    patch.verified = 0;
    patch.state = STATE.flagged;
    patch.note = 'الاسم مختلف والتوكيل بيع — ميتحسبش سند، اترفع للأدمن';
  } else {
    patch.basis = BASIS.none;
    patch.verified = 0;
    patch.state = STATE.unverified;
    patch.note = 'الاسم مختلف ومفيش توكيل شهر عقاري بالإدارة';
  }
  const r = upsert(t.code, patch);
  alog({ action: 'truck_authority_eval', entity: 'trucks', entity_id: t.code, after: { state: patch.state, basis: patch.basis, name_state: m.state }, username: actor && actor.username, role: actor && actor.role, surface: 'dashboard' });
  return { row: r, match: m };
}

function view(truck) {
  const r = rowOf(truck);
  if (!r) return { truck: U(truck), basis: BASIS.none, verified: false, state: STATE.unverified, name_state: null, managed_by_user: null, managed_since: null, poa: null, note: null };
  const curAg = currentAgent(r.truck);
  const poaState = !r.poa_scope ? 'none' : (r.poa_agent_code && curAg && String(r.poa_agent_code) !== curAg ? 'none' : (r.poa_scope === SCOPE.sale ? 'sale' : 'valid'));
  const poa = r.poa_scope ? { doc_id: r.poa_doc_id, notary: r.poa_notary, scope: r.poa_scope, number: r.poa_number, agent_code: r.poa_agent_code || null, state: poaState } : null;
  const stillValid = Number(r.verified) === 1 && !(r.basis === BASIS.poa && poaState === 'none');
  return {
    truck: r.truck, basis: stillValid ? (r.basis || BASIS.none) : BASIS.none, verified: stillValid, state: stillValid ? (r.state || STATE.verified) : (r.basis === BASIS.poa && poaState === 'none' ? STATE.unverified : (r.state || STATE.unverified)),
    name_state: r.name_state || null, account_name: r.account_name || null, licence_name: r.licence_name || null,
    managed_by_user: r.managed_by_user == null ? null : Number(r.managed_by_user), managed_since: r.managed_since || null,
    poa: poa, verified_by: r.verified_by || null, verified_at: r.verified_at || null, note: r.note || null
  };
}

// الحارس: أي مسار يعقد على المركبة يتحقق من السند القانوني، لا من الإدارة في السوفت
function guard(truck) {
  const v = view(truck);
  if (v.verified && (v.basis === BASIS.licence || v.basis === BASIS.poa)) return { ok: true, basis: v.basis, state: v.state };
  return { ok: false, basis: v.basis, state: v.state, reason: v.note || 'لا سند قانوني معتمد لهذه المركبة' };
}

// الحارس على المسارات التي تُنشئ التزامًا تعاقديًا أو ماليًا.
// المالك على عربيته دايمًا عنده سند. الموظفون بيعملوا الشغل الداخلي. الحارس بيقف للوكيل بس.
function gateFor(u, truck) {
  const tr = String(truck || '').trim();
  if (!tr) return { ok: true, skipped: 'no_truck' };
  if (!u) return { ok: true, skipped: 'no_user' };
  const role = String(u.role || '');
  try {
    const pc0 = String(u.party || '');
    // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): عضو الفريق على حساب المالك مش «المالك» هنا.
    // السند القانوني للمالك نفسه؛ العضو بيعقد باسمه بس لو المالك فوّضه «إدارة العربية كاملة».
    let _member = false;
    try { _member = (JSON.parse((u && u.perms) || '{}') || {}).member === true; } catch (e) { _member = false; }
    const t = pc0 ? D.db.prepare('SELECT COALESCE(supplier,owner1) AS owner1, owner2 FROM trucks WHERE UPPER(code)=?').get(U(tr)) : null;   // OWNER-ONE-FIELD: العمود الأساسي
    if (!_member && t && [t.owner1, t.owner2].map((x) => String(x || '')).indexOf(pc0) >= 0) return { ok: true, why: 'owner' };
    if (_member) {
      let _ok = false;
      try { _ok = require('./ownerdelegation').canOn(u, 'truck_manage', { truck: tr }).ok; } catch (e) { _ok = false; }
      if (_ok) return { ok: true, why: 'delegated_truck_manage' };
      return { ok: false, reason: 'التعاقد على العربية لصاحب الحساب أو اللي المالك فوّضه بإدارتها — كلّم صاحب الحساب.' };
    }
  } catch (e) {}
  if (require('./roles').roleIn(u, ['admin', 'executive', 'operations', 'ops_mgr'])) return { ok: true, why: 'staff' };
  const ag = currentAgent(tr);
  if (!ag || String(u.party || '') !== String(ag)) return { ok: true, skipped: 'not_agent' };
  const g = guard(tr);
  if (g.ok) return { ok: true, why: 'authority_' + g.basis };
  return { ok: false, reason: 'لا سند قانوني معتمد لهذه المركبة — يمكنك رؤيتها فقط ولا تعقد عليها. (' + (g.reason || '') + ')' };
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (!p || p[0] !== 'truck-authority') return false;
  if (!u) throw forbid('سجّل الدخول');
  const truckCode = p[1] ? decodeURIComponent(p[1]) : null;
  if (!truckCode) throw nf();
  if (method === 'GET' && !p[2]) return send(res, 200, view(truckCode)), true;
  const isStaff = require('./roles').roleIn(u, ['admin', 'operations', 'ops_mgr']) || require('./itperms').isOwner(u);
  if (method === 'POST' && p[2] === 'managed') {
    if (!isStaff) throw forbid('الإدارة في السوفت للأدمن والتشغيل');
    const b = await readBody(req);
    const r = setManaged(truckCode, b.user_id == null ? null : Number(b.user_id), { username: u.username, role: u.role });
    if (!r) throw nf('العربية غير موجودة');
    return send(res, 200, view(truckCode)), true;
  }
  if (method === 'POST' && p[2] === 'poa') {
    if (!isStaff) throw forbid('تسجيل التوكيل للأدمن والتشغيل');
    const b = await readBody(req);
    let out = null;
    try { out = addPoa(truckCode, b, { username: u.username, role: u.role }); } catch (e) { throw bad(e.message); }
    if (!out) throw nf('العربية غير موجودة');
    return send(res, 200, Object.assign({ poa_id: out.poa_id, scope: out.scope }, view(truckCode))), true;
  }
  if (method === 'POST' && p[2] === 'evaluate') {
    if (!isStaff) throw forbid('فحص السند للأدمن والتشغيل');
    const b = await readBody(req);
    const out = evaluate(truckCode, b, { username: u.username, role: u.role });
    if (!out) throw nf('العربية غير موجودة');
    return send(res, 200, Object.assign(view(truckCode), { match: out.match })), true;
  }
  throw nf();
}

module.exports = { route, ensure, view, guard, gateFor, evaluate, setManaged, addPoa, nameMatch, normTokens, rowOf, poaOf, currentAgent, BASIS, STATE, SCOPE };

