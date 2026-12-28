'use strict';
// kpis.js — بند ٣٥٤: لوحة أرقام شهرية واحدة بـ٧ مؤشرات، وكل مؤشر بتعريفه.
// المشكلة قبل كده: المؤشرات كانت متفرقة في شاشات مختلفة وكل واحد بيتحسب بطريقة مختلفة.
// هنا: تعريف واحد لكل مؤشر، من نفس مصدر الحساب (compute)، وقراءة فقط.
const D = require('./db');
const N = (x) => (x == null || x === '' ? 0 : Number(x) || 0);
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const ymd = (d) => String(d || '').slice(0, 10);
const days = (a, b) => { const t1 = Date.parse(ymd(a)), t2 = Date.parse(ymd(b)); return isFinite(t1) && isFinite(t2) ? Math.round((t2 - t1) / 864e5) : null; };

// 2026-12-21 (قرار محمد عبر main): «تمت في الميعاد» = تاريخ التسليم الفعلي <= آخر ميعاد تسليم متفق عليه.
// اليدوي (on_time = نعم/لا) بيسبق دايمًا ومش بنغيّر أي صف قديم — الحساب على القراءة بس.
let _dbm = null, _dbmAt = 0;
function deliverByMap() {
  if (_dbm && Date.now() - _dbmAt < 60000) return _dbm;
  const m = new Map();
  try { for (const r of D.db.prepare("SELECT code, deliver_by FROM offers WHERE deliver_by IS NOT NULL AND deliver_by<>''" + D.noTest('offers')).all()) m.set(String(r.code), ymd(r.deliver_by)); } catch (e) { }
  _dbm = m; _dbmAt = Date.now(); return m;
}
function onTimeOf(o, m) {
  const v = String((o && o.on_time) || '').trim();
  if (v === 'نعم' || v === 'لا') return v;
  const due = (m || deliverByMap()).get(String((o && o.offer) || ''));
  const act = ymd(o && o.delivery_date);
  if (!due || !act) return '';
  return act <= due ? 'نعم' : 'لا';
}

