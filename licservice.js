'use strict';
// ============================================================================
// licservice.js — خدمة رخصة العربية: طلب من المالك + سعر معلن قبل الطلب
// بنود: 2887 (المالك يطلب ترخيص/تجديد عربيته من التطبيق) · 2884 (سعر الخدمة — الرسوم + أجر ديزل — معلن قبل الطلب)
//
// القواعد:
//  • السعر من الإعدادات فقط (lic_fee_<service>_gov · lic_fee_<service>_dizel) — مفيش رقم مكتوب هنا.
//  • خدمة مش مسعّرة = الطلب مرفوض (409) برسالة «السعر مش محدد». مفيش تخمين ومفيش صفر مخفي.
//  • السعر بيتجمّد على الطلب وقت إنشائه: تغيير الإعداد بعد كده مايغيّرش طلب قديم ولا فاتورة قديمة.
//  • الملكية: المالك/الوكيل بيطلب لعربية من عربياته بس (trucks.owner1/owner2 + truck_owner_links).
// ============================================================================
const D = require('./db');
const AL = require('./actionlog');

const SERVICES = { issue: 'إصدار رخصة', renew: 'تجديد رخصة', transfer: 'نقل ملكية' };
const REQ_ROLES = ['portal', 'agent', 'admin'];
const DECIDE_ROLES = ['operations', 'ops_mgr', 'admin'];
const ST = { pending: 'تحت المراجعة', approved: 'معتمد', rejected: 'مرفوض', cancelled: 'ملغي', done: 'منفّذ' };
const CUR = 'EGP';

const N = (v) => { const n = Number(String(v == null ? '' : v).replace(/[,٬\s]/g, '')); return isFinite(n) ? n : 0; };
const r2 = (v) => Math.round((N(v) + Number.EPSILON) * 100) / 100;
const now = () => D.now();
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
const alog = (o) => { try { AL.log(o); } catch (e) { console.error('ALOG lic_service:', e && e.message); } };

