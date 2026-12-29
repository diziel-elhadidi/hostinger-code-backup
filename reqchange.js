'use strict';
// ============================================================================
// reqchange.js — بند ٤١٤: تعديل الطلب بعد التسعير/التعاقد («طلب تعديل» مكتوب).
//
// القاعدة اللي بنى عليها التشغيل (٣ مراحل):
//   ١) قبل التسعير            → العميل يعدّل بنفسه مباشرة (portal.js · PUT /api/portal/requests/:code)
//   ٢) بعد التسعير وقبل الرحلة → المواعيد والملاحظات والصور وأوراق التفريغ تعديل مباشر،
//                               وأي حاجة تلمس المسار/الوزن/البضاعة = طلب تعديل يوصل للتشغيل
//   ٣) بعد فتح الرحلة         → مفيش تعديل مباشر: طلب تعديل مكتوب على النقلة بموافقة التشغيل
//
//   POST /api/portal/request-changes {code, changes, reason}   (العميل — ينشئ طلب تعديل)
//   GET  /api/portal/request-changes?code=<كود>                (العميل — طلباته هو بس)
//   GET  /api/request-changes?status=pending                   (التشغيل — الطابور + العدّاد)
//   POST /api/request-changes/:id/approve|reject {note}        (التشغيل — قرار)
//
// مفيش قيد مالي تلقائي: الموافقة بتطبّق الحقول المسموحة على الطلب وتسجّل أثر تدقيق،
// وأي أثر على السعر يتراجع يدويًا من التشغيل (نفس مبدأ أمر الصيانة).
// ============================================================================
const D = require('./db');

// الحقول اللي ممكن تيجي في طلب تعديل. أي حقل غريب بيترفض — مفيش حقن حقول.
const FIELDS = ['from_place', 'to_place', 'from_desc', 'to_desc', 'cargo', 'cargo_type', 'cargo_type_other',
  'tons', 'pieces', 'pallets', 'truck_type', 'trucks_needed', 'pickup_at', 'pickup_mode',
  'ins_type', 'cargo_value', 'pay_terms', 'pay_method', 'special_terms', 'notes',
  'receiver_name', 'receiver_phone', 'receiver_note'];

// أدوار التشغيل اللي تقرر في طلبات التعديل (نفس عيلة أوامر الصيانة/التشغيل)
const READ_ROLES = ['admin', 'executive', 'operations', 'ops_mgr', 'fleet_mgr', 'sales', 'sales_mgr', 'accountant', 'acc_mgr', 'fin_mgr', 'data', 'reviewer', 'reports'];
const DECIDE_ROLES = ['admin', 'executive', 'ops_mgr', 'operations', 'sales_mgr'];

let _ready = false;
function ensure() {
  if (_ready) return; _ready = true;
  D.db.exec(`CREATE TABLE IF NOT EXISTS request_changes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL,
    party TEXT,
    changes TEXT,
    before_values TEXT,
    reason TEXT,
    status TEXT NOT NULL DEFAULT 'بانتظار الموافقة',
    created_by TEXT,
    created_at TEXT NOT NULL,
    decided_by TEXT,
    decided_at TEXT,
    decision_note TEXT
  )`);
  D.db.exec('CREATE INDEX IF NOT EXISTS ix_reqch_code ON request_changes(code, status)');
  D.db.exec('CREATE INDEX IF NOT EXISTS ix_reqch_status ON request_changes(status)');
}
try { setImmediate(() => { try { ensure(); } catch (e) {} }); } catch (e) {}

const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 400);

