'use strict';
// شاشة «العجز والشكاوي والاقتراحات» — أربع تابات في مكان واحد:
//   ١) عجز التحصيل: فلوس مستحقة على العملاء ما اتحصلتش، من كشف الحساب نفسه (تخصيص الدفعات على أقدم فاتورة FIFO زي تقرير الأعمار).
//   ٢) عجز البضاعة: فرق وزن التحميل والتفريغ على النقلات + بلاغات العجز (shortages) وقراراتها.
//   ٣) الشكاوي: سجلات «النزاعات والحوادث» من نوع شكوى عميل / شكوى مورد — الباك إند موجود، دي الواجهة.
//   ٤) الاقتراحات: سجل جديد (جدول suggestions) — الستاف والعميل يقدروا يكتبوا، والإدارة ترد وتغلق.
//   GET  /api/deficit                        عدّادات الشاشة والتابات المتاحة للدور
//   GET  /api/deficit/collection             عجز التحصيل (عميل واحد للعميل، والكل للستاف)
//   GET  /api/deficit/cargo                  عجز البضاعة
//   GET  /api/deficit/complaints             الشكاوي
//   POST /api/deficit/complaints             { type?, title, details, operation? }
//   POST /api/deficit/complaints/<code>      { status?, resolution? }
//   GET  /api/deficit/suggestions            الاقتراحات
//   POST /api/deficit/suggestions            { title, details, kind? }
//   POST /api/deficit/suggestions/<code>     { status?, response? }
const M = require('./meta'); const D = require('./db'); const K = require('./compute'); const SC = require('./scope');

const STAFF = ['admin', 'executive', 'sales', 'operations', 'accountant', 'data'];
const MGR_FULL = ['sales_mgr', 'ops_mgr', 'acc_mgr', 'fleet_mgr', 'partner_owner'];
const COMPLAINT_TYPES = ['شكوى عميل', 'شكوى مورد'];
const SUGG_STATUS = ['جديد', 'قيد المراجعة', 'منفذ', 'مرفوض'];
const CLOSED = ['تم الحل', 'مغلق بدون حل'];

D.db.exec(`CREATE TABLE IF NOT EXISTS suggestions (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, date TEXT, party TEXT, party_name TEXT,
  kind TEXT, title TEXT, details TEXT, status TEXT, owner TEXT, response TEXT, responded_at TEXT, created_by TEXT, created_at TEXT, updated_at TEXT)`);

const isStaff = (u) => !!u && (STAFF.includes(u.role) || MGR_FULL.includes(u.role_full));
const isBoss = (u) => !!u && (u.role === 'admin' || u.role === 'executive' || u.role_full === 'acc_mgr' || u.role_full === 'ops_mgr');
const who = (u) => (u && (u.name || u.username)) || '';
const day = (d) => String(d || '').slice(0, 10);
function daysSince(d, today) {
  const a = new Date(day(d) + 'T00:00:00Z').getTime(), b = new Date(day(today) + 'T00:00:00Z').getTime();
  const n = Math.floor((b - a) / 86400000); return Number.isFinite(n) ? Math.max(0, n) : 0;
}
function partyOf(u) { if (!u || !u.party) return null; try { return D.getRow('parties', u.party); } catch (e) { return null; } }
function suggCode() {
  const r = D.db.prepare("SELECT code FROM suggestions WHERE code LIKE 'SG-%' ORDER BY CAST(substr(code, 4) AS INTEGER) DESC LIMIT 1").get();
  const n = r ? parseInt(String(r.code).slice(3), 10) + 1 : 1;
  return 'SG-' + String(n).padStart(3, '0');
}
function notifyRoles(roles, msg) {
  try {
    const ids = D.db.prepare(`SELECT id FROM users WHERE active=1 AND role IN (${roles.map(() => '?').join(',')})`).all(...roles).map((r) => r.id);
    if (ids.length) require('./notify').safe(() => require('./notify').notify(ids, msg));
  } catch (e) { /* الإشعار ما يعطّلش الحفظ */ }
}

