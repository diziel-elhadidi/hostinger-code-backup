'use strict';
// CLIENT-DOC-TYPES (٢٩ ديسمبر ٢٠٢٦ — مواصفة معتمدة من main): تعريف واحد لكل أنواع مستندات العميل.
// بيغذي التحقق (docs.js) والشاشة (public/app.js) والرسائل — مفيش قايمة تانية في أي مكان.
// اللي ديزل بترفعه (بوليصة التأمين) مش هنا: مش ظاهر للعميل خالص.

const SOON_DAYS = 30;   // «قرب ينتهي» = أقل من ٣٠ يوم (قرار main)

const TYPES = [
  { key: 'national_id', ar: 'بطاقة الرقم القومي للمسؤول', en: 'Responsible person national ID', party: ['individual'], required: true, expiry: true, label: false },
  { key: 'commercial_register', ar: 'السجل التجاري', en: 'Commercial register', party: ['company'], required: true, expiry: true, label: false },
  { key: 'tax_card', ar: 'البطاقة الضريبية', en: 'Tax card', party: ['company'], required: true, expiry: true, label: false },
  // رخصة التشغيل: main بيقول متبقاش إلزامية لحد ما محمد يرد — اختيارية دلوقتي، والخاصية موجودة عشان تتحول بكلمة واحدة.
  { key: 'operating_licence', ar: 'رخصة التشغيل', en: 'Operating licence', party: ['individual', 'company'], required: false, pending_required: true, expiry: true, label: false },
  { key: 'other', ar: 'مستند آخر', en: 'Other document', party: ['individual', 'company'], required: false, expiry: false, label: true },
];

const BY_AR = new Map(TYPES.map((t) => [t.ar, t]));
const BY_KEY = new Map(TYPES.map((t) => [t.key, t]));
const AR_LIST = TYPES.map((t) => t.ar);

const partyKindOf = (k) => (String(k || '').toLowerCase() === 'company' ? 'company' : 'individual');
const typeOf = (ar) => BY_AR.get(String(ar || '').trim()) || null;
const isClientKind = (ar) => BY_AR.has(String(ar || '').trim());

// المطلوب من العميل حسب نوع حسابه. النوع مش معروف (null/'') ⇒ مفيش إلزام ومفيش منع.
function requiredFor(kind) {
  if (kind == null || kind === '') return [];
  const k = partyKindOf(kind);
  return TYPES.filter((t) => t.required && t.party.includes(k)).map((t) => t.ar);
}

const ymd = (v) => {
  const s = String(v == null ? '' : v).trim();
  if (!s) return null;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[1] + '-' + m[2] + '-' + m[3] : null;
};
const today = () => new Date().toISOString().slice(0, 10);

// تحقق التواريخ: صيغة سليمة · الإصدار مش في المستقبل · الانتهاء بعد الإصدار.
function dates(b, bad) {
  const issued = ymd(b && b.issued_at), expires = ymd(b && b.expires_at);
  if (b && b.issued_at && !issued) throw bad('تاريخ الإصدار غير صحيح — استخدم التاريخ بالشكل سنة-شهر-يوم.');
  if (b && b.expires_at && !expires) throw bad('تاريخ الانتهاء غير صحيح — استخدم التاريخ بالشكل سنة-شهر-يوم.');
  if (issued && issued > today()) throw bad('تاريخ الإصدار مش ممكن يكون في المستقبل.');
  if (issued && expires && expires <= issued) throw bad('تاريخ الانتهاء لازم يكون بعد تاريخ الإصدار.');
  return { issued_at: issued, expires_at: expires };
}

// الحالة اللي الشاشة بتعرضها. مفيش تاريخ انتهاء = «التاريخ مش مسجّل»، مش «منتهي».
function status(doc) {
  const d = doc || {};
  if (d.review_state === 'rejected') return 'rejected';
  if (!d.id) return 'missing';
  if (d.review_state === 'needs_review') return 'review';
  const ex = ymd(d.expires_at);
  if (!ex) return 'nodate';
  const t = today();
  if (ex < t) return 'expired';
  const days = Math.round((Date.parse(ex + 'T00:00:00Z') - Date.parse(t + 'T00:00:00Z')) / 86400000);
  return days <= SOON_DAYS ? 'soon' : 'valid';
}

module.exports = { TYPES, AR_LIST, SOON_DAYS, isClientKind, typeOf, requiredFor, partyKindOf, dates, status, ymd, today };
