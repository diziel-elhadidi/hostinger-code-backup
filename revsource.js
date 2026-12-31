'use strict';
// ============================================================================
// revsource.js — المصدر الواحد لإيراد النقلة (٣١ ديسمبر ٢٠٢٦ · REVENUE-ONE-SOURCE)
//
// ليه: كان فيه تلات حسابات مختلفة لنفس الإيراد:
//   kpi.js:127        agreed_price  ← أولًا، وبعده compute.clientTotal
//   capacity.js:161   client_price  ← أولًا، وبعده agreed_price، وبعده c_amt
//   capacity.js:241   client_price  ← أولًا، وبعده agreed_price، وبعده c_amt
// وكل واحد بيختار شهر مختلف: kpi بالفواتير على delivery_date، وcapacity على start_date.
// النتيجة: تلات أرقام لنفس الشهر.
//
// القاعدة الصح: **المبلغ اللي بيتحصّل من العميل** هو `compute.clientTotal` — نفس الدالة اللي
// بيستعملها الـBOL والتحصيل (delivergate.js:60 · bol.js:401). و`agreed_price` سعر متفق عليه
// في العرض، مش المبلغ المفوتر — فمينفعش يسبق client_price في حساب إيراد.
//
// الموديول ده مابيغيّرش أي منطق: بيستدعي نفس الدالة، وبيسمّي النطاق (scope) صريح عشان كل شاشة
// تقول الرقم اللي بتعرضه من غير ما تدّعي إنه رقم تاني.
// ============================================================================
const N = (x) => { const n = +x; return Number.isFinite(n) ? n : 0; };
const R2 = (x) => Math.round((N(x) + Number.EPSILON) * 100) / 100;

// إيراد نقلة واحدة — المصدر الواحد
function of(o) {
  if (!o) return 0;
  try { const v = require('./compute').clientTotal(o); return v == null ? 0 : N(v); } catch (e) { return 0; }
}

const DELIVERED = ['تم التسليم', 'مقفلة مالياً'];
const isDelivered = (o) => DELIVERED.indexOf(String((o && o.status) || '')) !== -1;
const dayOfDelivery = (o) => String((o && (o.delivery_date || o.start_date)) || '').slice(0, 10);
const dayOfStart = (o) => String((o && (o.start_date || o.delivery_date)) || '').slice(0, 10);

// النطاقات المعروفة — الاسم اللي بيتقال للشاشة، والفلتر اللي بيطبّقه
const SCOPES = {
  delivered: { label: 'المسلّمة', dateOf: dayOfDelivery, keep: (o) => isDelivered(o) },
  active: { label: 'كل غير الملغاة', dateOf: dayOfStart, keep: () => true },
};

function rows(ops, scope, from, to) {
  const sc = SCOPES[scope] || SCOPES.delivered;
  const list = Array.isArray(ops) ? ops : [];
  return list.filter((o) => {
    if (!sc.keep(o)) return false;
    const d = sc.dateOf(o);
    return !!d && (!from || d >= from) && (!to || d <= to);
  });
}

function sum(ops, scope, from, to) {
  const list = rows(ops, scope, from, to);
  return { scope: scope, label: (SCOPES[scope] || SCOPES.delivered).label, ops: list.length, revenue: R2(list.reduce((a, o) => a + of(o), 0)) };
}

module.exports = { of, sum, rows, SCOPES, DELIVERED, isDelivered, dayOfDelivery, dayOfStart, R2 };
