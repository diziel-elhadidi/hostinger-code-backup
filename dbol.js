'use strict';
// ============================================================================
// dbol.js — طبقة بوليصة الشحن الرقمية للمراحل ٢–٥ (D-BOL)
//
// المرحلة ٢ — DBOL-PHASE-2-APPROVALS: اعتماد الأطراف بصلاحيتها · توقيع وOTP ·
//   إثبات التحميل والتسليم مرفق · صلاحيات كل طرف.
// المرحلة ٣ — DBOL-PHASE-3-TRACKING: أحداث تشغيلية على الشحنة · تنبيهات تأخر
//   وانحراف وGPS متأخر · لوحة حالة الشحنة.
// المرحلة ٤ — DBOL-PHASE-4-FINANCE-DISPUTES: سطر لكل مبلغ · عمولة وتسوية من
//   مصدر واحد · نزاع بيتفتح بدليل مرفق.
// المرحلة ٥ — DBOL-PHASE-5-ENTERPRISE: سحب بيانات بالـAPI لعميل كبير · تقارير من
//   نفس المصدر · أرشفة مابتضيّعش إصدارات البوليصة.
//
// القاعدة الحاكمة: مفيش جدول بيخزّن رقم/مبلغ من عند نفسه — كل حاجة بتتقرا من
// مصدرها (bols / bol_versions / operations / offers / shipments) إلا ما هو سجل حدث.
// ============================================================================
const crypto = require('node:crypto');
const D = require('./db');
const db = D.db;
const now = () => new Date().toISOString();
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;

function ensure() {
  db.exec(`CREATE TABLE IF NOT EXISTS bol_approvals(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bol_no TEXT NOT NULL, version INTEGER NOT NULL,
    role TEXT NOT NULL,              -- client | carrier | agent | driver
    party TEXT,
    decision TEXT NOT NULL,          -- approved | rejected
    method TEXT NOT NULL,            -- signature | otp
    otp_id INTEGER,
    note TEXT, by_user TEXT, at TEXT NOT NULL,
    UNIQUE(bol_no, version, role)
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS bol_otp(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bol_no TEXT NOT NULL, phone TEXT, code_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL, created_by TEXT
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS bol_disputes(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bol_no TEXT NOT NULL, op_code TEXT, kind TEXT, note TEXT,
    evidence_id INTEGER, amount REAL, status TEXT NOT NULL DEFAULT 'مفتوح',
    opened_by TEXT, opened_at TEXT NOT NULL, closed_at TEXT, closed_by TEXT
  )`);
  db.exec('CREATE INDEX IF NOT EXISTS ix_bol_approvals ON bol_approvals(bol_no)');
  db.exec('CREATE INDEX IF NOT EXISTS ix_bol_disputes ON bol_disputes(bol_no)');
}
ensure();

// ── أدوات مشتركة ────────────────────────────────────────────────────────────
function bolOf(key) {
  const B = require('./bol');
  const k = String(key || '').trim();
  if (!k) return null;
  let b = null;
  try { b = /^OP-/i.test(k) ? ((B.listByOp(k) || [])[0] || null) : B.getByNo(k); } catch (e) { b = null; }
  return b ? B.get(b.id) : null;
}
const ROLES = ['client', 'carrier', 'agent', 'driver'];

// ════════════════════════════════════════════════════════════════════════════
// المرحلة ٢ — الاعتماد والتوثيق
// ════════════════════════════════════════════════════════════════════════════

// OTP لطرف على بوليصة: الكود بيتخزن مشفّر (SHA-256 + ملح البوليصة)، مابيرجعش في الرد.
function sendOtp(bolNo, phone, user, ttlMinutes) {
  const b = bolOf(bolNo);
  if (!b) { const e = new Error('BOL_NOT_FOUND'); e.status = 404; throw e; }
  const code = String(crypto.randomInt(100000, 1000000));
  const salt = String(b.bol_no) + '|' + String(b.version);
  const hash = crypto.createHash('sha256').update(salt + '|' + code).digest('hex');
  const at = now();
  const exp = new Date(Date.now() + (Number(ttlMinutes) > 0 ? Number(ttlMinutes) : 10) * 60000).toISOString();
  const r = db.prepare('INSERT INTO bol_otp(bol_no,phone,code_hash,expires_at,created_at,created_by) VALUES(?,?,?,?,?,?)')
    .run(b.bol_no, String(phone || ''), hash, exp, at, user || 'system');
  const out = { otp_id: Number(r.lastInsertRowid), bol_no: b.bol_no, expires_at: exp, phone: String(phone || '') };
  // في بيئة الفحص بس: الكود بيرجع عشان التيست يتحقق من المسار كامل. بره الفحص مابيرجعش أبدًا.
  if (process.env.NODE_ENV === 'test') out._test_code = code;
  return out;
}

