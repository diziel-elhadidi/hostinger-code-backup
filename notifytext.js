'use strict';
// notifytext.js — 2026-12-15 (قرار محمد): أي نص يُرسَل من السيرفر للتطبيق = عربي + إنجليزي.
// الطريقة: قاموس عبارات مرتب من الأطول للأقصر + إعادة تركيب. لو النص لا يزال فيه حروف عربية بعد الترجمة،
// الدالة ترجع null (أي «غير مترجم») ونسجّل الحالة لنضيفها — لا نبعث إنجليزيًا مزيّفًا.
const MAP = [
  ['رسالة جديدة — رحلة', 'New message — trip'],
  ['صورة في محادثة رحلة', 'Photo in trip chat'],
  ['قناة الرحلة', 'Trip channel'],
  ['قناة العميل والوكيل', 'Client & agent channel'],
  ['طلب ربط عربية', 'Truck link request'],
  ['طلب ربط', 'Link request'],
  ['طلب ربط من وكيل', 'Link invitation from an agent'],
  ['تمت الموافقة على طلب الربط', 'Link request approved'],
  ['طلب الربط اترفض', 'Link request rejected'],
  ['الشركة وافقت', 'Company approved'],
  ['الشركة رفضت', 'Company rejected'],
  ['سجلك اتعتمد', 'Your record was approved'],
  ['سجلك اترفض', 'Your record was rejected'],
  ['تمت الموافقة على فتح رخصة', 'Licence access approved'],
  ['طلب الرخصة اترفض', 'Licence request rejected'],
  ['تم سحب إذن فتح الرخصة', 'Licence access revoked'],
  ['طلب فتح رخصة', 'Licence access request'],
  ['طلب على رخصة غير مرفوعة', 'Request on a missing licence'],
  ['مستند جديد على الرحلة', 'New document on the trip'],
  ['السائق رفع', 'Driver uploaded'],
  ['اتسجل وزن تحميل', 'Load weight recorded'],
  ['اتسجل وزن تفريغ', 'Unload weight recorded'],
  ['العميل اعترض على الوزن واقترح', 'Client disputed the weight and proposed'],
  ['السواق قبل الاقتراح', 'Driver accepted the proposal'],
  ['السواق رفض الاقتراح', 'Driver rejected the proposal'],
  ['علامة عطلة', 'Dwell mark'],
  ['العطلة', 'dwell'],
  ['بندور على شاحنة', 'Looking for a truck'],
  ['طلبك وصل', 'Your request arrived'],
  ['طلبك اتوافق', 'Your request was approved'],
  ['طلبك اترفض', 'Your request was rejected'],
  ['طلبك اتلغى', 'Your request was cancelled'],
  ['عقدك اتسعّر', 'Your contract was priced'],
  ['عقدك اترفض', 'Your contract was rejected'],
  ['اتغيرت حالة النقلة', 'Trip status changed'],
  ['النقلة اتلغت', 'Trip cancelled'],
  ['إصدار بوليصة', 'Bill of lading issued'],
  ['البوليصة', 'bill of lading'],
  ['السائق', 'Driver'],
  ['العميل', 'Client'],
  ['العمليات', 'Operations'],
  ['المبيعات', 'Sales'],
  ['الوكيل', 'Agent'],
  ['النظام', 'System'],
  ['الوزن المعتمد بقى', 'effective weight is now'],
  ['الوزن الأصلي هو المعتمد', 'the original weight stands'],
  ['الخطوة الجاية', 'Next step'],
  ['رحلة', 'trip'],
  ['النقلة', 'trip'],
  ['صافي', 'net'],
  ['إجمالي', 'total'],
  ['طن', 't'],
  ['جنيه', 'EGP'],
  ['صورة جديدة', 'new photo'],
  ['صورة', 'photo'],
  ['الطلب', 'request'],
  ['اتوافق عليه', 'was approved'],
  ['اترفض', 'was rejected'],
  ['اتسحب', 'was revoked'],
  ['اتلغى', 'was cancelled'],
  ['لا شيء مطلوب منك', 'no action needed from you'],
  ['بعت لك دعوة ربط مع وكالته', 'invited you to link with their agency'],
  ['محتاج مراجعة', 'needs review'],
  ['تم التحميل', 'loaded'],
  ['في الطريق', 'in transit'],
  ['تم التسليم', 'delivered'],
  ['جاري التنفيذ', 'in progress'],
  ['ساعة', 'h'],
  ['دقيقة', 'min'],
  ['الساعة', 'at'],
  ['من', 'from'],
  ['إلى', 'to'],
  ['على', 'on'],
  ['و', 'and'],
  ['—', '—'],
];

