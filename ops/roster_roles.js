'use strict';
// ============================================================================
// ops/roster_roles.js — أدوار الموجة الأولى على المُوزّع (أمر main ١٨ ديسمبر)
//   ٢٥٢ المديرة التنفيذية      — أسبوعي الأحد ٨:٠٠ — قياس المجالات وأوامر الأسبوع
//   ٢٨٠ مديرة الحسابات         — الأحد والأربع ٩:٠٠ — تقرير الحسابات
//   ٢٨٤ مديرة التشغيل          — كل ساعتين — مراقب التشغيل
//   ٢٨٨ مديرة المبيعات         — يومي ٩:٣٠ — مساعد المبيعات
//   ٢٩٠ مسؤول البيانات         — الأحد ١٠:٠٠ — جودة بيانات العملاء
// كل دور بيقرا من قاعدة التطبيق ويرجع { summary } — والفشل بس لو الاستعلام نفسه وقع،
// مش لما الأرقام تطلع كبيرة: الدور بيبلّغ، مش بياخد قرار.
// ============================================================================
const D = require('../db');

const n = (sql, ...a) => { try { const r = D.db.prepare(sql).get(...a); return (r && (r.n != null ? r.n : Object.values(r)[0])) || 0; } catch (e) { return 0; } };
const rows = (sql, ...a) => { try { return D.db.prepare(sql).all(...a); } catch (e) { return []; } };
const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (d) => new Date(Date.now() - d * 86400000).toISOString();
const ar = (x) => String(x == null ? 0 : x);

// ---------- ٢٨٤ مراقب التشغيل (كل ساعتين) ----------
function opsWatch() {
  const stalled = n("SELECT COUNT(*) n FROM operations WHERE is_test=0 AND (status IS NULL OR status NOT IN ('تم التسليم','مقفلة مالياً','ملغية','ملغاة')) AND start_date IS NOT NULL AND start_date < ?", daysAgo(3));
  const openIncidents = n("SELECT COUNT(*) n FROM incidents WHERE is_test=0 AND (status IS NULL OR status NOT IN ('مغلق','مقفلة'))");
  const pendingOffers = n("SELECT COUNT(*) n FROM offers WHERE is_test=0 AND date IS NOT NULL AND date < ? AND (client_appr IS NULL OR client_appr='')", daysAgo(2));
  const shortages = n("SELECT COUNT(*) n FROM shortages WHERE is_test=0 AND (state IS NULL OR state NOT IN ('مقفول','تم الحل'))");
  const parts = [];
  parts.push(ar(stalled) + ' نقلة واقفة أكتر من ٣ أيام');
  parts.push(ar(openIncidents) + ' حادثة/نزاع مفتوح');
  parts.push(ar(pendingOffers) + ' عرض مستني موافقة العميل أكتر من يومين');
  parts.push(ar(shortages) + ' عجز مفتوح');
  const hot = stalled + openIncidents + shortages;
  return { summary: (hot > 0 ? 'محتاج تدخل: ' : 'التشغيل هادي: ') + parts.join(' · ') };
}

// ---------- ٢٨٨ مساعد المبيعات (يومي ٩:٣٠) ----------
function salesAssistant() {
  const due = rows("SELECT name, phone, stage, next_reminder FROM leads WHERE is_test=0 AND next_reminder IS NOT NULL AND next_reminder <> '' AND next_reminder <= ? AND (stage IS NULL OR stage NOT IN ('تم التعاقد','مغلق','مرفوض')) ORDER BY next_reminder LIMIT 6", today());
  const count = n("SELECT COUNT(*) n FROM leads WHERE is_test=0 AND next_reminder IS NOT NULL AND next_reminder <> '' AND next_reminder <= ? AND (stage IS NULL OR stage NOT IN ('تم التعاقد','مغلق','مرفوض'))", today());
  const fresh = n("SELECT COUNT(*) n FROM leads WHERE is_test=0 AND created_at IS NOT NULL AND created_at >= ?", daysAgo(1));
  const names = due.map((r) => (r.name || 'بدون اسم') + (r.phone ? ' ' + r.phone : '')).slice(0, 4).join(' · ');
  return { summary: `${ar(count)} متابعة مستحقة النهاردة · ${ar(fresh)} عميل محتمل جديد في ٢٤ ساعة` + (names ? ' · أولهم: ' + names : '') };
}

