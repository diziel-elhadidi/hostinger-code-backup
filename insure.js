'use strict';
// insure.js — تأمين الناقل (بند 14): أعمدة المبلغ/التغطية على trucks وtrailers + الفحص وقت بدء النقلة.
// القاعدة (قرار محمد عبر main 2026-12-17): مستند تأمين مربوط + تاريخ ساري وقت البدء + مبلغ > 0. ناقص أي واحد = النقلة مبتنطلقش.
// مفيش مساس بإنشاء الطلب ولا الإسناد.
const D = require('./db');
const PS = require('./permscope');   // PERMS-17 / UJ-IN-05: المالك بيقرا تجديدات عربيته

// بند 525 (2026-12-18): رقم وثيقة تأمين الناقل وشركة التأمين — إضافة فقط، NULL على الصفوف القديمة.
// رقم الوثيقة لازم يطبع على كل بوليصة، فمكانه على الوحدة (عربية/قاطرة) اللي الوثيقة بتاعتها.
const COLS = [['insurance_amount_egp', 'REAL'], ['insurance_cover_egp', 'REAL'], ['insurance_policy_no', 'TEXT'], ['insurance_company', 'TEXT']];
const TCOLS = { trucks: COLS, trailers: COLS.concat([['insurance_doc_id', 'INTEGER']]) };   // القاطرة كمان: مبلغ + تغطية + مستند
let ready = false;

function ensure() {
  if (ready) return;
  for (const t of ['trucks', 'trailers']) {
    try {
      const have = new Set(D.db.prepare('PRAGMA table_info(' + t + ')').all().map((r) => r.name));
      for (const pair of (TCOLS[t] || COLS)) if (!have.has(pair[0])) D.db.exec('ALTER TABLE ' + t + ' ADD COLUMN ' + pair[0] + ' ' + pair[1]);
    } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { try { console.error('policy:', x && x.message); } catch (y) { } } }
  }
  ready = true;
}