// ---------- ١) عجز التحصيل ----------
// TEST-VIEW: صف التيست مخفي حتى عن مدير النظام (SC.top بيعدّي SC.see)
const hidden = (u, r) => !require('./scope').testAllowed(u) && K.TEST_FLAG(r);
function collection(u, party) {
  const c = K.computeAll(); const today = c.today; const BASE = K.BASE; const only = party ? party.code : null;
  const rows = []; const t = { total: 0, overdue: 0, b0: 0, b30: 0, b60: 0, b90: 0, clients: 0, over: 0 };
  for (const p of c.R.parties) {
    if (!String(p.type || '').startsWith('عميل') || hidden(u, p)) continue;
    if (only && p.code !== only) continue;
    if (!only && !SC.top(u) && !SC.see('parties', p, u, c)) continue;
    const bal = K.N(p.balance), od = K.N(p.overdue);
    const fx = [...(p._cur ? p._cur.values() : [])].filter((x) => x.cur !== BASE && K.N(x.overdue) > 0).map((x) => ({ cur: x.cur, overdue: K.round2(K.N(x.overdue)) }));
    if (!(bal > 0.004) && !fx.length) continue;
    const st = K.statement(p.code, BASE); if (!st) continue;
    let paid = 0, lastPay = null; const invs = [];
    for (const l of st.lines || []) {
      const pay = K.N(l.payment); if (pay > 0) { paid += pay; const d = day(l.date); if (!lastPay || d > lastPay) lastPay = d; }
      if (K.N(l.invoice) > 0) invs.push({ date: day(l.date) || today, amt: K.N(l.invoice) });
    }
    invs.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const b = { b0: 0, b30: 0, b60: 0, b90: 0 }; let oldest = null, rem = paid;
    for (const iv of invs) {
      let amt = iv.amt; if (rem > 0) { const use = Math.min(rem, amt); rem -= use; amt -= use; }
      if (amt <= 0.004) continue;
      if (!oldest) oldest = iv.date;
      const a = daysSince(iv.date, today);
      if (a <= 30) b.b0 += amt; else if (a <= 60) b.b30 += amt; else if (a <= 90) b.b60 += amt; else b.b90 += amt;
    }
    const total = K.round2(b.b0 + b.b30 + b.b60 + b.b90);
    if (!(total > 0.004) && !fx.length) continue;
    const lim = K.N(p.credit_limit);
    const status = lim > 0 && total > lim ? 'تجاوز حد الائتمان' : (od > 0.004 ? 'متأخر' : 'مستحق');
    rows.push({ code: p.code, name: p.name || '', phone: p.phone || '', owner: p.sales_name || '', date: oldest || today,
      days: oldest ? daysSince(oldest, today) : 0, balance: K.round2(bal), overdue: K.round2(od),
      b0: K.round2(b.b0), b30: K.round2(b.b30), b60: K.round2(b.b60), b90: K.round2(b.b90), total,
      credit_limit: lim, credit_days: K.N(p.credit_days), status, last_payment: lastPay, fx });
    t.total = K.round2(t.total + total); t.overdue = K.round2(t.overdue + od);
    t.b0 = K.round2(t.b0 + b.b0); t.b30 = K.round2(t.b30 + b.b30); t.b60 = K.round2(t.b60 + b.b60); t.b90 = K.round2(t.b90 + b.b90);
    t.clients += 1; if (status === 'تجاوز حد الائتمان') t.over += 1;
  }
  rows.sort((a, b) => b.total - a.total || b.overdue - a.overdue);
  return { currency: BASE, today, totals: t, rows };
}

