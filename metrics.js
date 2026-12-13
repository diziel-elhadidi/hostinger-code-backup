'use strict';
// TEST-FILTER-ALL: مقياس إسناد داخلي بيفلتر is_test بنفسه في الاستعلام — مش قراءة لمستخدم.
// معايير القياس (قرار محمد عبر Main 2026-12-10): زمن التغطية · نسبة الكيلومتر الفاضي · تكلفة الطن-كيلومتر.
// الحقول: assigned_at/assigned_by (وقت ومين عيّن العربية) + km_loaded/km_empty (الموظف بيكتبهم في شاشة النقلة).
// الحقول اختيارية: نقلة من غير كيلومترات ما تمنعش الشغل — بس ما تدخلش في حساب النسبة.
const D = require('./db');
function ensure() {
  const cols = new Set(D.db.prepare('PRAGMA table_info(operations)').all().map((r) => r.name));
  const add = { assigned_at: 'TEXT', assigned_by: 'TEXT', km_loaded: 'REAL', km_empty: 'REAL' };
  for (const [c, t] of Object.entries(add)) if (!cols.has(c)) D.db.exec('ALTER TABLE operations ADD COLUMN ' + c + ' ' + t);
}
try { ensure(); } catch (e) { console.error('metrics.ensure:', e.message); }
const H = 3600000;
function range(from, to) {
  const a = String(from || '').slice(0, 10) || '1970-01-01';
  const b = String(to || '').slice(0, 10) || '2999-12-31';
  const rows = D.db.prepare("SELECT o.code,o.offer,o.truck,o.tons,o.s_rate,o.c_rate,o.km_loaded,o.km_empty,o.assigned_at,o.assigned_by,o.assigned_source,o.created_at AS op_at,f.created_at AS off_at,f.date AS off_date FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE COALESCE(o.is_test,0)=0 AND date(COALESCE(o.assigned_at,o.created_at)) BETWEEN date(?) AND date(?)").all(a, b);
  let covN = 0, covSum = 0, covMin = null, covMax = null, covEst = 0;
  const covEx = { in_window: rows.length, no_offer: 0, no_assigned_at: 0, real_negative_duration: 0, estimated_not_comparable: 0, info_assigned_before_offer_date: 0 };
  const covCmp = { assigned_at: 'operations.assigned_at (لحظة الإسناد)', offer_request_at: 'offers.created_at (لحظة دخول الطلب)', note: 'المقارنة على لحظة دخول الطلب — offers.date هو تاريخ النقلة ومش داخل أي حساب' };
  for (const r of rows) {
    if (!r.off_at) { covEx.no_offer++; continue; }
    if (String(r.assigned_source || '').indexOf('estimated') >= 0 || String(r.assigned_by || '').indexOf('تقديري') >= 0) { covEst++; continue; }   // تقديري (معلّم أو منسوب لتقدير): عدّاد لوحده، مش 'مفيش إسناد'
    if (!r.assigned_at) { covEx.no_assigned_at++; continue; }
    if (String(r.assigned_at).slice(0, 10) < String(r.off_date || '').slice(0, 10)) covEx.info_assigned_before_offer_date++;   // معلومة للعلم بس
    const t0 = Date.parse(r.off_at), t1 = Date.parse(r.assigned_at);
    if (!(t1 > t0)) { covEx.real_negative_duration++; continue; }   // إسناد حقيقي قبل لحظة الطلب = خلل بيانات
    const h = (t1 - t0) / H;
    covN++; covSum += h; if (covMin === null || h < covMin) covMin = h; if (covMax === null || h > covMax) covMax = h;
  }
  let kmL = 0, kmE = 0, kmN = 0;
  for (const r of rows) { const l = +r.km_loaded || 0, e = +r.km_empty || 0; if (l > 0 || e > 0) { kmN++; kmL += l; kmE += e; } }
  let tkN = 0, tkCost = 0, tkTons = 0;
  for (const r of rows) { const l = +r.km_loaded || 0, tons = +r.tons || 0, cost = +(require('./compute').supplierTotal(r) || 0); if (l > 0 && tons > 0 && cost > 0) { tkN++; tkCost += cost; tkTons += tons * l; } }
  return {
    period: { from: a, to: b }, ops_in_period: rows.length,
    coverage: { sample: covN, sample_real: covN, sample_estimated: covEst, source: covN ? 'real' : 'none', min_sample: 30, sufficient: covN >= 30, excluded: covEx, compared: covCmp, real_negative_duration: covEx.real_negative_duration, real_negative_duration_caveat: 'لازم يتقرا مع sample_real — صفر على عيّنة 1 مش إثبات سلامة', avg_hours: covN >= 30 ? +(covSum / covN).toFixed(2) : null, min_hours: covN >= 30 ? +covMin.toFixed(2) : null, max_hours: covN >= 30 ? +covMax.toFixed(2) : null, note: (covN >= 30 ? 'متوسط من وقت الطلب لوقت إسناد العربية — الإسنادات الحقيقية بس. ' : (covN ? 'بيانات غير كافية (' + covN + ' من 30 إسناد حقيقي) — مفيش متوسط معروض. ' : (covEst ? 'كل الإسنادات تقديرية (' + covEst + ') — مفيش عيّنة حقيقية بعد. ' : 'مفيش عيّنة: محتاج عروض اتسندت بعد تفعيل الحقل. '))) + 'المؤشر بيقيس من لحظة إنشاء صف العرض، وده مش بالضرورة لحظة وصول الطلب.' },   // 2026-12-10: تقديري منفصل عن الحقيقي
    empty_km: { sample: kmN, loaded_km: +kmL.toFixed(1), empty_km: +kmE.toFixed(1), ratio_pct: (kmL + kmE) > 0 ? +((kmE / (kmL + kmE)) * 100).toFixed(1) : null, note: kmN ? 'نسبة الكيلومتر الفاضي من إجمالي الكيلومترات المسجلة' : 'مفيش عيّنة: مفيش نقلة اتكتب فيها كيلومترات' },
    cost_per_ton_km: { sample: tkN, avg: tkN ? +(tkCost / tkTons).toFixed(2) : null, currency: 'EGP', note: tkN ? 'متوسط تكلفة المورد للطن-كيلومتر' : 'مفيش عيّنة: محتاج نقلة فيها كيلومترات + طن + سعر مورد' }
  };
}
module.exports = { ensure, range };