const day = (v) => String(v || '').slice(0, 10);
function rowOf(table, code) {
  try { return D.db.prepare('SELECT * FROM ' + table + ' WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; }
}
function docOf(table, row) {
  try {
    if (!row || !row.insurance_doc_id) return null;
    return D.db.prepare('SELECT id,kind,expiry,review FROM attachments WHERE id=? AND entity=?').get(+row.insurance_doc_id, table) || null;
  } catch (e) { return null; }
}
function unitWhy(table, code, startISO) {
  ensure();
  if (!code) return null;
  const r = rowOf(table, code);
  if (!r) return 'وحدة مش موجودة (' + code + ')';
  const doc = docOf(table, r);
  if (!doc) return 'لا توجد وثيقة تأمين مربوطة بـ' + code;
  const exp = day(r.insurance_exp || doc.expiry);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(exp)) return 'تاريخ انتهاء تأمين ' + code + ' مش مسجّل';
  if (exp < day(startISO)) return 'تأمين ' + code + ' منتهي في ' + exp;
  const amt = Number(r.insurance_amount_egp);
  if (!(amt > 0)) return 'مبلغ تأمين ' + code + ' مش مسجّل';
  return null;
}
// سطر تأمين الناقل على البوليصة: شركة · رقم الوثيقة · سارية حتى. الفاضي بيطلع «غير مسجّل» مش سطر مخفي.
function carrierLine(row) {
  const r = row || {};
  const no = String(r.insurance_policy_no || '').trim();
  const co = String(r.insurance_company || '').trim();
  const exp = day(r.insurance_exp);
  const okExp = /^\d{4}-\d{2}-\d{2}$/.test(exp);
  const parts = [];
  if (co) parts.push(co);
  if (no) parts.push('وثيقة رقم ' + no);
  if (okExp) parts.push('سارية حتى ' + exp);
  return {
    ok: !!(no && co && okExp), policy_no: no || null, company: co || null, expiry: okExp ? exp : null,
    text: parts.length ? parts.join(' · ') : 'غير مسجّل',
    missing: [no ? '' : 'رقم الوثيقة', co ? '' : 'شركة التأمين', okExp ? '' : 'تاريخ الانتهاء'].filter(Boolean),
  };
}
function startCheck(o) {
  ensure();
  const start = (o && (o.start_date || o.created_at)) || new Date().toISOString();
  const why = [];
  const t = unitWhy('trucks', o && o.truck, start); if (t) why.push(t);
  const tr = unitWhy('trailers', o && o.trailer_code, start); if (tr) why.push(tr);
  return { ok: why.length === 0, why };
}
// بند 525 (قرار محمد ١٨ ديسمبر): تقرير «مين ناقصه رقم وثيقة/شركة» — أرقام مش تقديرات.
// بيتشغل على قاعدة تيست أو برود من غير أي كتابة: node insure-policy-report.js
function policyReport() {
  ensure();
  const grab = (table, plateCol) => {
    const run = (extra) => {
      const noTest = typeof D.noTest === 'function' ? D.noTest(table) : '';
      return D.db.prepare('SELECT code, ' + plateCol + ' AS plate, status, insurance_policy_no, insurance_company, insurance_exp FROM ' + table + ' WHERE 1=1' + noTest + extra + " AND COALESCE(status,'') <> 'غير نشط' ORDER BY code").all() || [];
    };
    let rows;
    try { rows = run(' AND COALESCE(is_archived,0)=0'); }
    catch (e) { try { rows = run(''); } catch (e2) { return { total: 0, complete: 0, missing_policy: [], missing_company: [], missing_expiry: [], error: String((e2 && e2.message) || e2) }; } }
    const missing = (f) => rows.filter((r) => !String(r[f] == null ? '' : r[f]).trim()).map((r) => String(r.code));
    const complete = rows.filter((r) => String(r.insurance_policy_no || '').trim() && String(r.insurance_company || '').trim() && String(r.insurance_exp || '').trim()).length;
    return { total: rows.length, complete, missing_policy: missing('insurance_policy_no'), missing_company: missing('insurance_company'), missing_expiry: missing('insurance_exp') };
  };
  const t = grab('trucks', 'head_plate');
  const tr = grab('trailers', 'plate');
  return { at: new Date().toISOString(), trucks: t, trailers: tr, gate: policyGateOn(), totals: {
    units: (t.total || 0) + (tr.total || 0),
    complete: (t.complete || 0) + (tr.complete || 0),
    missing_policy: (t.missing_policy || []).length + (tr.missing_policy || []).length,
    missing_company: (t.missing_company || []).length + (tr.missing_company || []).length,
  } };
}
// مفتاح القفل: مقفول افتراضيًا (قرار محمد ١٨ ديسمبر) — يتفتح بـsettings.insure_policy_gate = 'on' لما البيانات تكتمل.
// 2026-12-22 (قرار محمد): الغياب = البوابة شغالة (منع) — البوليصة ماتطلعش من غير رقم وثيقة تأمين الناقل.
// والقيمة بتتقرا boolean مش نص («true»/true/«on» شغالة · «false»/false/«off» مطفية).
function policyGateOn() {
  try { const r = D.db.prepare("SELECT v FROM settings WHERE k='insure_policy_gate'").get(); return require('./warngate').flag(r ? r.v : null, true); } catch (e) { return true; }
}

// ================= UJ-IN-05: تجديد تلقائي للتأمين =================
// «تلقائي» هنا معناه إن النظام بيجهّز التجديد في وقته وبيبعت التنبيه لوحده — لكن **مفيش تجديد ولا دفع تلقائي**:
// التجديد بيتقفل بيد بشرية (رقم وثيقة جديد + تاريخ + شركة)، وكل خطوة مسجّلة في التدقيق.
// المهلة (قبل الانتهاء بكام يوم) إعداد من الشاشة: settings.insure_renew_lead_days — مفيش رقم في الكود.
function renewLeadDays() {
  try { const v = +((D.getSettings() || {}).insure_renew_lead_days); return v > 0 ? Math.round(v) : null; } catch (e) { return null; }
}
function renewTable() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS insure_renewals(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    unit_table TEXT NOT NULL, unit_code TEXT NOT NULL,
    old_policy_no TEXT, old_company TEXT, old_exp TEXT NOT NULL,
    due_at TEXT, status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT, created_by TEXT, notified_at TEXT,
    renewed_at TEXT, renewed_by TEXT, new_policy_no TEXT, new_company TEXT, new_exp TEXT, new_amount REAL,
    dismissed_at TEXT, dismissed_by TEXT, note TEXT,
    UNIQUE(unit_table, unit_code, old_exp))`);
  return true;
}
const todayISO = () => new Date().toISOString().slice(0, 10);
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// الوحدات اللي محتاجة تجديد في المهلة (أو منتهية خلاص)
function renewalsDue() {
  ensure(); renewTable();
  const lead = renewLeadDays();
  if (lead == null) return { ok: false, code: 'NEED_SETTING', need: 'insure_renew_lead_days',
    reason: 'مهلة التجديد (قبل الانتهاء بكام يوم) مش مضبوطة في الإعدادات — مفيش تجديد بيتجهّز من غيرها',
    rows: [], lead_days: null };
  const t = todayISO(), until = addDays(t, lead);
  const out = [];
  for (const [table, plate] of [['trucks', 'head_plate'], ['trailers', 'plate']]) {
    let rows = [];
    try { rows = D.db.prepare('SELECT code, ' + plate + ' AS plate, insurance_policy_no, insurance_company, insurance_exp, insurance_amount_egp, COALESCE(status,\'\') st FROM ' + table + " WHERE COALESCE(insurance_exp,'') <> ''").all(); } catch (e) { rows = []; }
    for (const r of rows) {
      const exp = day(r.insurance_exp);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(exp)) continue;
      if (exp > until) continue;
      if (String(r.st || '') === 'غير نشط') continue;
      out.push({ unit_table: table, unit_code: String(r.code), plate: r.plate || null, policy_no: r.insurance_policy_no || null,
        company: r.insurance_company || null, exp, days_left: Math.round((Date.parse(exp + 'T00:00:00Z') - Date.parse(t + 'T00:00:00Z')) / 86400000),
        expired: exp < t, amount: r.insurance_amount_egp != null ? +r.insurance_amount_egp : null });
    }
  }
  out.sort((a, b) => a.exp.localeCompare(b.exp));
  return { ok: true, lead_days: lead, until, today: t, rows: out };
}
// التجهيز الدوري: بيسجّل صف تجديد لكل وحدة داخلة المهلة + تنبيه واحد لكل وحدة/وثيقة
function renewalSweep() {
  const due = renewalsDue();
  if (!due.ok) return due;
  renewTable();
  const now = D.now();
  let created = 0, notified = 0;
  for (const r of due.rows) {
    try {
      const ins = D.db.prepare("INSERT OR IGNORE INTO insure_renewals(unit_table,unit_code,old_policy_no,old_company,old_exp,due_at,status,created_at,created_by) VALUES(?,?,?,?,?,?,'pending',?,'system')")
        .run(r.unit_table, r.unit_code, r.policy_no, r.company, r.exp, r.exp, now);
      if (ins.changes) created++;
      const row = D.db.prepare('SELECT * FROM insure_renewals WHERE unit_table=? AND unit_code=? AND old_exp=?').get(r.unit_table, r.unit_code, r.exp);
      if (row && row.status === 'pending' && !row.notified_at) {
        try {
          const NT = require('./notify');
          const ids = NT.staff(['operations', 'accountant', 'admin']);
          if (ids.length) {
            NT.notify(ids, { title: 'تجديد تأمين مستحق', body: (r.plate || r.unit_code) + ' — الوثيقة ' + (r.policy_no || 'غير مسجّلة') + ' تنتهي ' + r.exp + (r.expired ? ' (منتهية)' : ' (باقي ' + r.days_left + ' يوم)') + '. التجديد محتاج تأكيدك.', url: '/insure-renewals.html', tag: 'insure-renew-' + r.unit_table + '-' + r.unit_code, kind: 'insurance', type: 'insurance', ref_type: 'insurance', ref_code: String(r.unit_code) });
          }
        } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { try { console.error('policy:', x && x.message); } catch (y) { } } }
        D.db.prepare('UPDATE insure_renewals SET notified_at=? WHERE id=?').run(now, row.id);
        notified++;
      }
    } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { try { console.error('policy:', x && x.message); } catch (y) { } } }
  }
  return { ok: true, lead_days: due.lead_days, due: due.rows.length, created, notified };
}
// التجديد الفعلي: بشر بيأكد الوثيقة الجديدة — مفيش دفع ولا إصدار تلقائي
function renew(unitTable, unitCode, data, u) {
  ensure(); renewTable();
  const table = unitTable === 'trailers' ? 'trailers' : 'trucks';
  const code = String(unitCode || '').trim();
  const row = rowOf(table, code);
  if (!row) { const e = new Error('الوحدة غير موجودة'); e.status = 404; throw e; }
  const policyNo = String((data && data.policy_no) || '').trim();
  const company = String((data && data.company) || '').trim();
  const exp = day((data && data.exp) || '');
  if (!policyNo) { const e = new Error('رقم الوثيقة الجديدة مطلوب'); e.status = 400; throw e; }
  if (!company) { const e = new Error('شركة التأمين مطلوبة'); e.status = 400; throw e; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(exp)) { const e = new Error('تاريخ انتهاء الوثيقة الجديدة مطلوب (YYYY-MM-DD)'); e.status = 400; throw e; }
  if (exp <= day(row.insurance_exp || '')) { const e = new Error('تاريخ الوثيقة الجديدة لازم يكون بعد القديم (' + (row.insurance_exp || 'غير مسجّل') + ')'); e.status = 400; throw e; }
  const amount = data && data.amount != null && +data.amount > 0 ? +data.amount : null;
  const by = (u && u.username) || 'system', now = D.now();
  D.db.prepare('UPDATE ' + table + ' SET insurance_policy_no=?, insurance_company=?, insurance_exp=? WHERE code=?').run(policyNo, company, exp, code);
  if (amount != null) { try { D.db.prepare('UPDATE ' + table + ' SET insurance_amount_egp=? WHERE code=?').run(amount, code); } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { try { console.error('policy:', x && x.message); } catch (y) { } } } }
  try {
    D.db.prepare("UPDATE insure_renewals SET status='renewed', renewed_at=?, renewed_by=?, new_policy_no=?, new_company=?, new_exp=?, new_amount=?, note=? WHERE unit_table=? AND unit_code=? AND status='pending'")
      .run(now, by, policyNo, company, exp, amount, String((data && data.note) || '').slice(0, 300) || null, table, code);
  } catch (e) { try { console.error('policy:', e && e.message); } catch (x) { try { console.error('policy:', x && x.message); } catch (y) { } } }
  D.audit(by, 'insure_renew', table, code, { before: { policy_no: row.insurance_policy_no || null, exp: row.insurance_exp || null }, after: { policy_no: policyNo, exp }, amount });
  D.bump();
  return { ok: true, unit: code, table, policy_no: policyNo, company, exp, amount };
}
function renewalsList(status) {
  ensure(); renewTable();
  try { return status ? D.db.prepare('SELECT * FROM insure_renewals WHERE status=? ORDER BY old_exp').all(String(status)) : D.db.prepare('SELECT * FROM insure_renewals ORDER BY (status=\'pending\') DESC, old_exp').all(); } catch (e) { return []; }
}
async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || (p[0] !== 'insure-renewals' && p[0] !== 'insure-sale')) return false;
  const role = String((u && u.role) || '');
  const STAFF_READ = ['admin', 'executive', 'operations', 'accountant', 'fin_mgr'];
  const canRead = !!u && (STAFF_READ.includes(role) || PS.isSideAccount(u));   // UJ-IN-05: المالك كان بيجدّد ومش قادر يقرا
  const canWrite = !!u && (['admin', 'executive', 'operations'].includes(role) || (() => { try { return require('./itperms').isOwner(u) === true; } catch (e) { return false; } })());
  if (p[0] === 'insure-sale') {   // بند خارجي ٥: بيع التأمين على النقلة — مقفول بمفتاح insurance_sale_enabled لحد التعاقد
    const EXT = require('./extgates');
    const st = EXT.state('INSURANCE_SALE');
    if (method === 'GET') return send(res, 200, Object.assign({ can_write: canWrite }, st)), true;
    if (method !== 'POST') throw nf();
    if (!canWrite) throw forbid('بيع التأمين للعمليات والإدارة');
    if (!st.available) return send(res, 409, EXT.notAvailable('INSURANCE_SALE')), true;
    return send(res, 501, { code: 'FEATURE_NOT_BUILT', error: 'التعاقد متسجل والمفتاح مفتوح، لكن مسار إصدار الوثيقة لسه بيتبني.', error_en: 'The contract is recorded and the switch is on, but the policy issuance path is still being built.' }), true;
  }
  if (method === 'GET') {
    if (!canRead) throw forbid('تجديدات التأمين للعمليات والإدارة والمالية');
    const staffRead = STAFF_READ.includes(role);
    if (p[1] === 'due') { const dd = renewalsDue(); return send(res, 200, staffRead ? dd : (dd || []).filter((r) => PS.hasTruck(u, r && r.unit_code))), true; }
    const rws = renewalsList(url.searchParams.get('status'));
    return send(res, 200, { rows: staffRead ? rws : (rws || []).filter((r) => PS.hasTruck(u, r && r.unit_code)), lead_days: renewLeadDays(), can_write: canWrite }), true;
  }
  if (method !== 'POST') throw nf();
  if (!canWrite) throw forbid('تأكيد التجديد للعمليات والإدارة');
  const b = (await readBody(req)) || {};
  if (p[1] === 'renew') return send(res, 200, renew(b.unit_table, b.unit_code, b, u)), true;
  if (p[1] === 'sweep') return send(res, 200, renewalSweep()), true;
  throw nf();
}

module.exports = { ensure, startCheck, unitWhy, carrierLine, policyReport, policyGateOn, COLS, TCOLS,
  renewLeadDays, renewTable, renewalsDue, renewalSweep, renew, renewalsList, route };
