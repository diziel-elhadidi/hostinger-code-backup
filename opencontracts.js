'use strict';
// العقد المفتوح (2026-12-14 — أمر المالك): سجل عقود إطارية للعميل، الإغلاق بإخطار إجباري، وربط الطلبات بالعقد.
// الحساب: الطلبات اللي تحت العقد، النقلات الحية (من غير الملغاة)، إجمالي المنفذ، إجمالي المفوتر، والمتبقي.
const D = require('./db'); const K = require('./compute');
// 2026-12-14 (قاعدة محمد): التخزين إنجليزي والعرض عربي
const STATUSES = ['active', 'suspended', 'closed_by_notice'];
const CLOSED = 'closed_by_notice';
const LABEL = { active: 'ساري', suspended: 'موقوف', closed_by_notice: 'مقفل بإخطار' };
const NO_STAFF = ['portal', 'driver', 'applicant', 'agent'];
const CLIENT_ROLES = ['portal'];   // 2026-12-15 (قرار محمد): حساب البوابة يشوف عقوده هو بس
const testFlag = (b) => (b && (b.is_test === 1 || b.is_test === '1' || b.is_test === true)) ? 1 : 0;
const WRITE_ROLES = ['admin', 'executive', 'sales_mgr', 'acc_mgr', 'accountant', 'ops_mgr', 'sales', 'operations'];
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '').trim());
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
const U = (v) => String(v || '').toUpperCase();
const AL = require('./actionlog');
const alog = (o) => { try { AL.log(o); } catch (e) { console.error('ALOG open_contracts:', e && e.message); } };   // GOV-003: كل كتابة بتتسجل في action_log

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS open_contracts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE, client TEXT, start_date TEXT, end_date TEXT,
    notice_days INTEGER, status TEXT DEFAULT 'active', notes TEXT,
    pricing_basis TEXT,
    notice_date TEXT, notice_reason TEXT, notice_by TEXT, closed_at TEXT,
    created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT, is_test INTEGER DEFAULT 0)`);
  try { const cols = new Set(D.db.prepare('PRAGMA table_info(offers)').all().map((r) => r.name));
    if (!cols.has('open_contract')) D.db.exec('ALTER TABLE offers ADD COLUMN open_contract TEXT'); } catch (e) { /* أول تشغيل */ }
  ready = true;
}
ensure();

function nextCode() {
  const y = new Date().getFullYear();
  const pre = 'OC-' + y + '-';
  const r = D.db.prepare("SELECT code FROM open_contracts WHERE code LIKE ? ORDER BY code DESC LIMIT 1").get(pre + '%');
  const n = r ? parseInt(String(r.code).slice(pre.length), 10) : 0;
  return pre + String(n + 1).padStart(4, '0');
}
function row(code) { return D.db.prepare('SELECT * FROM open_contracts WHERE UPPER(code)=?').get(U(code)) || null; }
function partyName(code) { const p = D.db.prepare('SELECT code,name FROM parties WHERE UPPER(code)=?').get(U(code)); return p ? p.name : ''; }

// حساب العقد: كل أرقامه من محرّك الحساب نفسه (compute) + سجل الفواتير
// 2026-12-15 (قرار محمد): عرض العميل — عقده واستهلاكه بس، من غير أي أرقام داخلية (تكلفة/هامش/مفوتر داخلي)
function clientView(c, r) {
  const f = figures(c, r.code);
  let left = null;
  if (r.end_date) { const d0 = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z').getTime(); const d1 = new Date(String(r.end_date).slice(0, 10) + 'T00:00:00Z').getTime(); if (isFinite(d1)) left = Math.round((d1 - d0) / 86400000); }
  return {
    code: r.code, client: r.client, start_date: r.start_date, end_date: r.end_date,
    notice_days: r.notice_days, status: r.status, status_label: LABEL[r.status] || r.status,
    notice_date: r.notice_date || null, notice_reason: r.notice_reason || null, closed_at: r.closed_at || null,
    days_left: left,
    figures: { requests: f.requests, trips: f.trips, trips_done: f.trips_done, executed_total: f.executed_total, invoiced_total: f.invoiced_total, remaining: f.remaining, currency: f.currency },
    list: f.list.map((x) => ({ code: x.code, date: x.date, status: x.status, trucks_needed: x.trucks_needed, trips: x.trips }))
  };
}

function figures(c, code) {
  const offs = (c.R.offers || []).filter((f) => U(f.open_contract) === U(code));
  const setO = new Set(offs.map((f) => U(f.code)));
  const ops = (c.R.operations || []).filter((o) => setO.has(U(o.offer)));
  const live = ops.filter((o) => String(o.status || '') !== 'ملغاة');
  const done = ops.filter((o) => ['تم التسليم', 'مقفلة مالياً'].includes(String(o.status || '')));
  const executed_total = r2(done.reduce((a, o) => a + (Number(o.cinv) || 0), 0));
  let invoiced_total = 0;
  try {
    const codes = ops.map((o) => o.code);
    if (codes.length) invoiced_total = r2(D.db.prepare('SELECT COALESCE(SUM(total),0) t FROM invoices WHERE op_code IN (' + codes.map(() => '?').join(',') + ')').all(...codes)[0].t);
  } catch (e) { invoiced_total = 0; }
  return {
    requests: offs.length,
    trips: live.length,
    trips_total: ops.length,
    trips_done: done.length,
    executed_total,
    invoiced_total,
    remaining: r2(Math.max(0, executed_total - invoiced_total)),   // 2026-12-14 (أمر المالك): المتبقي ما ينزلش تحت الصفر
    over_invoiced: r2(Math.max(0, invoiced_total - executed_total)),   // مفوتر زيادة: الفاتورة سبقت التنفيذ
    currency: K.BASE,
    list: offs.map((f) => ({ code: f.code, date: f.date || null, status: f.status || '', approval: f.approval || '', trucks_needed: f.trucks_needed ?? null, trips: (c.R.operations || []).filter((o) => U(o.offer) === U(f.code) && String(o.status || '') !== 'ملغاة').length, trips_total: (c.R.operations || []).filter((o) => U(o.offer) === U(f.code)).length })).sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))),
  };
}

// ---------- بنود السعر المتفق عليها (2026-12-14 — قرار محمد: أساس تسعير العقد «اتفاق») ----------
function ensureRates() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS open_contract_rates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contract TEXT NOT NULL, from_place TEXT, to_place TEXT, truck_type TEXT,
    unit TEXT DEFAULT 'ton', price REAL, from_date TEXT, notes TEXT,
    created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT, is_test INTEGER DEFAULT 0)`);
}
ensureRates();
const UNITS = ['ton', 'trip'];
const nmz = (v) => String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
function ratesOf(code) { ensureRates(); return D.db.prepare('SELECT * FROM open_contract_rates WHERE UPPER(contract)=? ORDER BY from_date DESC, id DESC').all(U(code)); }
// بند ساري في تاريخ التحميل: آخر سعر بتاريخ <= تاريخ النقلة، ومطابق للخط ونوع العربية (فاضي أو * = أي حاجة)
function rateFor(code, { from, to, truck_type, date } = {}) {
  const rows = ratesOf(code); const f = nmz(from), t = nmz(to), tt = nmz(truck_type), d = String(date || '').slice(0, 10);
  const hit = rows.filter((r) => (!r.from_place || nmz(r.from_place) === f) && (!r.to_place || nmz(r.to_place) === t) && (!r.truck_type || r.truck_type === '*' || nmz(r.truck_type) === tt) && (!r.from_date || String(r.from_date).slice(0, 10) <= d));
  return hit[0] || null;
}
// تسعير نقلة تحت العقد: من الاتفاق لو فيه بند مطابق، وإلا السعر العادي بعلامة standard
function priceForOp(opCode, c) {
  const cc = c || K.computeAll();
  const o = (cc.R.operations || []).find((x) => U(x.code) === U(opCode));
  if (!o) return { ok: false, error: 'النقلة غير موجودة' };
  const f = (cc.R.offers || []).find((x) => U(x.code) === U(o.offer)) || {};
  const contract = f.open_contract || null;
  const base = { ok: true, op: o.code, offer: o.offer || null, contract, current_price: o.client_price == null ? null : o.client_price };
  if (!contract) return Object.assign(base, { priced_by: 'standard', reason: 'لا يوجد عقد مفتوح على الطلب' });
  const trk = o.truck ? cc.maps.trk.get(o.truck) : null;
  const r = rateFor(contract, { from: o.from_place || f.from_place, to: o.to_place || f.to_place, truck_type: (trk && trk.type) || f.truck_type, date: o.start_date });
  if (!r) return Object.assign(base, { priced_by: 'standard', reason: 'لا يوجد بند سعر متفق عليه للخط أو نوع الشاحنة ساري في تاريخ التحميل' });
  const qty = Number(o._qc != null ? o._qc : (o.qty || 1)) || 1;
  const price = r.unit === 'ton' ? Math.round(Number(r.price) * qty * 100) / 100 : Number(r.price);
  return Object.assign(base, { priced_by: 'agreement', rate_id: r.id, unit: r.unit, unit_price: r.price, quantity: qty, price, rate: { from_place: r.from_place, to_place: r.to_place, truck_type: r.truck_type, from_date: r.from_date } });
}