// ---------- ٢) عجز البضاعة ----------
function cargo(u, party) {
  const c = K.computeAll(); const today = c.today; const only = party ? party.code : null;
  const clientSide = !!(party && String(party.type || '').startsWith('عميل'));
  const mineOp = (o) => !only || (clientSide ? o.client === only : (o.supplier === only || o.owner1 === only || o.owner2 === only));
  const repByOp = new Map();
  for (const x of c.R.shortages) if (x.operation) repByOp.set(x.operation, x);
  const rows = [];
  for (const o of c.R.operations) {
    if (o.status === 'ملغاة' || hidden(u, o)) continue;
    if (!(K.N(o.weight_diff) > 0)) continue;
    if (!mineOp(o)) continue;
    if (!only && !SC.top(u) && !SC.see('operations', o, u, c)) continue;
    if (repByOp.has(o.code)) continue;   // البلاغ بيغطي الحالة، فبيظهر في صف البلاغ مش صفين
    const deduct = K.round2(K.N(o.c_short) + K.N(o.s_short));
    rows.push({ source: 'وزن', code: o.code, date: day(o.start_date), operation: o.code, client: o.client || '', client_name: o.client_name || '',
      route: [o.from_place, o.to_place].filter(Boolean).join(' ← '), plate: o.plate || '', qty: K.round2(K.N(o.weight_diff)),
      load: K.N(o.load_weight), unload: K.N(o.unload_weight), amount: deduct || null,
      status: deduct > 0 ? 'متخصم' : 'بدون بلاغ', owner: o.ops_emp || '',
      note: deduct > 0 ? 'فرق الوزن متخصم في حساب النقلة' : 'فرق وزن مسجل من غير بلاغ عجز', report: null });
  }
  for (const x of c.R.shortages) {
    const o = c.maps.ops.get(x.operation);
    if (hidden(u, x) || (o && hidden(u, o))) continue;
    if (only && !(o && mineOp(o))) continue;
    if (!only && !SC.top(u) && o && !SC.see('operations', o, u, c)) continue;
    const amt = K.round2(K.N(x.c_amount) + K.N(x.s_amount)) || K.N(x.claim) || null;
    rows.push({ source: 'بلاغ', code: x.code, date: day(x.date), operation: x.operation || '',
      client: (o && o.client) || '', client_name: x.client_name || (o && o.client_name) || '',
      route: x.route || (o ? [o.from_place, o.to_place].filter(Boolean).join(' ← ') : ''), plate: x.plate || (o && o.plate) || '',
      qty: K.N(x.qty) || null, load: o ? K.N(o.load_weight) : null, unload: o ? K.N(o.unload_weight) : null,
      amount: amt, status: x.status || '', owner: x.decided_by || x.requested_by || '',
      note: x.decision_note || x.details || '', report: x.code });
  }
  rows.sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.code).localeCompare(String(a.code)));
  const pending = rows.filter((r) => r.status === 'بانتظار القرار' || r.status === 'بدون بلاغ').length;
  return { today, totals: { rows: rows.length, pending, no_report: rows.filter((r) => r.status === 'بدون بلاغ').length,
    tons: K.round2(rows.reduce((a, r) => a + K.N(r.qty), 0)) }, rows };
}

// ---------- ٣) الشكاوي ----------
function complaints(u, party) {
  const c = K.computeAll(); const today = K.todayISO();
  const par = c.maps.par;
  const rows = D.db.prepare(`SELECT * FROM incidents WHERE type IN (${COMPLAINT_TYPES.map(() => '?').join(',')}) ORDER BY id DESC`).all(...COMPLAINT_TYPES)
    .filter((r) => !party || String(r.party || '').toUpperCase() === String(party.code).toUpperCase())
    .map((r) => {
      const p = r.party ? par.get(r.party) : null;
      return { code: r.code, date: day(r.date), type: r.type, title: r.title || '', party: r.party || '',
        party_name: (p && p.name) || '', status: r.status || 'مفتوح', owner: r.owner_name || r.reported_by || '',
        age: daysSince(r.date, today), operation: r.operation || '', details: r.details || '',
        resolution: CLOSED.includes(r.status) ? (r.resolution || '') : '' };
    });
  const open = rows.filter((r) => !CLOSED.includes(r.status)).length;
  return { today, totals: { rows: rows.length, open, closed: rows.length - open }, rows };
}

// ---------- ٤) الاقتراحات ----------
function suggestions(u, party) {
  const c = K.computeAll(); const par = c.maps.par; const today = K.todayISO();
  const rows = D.db.prepare('SELECT * FROM suggestions ORDER BY id DESC').all()
    .filter((r) => !party || String(r.party || '').toUpperCase() === String(party.code).toUpperCase())
    .map((r) => {
      const p = r.party ? par.get(r.party) : null;
      return { code: r.code, date: day(r.date), party: r.party || '', party_name: r.party_name || (p && p.name) || '',
        kind: r.kind || '', title: r.title || '', details: r.details || '', status: r.status || 'جديد',
        owner: r.owner || '', response: r.response || '', responded_at: r.responded_at || '', by: r.created_by || '' };
    });
  const fresh = rows.filter((r) => r.status === 'جديد').length;
  return { today, totals: { rows: rows.length, fresh, open: rows.filter((r) => r.status === 'جديد' || r.status === 'قيد المراجعة').length }, rows };
}

