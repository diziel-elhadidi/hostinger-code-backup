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
    is_test INTEGER DEFAULT 0,
    created_at TEXT, updated_at TEXT)`);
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
  };
}

// إنشاء الطلب — السعر بيتجمّد هنا. مش مسعّرة ⇒ 409.
function request(truck, service, opts) {
  ensure(); opts = opts || {};
  const t = String(truck || '').trim();
  const q = quote(service);
  if (!q.priced) { const e = new Error('السعر مش محدد لخدمة «' + q.label + '» — الإدارة تسعّرها من الإعدادات الأول'); e.status = 409; e.code = 'LIC_SERVICE_UNPRICED'; throw e; }
  const dup = D.db.prepare("SELECT * FROM lic_service_requests WHERE truck=? AND service=? AND status='pending' ORDER BY id DESC LIMIT 1").get(t, q.service);
  if (dup) return { ok: true, existing: true, request: view(dup), quote: q };
  const at = now();
  const info = D.db.prepare('INSERT INTO lic_service_requests(truck,party,service,gov_fee,dizel_fee,total,currency,status,note,requested_by,requested_at,is_test,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(t, clip(opts.party, 40) || null, q.service, q.gov_fee, q.dizel_fee, q.total, q.currency, 'pending',
      clip(opts.note, 400) || null, clip(opts.actor, 60) || null, at, 0, at, at);
  const row = D.db.prepare('SELECT * FROM lic_service_requests WHERE id=?').get(Number(info.lastInsertRowid));
  alog({ actor: opts.actor, action: 'lic_service_request', entity: 'trucks', ref: t, detail: { service: q.service, total: q.total } });
  return { ok: true, existing: false, request: view(row), quote: q };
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

  if (method === 'POST' && p[1] === 'requests' && p[2] && p[3] === 'decide') {
    if (DECIDE_ROLES.indexOf(String(u.role || '')) === -1) throw forbid('الاعتماد للإدارة والتشغيل');
    const b = await readBody(req);
    try { return send(res, 200, decide(Number(p[2]), b.action, b.reason, u.username)), true; }
    catch (e) { if (e.status === 409) throw e; if (e.status === 400) throw bad(e.message); throw e; }
  }

  throw nf();
}

module.exports = { route, ensure, quote, quoteAll, request, list, decide, trucksOf, canRequest, view, SERVICES, ST, CUR, key };