// ---------- 2026-12-15 (قرار محمد): لا كود خام ولا مفتاح داخلي ولا تاريخ داخل نص موجّه للمستخدم ----------
// أي حقل يقارن به الكود = كود إنجليزي ثابت. أي حقل يظهر للمستخدم = نص منفصل (هنا).
// LK-2026-011 / TR-TST-05 / CD-004
const CODE_ANY = /\b[A-Z]{2,4}(?:-[A-Z0-9]{1,6}){1,3}\b/g;
// كود العربية: بيتبدل بالپليت
const CODE_TRUCK = /\bTR(?:-[A-Z0-9]{1,6}){1,3}\b/g;
// مفتاح داخلي بين قوسين
const KEY_PAREN = /\(\s*([a-z][a-z0-9]*(?:_[a-z0-9]+)+)\s*\)/g;
// شارة [اختبار 2026-12-15]
const MARKER = /\[[^\]]*\]/g;
const DATE_ANY = /\b\d{1,4}[-\/.]\d{1,2}[-\/.]\d{1,4}\b/;
const KIND_HUMAN = {
  agent_truck: ['طلب ربط عربية بوكيل', 'truck link request to an agent'],
  owner_truck: ['طلب ربط ملكية عربية', 'truck ownership link request'],
  driver_truck: ['طلب ربط سواق بعربية', 'driver link request'],
  agent_change: ['طلب تغيير وكيل', 'agent change request'],
  link_request: ['طلب ربط', 'link request']
};
function humanKey(k, lang) {
  const v = KIND_HUMAN[String(k || '')];
  if (v) return lang === 'en' ? v[1] : v[0];
  return lang === 'en' ? 'request' : 'طلب';
}
// اسم يظهر للمستخدم: من غير شارة [اختبار ...] ومن غير كود جواه ومن غير مفتاح داخلي
function cleanName(s) {
  let x = String(s == null ? '' : s);
  x = x.replace(MARKER, ' ').replace(KEY_PAREN, ' ');
  x = x.replace(CODE_ANY, (m) => (/\d/.test(m) ? ' ' : m));
  x = x.replace(/\s{2,}/g, ' ').replace(/\s*[—–-]\s*$/, '').replace(/^\s*[—–-]\s*/, '');
  return x.trim();
}
// تنظيف نص إشعار: المفتاح الداخلي يتحوّل نص مفهوم، كود العربية يتحوّل پليت، والباقي يتشال
function sanitize(text, o) {
  o = o || {}; const lang = o.lang === 'en' ? 'en' : 'ar';
  let x = String(text == null ? '' : text);
  x = x.replace(KEY_PAREN, (m, k) => ' ' + humanKey(k, lang) + ' ');
  if (typeof o.plateOf === 'function') x = x.replace(CODE_TRUCK, (m) => { const p = String(o.plateOf(m) || '').trim(); return p ? ' ' + p + ' ' : ' '; });
  x = x.replace(CODE_ANY, (m) => (/\d/.test(m) ? ' ' : m));
  x = x.replace(MARKER, ' ');
  x = x.replace(/\s{2,}/g, ' ').replace(/\s+([،.:;!?])/g, '$1').replace(/\s*[—–-]\s*(?=[.،]|$)/g, ' ');
  return x.replace(/\s{2,}/g, ' ').trim();
}
// المشاكل التي كانت في النص قبل التنظيف — تُسجَّل لنعرف من ما زال يبني نصًا بكود
function problems(text) {
  const x = String(text == null ? '' : text); const out = [];
  if (/\(\s*[a-z][a-z0-9]*(?:_[a-z0-9]+)+\s*\)/.test(x)) out.push('internal_key');
  const codes = (x.match(/\b[A-Z]{2,4}(?:-[A-Z0-9]{1,6}){1,3}\b/g) || []).filter((m) => /\d/.test(m));
  if (codes.length) out.push('code');
  if (DATE_ANY.test(x)) out.push('date');
  if (/\[[^\]]*\]/.test(x)) out.push('marker');
  return out;
}