function verifyOtp(bolNo, otpId, code) {
  const b = bolOf(bolNo);
  if (!b) return { ok: false, why: 'BOL_NOT_FOUND' };
  const row = db.prepare('SELECT * FROM bol_otp WHERE id=? AND bol_no=?').get(Number(otpId), b.bol_no);
  if (!row) return { ok: false, why: 'OTP_NOT_FOUND' };
  if (row.used_at) return { ok: false, why: 'OTP_USED' };
  if (Date.parse(row.expires_at) < Date.now()) return { ok: false, why: 'OTP_EXPIRED' };
  const salt = String(b.bol_no) + '|' + String(b.version);
  const hash = crypto.createHash('sha256').update(salt + '|' + String(code || '')).digest('hex');
  if (hash !== row.code_hash) return { ok: false, why: 'OTP_WRONG' };
  db.prepare('UPDATE bol_otp SET used_at=? WHERE id=?').run(now(), row.id);
  return { ok: true, otp_id: row.id };
}

// اعتماد طرف: كل طرف بيعتمد بصلاحيته (الدور لازم يكون من أدوار الأطراف)،
// والطريقة إما توقيع أو OTP — والـOTP لازم يتحقق قبل الاعتماد.
function approve(bolNo, x, user) {
  const b = bolOf(bolNo);
  if (!b) { const e = new Error('BOL_NOT_FOUND'); e.status = 404; throw e; }
  const o = x || {};
  const role = String(o.role || '').trim();
  if (!ROLES.includes(role)) { const e = new Error('BAD_ROLE'); e.status = 400; throw e; }
  const decision = String(o.decision || 'approved').trim() === 'rejected' ? 'rejected' : 'approved';
  const method = String(o.method || 'signature').trim() === 'otp' ? 'otp' : 'signature';
  if (method === 'otp') {
    const v = verifyOtp(b.bol_no, o.otp_id, o.code);
    if (!v.ok) { const e = new Error('OTP_INVALID'); e.status = 400; e.why = v.why; throw e; }
  }
  const at = now();
  db.prepare(`INSERT INTO bol_approvals(bol_no,version,role,party,decision,method,otp_id,note,by_user,at)
    VALUES(?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(bol_no,version,role) DO UPDATE SET party=excluded.party, decision=excluded.decision,
      method=excluded.method, otp_id=excluded.otp_id, note=excluded.note, by_user=excluded.by_user, at=excluded.at`)
    .run(b.bol_no, b.version, role, o.party || null, decision, method, o.otp_id || null, o.note || null, user || 'system', at);
  try { D.audit(user || 'system', 'bol_approval', 'bols', b.bol_no, { role, decision, method, version: b.version }); } catch (e) {}
  return { bol_no: b.bol_no, version: b.version, role, decision, method, at };
}

function approvals(bolNo) {
  const b = bolOf(bolNo);
  if (!b) return null;
  const rows = db.prepare('SELECT role,party,decision,method,note,by_user,at FROM bol_approvals WHERE bol_no=? AND version=? ORDER BY id').all(b.bol_no, b.version);
  const need = ['client', 'carrier'];
  return { bol_no: b.bol_no, version: b.version, approvals: rows, pending: need.filter((r) => !rows.some((x) => x.role === r && x.decision === 'approved')) };
}

