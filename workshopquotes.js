'use strict';
// ============================================================================
// workshopquotes.js — طلب عروض صيانة من ورش متعددة (بند «طلب عروض صيانة من ورش متعددة»)
//
// اللي كان موجود بالاسم التاني: أمر صيانة (maintorders.js — أمر ← تنفيذ ← اعتماد تكلفة ← قفل)،
// وصيانة بالكيلومترات (truckmaint.js)، ومصروف العربية من البوابة. اللي كان ناقص: **المقارنة قبل
// الاختيار** — أمر الصيانة كان بيتفتح على ورشة واحدة بسعر واحد من غير عروض.
//
// القواعد:
//   - طلب واحد (WR) بيتفتح على أكتر من ورشة، ولكل ورشة عرض مستقل (WQ).
//   - المقارنة بالتكلفة الإجمالية (قطع + مصنعية + أخرى) ومدة التنفيذ — الأرخص والأسرع معَلَّمين،
//     ومفيش اختيار تلقائي: القرار بشري.
//   - الاختيار بيفتح **أمر صيانة حقيقي** من المسار الموجود (maintorders.create) — يعني التكلفة
//     بتعدي على اعتماد مالي بشري زي أي أمر صيانة. مفيش قيد مالي تلقائي ومفيش تخطي.
//   - ورشة مش مسجلة كطرف: ينفع تتكتب بالاسم (عرض خارجي)، والاختيار بياخد الاسم زي ما هو.
//
//   GET  /api/workshop-quotes                       قايمة الطلبات
//   GET  /api/workshop-quotes/:code                 طلب + عروضه مرتبة
//   POST /api/workshop-quotes                       فتح طلب { truck, kind, description?, workshops:[كود أو اسم] }
//   POST /api/workshop-quotes/:code/submit          ورشة تقدّم عرضها { workshop|code, parts_cost, labor_cost, other_cost, lead_days?, warranty_months?, note? }
//   POST /api/workshop-quotes/:code/select          اختيار عرض { quote, reason? }
//   POST /api/workshop-quotes/:code/cancel          إلغاء الطلب { reason }
// ============================================================================
const D = require('./db');
const NT = require('./notify');

const WRITE = ['admin', 'executive', 'operations', 'ops_mgr', 'fleet_mgr', 'fleet_data', 'accountant', 'fin_mgr', 'acc_mgr'];
const READ = WRITE.concat(['reviewer', 'reports', 'data']);
// UJ-MT-05 (٣٠ ديسمبر ٢٠٢٦): الطرف (مالك/وكيل) يفتح طلب عروض ويختار على عربيته هو بس.
const PARTY_ROLES = ['portal', 'agent'];
function partySide(u) {
  if (!u) return null;
  if (u.role === 'agent') return { side: 'agent', code: u.party };
  if (u.role !== 'portal') return null;
  let type = '';
  try { const r = D.db.prepare('SELECT type FROM parties WHERE code=?').get(String(u.party || '')); type = String((r && r.type) || ''); } catch (e) {}
  return { side: (type.indexOf('وكيل') >= 0) ? 'agent' : 'owner', code: u.party };
}
function myTrucks(u) {
  const s = partySide(u); if (!s || !s.code) return [];
  try { return (require('./caracct').trucksOf(s.side, s.code) || []).map(String); } catch (e) { return []; }
}
function partyOwns(u, truck) { return myTrucks(u).indexOf(String(truck || '')) >= 0; }
// بوابة واحدة للصلاحية: موظف بصلاحية الكتابة، أو طرف على عربيته
function gate(u, truck, what) {
  if (u && WRITE.includes(u.role)) return;
  if (u && PARTY_ROLES.includes(u.role) && partyOwns(u, truck)) return;
  throw forbid(what + ': للتشغيل والأسطول، أو للطرف على عربياته هو بس');
}
// القايمة الأولى في الشاشة: الورش المسجلة كأطراف — والاسم الحر يفضل اختيار تاني واضح
function providers() {
  try {
    return D.db.prepare("SELECT code, name, phone FROM parties WHERE COALESCE(status,'') <> 'موقوف' AND (type LIKE '%ورشة%' OR type LIKE '%صيانة%') ORDER BY name LIMIT 500").all();
  } catch (e) { return []; }
}

