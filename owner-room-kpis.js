'use strict';
/* ============================================================================
   owner-room-kpis.js — الأرقام الستة لغرفة المالك (منطق خالص، بلا قاعدة بيانات)
   ----------------------------------------------------------------------------
   المدخل: نتيجة K.computeAll() (R) + تاريخ اليوم.
   المخرج: الستة أرقام + مصدر كل رقم + عدّادات مساندة (سارية/ملغاة · عملاء · عروض).

   قواعد ملزمة:
   • كل رقم بيتحسب من مصدر واحد ثابت (نفس اللي /api/dashboard بيقرا منه) — مش حسب دور الحساب.
   • لو المصدر فاضي (مفيش سعر مسجّل) الرقم بيرجع null — والشاشة تكتب «غير مسجّل». مفيش صفر مخترع.
   • دلاء العربيات: كل عربية بتقع في دلو واحد بالظبط، ومجموع الدلاء = عدد العربيات.
   ========================================================================== */

const OPEN_OFFER = ['جديد', 'قيد التسعير', 'مرسل للعميل', 'تفاوض'];
const CANCELLED_OP = ['ملغاة', 'مرفوضة من المورد'];
const ACTIVE_TRUCK = ['نشط', 'في عملية'];
const UNKNOWN = 'غير محدد';
const NO_CODE = 'صفوف بلا كود';   // 3294: بتتحسب في الإجمالي، فلازم يبقى ليها دلو
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const N = (v) => (v == null || v === '' || isNaN(+v) ? 0 : +v);

// دلاء أي قايمة حالات: القايمة الرسمية + دلو «غير محدد» لأي قيمة برّه القايمة — عشان المجموع يساوي العدد دايمًا
function statusBuckets(rows0, list, key) {
  const k = key || 'status';
  // 3294 OFFER-COUNT-INTERNAL (٣١ ديسمبر ٢٠٢٦): كان الصفوف اللي بلا كود/معرّف بتتشال من التوزيع
  // وهي محسوبة في الإجمالي ⇒ «الإجمالي ٥٧ ومجموع الحالات ٥١». دلوقتي ليها دلو صريح، والمجموع = الإجمالي.
  const all = (rows0 || []).filter(Boolean);
  const rows = all.filter((t) => t.code || t.id);
  const skipped = all.length - rows.length;
  const labels = (list || []).slice();
  const counts = new Map(labels.map((l) => [l, 0]));
  let unknown = 0;
  for (const t of rows) {
    const s = String(t[k] || '').trim();
    if (counts.has(s)) counts.set(s, counts.get(s) + 1);
    else unknown++;
  }
  const buckets = labels.map((l) => ({ label: l, n: counts.get(l) || 0 }));
  if (unknown) buckets.push({ label: UNKNOWN, n: unknown });
  if (skipped) buckets.push({ label: NO_CODE, n: skipped });
  const sum = buckets.reduce((a, b) => a + b.n, 0);
  return { buckets, total: all.length, sum, unknown, skipped, ok: sum === all.length };
}

// توافق للخلف: نفس الدالة على عمود الحالة
function truckBuckets(trucks, list) { return statusBuckets(trucks, list, 'status'); }

function kpis(R, opts) {
  const today = String((opts && opts.today) || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const month = today.slice(0, 7);
  const ops = (R && R.operations) || [];
  const offers = (R && R.offers) || [];
  const parties = (R && R.parties) || [];
  const trucks = (R && R.trucks) || [];
  const expenses = (R && R.expenses) || [];

  // ---- ١) نقلات اليوم ----
  const todayOps = ops.filter((o) => String(o.start_date || '').slice(0, 10) === today);
  const cancelled = todayOps.filter((o) => CANCELLED_OP.includes(String(o.status || ''))).length;
  const valid = todayOps.length - cancelled;

  // ---- ٢) إيراد اليوم: مجموع سعر العميل للنقلات السارية. مفيش سعر مسجّل = null ----
  const priced = todayOps.filter((o) => !CANCELLED_OP.includes(String(o.status || '')) && o.client_price != null && o.client_price !== '');
  const revenue = priced.length ? r2(priced.reduce((a, o) => a + N(o.client_price), 0)) : null;

  // ---- ٣) هامش الشهر = هامش نقلات الشهر − المصروفات المعتمدة في الشهر ----
  const monthOps = ops.filter((o) => String(o.start_date || '').slice(0, 7) === month);
  const opsProfit = monthOps.reduce((a, o) => a + N(o.margin), 0);
  const monthExp = expenses.filter((x) => x && x.status === 'معتمد' && String(x.date || '').slice(0, 7) === month);
  const margin = monthOps.length || monthExp.length ? r2(opsProfit - monthExp.reduce((a, x) => a + N(x.amount), 0)) : null;

  // ---- ٤) متأخرات العملاء ----
  const clients = parties.filter((p) => String(p.type || '').startsWith('عميل'));
  const owing = clients.filter((p) => N(p.balance) > 0);
  const dues = r2(owing.reduce((a, p) => a + N(p.balance), 0));
  // 3292 (٣١ ديسمبر ٢٠٢٦): الرقم الأساسي = **إجمالي المستحقات** (شامل الشغل اللي لسه ما اتفوترش)،
  // والفواتير تبقى جانبها مش بدلها — الغرفة كانت بتعرض الفواتير لوحدها فتقلل اللي على العملاء.
  const dues_invoiced = r2(clients.reduce((a, p) => { const d = N(p.invoiced) - N(p.paid); return a + (d > 0 ? d : 0); }, 0));

  // ---- ٥) عربيات ----
  const tb = truckBuckets(trucks, (opts && opts.truckStatus) || ['متاحة', 'نشط', 'في عملية', 'في صيانة', 'خارج الخدمة']);
  const active = trucks.filter((t) => t && ACTIVE_TRUCK.includes(String(t.status || '').trim())).length;

  // ---- ٦) عروض ----
  const openOffers = offers.filter((o) => OPEN_OFFER.includes(String(o.status || '')));
  const closedOffers = offers.filter((o) => String(o.status || '') === 'تم الاتفاق');
  const cancelledOffers = offers.filter((o) => ['ملغي', 'مرفوض'].includes(String(o.status || '')));

  return {
    today, month,
    trips_today: { value: todayOps.length, valid, cancelled, source_code: 'السيرفر · operations.start_date = النهاردة' },
    revenue_today: { value: revenue, source_code: revenue == null ? 'السيرفر · مفيش سعر عميل مسجّل على نقلات النهاردة' : 'السيرفر · مجموع سعر العميل لنقلات النهاردة' },
    margin_month: { value: margin, source_code: 'السيرفر · صافي هامش الشهر (هامش النقلات − المصروفات المعتمدة)' },
    dues_total: { value: dues, customers: owing.length, invoiced: dues_invoiced, source_code: 'السيرفر · إجمالي المستحقات = أرصدة العملاء الموجبة (شامل غير المفوتر) · منها مفوتر: ' + dues_invoiced },
    trucks: { active, total: tb.total, buckets: tb.buckets, buckets_sum: tb.sum, buckets_ok: tb.ok, source_code: 'السيرفر · حالة العربية (نشط + في عملية)' },
    orders: { open: openOffers.length, closed: closedOffers.length, cancelled: cancelledOffers.length, total: offers.length, source_code: 'السيرفر · عروض مفتوحة (جديد/تسعير/مرسل/تفاوض)' },
  };
}

module.exports = { kpis, truckBuckets, statusBuckets, OPEN_OFFER, CANCELLED_OP, ACTIVE_TRUCK, UNKNOWN };