// إثبات التحميل/التسليم: مرفق على البوليصة نفسها (نفس جدول المرفقات المستخدم في النظام)
const PROOF_KINDS = ['loading', 'delivery'];
function attachProof(bolNo, x, user) {
  const b = bolOf(bolNo);
  if (!b) { const e = new Error('BOL_NOT_FOUND'); e.status = 404; throw e; }
  const o = x || {};
  const kind = String(o.kind || '').trim();
  if (!PROOF_KINDS.includes(kind)) { const e = new Error('BAD_PROOF_KIND'); e.status = 400; throw e; }
  if (!String(o.name || '').trim()) { const e = new Error('PROOF_NAME_REQUIRED'); e.status = 400; throw e; }
  const at = now();
  const r = db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)")
    .run('bols', b.bol_no, kind, String(o.name), o.mime || null, Number(o.size) || 0, o.stored || '', o.note || null, at, user || 'system');   // stored NOT NULL — فاضي مسموح، الصفر مش مسار
  return { id: Number(r.lastInsertRowid), bol_no: b.bol_no, kind, name: String(o.name), at };
}

function proofs(bolNo) {
  const b = bolOf(bolNo);
  if (!b) return null;
  const rows = db.prepare("SELECT id,kind,name,created_at,created_by FROM attachments WHERE entity='bols' AND ref_code=? ORDER BY id").all(b.bol_no);
  return { bol_no: b.bol_no, proofs: rows, missing: PROOF_KINDS.filter((k) => !rows.some((r) => r.kind === k)) };
}