const OPEN = 'مفتوح', CLOSED = 'مقفول', CANCELLED = 'ملغي';
const Q_WAIT = 'مطلوب', Q_GOT = 'مستلم', Q_CHOSEN = 'مختار', Q_LOST = 'مرفوض';

const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const need = (u, roles, msg) => { if (!u || !roles.includes(u.role)) throw forbid(msg); };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 300);
const num = (v) => { if (v === '' || v == null) return 0; const n = Number(String(v).replace(/,/g, '')); return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN; };
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;

D.db.exec(`CREATE TABLE IF NOT EXISTS workshop_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  truck TEXT NOT NULL,
  kind TEXT,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'مفتوح',
  maint_order TEXT,
  opened_by TEXT,
  opened_at TEXT,
  closed_at TEXT,
  close_reason TEXT,
  created_at TEXT,
  updated_at TEXT
)`);
D.db.exec(`CREATE TABLE IF NOT EXISTS workshop_quotes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  request TEXT NOT NULL,
  workshop TEXT,
  workshop_name TEXT,
  parts_cost REAL DEFAULT 0,
  labor_cost REAL DEFAULT 0,
  other_cost REAL DEFAULT 0,
  total REAL DEFAULT 0,
  lead_days INTEGER,
  warranty_months INTEGER,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'مطلوب',
  submitted_by TEXT,
  submitted_at TEXT,
  decided_by TEXT,
  decided_at TEXT,
  created_at TEXT,
  updated_at TEXT
)`);
D.db.exec('CREATE INDEX IF NOT EXISTS workshop_quotes_req ON workshop_quotes(request, status)');

