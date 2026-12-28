'use strict';
// ============================================================================
// vocab.js — مفردات نصية بقت مفاتيح (STATUS-FREE-TEXT-POA-CLIENT-DECISION، ٢٨ ديسمبر ٢٠٢٦)
//   المشكلة: `poa_state` كان بيتقارن بنص حر في أكتر من مكان، و«قرار العميل» على البوليصة
//   كان ليه تسمية مكتوبة في مكان واحد بس. أي فرق حرف (مستني/مستنى · ة/ه) بيكسر البوابة.
//   الحل: مصدر واحد لكل مفردات: مفتاح لاتيني + عربي + إنجليزي، والمقارنة بتمر على
//   `statuskeys.norm` (نفس تطبيع المشروع) فالمعنى هو اللي بيتقارن مش رسم الحروف.
//   القيمة المخزّنة **مابتتغيّرش**: دي طبقة قراءة/عرض بس.
// ============================================================================
const SK = require('./statuskeys');

const POA_STATES = [
  { key: 'waiting', ar: 'مستني توكيل', en: 'Waiting for power of attorney' },
  { key: 'raised', ar: 'توكيل مرفوع', en: 'Power of attorney uploaded' },
];
const BOL_DECISIONS = [
  { key: 'approved', ar: 'موافقة العميل على البوليصة', en: 'Client approved the waybill' },
  { key: 'objected', ar: 'تحفظ العميل على التسليم', en: 'Client objected to the delivery' },
];
const ALIASES = {
  waiting: ['مستني توكيل', 'مستنى توكيل', 'بانتظار توكيل', 'waiting'],
  raised: ['توكيل مرفوع', 'تم رفع التوكيل', 'raised'],
  approved: ['موافقة', 'موافق', 'مقبول', 'approved'],
  objected: ['تحفظ', 'اعتراض', 'معترض', 'objected'],
};
const INDEX = (() => {
  const m = new Map();
  for (const [key, list] of Object.entries(ALIASES)) for (const a of list) { const n = SK.norm(a); if (n && !m.has(n)) m.set(n, key); }
  return m;
})();
function keyOf(v) { const n = SK.norm(v); return n ? (INDEX.get(n) || null) : null; }
function labelOf(list, v, lang) {
  const k = keyOf(v) || String(v || '').trim();
  const hit = list.find((x) => x.key === k);
  if (!hit) return String(v || '').trim();
  return lang === 'en' ? hit.en : hit.ar;
}
const isPoaWaiting = (v) => keyOf(v) === 'waiting';
const isPoaRaised = (v) => keyOf(v) === 'raised';
const bolDecisionLabel = (v, lang) => labelOf(BOL_DECISIONS, v, lang);

module.exports = { POA_STATES, BOL_DECISIONS, ALIASES, keyOf, labelOf, isPoaWaiting, isPoaRaised, bolDecisionLabel };