function compute(period) {
  const per = /^\d{4}-\d{2}$/.test(String(period || '')) ? String(period) : (() => { try { return require('./dzday').today().slice(0, 7); } catch (e) { return new Date().toISOString().slice(0, 7); } })();
  let c = null; try { c = require('./compute').computeAll(); } catch (e) { c = null; }
  const R = (c && c.R) || {};
  // 2026-12-21 (عطل لوحة التحكم — قرار محمد «حالا»): كان هنا استثناء صريح للصفوف is_test،
  // وkpi.js (اللي بيغذّي كروت لوحة التحكم) مش بيستثنيها. فكانت نفس النقلة بتتحسب في الكارت
  // (٣ نقلات · ٣٩٠٠٠ إيراد) وتتصرّف صفر هنا (trips_month=0 · on_time_pct=null).
  // المصدر الواحد: نفس سياسة kpi.js بالظبط، والفلاج في الإعدادات لو احتاجنا نفصل التجريبي بعدين.
  // 2026-12-24: الافتراضي بقى استبعاد الصفوف التجريبية — kpis-354 بيتوقع ٤ نقلات (٤ مسلَّمة،
  // وواحدة ملغاة وواحدة تيست مش محسوبين). الإظهار بقى بإعداد صريح kpi.include_test = true.
  const includeTest = (() => { try { const k = (require('./db').getSettings() || {}).kpi; return !!(k && typeof k === 'object' && k.include_test === true); } catch (e) { return false; } })();
  const isTest = (o) => Number(o.is_test) === 1 || o.is_test === true || String(o.is_test) === '1';
  const ops = (R.operations || []).filter((o) => o && (includeTest || !isTest(o)) && String(o.status || '') !== 'ملغاة');
  const done = ops.filter((o) => ['تم التسليم', 'مقفلة مالياً'].includes(String(o.status || '')));
  const inMonth = (o) => ymd(o.delivery_date || o.start_date).slice(0, 7) === per;
  const monthDone = done.filter(inMonth);

  // ١) نقلات/يوم: متوسط الشهر (عدد ÷ أيام الشهر اللي عدّت أو الشهر كامل لو خلص)
  const now = (() => { try { return require('./dzday').today(); } catch (e) { return new Date().toISOString().slice(0, 10); } })();
  const [yy, mm] = per.split('-').map(Number);
  const daysInMonth = new Date(yy, mm, 0).getDate();
  const elapsed = per === now.slice(0, 7) ? Number(now.slice(8, 10)) : daysInMonth;
  const perDay = elapsed > 0 ? Math.round((monthDone.length / elapsed) * 10) / 10 : null;

  // ٣) عملاء نشطين: عملاء عليهم نقلات في الشهر
  const activeClients = new Set(monthDone.map((o) => String(o.client || o.client_name || '')).filter(Boolean)).size;

  // ٤) متوسط هامش النقلة (جنيه + نسبة)
  const margined = monthDone.filter((o) => o.margin != null);
  const avgMargin = margined.length ? r2(margined.reduce((s, o) => s + N(o.margin), 0) / margined.length) : null;
  const avgMarginPct = margined.length ? Math.round(margined.reduce((s, o) => s + N(o.margin_pct), 0) / margined.length * 1000) / 10 : null;

  // ٥) نسبة التسليم في الميعاد
  const _dbm = deliverByMap();
  const onTime = monthDone.filter((o) => onTimeOf(o, _dbm) === 'نعم').length;
  const withTime = monthDone.filter((o) => { const v = onTimeOf(o, _dbm); return v === 'نعم' || v === 'لا'; }).length;
  const onTimePct = pct(onTime, withTime);

  // ٦) متوسط مدة التحصيل (DSO): من تاريخ الفاتورة لأول دفعة عليها
  let dso = null;
  try {
    const rows = D.db.prepare("SELECT i.invoice_no, i.issue_date, (SELECT MIN(p.at) FROM invoice_payments p WHERE p.invoice_no=i.invoice_no) first_pay FROM invoices i WHERE COALESCE(i.status,'') NOT IN ('ملغاة','مسودة')").all();
    const ds = rows.map((r) => days(r.issue_date, r.first_pay)).filter((x) => x != null && x >= 0);
    dso = ds.length ? Math.round(ds.reduce((a, b) => a + b, 0) / ds.length * 10) / 10 : null;
  } catch (e) { dso = null; }

  // ٧) أرصدة متأخرة: مستحق على العملاء فات تاريخ استحقاقه
  let overdue = 0, overdueCount = 0;
  try {
    const rows = D.db.prepare("SELECT i.invoice_no, i.due_date, i.total, (SELECT COALESCE(SUM(p.amount),0) FROM invoice_payments p WHERE p.invoice_no=i.invoice_no) paid FROM invoices i WHERE i.status='صادرة'").all();
    for (const r of rows) { if (!r.due_date || ymd(r.due_date) >= now) continue; const left = r2(N(r.total) - N(r.paid)); if (left > 0.005) { overdue = r2(overdue + left); overdueCount++; } }
  } catch (e) { overdue = 0; }

  return {
    period: per,
    kpis: [
      { key: 'trips_per_day', label: 'نقلات/يوم', value: perDay, unit: 'نقلة', definition: 'عدد النقلات المسلَّمة في الشهر ÷ عدد أيام الشهر اللي عدّت' },
      { key: 'trips_month', label: 'نقلات/شهر', value: monthDone.length, unit: 'نقلة', definition: 'عدد النقلات المسلَّمة (تم التسليم أو مقفلة ماليًا) في الشهر' },
      { key: 'active_clients', label: 'عملاء نشطين', value: activeClients, unit: 'عميل', definition: 'عدد العملاء اللي عليهم نقلة واحدة على الأقل في الشهر' },
      { key: 'avg_margin', label: 'متوسط هامش النقلة', value: avgMargin, unit: 'جنيه', extra: avgMarginPct == null ? null : avgMarginPct + '%', definition: 'متوسط (سعر العميل − تكلفة المورد) للنقلات اللي ليها سعرين في الشهر' },
      { key: 'on_time_pct', label: 'التسليم في الميعاد', value: onTimePct, unit: '%', definition: 'النقلات المسلَّمة في الميعاد ÷ النقلات اللي اتحدد لها ميعاد' },
      { key: 'dso_days', label: 'متوسط التحصيل', value: dso, unit: 'يوم', definition: 'متوسط الأيام من تاريخ الفاتورة لأول دفعة عليها' },
      { key: 'overdue', label: 'أرصدة متأخرة', value: overdue, unit: 'جنيه', extra: overdueCount + ' فاتورة', definition: 'مجموع المتبقي على الفواتير الصادرة اللي عدّى تاريخ استحقاقها' },
    ],
  };
}

const MARGIN_ROLES = ['admin', 'executive', 'fin_mgr'];   // ربح ديزل — 2026-12-28
// متوسط هامش النقلة = ربح ديزل: لمحمد والإدارة المالية بس (قاعدة اللي بيدفع فلوس هوا اللي يشوفها)
const filterKpis = (kpis, role) => MARGIN_ROLES.includes(String(role || '')) ? kpis : (kpis || []).filter((x) => x && x.key !== 'avg_margin');

async function route({ req, res, p, method, u, send, forbid, bad, nf }) {
  if (p[0] !== 'kpis') return false;
  const role = String((u && u.role) || '');
  if (!['admin', 'executive', 'fin_mgr', 'acc_mgr', 'accountant', 'sales_mgr', 'ops_mgr'].includes(role)) throw forbid('لوحة المؤشرات للإدارة والماليات ومديري الأقسام.');
  if (method === 'GET') {
    const q = String((new URL(req.url, 'https://x')).searchParams.get('period') || '');
    const out = compute(q); out.kpis = filterKpis(out.kpis, role);   // 2026-12-28
    send(res, 200, out); return true;
  }
  throw nf();
}

module.exports = { compute, route, deliverByMap, onTimeOf, filterKpis, MARGIN_ROLES };