function nextCode(table, prefix) {
  const r = D.db.prepare(`SELECT code FROM ${table} WHERE code LIKE '${prefix}-%' ORDER BY id DESC LIMIT 1`).get();
  const n = r ? (parseInt(String(r.code).slice(prefix.length + 1), 10) || 0) + 1 : 1;
  return prefix + '-' + String(n).padStart(4, '0');
}
// TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
function truckOf(code) { try { return D.db.prepare('SELECT code, head_plate, type FROM trucks WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } }
function req(code) { return D.db.prepare('SELECT * FROM workshop_requests WHERE code=?').get(String(code || '')) || null; }
function quotesOf(code) { return D.db.prepare('SELECT * FROM workshop_quotes WHERE request=? ORDER BY id').all(String(code || '')); }

// ---------- الترتيب (منطق نقي — بيختبر لوحده) ----------
// الأرخص أولًا (الإجمالي)، ومدة التنفيذ الأقل معَلَّمة. العرض من غير إجمالي بينزل آخر القايمة.
function rankQuotes(list) {
  const rows = (list || []).map((q) => Object.assign({}, q, { total: r2(q.total != null && q.total !== '' ? q.total : (Number(q.parts_cost) || 0) + (Number(q.labor_cost) || 0) + (Number(q.other_cost) || 0)) }));
  const got = rows.filter((q) => String(q.status) === Q_GOT || String(q.status) === Q_CHOSEN);
  const sorted = got.slice().sort((a, b) => (a.total - b.total) || ((Number(a.lead_days) || 9999) - (Number(b.lead_days) || 9999)));
  const cheapest = sorted.length ? sorted[0].total : null;
  const minLead = sorted.reduce((m, q) => (Number(q.lead_days) > 0 && (m == null || Number(q.lead_days) < m) ? Number(q.lead_days) : m), null);
  const waiting = rows.filter((q) => String(q.status) === Q_WAIT);
  const lost = rows.filter((q) => String(q.status) === Q_LOST);
  const flat = (q) => Object.assign({}, q, { rank: null, is_cheapest: false, is_fastest: false });
  // الترتيب: المستلم/المختار بالأرخص، وبعده اللي لسه ماوصلش، وفي الآخر المرفوض (تاريخ الطلب يفضل كامل)
  return sorted.map((q, i) => Object.assign({}, q, { rank: i + 1, is_cheapest: cheapest != null && q.total === cheapest, is_fastest: minLead != null && Number(q.lead_days) === minLead }))
    .concat(waiting.map(flat), lost.map(flat));
}

function openRequest(b, u) {
  const truckCode = clip(b && b.truck, 40);
  gate(u, truckCode, 'فتح طلب عروض');
  if (!truckCode) throw err('اكتب كود العربية');
  const t = truckOf(truckCode);
  if (!t) throw err('العربية ' + truckCode + ' مش موجودة في الأسطول');
  const list = Array.isArray(b && b.workshops) ? b.workshops.map((x) => clip(x, 120)).filter(Boolean) : [];
  if (!list.length) throw err('اختار ورشة واحدة على الأقل');
  if (list.length > 20) throw err('٢٠ ورشة أقصى في الطلب');
  const code = nextCode('workshop_requests', 'WR');
  D.db.prepare('INSERT INTO workshop_requests(code,truck,kind,description,status,opened_by,opened_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(code, truckCode, clip(b && b.kind, 80) || null, clip(b && b.description, 500) || null, OPEN, (u && u.username) || null, D.now(), D.now(), D.now());
  for (const w of list) {
    // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
    const p = (() => { try { return D.db.prepare('SELECT code,name FROM parties WHERE code=?').get(w); } catch (e) { return null; } })();
    const qc = nextCode('workshop_quotes', 'WQ');
    D.db.prepare('INSERT INTO workshop_quotes(code,request,workshop,workshop_name,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)')
      .run(qc, code, p ? p.code : null, p ? p.name : w, Q_WAIT, D.now(), D.now());
    if (p) { try { const ids = NT.party(p.code); if (ids && ids.length) NT.safe(() => NT.notify(ids, { title: 'طلب عرض صيانة: ' + truckCode, title_en: 'Maintenance quote request: ' + truckCode, body: (clip(b && b.kind, 80) || 'صيانة') + ' — ' + (clip(b && b.description, 120) || '') + '. قدّم عرضك في شاشة عروض الورش.', body_en: 'Please submit your quote.', url: '/portal/#/workshop-quotes', type: 'maint', tag: 'wq-' + qc }), { module: 'workshopquotes', ref: 'wq-' + qc }); } catch (e) { require('./notifyfail').record({ module: 'workshopquotes', ref: 'wq-' + qc }, e); } }
  }
  try { D.audit((u && u.username) || 'system', 'workshop_request_open', 'trucks', truckCode, { code, workshops: list.length }); } catch (e) { }
  return Object.assign(req(code), { quotes: quotesOf(code) });
}

function submit(code, b, u) {
  const R = req(code); if (!R) throw nf('طلب عروض الصيانة غير موجود');
  gate(u, R.truck, 'تقديم عرض');
  if (String(R.status) !== OPEN) throw err('الطلب ' + R.code + ' حالته «' + R.status + '» — مش مفتوح');
  const key = clip(b && (b.code || b.workshop), 120);
  if (!key) throw err('اكتب كود عرض الورشة أو كود الورشة');
  const q = quotesOf(R.code).find((x) => String(x.code) === key || String(x.workshop) === key) || null;
  if (!q) throw nf('عرض الورشة غير موجود في الطلب ده');
  if (String(q.status) !== Q_WAIT) throw err('عرض ' + q.code + ' حالته «' + q.status + '» — اتقدّم خلاص');
  const parts = num(b && b.parts_cost), labor = num(b && b.labor_cost), other = num(b && b.other_cost);
  for (const [k, v] of [['قطع الغيار', parts], ['المصنعية', labor], ['أخرى', other]]) if (!Number.isFinite(v) || v < 0) throw err('تكلفة ' + k + ' غير صحيحة');
  const total = r2(parts + labor + other);
  if (total <= 0) throw err('الإجمالي لازم يكون أكبر من صفر');
  const lead = b && b.lead_days != null && b.lead_days !== '' ? Math.max(0, Math.trunc(num(b.lead_days))) : null;
  const war = b && b.warranty_months != null && b.warranty_months !== '' ? Math.max(0, Math.trunc(num(b.warranty_months))) : null;
  D.db.prepare("UPDATE workshop_quotes SET parts_cost=?, labor_cost=?, other_cost=?, total=?, lead_days=?, warranty_months=?, note=?, status=?, submitted_by=?, submitted_at=?, updated_at=? WHERE code=?")
    .run(parts, labor, other, total, lead, war, clip(b && b.note, 400) || null, Q_GOT, (u && u.username) || null, D.now(), D.now(), q.code);
  D.db.prepare('UPDATE workshop_requests SET updated_at=? WHERE code=?').run(D.now(), R.code);
  try { D.audit((u && u.username) || 'system', 'workshop_quote_submit', 'trucks', R.truck, { request: R.code, quote: q.code, total }); } catch (e) { }
  return Object.assign(req(R.code), { quotes: rankQuotes(quotesOf(R.code)) });
}

function card(code) {
  const R = req(code); if (!R) throw nf('طلب عروض الصيانة غير موجود');
  return Object.assign({}, R, { quotes: rankQuotes(quotesOf(R.code)) });
}

function select(code, b, u) {
  const R = req(code); if (!R) throw nf('طلب عروض الصيانة غير موجود');
  gate(u, R.truck, 'اختيار عرض');
  if (String(R.status) !== OPEN) throw err('الطلب ' + R.code + ' حالته «' + R.status + '» — مقفول');
  const key = clip(b && b.quote, 60);
  if (!key) throw err('اختار العرض اللي هيتنفّذ');
  const q = quotesOf(R.code).find((x) => String(x.code) === key) || null;
  if (!q) throw nf('العرض غير موجود في الطلب ده');
  if (String(q.status) !== Q_GOT) throw err('العرض ' + q.code + ' لسه مااتقدّمش أو اتقرر خلاص');
  const MO = require('./maintorders');
  const mo = MO.create({
    truck: R.truck, kind: R.kind || 'صيانة', description: R.description || ('طلب عروض ' + R.code),
    vendor: q.workshop || null, vendor_name: q.workshop_name || null,
    parts_cost: q.parts_cost, labor_cost: q.labor_cost, other_cost: q.other_cost,
    note: 'من طلب عروض الورش ' + R.code + ' — عرض ' + q.code + (q.lead_days ? ' — تنفيذ ' + q.lead_days + ' يوم' : ''),
  }, u);
  D.db.prepare("UPDATE workshop_quotes SET status=?, decided_by=?, decided_at=?, updated_at=? WHERE code=?").run(Q_CHOSEN, (u && u.username) || null, D.now(), D.now(), q.code);
  for (const other of quotesOf(R.code)) if (other.code !== q.code && String(other.status) === Q_GOT) D.db.prepare("UPDATE workshop_quotes SET status=?, decided_by=?, decided_at=?, updated_at=? WHERE code=?").run(Q_LOST, (u && u.username) || null, D.now(), D.now(), other.code);
  D.db.prepare("UPDATE workshop_requests SET status=?, maint_order=?, closed_at=?, close_reason=?, updated_at=? WHERE code=?").run(CLOSED, mo.code, D.now(), clip(b && b.reason, 300) || null, D.now(), R.code);
  try { D.audit((u && u.username) || 'system', 'workshop_quote_select', 'trucks', R.truck, { request: R.code, quote: q.code, maint_order: mo.code, total: q.total }); } catch (e) { }
  // أمر الصيانة بيدخل مساره الطبيعي: تكلفته لسه محتاجة اعتماد مالي بشري
  return { request: card(R.code), maint_order: mo, next: 'أمر الصيانة ' + mo.code + ' — التكلفة محتاجة اعتماد مالي زي أي أمر صيانة' };
}

function cancel(code, b, u) {
  const R = req(code); if (!R) throw nf('طلب عروض الصيانة غير موجود');
  gate(u, R.truck, 'إلغاء الطلب');
  if (String(R.status) !== OPEN) throw err('الطلب ' + R.code + ' حالته «' + R.status + '» — مقفول');
  const why = clip(b && b.reason, 300); if (!why) throw err('اكتب سبب الإلغاء');
  D.db.prepare('UPDATE workshop_requests SET status=?, closed_at=?, close_reason=?, updated_at=? WHERE code=?').run(CANCELLED, D.now(), why, D.now(), R.code);
  for (const q of quotesOf(R.code)) if (String(q.status) === Q_WAIT) D.db.prepare('UPDATE workshop_quotes SET status=?, updated_at=? WHERE code=?').run(Q_LOST, D.now(), q.code);
  try { D.audit((u && u.username) || 'system', 'workshop_request_cancel', 'trucks', R.truck, { code: R.code, reason: why }); } catch (e) { }
  return card(R.code);
}

function list(q) {
  const o = q || {};
  let rows = D.db.prepare('SELECT * FROM workshop_requests ORDER BY id DESC LIMIT 300').all();
  if (o.status) rows = rows.filter((r) => r.status === o.status);
  if (o.truck) rows = rows.filter((r) => String(r.truck) === String(o.truck));
  return rows.map((r) => Object.assign({}, r, { quotes_count: quotesOf(r.code).length, got_count: quotesOf(r.code).filter((x) => String(x.status) !== Q_WAIT).length }));
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'workshop-quotes') return false;
  if (!u) throw forbid('محتاج تسجيل دخول');
  if (!READ.includes(u.role) && !PARTY_ROLES.includes(u.role)) throw forbid('عروض الورش للتشغيل والأسطول والحسابات والإدارة');
  if (method === 'GET' && p[1] === 'providers') { send(ctx.res, 200, { providers: providers(), note: 'الورش المسجلة كأطراف. الاسم الحر اختيار تاني في نفس الشاشة.' }); return true; }
  if (method === 'GET' && !p[1]) {
    const q = ctx.url && ctx.url.searchParams;
    let rows = list({ status: q && q.get('status'), truck: q && q.get('truck') });
    if (partySide(u)) { const mine = myTrucks(u); rows = rows.filter((r) => mine.indexOf(String(r.truck)) >= 0); }
    send(ctx.res, 200, { rows }); return true;
  }
  if (method === 'GET' && p[1]) { send(ctx.res, 200, card(decodeURIComponent(p[1]))); return true; }
  if (method === 'POST' && !p[1]) { send(ctx.res, 200, openRequest(await readBody(ctx.req), u)); return true; }
  if (method === 'POST' && p[1] && p[2] === 'submit') { send(ctx.res, 200, submit(decodeURIComponent(p[1]), await readBody(ctx.req), u)); return true; }
  if (method === 'POST' && p[1] && p[2] === 'select') { send(ctx.res, 200, select(decodeURIComponent(p[1]), await readBody(ctx.req), u)); return true; }
  if (method === 'POST' && p[1] && p[2] === 'cancel') { send(ctx.res, 200, cancel(decodeURIComponent(p[1]), await readBody(ctx.req), u)); return true; }
  return false;
}

module.exports = { route, openRequest, submit, select, cancel, card, list, rankQuotes, quotesOf, req, providers, partySide, myTrucks, partyOwns, OPEN, CLOSED, CANCELLED, Q_WAIT, Q_GOT, Q_CHOSEN, Q_LOST, WRITE, READ, PARTY_ROLES };