let _ready = false;
function ensure() {
  if (_ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS lic_service_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    truck TEXT NOT NULL,
    party TEXT,
    service TEXT NOT NULL,
    gov_fee REAL NOT NULL DEFAULT 0,
    dizel_fee REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'EGP',
    status TEXT NOT NULL DEFAULT 'pending',
    note TEXT,
    requested_by TEXT, requested_at TEXT,
    decided_by TEXT, decided_at TEXT, reject_reason TEXT,
    ops_code TEXT,
    gov_status TEXT DEFAULT 'none',
    gov_receipt TEXT, gov_receipt_amount REAL,
    gov_approved_amount REAL, gov_approved_by TEXT, gov_approved_at TEXT,
    gov_markup_pct REAL DEFAULT 0,
    is_test INTEGER DEFAULT 0,
    created_at TEXT, updated_at TEXT)`);
  // 2026-12-31 (قرار محمد): المصروف الحكومي مرفق صورة + اعتماد + نسبة من الإعدادات.
  for (const c of ['gov_status TEXT DEFAULT \'none\'', 'gov_receipt TEXT', 'gov_receipt_amount REAL',
    'gov_approved_amount REAL', 'gov_approved_by TEXT', 'gov_approved_at TEXT', 'gov_markup_pct REAL DEFAULT 0']) {
    try { D.db.exec('ALTER TABLE lic_service_requests ADD COLUMN ' + c); } catch (e) { /* موجود */ }
  }
  D.db.exec('CREATE INDEX IF NOT EXISTS ix_lic_service_truck ON lic_service_requests(truck, id DESC)');
  D.db.exec('CREATE INDEX IF NOT EXISTS ix_lic_service_party ON lic_service_requests(party, status)');
  _ready = true;
}
ensure();

const key = (service, kind) => 'lic_fee_' + String(service) + '_' + kind;

// السعر المعلن لخدمة — من الإعدادات، وصفر مكتوب لو مش مسعّرة (priced=false)
function quote(service) {
  const s = String(service || '');
  if (!SERVICES[s]) { const e = new Error('نوع خدمة غير معروف'); e.status = 400; throw e; }
  const S = D.getSettings() || {};
  const gov = r2(S[key(s, 'gov')]), dz = r2(S[key(s, 'dizel')]);
  return {
    service: s, label: SERVICES[s],
    gov_fee: gov, dizel_fee: dz, total: r2(gov + dz),
    currency: CUR, priced: (gov > 0 || dz > 0),
    // 2026-12-31 (قرار محمد): قبل الطلب مفيش رقم ثابت — التفاوض مع المندوب اللي بينفّذ،
    // والإدارة تحدد المبلغ لكل طلب. gov = ٠ افتراضيًا لحد ما إيصال حقيقي يتعتمد.
    pricing: (gov > 0 || dz > 0) ? 'fixed' : 'negotiation',
    note: (gov > 0 || dz > 0) ? null : 'حسب التفاوض مع المندوب — الإدارة تحدد المبلغ لكل طلب',
    gov_note: 'الرسوم الحكومية بتتسجل بإيصال مصوّر واعتماد الإدارة، مش رقم مقدّم',
  };
}
function quoteAll() { return Object.keys(SERVICES).map((s) => quote(s)); }

// عربيات الطرف — نفس مصدر opsaccept (أعمدة العربية + روابط المالك النشطة)
function trucksOf(partyCode) {
  const p = String(partyCode || '').trim(); if (!p) return [];
  const out = new Set();
  try { for (const r of D.db.prepare('SELECT code FROM trucks WHERE owner1=? OR owner2=?').all(p, p)) out.add(String(r.code)); } catch (e) { }
  try { for (const r of D.db.prepare("SELECT truck FROM truck_owner_links WHERE owner_party=? AND status='نشط'").all(p)) out.add(String(r.truck)); } catch (e) { }
  return [...out];
}
function canRequest(u, truck) {
  const role = String((u && u.role) || '');
  if (role === 'admin') return true;
  if (REQ_ROLES.indexOf(role) === -1) return false;
  return trucksOf(u && u.party).map(String).indexOf(String(truck)) !== -1;
}

function view(row) {
  if (!row) return null;
  return {
    id: row.id, truck: row.truck, service: row.service, label: SERVICES[row.service] || row.service,
    gov_fee: r2(row.gov_fee), dizel_fee: r2(row.dizel_fee), total: r2(row.total), currency: row.currency,
    status: row.status, status_label: ST[row.status] || row.status,
    note: row.note || '', requested_by: row.requested_by, requested_at: row.requested_at,
    decided_by: row.decided_by, decided_at: row.decided_at, reject_reason: row.reject_reason || '',
    // 2026-12-31: المصروف الحكومي — صورة + اعتماد + نسبة (العميل مابيشوفش غير المعتمد)
    gov_status: row.gov_status || 'none', gov_receipt: row.gov_receipt || '',
    gov_receipt_amount: r2(row.gov_receipt_amount), gov_approved_amount: r2(row.gov_approved_amount),
    gov_approved_by: row.gov_approved_by || '', gov_approved_at: row.gov_approved_at || '',
    gov_markup_pct: r2(row.gov_markup_pct), pricing: (r2(row.dizel_fee) > 0 || r2(row.gov_fee) > 0) ? 'fixed' : 'negotiation',
  };
}

// إنشاء الطلب — السعر بيتجمّد هنا. مش مسعّرة ⇒ 409.
function request(truck, service, opts) {
  ensure(); opts = opts || {};
  const t = String(truck || '').trim();
  const q = quote(service);
  // 2026-12-31 (قرار محمد): مفيش رفض لأن الخدمة «مش مسعّرة». الطلب بيتفتح،
  // والأجر بيتحدد بالتفاوض مع المندوب، والرسوم الحكومية بإيصال معتمد.
  // gov_fee بيفضل ٠ لحد اعتماد الإيصال — عشان مايدخلش حساب العميل من غير اعتماد.
  const govStart = 0;
  const dup = D.db.prepare("SELECT * FROM lic_service_requests WHERE truck=? AND service=? AND status='pending' ORDER BY id DESC LIMIT 1").get(t, q.service);
  if (dup) return { ok: true, existing: true, request: view(dup), quote: q };
  const at = now();
  const info = D.db.prepare('INSERT INTO lic_service_requests(truck,party,service,gov_fee,dizel_fee,total,currency,status,note,requested_by,requested_at,is_test,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(t, clip(opts.party, 40) || null, q.service, govStart, q.dizel_fee, r2(govStart + q.dizel_fee), q.currency, 'pending',
      clip(opts.note, 400) || null, clip(opts.actor, 60) || null, at, 0, at, at);
  const row = D.db.prepare('SELECT * FROM lic_service_requests WHERE id=?').get(Number(info.lastInsertRowid));
  alog({ actor: opts.actor, action: 'lic_service_request', entity: 'trucks', ref: t, detail: { service: q.service, total: q.total } });
  return { ok: true, existing: false, request: view(row), quote: q, negotiable: !q.priced };
}

// ---------------------------------------------------------------------------
// 2026-12-31 (قرار محمد): أجر ديزل = تفاوض (الإدارة تحدد لكل طلب) ·
// الرسوم الحكومية = إيصال مصوّر + اعتماد + نسبة من الإعدادات (افتراضي ٠).
// من غير اعتماد: المصروف مايتحسبش ولا يدخل حساب العميل.
// ---------------------------------------------------------------------------
const MARKUP_KEY = 'lic_gov_markup_pct';
function markupPct() { const S = D.getSettings() || {}; const v = N(S[MARKUP_KEY]); return v > 0 ? v : 0; }

function _row(id) { ensure(); const r = D.db.prepare('SELECT * FROM lic_service_requests WHERE id=?').get(Number(id)); if (!r) { const e = new Error('الطلب مش موجود'); e.status = 404; throw e; } return r; }
function _recalc(id, patch) {
  const r = _row(id);
  const gov = patch.gov_fee != null ? r2(patch.gov_fee) : r2(r.gov_fee);
  const dz = patch.dizel_fee != null ? r2(patch.dizel_fee) : r2(r.dizel_fee);
  const total = r2(gov + dz);
  D.db.prepare('UPDATE lic_service_requests SET gov_fee=?, dizel_fee=?, total=?, updated_at=? WHERE id=?').run(gov, dz, total, now(), Number(id));
  return { before: { gov_fee: r2(r.gov_fee), dizel_fee: r2(r.dizel_fee), total: r2(r.total) }, after: { gov_fee: gov, dizel_fee: dz, total: total } };
}

// تفاوض الأجر: الإدارة تحدد أجر ديزل لكل طلب (و/أو الرسوم الحكومية لو مسجلة يدويًا)
function setPrice(id, opts) {
  ensure(); opts = opts || {};
  const r = _row(id);
  if (String(r.status) !== 'pending') { const e = new Error('الطلب اتقرر — مينفعش يتسعّر'); e.status = 409; throw e; }
  const dz = opts.dizel_fee != null ? r2(opts.dizel_fee) : null;
  if (dz != null && dz < 0) { const e = new Error('الأجر مايكونش سالب'); e.status = 400; throw e; }
  const mv = _recalc(id, { dizel_fee: dz });
  alog({ username: opts.actor, action: 'lic_service_price', entity: 'trucks', entity_id: String(id), item_code: r.truck, before: mv.before, after: mv.after, detail: JSON.stringify({ service: r.service, kind: 'negotiation' }) });
  return { ok: true, request: view(_row(id)), before: mv.before, after: mv.after };
}

// المندوب يصوّر الإيصال ويحطه على الطلب — المصروف الحكومي = مرفق صورة + مبلغ مكتوب
function attachReceipt(id, opts) {
  ensure(); opts = opts || {};
  const r = _row(id);
  const file = clip(opts.file, 300);
  if (!file) { const e = new Error('صورة الإيصال مطلوبة'); e.status = 400; throw e; }
  const amt = r2(opts.amount);
  if (!(amt > 0)) { const e = new Error('مبلغ الإيصال مطلوب وأكبر من صفر'); e.status = 400; throw e; }
  D.db.prepare("UPDATE lic_service_requests SET gov_status='uploaded', gov_receipt=?, gov_receipt_amount=?, updated_at=? WHERE id=?").run(file, amt, now(), Number(id));
  alog({ username: opts.actor, action: 'lic_gov_receipt', entity: 'trucks', entity_id: String(id), item_code: r.truck, detail: JSON.stringify({ receipt_amount: amt, receipt: file }) });
  return { ok: true, request: view(_row(id)) };
}

// اعتماد الإدارة: بالمبلغ اللي في الإيصال + نسبة من الإعدادات ⇒ هنا بس بيدخل حساب العميل
function approveReceipt(id, opts) {
  ensure(); opts = opts || {};
  const r = _row(id);
  if (!r.gov_receipt) { const e = new Error('مفيش إيصال مرفوع — مفيش اعتماد'); e.status = 409; e.code = 'LIC_NO_RECEIPT'; throw e; }
  const amt = opts.amount != null ? r2(opts.amount) : r2(r.gov_receipt_amount);
  if (!(amt > 0)) { const e = new Error('مبلغ الاعتماد مطلوب'); e.status = 400; throw e; }
  const pct = opts.markup_pct != null ? N(opts.markup_pct) : markupPct();
  const gov = r2(amt * (1 + pct / 100));
  D.db.prepare("UPDATE lic_service_requests SET gov_status='approved', gov_approved_amount=?, gov_approved_by=?, gov_approved_at=?, gov_markup_pct=?, updated_at=? WHERE id=?")
    .run(amt, clip(opts.actor, 60) || null, now(), pct, now(), Number(id));
  const mv = _recalc(id, { gov_fee: gov });
  alog({ username: opts.actor, action: 'lic_gov_approve', entity: 'trucks', entity_id: String(id), item_code: r.truck, before: mv.before, after: mv.after, detail: JSON.stringify({ receipt_amount: amt, markup_pct: pct, gov_fee: gov, receipt: r.gov_receipt }) });
  return { ok: true, request: view(_row(id)), before: mv.before, after: mv.after, markup_pct: pct };
}

function list(opts) {
  ensure(); opts = opts || {};
  let sql = 'SELECT * FROM lic_service_requests WHERE 1=1', args = [];
  if (opts.party) { sql += ' AND party=?'; args.push(String(opts.party)); }
  if (opts.truck) { sql += ' AND truck=?'; args.push(String(opts.truck)); }
  if (opts.status) { sql += ' AND status=?'; args.push(String(opts.status)); }
  sql += ' ORDER BY id DESC LIMIT ' + Math.min(Number(opts.limit) || 100, 500);
  return D.db.prepare(sql).all(...args).map(view);
}

function decide(id, action, reason, actor) {
  ensure();
  const row = D.db.prepare('SELECT * FROM lic_service_requests WHERE id=?').get(Number(id));
  if (!row) { const e = new Error('الطلب غير موجود'); e.status = 404; throw e; }
  const a = String(action || '');
  const next = { approve: 'approved', reject: 'rejected', cancel: 'cancelled', done: 'done' }[a];
  if (!next) { const e = new Error('إجراء غير معروف'); e.status = 400; throw e; }
  if (row.status !== 'pending' && !(row.status === 'approved' && next === 'done')) {
    const e = new Error('الطلب ' + (ST[row.status] || row.status) + ' — مفيش تغيير'); e.status = 409; throw e;
  }
  const why = clip(reason, 300);
  if (next === 'rejected' && why.length < 5) { const e = new Error('سبب الرفض إجباري (٥ حروف على الأقل)'); e.status = 400; throw e; }
  const at = now();
  D.db.prepare('UPDATE lic_service_requests SET status=?, decided_by=?, decided_at=?, reject_reason=?, updated_at=? WHERE id=?')
    .run(next, clip(actor, 60) || null, at, next === 'rejected' ? why : null, at, Number(id));
  alog({ actor, action: 'lic_service_' + a, entity: 'trucks', ref: row.truck, detail: { id: row.id, service: row.service, reason: why || null } });
  return { ok: true, request: view(D.db.prepare('SELECT * FROM lic_service_requests WHERE id=?').get(Number(id))) };
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (!p || p[0] !== 'lic-service') return false;
  if (!u) throw forbid('سجّل الدخول');

  if (method === 'GET' && p[1] === 'quote') {
    if (p[2]) return send(res, 200, quote(decodeURIComponent(p[2]))), true;
    return send(res, 200, { services: quoteAll(), currency: CUR }), true;
  }

  if (method === 'POST' && p[1] === 'requests' && !p[2]) {
    const b = await readBody(req);
    const truck = String(b.truck || '').trim();
    if (!truck) throw bad('العربية مطلوبة');
    if (!canRequest(u, truck)) throw forbid('الطلب لعربياتك بس');
    try { return send(res, 200, request(truck, b.service, { note: b.note, actor: u.username, party: u.party })), true; }
    catch (e) { if (e.status === 409) throw e; throw bad(e.message); }   // 2884: ٤٠٩ لازم يوصل ٤٠٩ — bad() بيحوّله ٤٠٠ وده كان بيكسر القاعدة «خدمة غير مسعّرة ⇒ ٤٠٩»
  }

  if (method === 'GET' && p[1] === 'requests') {
    const isOps = DECIDE_ROLES.indexOf(String(u.role || '')) !== -1;
    return send(res, 200, { requests: list({ party: isOps ? null : u.party, truck: p[2] || null }) }), true;
  }

  if (method === 'POST' && p[1] === 'requests' && p[2] && p[3] === 'price') {
    if (DECIDE_ROLES.indexOf(String(u.role || '')) === -1) throw forbid('تسعير الخدمة للإدارة والتشغيل');
    const b = await readBody(req);
    try { return send(res, 200, setPrice(Number(p[2]), { dizel_fee: b.dizel_fee, actor: u.username })), true; }
    catch (e) { if (e.status === 409 || e.status === 404) throw e; throw bad(e.message); }
  }

  if (method === 'POST' && p[1] === 'requests' && p[2] && p[3] === 'receipt') {
    const b = await readBody(req);
    if (!canRequest(u, String(_row(Number(p[2])).truck)) && DECIDE_ROLES.indexOf(String(u.role || '')) === -1) throw forbid('الإيصال لصاحب العربية أو الإدارة');
    try { return send(res, 200, attachReceipt(Number(p[2]), { file: b.file || b.receipt, amount: b.amount, actor: u.username })), true; }
    catch (e) { if (e.status === 404) throw e; throw bad(e.message); }
  }

  if (method === 'POST' && p[1] === 'requests' && p[2] && p[3] === 'receipt' && p[4] === 'approve') {
    if (DECIDE_ROLES.indexOf(String(u.role || '')) === -1) throw forbid('الاعتماد للإدارة والتشغيل');
    const b = await readBody(req);
    try { return send(res, 200, approveReceipt(Number(p[2]), { amount: b.amount, markup_pct: b.markup_pct, actor: u.username })), true; }
    catch (e) { if (e.status === 409 || e.status === 404) throw e; throw bad(e.message); }
  }

  if (method === 'POST' && p[1] === 'requests' && p[2] && p[3] === 'decide') {
    if (DECIDE_ROLES.indexOf(String(u.role || '')) === -1) throw forbid('الاعتماد للإدارة والتشغيل');
    const b = await readBody(req);
    try { return send(res, 200, decide(Number(p[2]), b.action, b.reason, u.username)), true; }
    catch (e) { if (e.status === 409) throw e; if (e.status === 400) throw bad(e.message); throw e; }
  }

  throw nf();
}

module.exports = { route, ensure, quote, quoteAll, request, list, decide, setPrice, attachReceipt, approveReceipt, markupPct, trucksOf, canRequest, view, SERVICES, ST, CUR, key, MARKUP_KEY };