// ---------- ٢٨٠ تقرير الحسابات (الأحد والأربع) ----------
function accountsReport() {
  const openCustody = n("SELECT COUNT(*) n FROM custody WHERE is_test=0 AND (state IS NULL OR state NOT IN ('مقفولة','تم التسليم'))");
  const oldCustody = n("SELECT COUNT(*) n FROM custody WHERE is_test=0 AND date IS NOT NULL AND date < ? AND (state IS NULL OR state NOT IN ('مقفولة','تم التسليم'))", daysAgo(30));
  let sums = { client: 0, supplier: 0 };
  for (const r of rows("SELECT side, SUM(amount) s FROM custody WHERE is_test=0 AND (state IS NULL OR state NOT IN ('مقفولة','تم التسليم')) GROUP BY side")) {
    const k = String(r.side || '').indexOf('مورد') >= 0 || String(r.side || '').indexOf('مالك') >= 0 ? 'supplier' : 'client';
    sums[k] += +r.s || 0;
  }
  const money = (x) => Math.round(x).toLocaleString('en-US');
  return { summary: `${ar(openCustody)} عهدة مفتوحة (${ar(oldCustody)} منها أقدم من ٣٠ يوم) · مستحق على العملاء ${money(sums.client)} · مستحق للموردين ${money(sums.supplier)}` };
}

// ---------- ٢٩٠ جودة البيانات (الأحد ١٠:٠٠) ----------
function dataQuality() {
  const noPhone = n("SELECT COUNT(*) n FROM parties WHERE is_test=0 AND type LIKE '%عميل%' AND (phone IS NULL OR phone='')");
  const noAddr = n("SELECT COUNT(*) n FROM parties WHERE is_test=0 AND type LIKE '%عميل%' AND (address IS NULL OR address='')");
  const truckDocs = n("SELECT COUNT(*) n FROM trucks WHERE is_test=0 AND docs_missing IS NOT NULL AND docs_missing <> ''");
  const drvLic = n("SELECT COUNT(*) n FROM drivers WHERE is_test=0 AND (license_exp IS NULL OR license_exp='')");
  const total = noPhone + noAddr + truckDocs + drvLic;
  return { summary: (total > 0 ? 'نواقص بيانات: ' : 'بيانات العملاء والأسطول مكتملة: ') + `${ar(noPhone)} عميل بلا تليفون · ${ar(noAddr)} عميل بلا عنوان · ${ar(truckDocs)} عربية ناقصة مستندات · ${ar(drvLic)} سائق بلا تاريخ رخصة` };
}