function offerOf(code) {
  // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
  try { return D.db.prepare('SELECT * FROM offers WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; }
}

// الطلب مقفول للتعديل المباشر؟ (نفس شروط portal.js بالحرف)
function isLocked(f) {
  if (!f) return false;
  const st = String(f.status || '').trim() || 'جديد';
  if (String(f.approval || '') === 'معتمد') return true;
  if (Number(f.price || 0) > 0 || Number(f.counter_price || 0) > 0) return true;
  if (['accepted', 'counter'].includes(String(f.pricing_state || '').trim().toLowerCase())) return true;
  if (!['مسودة', 'جديد', 'ناقص بيانات'].includes(st)) return true;
  // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
  try { if (D.db.prepare("SELECT 1 FROM operations WHERE offer=? AND status<>'ملغاة' LIMIT 1").get(f.code)) return true; } catch (e) {}
  return false;
}

function rows(q) {
  ensure();
  const o = q || {};
  let list = D.db.prepare('SELECT * FROM request_changes ORDER BY id DESC LIMIT 300').all();
  if (o.status) list = list.filter((r) => r.status === o.status);
  if (o.code) list = list.filter((r) => String(r.code).toUpperCase() === String(o.code).toUpperCase());
  if (o.party) list = list.filter((r) => String(r.party) === String(o.party));
  return list.map(view);
}
function view(r) {
  return {
    id: r.id, code: r.code, reason: r.reason, status: r.status,
    changes: (() => { try { return JSON.parse(r.changes || '{}'); } catch (e) { return {}; } })(),
    before: (() => { try { return JSON.parse(r.before_values || '{}'); } catch (e) { return {}; } })(),
    created_by: r.created_by, created_at: r.created_at,
    decided_by: r.decided_by, decided_at: r.decided_at, decision_note: r.decision_note,
  };
}

// العميل: ينشئ طلب تعديل
function create(b, partyCode, u) {
  ensure();
  const code = clip(b && b.code, 40);
  const reason = clip(b && b.reason, 300);
  if (!code) throw bad('حدد الطلب');
  if (!reason) throw bad('اكتب سبب التعديل — يمر التشغيل على السبب قبل الموافقة');
  const f = offerOf(code);
  if (!f) throw nf('الطلب غير موجود');
  if (String(f.client || '').toUpperCase() !== String(partyCode || '').toUpperCase()) throw nf('الطلب غير موجود');
  if (!isLocked(f)) throw bad('الطلب ما زال قابلًا للتعديل مباشرة — عدّله من شاشة الطلب بدلًا من طلب تعديل.');
  const src = (b && b.changes) || {};
  const changes = {};
  const unknown = [];
  for (const k of Object.keys(src)) {
    if (!FIELDS.includes(k)) { unknown.push(k); continue; }
    const v = src[k];
    if (v === '' || v == null) continue;
    changes[k] = typeof v === 'string' ? clip(v, 500) : v;
  }
  if (unknown.length) throw bad('حقول غير مسموح تعديلها في طلب التعديل: ' + unknown.join(' · '));
  if (changes.truck_type != null) require('./clienttrucktypes').assertClientTruckType(changes.truck_type, bad);   // CLIENT-TRUCK-TYPES-SERVER-GUARD: مسار العميل — الحجب هنا كمان
  if (!Object.keys(changes).length) throw bad('لا يوجد أي تعديل في الطلب');
  const before = {};
  for (const k of Object.keys(changes)) before[k] = f[k] == null ? null : f[k];
  const dup = D.db.prepare("SELECT id FROM request_changes WHERE code=? AND status='بانتظار الموافقة' LIMIT 1").get(code);
  if (dup) throw bad('يوجد طلب تعديل مفتوح على الطلب — انتظر قرار التشغيل.');
  const i = D.db.prepare('INSERT INTO request_changes(code,party,changes,before_values,reason,status,created_by,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(code, partyCode || null, JSON.stringify(changes), JSON.stringify(before), reason, 'بانتظار الموافقة', (u && u.username) || null, D.now());
  try { D.audit((u && u.username) || 'system', 'request_change_open', 'offers', code, { fields: Object.keys(changes).slice(0, 20), reason }); } catch (e) {}
  try {
    const NT = require('./notify');
    NT.safe(() => NT.notify(NT.staff(['admin', 'executive', 'ops_mgr', 'operations', 'sales_mgr']), {
      title: 'طلب تعديل من عميل', body: code + ' — ' + reason.slice(0, 120), url: '/staff/#/reqchanges', tag: 'reqch-' + code,
    type: 'agents' }));
  } catch (e) {}
  D.bump();
  return view(D.db.prepare('SELECT * FROM request_changes WHERE id=?').get(Number(i.lastInsertRowid)));
}

// التشغيل: قرار
function decide(id, action, b, u) {
  ensure();
  const r = D.db.prepare('SELECT * FROM request_changes WHERE id=?').get(Number(id));
  if (!r) throw nf('طلب التعديل غير موجود');
  if (r.status !== 'بانتظار الموافقة') throw bad('طلب التعديل ده اتقرر فيه خلاص (' + r.status + ')');
  if (!u || !DECIDE_ROLES.includes(String(u.role))) throw forbid('قرار طلب التعديل للتشغيل والإدارة');
  const note = clip(b && b.note, 300);
  if (action === 'reject') {
    if (!note) throw bad('اكتب سبب الرفض — يجب أن يعرف العميل السبب');
    D.db.prepare("UPDATE request_changes SET status='مرفوض', decided_by=?, decided_at=?, decision_note=? WHERE id=?").run(u.username, D.now(), note, r.id);
    try { D.audit(u.username, 'request_change_reject', 'offers', r.code, { id: r.id, note }); } catch (e) {}
    D.bump();
    return view(D.db.prepare('SELECT * FROM request_changes WHERE id=?').get(r.id));
  }
  if (action !== 'approve') throw nf('إجراء غير معروف: ' + action);
  const changes = (() => { try { return JSON.parse(r.changes || '{}'); } catch (e) { return {}; } })();
  if (!Object.keys(changes).length) throw bad('طلب التعديل فاضي');
  const f = offerOf(r.code); if (!f) throw nf('الطلب غير موجود');
  const patch = {};
  for (const [k, v] of Object.entries(changes)) if (FIELDS.includes(k)) patch[k] = v;
  D.tx(() => {
    D.update('offers', r.code, patch, u.username);
    D.audit(u.username, 'request_change_approve', 'offers', r.code, { id: r.id, fields: Object.keys(patch).slice(0, 20), note: note || null });
    D.db.prepare("UPDATE request_changes SET status='مقبول', decided_by=?, decided_at=?, decision_note=? WHERE id=?").run(u.username, D.now(), note || null, r.id);
  });
  D.bump();
  return Object.assign(view(D.db.prepare('SELECT * FROM request_changes WHERE id=?').get(r.id)), { applied: Object.keys(patch) });
}

function pendingCount() {
  try { ensure(); return D.db.prepare("SELECT count(*) c FROM request_changes WHERE status='بانتظار الموافقة'").get().c || 0; } catch (e) { return 0; }
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'request-changes') return false;
  if (!u) throw forbid('محتاج تسجيل دخول');
  if (method === 'GET' && !p[1]) {
    if (!READ_ROLES.includes(String(u.role))) throw forbid('طلبات تعديل العملاء للتشغيل والمبيعات والإدارة');
    return send(ctx.res, 200, { rows: rows({ status: (ctx.url && ctx.url.searchParams.get('status')) || null }), pending: pendingCount() }), true;
  }
  if (method === 'POST' && p[1] && p[2]) return send(ctx.res, 200, { ok: true, row: decide(p[1], String(p[2]), await readBody(ctx.req), u) }), true;
  return false;
}

module.exports = { create, decide, rows, pendingCount, isLocked, FIELDS, READ_ROLES, DECIDE_ROLES, route };