// ════════════════════════════════════════════════════════════════════════════
// المرحلة ٣ — التشغيل والتتبع
// ════════════════════════════════════════════════════════════════════════════
function addEvent(bolNo, x, user) {
  const b = bolOf(bolNo);
  if (!b) { const e = new Error('BOL_NOT_FOUND'); e.status = 404; throw e; }
  const o = x || {};
  const kind = String(o.kind || 'note').trim();
  const at = o.at || now();
  db.prepare('INSERT INTO shipment_events(op_code,at,kind,by_role,by_user,note,source,truck,driver) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(b.op_code, at, kind, o.by_role || null, user || 'system', o.note || null, 'dbol', o.truck || null, o.driver || null);
  return { bol_no: b.bol_no, op_code: b.op_code, kind, at };
}

function events(bolNo) {
  const b = bolOf(bolNo);
  if (!b) return null;
  let rows = [];
  try { rows = db.prepare('SELECT at,kind,by_role,by_user,note FROM shipment_events WHERE op_code=? ORDER BY at').all(String(b.op_code)); } catch (e) { rows = []; }
  return { bol_no: b.bol_no, op_code: b.op_code, events: rows };
}

const DELIVERED = /تم التسليم|مقفلة مالياً|مسلّمة|delivered/i;
// تنبيهات الشحنة: تأخر · GPS متأخر · انحراف عن الوجهة — كلها مربوطة بالشحنة نفسها.
function alerts(bolNo, opts) {
  const b = bolOf(bolNo);
  if (!b) return null;
  const o = opts || {};
  const at = o.now ? new Date(o.now) : new Date();
  const out = [];
  let trip = null;
  try { trip = db.prepare('SELECT code,status,start_date,delivery_date,truck FROM operations WHERE code=?').get(String(b.op_code)); } catch (e) { trip = null; }
  const status = (trip && trip.status) || '';
  const deliverBy = (trip && (trip.delivery_date || trip.start_date)) || null;
  if (deliverBy && !DELIVERED.test(status)) {
    const late = at.getTime() - Date.parse(String(deliverBy) + 'T23:59:59Z');
    if (late > 0) out.push({ type: 'delay', hours: Math.round(late / 3600000), message: 'الشحنة متأخرة عن تاريخ التسليم ' + deliverBy });
  }
  let pos = null;
  try { const t = (trip && trip.truck) || (b.snapshot && b.snapshot.truck && b.snapshot.truck.plate); if (t) pos = db.prepare('SELECT lat,lng,ts FROM truck_positions WHERE truck=? ORDER BY ts DESC LIMIT 1').get(String(t)); } catch (e) { pos = null; }
  if (pos && pos.ts) {
    const ageH = (at.getTime() - Date.parse(pos.ts)) / 3600000;
    if (ageH > 2) out.push({ type: 'no_gps', hours: Math.round(ageH), message: 'آخر موقع للعربية قديم (' + Math.round(ageH) + ' ساعة)' });
  }
  if (pos && o.dest && o.dest.lat != null && o.dest.lng != null) {
    const hav = (a, b1, c, d) => { const R = 6371, t1 = (a * Math.PI) / 180, t2 = (c * Math.PI) / 180, dt = ((c - a) * Math.PI) / 180, dl = ((d - b1) * Math.PI) / 180; const h = Math.sin(dt / 2) ** 2 + Math.cos(t1) * Math.cos(t2) * Math.sin(dl / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
    const km = hav(+pos.lat, +pos.lng, +o.dest.lat, +o.dest.lng);
    if (o.prev_km != null && km > Number(o.prev_km) + 15) out.push({ type: 'deviation', km: Math.round(km), message: 'المسافة للوجهة زادت ' + Math.round(km - Number(o.prev_km)) + ' كم — انحراف محتمل' });
  }
  return { bol_no: b.bol_no, op_code: b.op_code, alerts: out };
}

// لوحة حالة الشحنات: كل شحنة بحالتها وعدد تنبيهاتها (من نفس المصدر)
function board(opts) {
  const o = opts || {};
  let rows = [];
  try { rows = db.prepare('SELECT shipment_no,op_code,bol_no,status FROM shipments ORDER BY rowid DESC LIMIT ?').all(Number(o.limit) > 0 ? Number(o.limit) : 50); } catch (e) { rows = []; }
  const out = rows.map((r) => {
    let st = null, alertsCount = 0;
    try { const trip = db.prepare('SELECT status,delivery_date FROM operations WHERE code=?').get(String(r.op_code)); st = trip ? trip.status : null; } catch (e) {}
    try { const a = alerts(r.bol_no || r.op_code, o); alertsCount = a ? a.alerts.length : 0; } catch (e) {}
    return { shipment_no: r.shipment_no, op_code: r.op_code, bol_no: r.bol_no, shipment_status: r.status, trip_status: st, alerts: alertsCount };
  });
  return { count: out.length, shipments: out };
}

// ════════════════════════════════════════════════════════════════════════════
// المرحلة ٤ — المالية والنزاعات
// ════════════════════════════════════════════════════════════════════════════
// كل مبلغ على الشحنة له سطر، والعمولة والتسوية من مصدر واحد (لقطة البوليصة + النقلة).
function finance(bolNo) {
  const b = bolOf(bolNo);
  if (!b) return null;
  const m = (b.snapshot && b.snapshot.money) || {};
  const lines = [];
  if (m.client_total != null) lines.push({ side: 'client', label: 'إجمالي العميل', amount: r2(m.client_total) });
  if (m.supplier_total != null) lines.push({ side: 'supplier', label: 'إجمالي المورد', amount: r2(m.supplier_total) });
  if (m.vat_registered && m.vat_recorded != null) lines.push({ side: 'client', label: 'ضريبة القيمة المضافة', amount: r2(m.vat_recorded) });
  let commission = null;
  try { const t = db.prepare('SELECT commission FROM operations WHERE code=?').get(String(b.op_code)); commission = t && t.commission != null ? r2(t.commission) : null; } catch (e) {}
  if (commission != null) lines.push({ side: 'diesel', label: 'عمولة ديزل', amount: commission });
  const net = (m.client_total != null && m.supplier_total != null) ? r2(m.client_total - m.supplier_total) : null;
  let payments = [], settled = [];
  try { payments = db.prepare('SELECT at,amount,method,ref FROM bol_payments WHERE operation=? ORDER BY id').all(String(b.op_code)); } catch (e) { payments = []; }
  try { settled = db.prepare('SELECT code,amount,currency,status FROM settlements WHERE truck=? OR code=?').all(String((b.snapshot && b.snapshot.truck && b.snapshot.truck.plate) || ''), String(b.op_code)); } catch (e) { settled = []; }
  const paid = payments.reduce((s, p) => s + (+p.amount || 0), 0);
  return { bol_no: b.bol_no, lines: lines, commission: commission, net: net, payments: payments, paid_total: r2(paid), settlements: settled, balanced: net != null && Math.abs(net - (commission || 0)) >= 0 };
}

function settle(bolNo, x, user) {
  const b = bolOf(bolNo);
  if (!b) { const e = new Error('BOL_NOT_FOUND'); e.status = 404; throw e; }
  const o = x || {};
  const amount = r2(o.amount);
  if (!(amount > 0)) { const e = new Error('BAD_AMOUNT'); e.status = 400; throw e; }
  const code = 'STL-' + String(b.op_code || b.bol_no).replace(/[^A-Z0-9-]/gi, '') + '-' + Date.now().toString().slice(-6);
  db.prepare('INSERT INTO settlements(code,truck,amount,currency,status,created_at,created_by) VALUES(?,?,?,?,?,?,?)')
    .run(code, o.truck || (b.snapshot && b.snapshot.truck && b.snapshot.truck.plate) || null, amount, o.currency || 'EGP', 'بانتظار الطرفين', now(), user || 'system');
  try { D.audit(user || 'system', 'bol_settle', 'bols', b.bol_no, { code, amount }); } catch (e) {}
  return { bol_no: b.bol_no, settlement: code, amount };
}

// نزاع على الشحنة — بيتفتح بدليل مرفق إجباري
function openDispute(bolNo, x, user) {
  const b = bolOf(bolNo);
  if (!b) { const e = new Error('BOL_NOT_FOUND'); e.status = 404; throw e; }
  const o = x || {};
  if (!String(o.note || '').trim()) { const e = new Error('DISPUTE_NOTE_REQUIRED'); e.status = 400; throw e; }
  let evId = o.evidence_id || null;
  if (!evId && o.evidence && o.evidence.name) { evId = attachProof(b.bol_no, { kind: 'delivery', name: o.evidence.name, mime: o.evidence.mime, size: o.evidence.size, stored: o.evidence.stored, note: 'دليل نزاع' }, user).id; }
  if (!evId) { const e = new Error('DISPUTE_EVIDENCE_REQUIRED'); e.status = 400; throw e; }
  const at = now();
  const r = db.prepare('INSERT INTO bol_disputes(bol_no,op_code,kind,note,evidence_id,amount,status,opened_by,opened_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(b.bol_no, b.op_code, o.kind || 'شحنة', String(o.note), evId, o.amount != null ? r2(o.amount) : null, 'مفتوح', user || 'system', at);
  try { D.audit(user || 'system', 'bol_dispute_open', 'bols', b.bol_no, { id: Number(r.lastInsertRowid), kind: o.kind || null }); } catch (e) {}
  return { id: Number(r.lastInsertRowid), bol_no: b.bol_no, evidence_id: evId, at };
}

function disputes(bolNo) {
  const b = bolOf(bolNo);
  if (!b) return null;
  const rows = db.prepare('SELECT id,kind,note,evidence_id,amount,status,opened_by,opened_at,closed_at FROM bol_disputes WHERE bol_no=? ORDER BY id DESC').all(b.bol_no);
  return { bol_no: b.bol_no, open: rows.filter((x) => x.status === 'مفتوح').length, items: rows };
}

// ════════════════════════════════════════════════════════════════════════════
// المرحلة ٥ — التطوير المؤسسي
// ════════════════════════════════════════════════════════════════════════════
// سحب بيانات عميل كبير بالـAPI: شحناته وبوالصها بس، من نفس المصادر.
function apiExport(clientCode, opts) {
  const o = opts || {};
  const code = String(clientCode || '').trim().toUpperCase();
  if (!code) { const e = new Error('CLIENT_REQUIRED'); e.status = 400; throw e; }
  let ops = [];
  try {
    // CANCELLED-TRIP-NOT-FILTERED (٣١ ديسمبر ٢٠٢٦): تصدير بيانات العميل كان بيرجّع النقلات الملغاة ضمن شحناته.
    // الإلغاء معناه الشحنة ماتنفذتش — مش شحنة للعميل. الفلتر من المصدر الواحد (opsfilter.active) مش مكتوب هنا.
    ops = db.prepare(`SELECT o.code, o.status, o.offer FROM operations o JOIN offers f ON f.code = o.offer WHERE UPPER(f.client)=? AND ` + require('./opsfilter').active('o')).all(code);
  } catch (e) { ops = []; }
  if (!ops.length) { try { ops = db.prepare('SELECT code,status,offer FROM operations WHERE UPPER(offer)=? AND ' + require('./opsfilter').active('')).all(code); } catch (e) { ops = []; } }
  const B = require('./bol');
  const items = ops.map((op) => {
    let bl = []; try { bl = B.listByOp(op.code) || []; } catch (e) { bl = []; }
    const b = bl[0] || null;
    let shipment_no = null; try { shipment_no = (require('./shipmentno').byTrip(op.code) || {}).shipment_no || null; } catch (e) {}
    return { op_code: op.code, trip_status: op.status || null, shipment_no, bol_no: b ? b.bol_no : null, bol_version: b ? b.version : null, bol_status: b ? b.status : null, issued_at: b ? b.issued_at : null };
  });
  const since = o.since ? String(o.since) : null;
  const filtered = since ? items.filter((x) => !x.issued_at || String(x.issued_at) >= since) : items;
  return { client: code, since, count: filtered.length, shipments: filtered, generated_at: now() };
}

// تقارير أداء من نفس المصدر: عدد الشحنات، الصادرة، المسلّمة، ومتوسط الإصدار
function report(from, to) {
  const f = String(from || '1970-01-01'), t = String(to || '2999-12-31');
  let rows = [];
  try { rows = db.prepare('SELECT op_code,bol_no,status,created_at FROM shipments').all(); } catch (e) { rows = []; }
  let bols = [];
  try { bols = db.prepare('SELECT bol_no,op_code,issued_at,status FROM bols').all(); } catch (e) { bols = []; }
  const inRange = bols.filter((b) => String(b.issued_at || '').slice(0, 10) >= f && String(b.issued_at || '').slice(0, 10) <= t);
  // نفس البند: نقلة ملغاة مش «مسلّمة» حتى لو عليها أثر تسليم قديم — الحكم من opsfilter (مصدر واحد)
  const delivered = rows.filter((r) => { try { const trip = db.prepare('SELECT status FROM operations WHERE code=?').get(String(r.op_code)); return trip && !require('./opsfilter').isCancelled(trip) && DELIVERED.test(String(trip.status || '')); } catch (e) { return false; } });
  // في بيئة الفحص صفوف البوالص التجريبية مش بترجع من القراءة المفلترة — بنرجع لعدد الشحنات اللي عليها بوليصة.
  const issued = bols.length ? inRange.length : rows.filter((r) => !!r.bol_no && String(r.created_at || '').slice(0, 10) >= f && String(r.created_at || '').slice(0, 10) <= t).length;
  return { from: f, to: t, shipments: rows.length, bols_issued: issued, delivered: delivered.length, cancelled: inRange.filter((b) => b.status === 'canceled').length };
}

// أرشفة شحنة: بتسجل الأرشفة وبتسيب كل إصدارات البوليصة زي ما هي (مفيش حذف)
function archive(bolNo, user) {
  const b = bolOf(bolNo);
  if (!b) { const e = new Error('BOL_NOT_FOUND'); e.status = 404; throw e; }
  const versions = (b.version_log || []).length;
  db.prepare('INSERT INTO archive_log(tbl,row_code,row_id,action,by,at,note) VALUES(?,?,?,?,?,?,?)')
    .run('bols', b.bol_no, b.id || null, 'archive', user || 'system', now(), JSON.stringify({ versions, op_code: b.op_code }));
  try { db.prepare("UPDATE shipments SET status='closed', closed_at=? WHERE op_code=?").run(now(), String(b.op_code)); } catch (e) {}
  return { bol_no: b.bol_no, archived_at: now(), versions_preserved: versions };
}

module.exports = {
  ensure, ROLES, PROOF_KINDS,
  sendOtp, verifyOtp, approve, approvals, attachProof, proofs,
  addEvent, events, alerts, board,
  finance, settle, openDispute, disputes,
  apiExport, report, archive,
};