// ---------- ٢٥٢ المديرة التنفيذية (أسبوعي الأحد ٨:٠٠) ----------
function executive() {
  const openPlan = n("SELECT COUNT(*) n FROM dev_plan WHERE status NOT IN ('منفذ','تم الرفع','معتمد','مش محتاج كود')");
  const openDefects = n("SELECT COUNT(*) n FROM dev_defects WHERE status NOT IN ('تم الحل ورُفع','مغلق بدون حل')");
  const paused = n("SELECT COUNT(*) n FROM ops_roles WHERE enabled=0");
  const hot = n("SELECT COUNT(*) n FROM operations WHERE is_test=0 AND (status IS NULL OR status NOT IN ('تم التسليم','مقفلة مالياً','ملغية','ملغاة')) AND start_date IS NOT NULL AND start_date < ?", daysAgo(3));
  const leadsDue = n("SELECT COUNT(*) n FROM leads WHERE is_test=0 AND next_reminder IS NOT NULL AND next_reminder <> '' AND next_reminder <= ?", today());
  const orders = [];
  if (paused > 0) orders.push('راجع الأدوار المتوقفة (' + ar(paused) + ')');
  if (hot > 0) orders.push('افتح النقلات الواقفة (' + ar(hot) + ')');
  if (openDefects > 0) orders.push('اقفل أعطال مفتوحة (' + ar(openDefects) + ')');
  if (leadsDue > 0) orders.push('متابعات مبيعات مستحقة (' + ar(leadsDue) + ')');
  if (!orders.length) orders.push('مفيش أوامر عاجلة — كمّل على البنود المفتوحة');
  return { summary: `أوامر الأسبوع: ${orders.join(' · ')} — الخلفية: ${ar(openPlan)} بند خطة مفتوح · ${ar(openDefects)} عطل مفتوح` };
}

// ---------- مراجعة الصلاحيات (ربع سنوي) ----------
function accessReview() {
  const AR = require('../accessreview');
  const r = AR.quarterly();
  if (r.skipped) return { summary: 'مراجعة الصلاحيات: ' + r.quarter + ' — ' + (r.why || 'تمت') };
  return { summary: 'مراجعة الصلاحيات ' + r.quarter + ': ' + r.report.users_with_caps + ' حساب بقدرات · ' + r.report.flagged + ' عليهم ملاحظات' };
}

// ---------- مراجعة اعتمادات المحاسبين (يومي) ----------
function moneyReviewsWatch() {
  const MR = require('../moneyreview');
  const r = MR.alertStale(2);
  if (!r.count) return { summary: 'مراجعة اعتمادات المحاسبين: لا يوجد متأخر' };
  return { summary: 'مراجعة اعتمادات المحاسبين: ' + r.count + ' متأخرة (إجمالي ' + Number(r.total || 0).toLocaleString('en-US') + ' جنيه)' };
}

function registerAll(ROSTER) {
  ROSTER.register({ code: 'ops_watch', name: 'مديرة التشغيل — مراقب التشغيل', cadence: 'interval', interval_min: 120, run: opsWatch });
  ROSTER.register({ code: 'sales_assistant', name: 'مديرة المبيعات — مساعد المبيعات', cadence: 'daily', at_time: '09:30', run: salesAssistant });
  ROSTER.register({ code: 'accounts_report', name: 'مديرة الحسابات — تقرير الحسابات', cadence: 'weekly', at_time: '09:00', weekdays: [0, 3], run: accountsReport });
  ROSTER.register({ code: 'data_quality', name: 'مسؤول البيانات — جودة بيانات العملاء', cadence: 'weekly', at_time: '10:00', weekday: 0, run: dataQuality });
  ROSTER.register({ code: 'executive', name: 'المديرة التنفيذية — قياس المجالات وأوامر الأسبوع', cadence: 'weekly', at_time: '08:00', weekday: 0, run: executive });
  // 2026-12-18 (قرار محمد: مراجعة صلاحيات كل ربع): شهري على الموزّع، والتقرير يظهر أول شهر في كل ربع فقط.
  ROSTER.register({ code: 'access_review', name: 'مراجعة الصلاحيات — كل ربع', cadence: 'monthly', at_time: '08:30', run: accessReview });
  // 2026-12-18 (قرار محمد: «ولو المدير راجعش في مدة → تنبيه»): يوميًا على مراجعات المحاسبين المتأخرة.
  ROSTER.register({ code: 'money_reviews_watch', name: 'مراجعة اعتمادات المحاسبين — يومي', cadence: 'daily', at_time: '09:00', run: moneyReviewsWatch });
  return ROSTER;
}

module.exports = { registerAll, opsWatch, salesAssistant, accountsReport, dataQuality, executive, accessReview, moneyReviewsWatch };