async function route({ req, res, p, method, send, readBody, bad, forbid, nf, u }) {
  if (p[0] !== 'open-contracts') return false;
  if (!u) throw forbid('شاشة العقود المفتوحة لفريق العمل بس');
  const isClient = CLIENT_ROLES.includes(String(u.role || ''));   // 2026-12-15: العميل بيقرا عقوده هو بس
  if (!isClient && NO_STAFF.includes(String(u.role || ''))) throw forbid('شاشة العقود المفتوحة لفريق العمل بس');
  ensure();
  const canWrite = WRITE_ROLES.includes(String(u.role || ''));
  const myParty = U(String(u.party || '').trim());
  const mineRow = (r) => !!r && U(r.client) === myParty;
  const need = () => { if (!canWrite) throw forbid('تعديل العقود المفتوحة للمبيعات والإدارة والحسابات والتشغيل بس'); };
  const code = p[1] ? decodeURIComponent(p[1]) : null;

  if (method === 'GET' && !code) {
    if (isClient) {   // 2026-12-15 (قرار محمد): عقود العميل هو بس، بأرقامه هو — مفيش تكلفة ولا هامش ولا مفوتر داخلي
      if (!myParty) throw forbid('الحساب غير مرتبط بطرف');
      const mine = D.db.prepare('SELECT * FROM open_contracts WHERE UPPER(client)=? ORDER BY (status=?) DESC, id DESC LIMIT 100').all(myParty, CLOSED);
      const cc = K.computeAll();
      const cnt0 = (s) => mine.filter((r) => r.status === s).length;
      return send(res, 200, { rows: mine.map((r) => clientView(cc, r)), counts: { active: cnt0('active'), closed: cnt0(CLOSED), all: mine.length }, can_write: false, scope: 'client' }), true;
    }
    const all = D.db.prepare('SELECT * FROM open_contracts ORDER BY (status=?) DESC, id DESC LIMIT 300').all(CLOSED);
    const c = K.computeAll();
    const rows = all.map((r) => Object.assign({}, r, { status_label: LABEL[r.status] || r.status, client_name: partyName(r.client), can_write: canWrite, figures: figures(c, r.code) }));
    const cnt = (s) => all.filter((r) => r.status === s).length;
    return send(res, 200, { rows, statuses: STATUSES.map((k) => ({ code: k, label: LABEL[k] })), counts: { active: cnt('active'), suspended: cnt('suspended'), closed: cnt(CLOSED), all: all.length }, can_write: canWrite }), true;
  }

  if (method === 'GET' && code && !p[2]) {
    const r = row(code); if (!r) throw nf('العقد غير موجود');
    if (isClient) {   // العميل: عقده هو بس + بنود السعر المتفق عليها
      if (!mineRow(r)) throw nf('العقد غير موجود');
      return send(res, 200, Object.assign(clientView(K.computeAll(), r), { rates: ratesOf(r.code) })), true;
    }
    const c = K.computeAll();
    return send(res, 200, Object.assign({}, r, { status_label: LABEL[r.status] || r.status, client_name: partyName(r.client), can_write: canWrite, figures: figures(c, r.code), statuses: STATUSES.map((k) => ({ code: k, label: LABEL[k] })) })), true;
  }

  if (method === 'POST' && !code) {
    need(); const b = await readBody(req);
    const client = clip(b.client, 40); if (!client) throw bad('كود العميل مطلوب');
    if (!D.db.prepare('SELECT 1 FROM parties WHERE UPPER(code)=?').get(U(client))) throw bad('كود العميل غير موجود: ' + client);
    const start = clip(b.start_date, 10) || new Date().toISOString().slice(0, 10);
    if (!isDate(start)) throw bad('تاريخ البداية لازم يكون YYYY-MM-DD');
    const nd = b.notice_days == null || b.notice_days === '' ? 0 : Number(b.notice_days);
    if (!Number.isFinite(nd) || nd < 0 || nd > 365) throw bad('مدة الإشعار بالأيام لازم تكون رقم بين ٠ و٣٦٥');
    const code2 = clip(b.code, 30) || nextCode();
    if (row(code2)) throw bad('كود العقد مستخدم بالفعل: ' + code2);
    const now = new Date().toISOString();
    const ist = testFlag(b);   // 2026-12-15: صفوف الاختبار لازم تبقى is_test=1
    D.db.prepare('INSERT INTO open_contracts (code,client,start_date,end_date,notice_days,status,notes,pricing_basis,created_at,created_by,updated_at,updated_by,is_test) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(code2, client, start, clip(b.end_date, 10) || null, Math.trunc(nd), 'active', clip(b.notes, 500) || null, 'agreed', now, u.username, now, u.username, ist);
    D.bump(); D.audit(u.username, 'open_contract_create', 'open_contracts', code2, { client, start, notice_days: Math.trunc(nd) });
    alog({ action: 'create', entity: 'open_contracts', entity_id: code2, after: row(code2), username: u.username, role: u.role, detail: 'عقد مفتوح جديد — ' + client });
    return send(res, 200, { ok: true, code: code2, row: row(code2) }), true;
  }

  if ((method === 'PUT' || method === 'POST') && code && !p[2]) {
    need(); const r = row(code); if (!r) throw nf('العقد غير موجود');
    const b = await readBody(req);
    if (String(b.status || '') === CLOSED || String(b.status || '') === 'مقفل بإخطار') throw bad('الإغلاق بإخطار بس: ابعت POST /api/open-contracts/' + r.code + '/close ومعاك notice_date و notice_reason و notice_by. مينفعش تغيّر الحالة لـ«' + LABEL[CLOSED] + '» من مسار التعديل.');
    const out = {
      client: b.client != null ? clip(b.client, 40) : r.client,
      start_date: b.start_date != null ? clip(b.start_date, 10) : r.start_date,
      end_date: b.end_date != null ? (clip(b.end_date, 10) || null) : r.end_date,
      notice_days: b.notice_days != null && b.notice_days !== '' ? Math.trunc(Number(b.notice_days)) : r.notice_days,
      status: b.status != null ? clip(b.status, 20) : r.status,
      notes: b.notes != null ? clip(b.notes, 500) : r.notes,
      pricing_basis: b.pricing_basis != null ? clip(b.pricing_basis, 40) : r.pricing_basis,
    };
    if (!STATUSES.includes(out.status)) throw bad('الحالة لازم تكون واحدة من: ' + STATUSES.map((k) => k + ' (' + LABEL[k] + ')').join(' · ') + '.');
    if (out.status === CLOSED) throw bad('العقد مقفول بإخطار مسجل — مينفعش يتغيّر من هنا.');
    if (r.status === CLOSED) throw bad('العقد مقفول بإخطار — التعديل محتاج قرار المالك.');
    if (!isDate(out.start_date)) throw bad('تاريخ البداية لازم يكون YYYY-MM-DD');
    if (!Number.isFinite(Number(out.notice_days)) || Number(out.notice_days) < 0) throw bad('مدة الإشعار بالأيام لازم تكون رقم صفر أو أكبر');
    D.db.prepare('UPDATE open_contracts SET client=?,start_date=?,end_date=?,notice_days=?,status=?,notes=?,pricing_basis=?,updated_at=?,updated_by=? WHERE id=?')
      .run(out.client, out.start_date, out.end_date, Math.trunc(Number(out.notice_days)), out.status, out.notes, out.pricing_basis, new Date().toISOString(), u.username, r.id);
    D.bump(); D.audit(u.username, 'open_contract_update', 'open_contracts', r.code, out);
    alog({ action: 'update', entity: 'open_contracts', entity_id: r.code, before: r, after: row(r.code), username: u.username, role: u.role, detail: 'تعديل عقد مفتوح' });
    return send(res, 200, { ok: true, row: row(r.code) }), true;
  }

  // ---- الإغلاق بإخطار إجباري: التاريخ + السبب + مين أخطر ----
  if (method === 'POST' && code && p[2] === 'close') {
    need(); const r = row(code); if (!r) throw nf('العقد غير موجود');
    if (r.status === CLOSED) throw bad('العقد مقفول بإخطار بالفعل بتاريخ ' + (r.notice_date || '') + '.');
    const b = await readBody(req);
    const nd = clip(b.notice_date, 10), nr = clip(b.notice_reason, 300), nb = clip(b.notice_by, 80);
    const miss = [];
    if (!isDate(nd)) miss.push('تاريخ الإخطار notice_date (YYYY-MM-DD)');
    if (!nr) miss.push('سبب الإخطار notice_reason');
    if (!nb) miss.push('مين أخطر notice_by');
    if (miss.length) throw bad('مينفعش يتقفل العقد من غير إخطار مسجل. الناقص: ' + miss.join(' · ') + '. ابعتهم مع بعض على POST /api/open-contracts/' + r.code + '/close.');
    const now = new Date().toISOString();
    D.db.prepare("UPDATE open_contracts SET status=?,notice_date=?,notice_reason=?,notice_by=?,closed_at=?,updated_at=?,updated_by=? WHERE id=?")
      .run(CLOSED, nd, nr, nb, now, now, u.username, r.id);
    D.bump(); D.audit(u.username, 'open_contract_close', 'open_contracts', r.code, { notice_date: nd, notice_reason: nr, notice_by: nb });
    alog({ action: 'update', entity: 'open_contracts', entity_id: r.code, before: r, after: row(r.code), username: u.username, role: u.role, detail: 'إغلاق عقد بإخطار' });
    return send(res, 200, { ok: true, code: r.code, status: CLOSED, status_label: LABEL[CLOSED], notice_date: nd, notice_by: nb, row: row(r.code) }), true;
  }

  // ---- ربط طلب بالعقد / فك الربط ----
  if (method === 'POST' && code && (p[2] === 'link' || p[2] === 'unlink')) {
    need(); const r = row(code); if (!r) throw nf('العقد غير موجود');
    const b = await readBody(req); const oc = clip(b.offer || b.code_offer, 40); if (!oc) throw bad('كود الطلب مطلوب');
    if (!D.db.prepare('SELECT 1 FROM offers WHERE UPPER(code)=?').get(U(oc))) throw bad('الطلب غير موجود: ' + oc);
    const val = p[2] === 'link' ? r.code : null;
    const prevOffer = D.db.prepare('SELECT code,open_contract FROM offers WHERE UPPER(code)=?').get(U(oc)) || {};
    D.db.prepare('UPDATE offers SET open_contract=?, updated_at=?, updated_by=? WHERE UPPER(code)=?').run(val, new Date().toISOString(), u.username, U(oc));
    D.bump(); D.audit(u.username, p[2] === 'link' ? 'open_contract_link' : 'open_contract_unlink', 'offers', U(oc), { contract: val });
    alog({ action: 'update', entity: 'offers', entity_id: U(oc), before: { open_contract: prevOffer.open_contract || null }, after: { open_contract: val }, username: u.username, role: u.role, detail: p[2] === 'link' ? 'ربط طلب بعقد مفتوح ' + r.code : 'فك ربط طلب من العقد' });
    return send(res, 200, { ok: true, offer: U(oc), open_contract: val }), true;
  }

  // ---- بنود السعر المتفق عليها ----
  if (method === 'GET' && code && p[2] === 'rates' && !p[3]) {
    if (isClient) {
      const rc = row(code); if (!mineRow(rc)) throw nf('العقد غير موجود');
      return send(res, 200, { rows: ratesOf(rc.code), contract: { code: rc.code, status: rc.status } }), true;
    }
    return send(res, 200, { rows: ratesOf(code), units: UNITS, contract: row(code) }), true;
  }
  if (method === 'POST' && code && p[2] === 'rates' && !p[3]) {
    need(); const r = row(code); if (!r) throw nf('العقد غير موجود');
    const b = await readBody(req);
    const unit = UNITS.includes(String(b.unit || 'ton')) ? String(b.unit || 'ton') : 'ton';
    const price = Number(b.price);
    if (!Number.isFinite(price) || price <= 0) throw bad('السعر لازم يكون رقم أكبر من صفر');
    const from_date = clip(b.from_date, 10) || new Date().toISOString().slice(0, 10);
    if (!isDate(from_date)) throw bad('تاريخ سريان السعر لازم يكون YYYY-MM-DD');
    const now = new Date().toISOString();
    const ist = testFlag(b);   // 2026-12-15
    const ins = D.db.prepare('INSERT INTO open_contract_rates (contract,from_place,to_place,truck_type,unit,price,from_date,notes,created_at,created_by,updated_at,updated_by,is_test) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(r.code, clip(b.from_place, 120) || null, clip(b.to_place, 120) || null, clip(b.truck_type, 60) || null, unit, price, from_date, clip(b.notes, 300) || null, now, u.username, now, u.username, ist);
    D.bump(); D.audit(u.username, 'open_contract_rate_add', 'open_contract_rates', String(ins.lastInsertRowid), { contract: r.code, unit, price, from_date });
    alog({ action: 'create', entity: 'open_contract_rates', entity_id: String(ins.lastInsertRowid), after: { contract: r.code, from_place: clip(b.from_place, 120) || null, to_place: clip(b.to_place, 120) || null, truck_type: clip(b.truck_type, 60) || null, unit, price, from_date }, username: u.username, role: u.role, detail: 'بند سعر متفق عليه' });
    return send(res, 200, { ok: true, id: ins.lastInsertRowid, rows: ratesOf(r.code) }), true;
  }
  if ((method === 'PUT' || method === 'POST') && code && p[2] === 'rates' && p[3]) {
    need(); const r = row(code); if (!r) throw nf('العقد غير موجود');
    const cur = D.db.prepare('SELECT * FROM open_contract_rates WHERE id=? AND UPPER(contract)=?').get(Number(p[3]), U(r.code));
    if (!cur) throw nf('البند غير موجود');
    const b = await readBody(req);
    const newPrice = b.price != null && b.price !== '' ? Number(b.price) : null;
    const newFrom = clip(b.from_date, 10) || null;
    // تغيير السعر بتاريخ جديد = بند جديد (النقلات القديمة بتفضل بسعرها)
    const ist = Number(cur.is_test) === 1 ? 1 : 0;   // 2026-12-15: البند الجديد بيورث علامة الاختبار
    if (newPrice != null && newPrice !== Number(cur.price) && newFrom && isDate(newFrom)) {
      const now = new Date().toISOString();
      const ins = D.db.prepare('INSERT INTO open_contract_rates (contract,from_place,to_place,truck_type,unit,price,from_date,notes,created_at,created_by,updated_at,updated_by,is_test) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(r.code, b.from_place != null ? (clip(b.from_place, 120) || null) : cur.from_place, b.to_place != null ? (clip(b.to_place, 120) || null) : cur.to_place, b.truck_type != null ? (clip(b.truck_type, 60) || null) : cur.truck_type, cur.unit, newPrice, newFrom, b.notes != null ? (clip(b.notes, 300) || null) : cur.notes, now, u.username, now, u.username, ist);
      D.bump(); D.audit(u.username, 'open_contract_rate_supersede', 'open_contract_rates', String(ins.lastInsertRowid), { contract: r.code, old_id: cur.id, price: newPrice, from_date: newFrom });
      alog({ action: 'create', entity: 'open_contract_rates', entity_id: String(ins.lastInsertRowid), before: { price: cur.price, from_date: cur.from_date }, after: { contract: r.code, price: newPrice, from_date: newFrom }, username: u.username, role: u.role, detail: 'بند سعر جديد بدل القديم (القديم محفوظ)' });
      return send(res, 200, { ok: true, superseded: true, id: ins.lastInsertRowid, rows: ratesOf(r.code) }), true;
    }
    const now = new Date().toISOString();
    D.db.prepare('UPDATE open_contract_rates SET from_place=?,to_place=?,truck_type=?,unit=?,price=?,from_date=?,notes=?,updated_at=?,updated_by=? WHERE id=?')
      .run(b.from_place != null ? (clip(b.from_place, 120) || null) : cur.from_place, b.to_place != null ? (clip(b.to_place, 120) || null) : cur.to_place, b.truck_type != null ? (clip(b.truck_type, 60) || null) : cur.truck_type, UNITS.includes(String(b.unit || cur.unit)) ? String(b.unit || cur.unit) : cur.unit, newPrice != null ? newPrice : cur.price, newFrom && isDate(newFrom) ? newFrom : cur.from_date, b.notes != null ? (clip(b.notes, 300) || null) : cur.notes, now, u.username, cur.id);
    D.bump(); D.audit(u.username, 'open_contract_rate_update', 'open_contract_rates', String(cur.id), { contract: r.code, price: newPrice != null ? newPrice : cur.price });
    alog({ action: 'update', entity: 'open_contract_rates', entity_id: String(cur.id), before: { price: cur.price, from_date: cur.from_date }, after: { price: newPrice != null ? newPrice : cur.price }, username: u.username, role: u.role, detail: 'تعديل بند سعر' });
    return send(res, 200, { ok: true, id: cur.id, rows: ratesOf(r.code) }), true;
  }
  // ---- تسعير نقلة تحت العقد ----
  if (method === 'GET' && code && p[2] === 'price-for') {
    const q = new URL(req.url, 'http://x').searchParams;
    const op = clip(q.get('op'), 40); if (!op) throw bad('كود النقلة مطلوب (?op=OP-2026-...)');
    const out = priceForOp(op);
    if (!out.ok) throw nf(out.error);
    return send(res, 200, out), true;
  }

  return false;
}

module.exports = { route, ensure, STATUSES, CLOSED, figures, ratesOf, rateFor, priceForOp, clientView };