// ---------- 2026-12-15: جملة من الأسماء لا من الأكواد ----------
// اسم المكان من كوده (PL-002 ← ابو رواش). إن لم يكن الكود موجودًا في الأماكن نرجعه كما هو.
function placeName(code, lang) {
  const x = String(code || '').trim();
  if (!x) return '';
  // PLACE-NAME-I18N (١ يناير ٢٠٢٧): الإنجليزي بياخد name_en، ولو فاضي بيرجع الاسم العربي — مش فاضي.
  try { const D = require('./db'); const N = require('./names'); const r = D.db.prepare('SELECT ' + N.placeCols(D) + ' FROM places WHERE code=?').get(x); return (r && N.placePick(r, lang)) || (r && r.name ? String(r.name) : x); } catch (e) { return x; }
}
// مسار الرحلة كنص: {ar:'من ديزل لـابو رواش', en:'from Diziel to Abu Rawash'}
function tripLabel(o) {
  const f = placeName(o && o.from_place, 'ar'), t = placeName(o && o.to_place, 'ar');
  // الإنجليزي بيتبني من name_en — عشان إشعار إنجليزي مايبقاش فيه اسم مدينة عربي
  const fe = placeName(o && o.from_place, 'en') || f, te = placeName(o && o.to_place, 'en') || t;
  //   نص ناقص أفضل من شرطة: إن كان طرف واحد معروفًا نقوله وحده، وإن لم يكن هناك مسار أصلًا نرجع فارغًا
  if (f && t) return { ar: 'من ' + f + ' لـ' + t, en: 'from ' + fe + ' to ' + te, has_route: true };
  if (f) return { ar: 'من ' + f, en: 'from ' + fe, has_route: true };
  if (t) return { ar: 'لـ' + t, en: 'to ' + te, has_route: true };
  return { ar: '', en: '', has_route: false };
}


// مسار من كود الرحلة أو الطلب — من غير ما كل ملف يعمل استعلامه
function tripLabelByCode(opCode) {
  const x = String(opCode || '').trim();
  if (!x) return { ar: '', en: '', has_route: false };
  //   2026-12-15: الأماكن ليست على جدول operations — تُقرأ من العرض المرتبط بالنقلة
  try {
    const D = require('./db');
    const o = D.db.prepare('SELECT f.from_place AS from_place, f.to_place AS to_place FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE o.code=?').get(x);
    return tripLabel(o || {});
  } catch (e) { return { ar: '', en: '', has_route: false }; }
}
function offerLabel(offerCode) {
  const x = String(offerCode || '').trim();
  if (!x) return { ar: '', en: '', has_route: false };
  try { const D = require('./db'); const o = D.db.prepare('SELECT from_place,to_place FROM offers WHERE code=?').get(x); return tripLabel(o || {}); } catch (e) { return { ar: '', en: '', has_route: false }; }
}

// NOTIFICATIONS-NO-I18N-SYSTEMIC-01 (١ يناير ٢٠٢٧): قاموس الإشعارات الكامل — ٤٩١ نص إشعار
//   (من جرد ٥١٣: ٤٢٢ جديد + ٩١ موجود، والـ٢٢ اللي فيهم ${} متسابين للمرحلة اللي بعدها).
//   مطابقة **كاملة** الأول (النص زي ما هو) قبل مطابقة القاموس الجزئية تحت — عشان جملة كاملة
//   تطلع ترجمتها الصح، والقاموس القديم يفضل شغال للنصوص اللي جواه أسماء أماكن/أكواد.
const EXACT = (() => { try { return require('./i18n/notify-en.json'); } catch (e) { return {}; } })();
//   طبقة القوالب: ٢١ نص فيهم متغيرات (أكواد/أرقام/أسماء). كل قالب = regex على الشكل العربي
//   + قالب إنجليزي بـ$1..$n. القالب الواحد اللي فيه تعبير شرطي (وضع العهدة ورقي/إلكتروني) **متساب عربي**:
//   قيمته بتتخزن، وترجمتها وقت العرض مش هنا.
const PATTERNS = (() => { try { return require('./i18n/notify-en-patterns.json').map((x) => ({ re: new RegExp('^' + x.re + '$'), en: x.en, ar: x.ar })); } catch (e) { return []; } })();
const AR = /[\u0600-\u06FF]/;
function en(text) {
  const src = String(text == null ? '' : text).trim();
  if (!src) return '';
  if (!AR.test(src)) return src;
  if (Object.prototype.hasOwnProperty.call(EXACT, src)) return EXACT[src];   // مطابقة كاملة = ترجمة معتمدة
  for (const p of PATTERNS) { const m = p.re.exec(src); if (m) { try { const out2 = src.replace(p.re, p.en); return AR.test(out2) ? null : out2; } catch (e) { break; } } }   // قالب بمتغيرات — ممنوع إنجليزي مخلوط بعربي
  let out = src;
  for (const [ar, e] of MAP) { if (out.indexOf(ar) >= 0) out = out.split(ar).join(' ' + e + ' '); }
  out = out.replace(/\s{2,}/g, ' ').replace(/\s+([،.:;!?])/g, '$1').trim();
  return AR.test(out) ? null : out;
}
module.exports = { en, MAP, cleanName, humanKey, sanitize, problems, placeName, tripLabel, tripLabelByCode, offerLabel };