function ctxOf(u) {
  const party = isStaff(u) ? null : partyOf(u);
  const staff = isStaff(u);
  return { staff, party, boss: isBoss(u), kind: staff ? 'staff' : (party ? (String(party.type || '').startsWith('عميل') ? 'client' : 'supplier') : 'none') };
}

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (p[0] !== 'deficit') return false;
  const x = ctxOf(u);
  if (!x.staff && !x.party) throw forbid('الشاشة دي للستاف وللعملاء والموردين المسجلين بس');
  const part = p[1] || '';

  if (method === 'GET' && !part) {
    const col = x.staff || x.kind === 'client' ? collection(u, x.party) : null;
    const car = cargo(u, x.party);
    const com = complaints(u, x.party);
    const sug = suggestions(u, x.party);
    return send(res, 200, { ok: true, kind: x.kind, role: u.role, can: { decide: x.staff && x.boss, staff: x.staff, write: true },
      tabs: { collection: !!col, cargo: true, complaints: true, suggestions: true },
      counts: { collection: col ? col.totals : null, cargo: car.totals, complaints: com.totals, suggestions: sug.totals } }), true;
  }

  if (method === 'GET' && part === 'collection') {
    if (!x.staff && x.kind !== 'client') throw forbid('عجز التحصيل للعملاء والستاف بس');
    return send(res, 200, collection(u, x.party)), true;
  }
  if (method === 'GET' && part === 'cargo') return send(res, 200, cargo(u, x.party)), true;
  if (method === 'GET' && part === 'complaints') return send(res, 200, complaints(u, x.party)), true;
  if (method === 'GET' && part === 'suggestions') return send(res, 200, suggestions(u, x.party)), true;

  // ---- فتح شكوى ----
  if (part === 'complaints' && method === 'POST' && !p[2]) {
    const b = await readBody(req);
    const title = String(b.title || '').trim().slice(0, 160); const details = String(b.details || '').trim().slice(0, 2000);
    if (title.length < 3) throw bad('اكتب عنوان الشكوى (٣ حروف على الأقل)');
    if (details.length < 5) throw bad('اكتب تفاصيل الشكوى');
    let type = String(b.type || '').trim();
    if (!COMPLAINT_TYPES.includes(type)) type = x.kind === 'supplier' ? 'شكوى مورد' : 'شكوى عميل';
    const op = String(b.operation || '').trim() || null;
    if (op) { const o = K.computeAll().maps.ops.get(op); if (!o) throw bad('كود النقلة غير موجود');
      if (x.party) { const own = x.kind === 'client' ? o.client === x.party.code : (o.supplier === x.party.code || o.owner1 === x.party.code || o.owner2 === x.party.code); if (!own) throw forbid('النقلة دي مش تابعة لحسابك'); } }
    const code = D.insert('incidents', { date: K.todayISO(), type, severity: 'متوسط', status: 'مفتوح', title, operation: op,
      party: x.party ? x.party.code : (String(b.party || '').trim() || null), details, reported_by: (x.staff ? 'من شاشة العجز: ' : 'من التطبيق: ') + who(u) }, u.username);
    notifyRoles(['admin', 'executive', 'accountant', 'operations'], { title: 'شكوى جديدة ' + code, body: title + (x.party ? ' — ' + x.party.name : ''), url: '/staff/#/deficit', tag: 'cmp-' + code });
    return send(res, 200, { ok: true, code }), true;
  }
  // ---- تحديث شكوى (الحالة/الحل) ----
  if (part === 'complaints' && p[2] && method === 'POST') {
    if (!x.staff) throw forbid('تحديث الشكاوي للستاف بس');
    const r = D.getRow('incidents', p[2]); if (!r) throw nf('الشكوى غير موجودة');
    if (!COMPLAINT_TYPES.includes(r.type)) throw bad('السجل ده مش شكوى — عدّله من شاشة النزاعات والحوادث');
    const b = await readBody(req); const patch = {};
    if (b.status) {
      if (!M.FIXED.incident_status.includes(b.status)) throw bad('حالة غير معروفة');
      const closing = CLOSED.includes(b.status), wasClosed = CLOSED.includes(r.status);
      if (closing && !wasClosed) { if (!x.boss) throw forbid('إغلاق الشكوى للإدارة فقط'); const rs = String(b.resolution || '').trim(); if (rs.length < 3) throw bad('اكتب الحل أو القرار قبل الإغلاق'); patch.resolution = rs.slice(0, 2000); patch.closed_by = who(u); patch.closed_at = K.todayISO(); }
      if (wasClosed && !closing) { if (u.role !== 'admin') throw forbid('إعادة فتح الشكوى لمدير النظام فقط'); patch.closed_by = null; patch.closed_at = null; }
      patch.status = b.status;
    }
    if (b.resolution && !patch.resolution) patch.resolution = String(b.resolution).trim().slice(0, 2000);
    if (!Object.keys(patch).length) throw bad('مفيش تغيير');
    D.update('incidents', r.code, patch, u.username);
    return send(res, 200, { ok: true }), true;
  }
  // ---- اقتراح جديد ----
  if (part === 'suggestions' && method === 'POST' && !p[2]) {
    const b = await readBody(req);
    const title = String(b.title || '').trim().slice(0, 160); const details = String(b.details || '').trim().slice(0, 3000);
    if (title.length < 3) throw bad('اكتب عنوان الاقتراح (٣ حروف على الأقل)');
    if (details.length < 5) throw bad('اكتب تفاصيل الاقتراح');
    const kind = String(b.kind || '').trim().slice(0, 60) || 'تحسين';
    const code = suggCode();
    D.db.prepare(`INSERT INTO suggestions(code,date,party,party_name,kind,title,details,status,owner,response,responded_at,created_by,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(code, K.todayISO(), x.party ? x.party.code : null, x.party ? x.party.name : '',
      kind, title, details, 'جديد', null, null, null, who(u), D.now(), D.now());
    D.bump(); D.audit(u.username, 'create', 'suggestions', code, { title, kind });
    notifyRoles(['admin', 'executive'], { title: 'اقتراح جديد ' + code, body: title + (x.party ? ' — ' + x.party.name : ''), url: '/staff/#/deficit', tag: 'sug-' + code });
    return send(res, 200, { ok: true, code }), true;
  }
  // ---- رد/حالة اقتراح ----
  if (part === 'suggestions' && p[2] && method === 'POST') {
    if (!x.staff) throw forbid('مراجعة الاقتراحات للستاف بس');
    const r = D.db.prepare('SELECT * FROM suggestions WHERE code=?').get(p[2]); if (!r) throw nf('الاقتراح غير موجود');
    const b = await readBody(req); const patch = {};
    if (b.status) {
      if (!SUGG_STATUS.includes(b.status)) throw bad('حالة غير معروفة');
      if ((b.status === 'منفذ' || b.status === 'مرفوض') && !x.boss) throw forbid('تنفيذ أو رفض الاقتراح للإدارة فقط');
      if ((b.status === 'منفذ' || b.status === 'مرفوض') && !String(b.response || r.response || '').trim()) throw bad('اكتب الرد على الاقتراح قبل الإغلاق');
      patch.status = b.status;
      if (b.status !== 'جديد' && b.status !== 'قيد المراجعة') { patch.owner = who(u); patch.responded_at = K.todayISO(); }
    }
    if (b.response) { patch.response = String(b.response).trim().slice(0, 2000); if (!patch.responded_at) { patch.responded_at = K.todayISO(); patch.owner = who(u); } }
    if (!Object.keys(patch).length) throw bad('مفيش تغيير');
    const cols = Object.keys(patch);
    D.db.prepare(`UPDATE suggestions SET ${cols.map((k) => `"${k}"=?`).join(',')}, updated_at=? WHERE code=?`).run(...cols.map((k) => patch[k]), D.now(), r.code);
    D.bump(); D.audit(u.username, 'update', 'suggestions', r.code, patch);
    return send(res, 200, { ok: true }), true;
  }
  throw nf('مسار غير موجود');
}

module.exports = { route, collection, cargo, complaints, suggestions };
