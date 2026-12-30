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
function placeName(code) {
  const x = String(code || '').trim();
  if (!x) return '';
  try { const D = require('./db'); const r = D.db.prepare('SELECT name FROM places WHERE code=?').get(x); return (r && r.name) ? String(r.name) : x; } catch (e) { return x; }
}
// مسار الرحلة كنص: {ar:'من ديزل لـابو رواش', en:'from Diziel to Abu Rawash'}
function tripLabel(o) {
  const f = placeName(o && o.from_place), t = placeName(o && o.to_place);
  //   نص ناقص أفضل من شرطة: إن كان طرف واحد معروفًا نقوله وحده، وإن لم يكن هناك مسار أصلًا نرجع فارغًا
  if (f && t) return { ar: 'من ' + f + ' لـ' + t, en: 'from ' + f + ' to ' + t, has_route: true };
  if (f) return { ar: 'من ' + f, en: 'from ' + f, has_route: true };
  if (t) return { ar: 'لـ' + t, en: 'to ' + t, has_route: true };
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


// NOTIFY-EN-026 (٣٠ ديسمبر ٢٠٢٦): رسائل الإشعارات بتتبعت كـtitle/body نص جاهز، فقاموس الواجهة مش بيمسكها.
// القالب هنا بيحوّل النص اللي فيه بيانات (${...}) للإنجليزي والقيمة بتفضل زي ما هي (اسم/مكان/كود).
const TPL = [
  ["الرحلة ${code} (${o.from_place || ''} ← ${o.to_place || ''}): ${m[1]}.", "Trip ${code} (${o.from_place || ''} ← ${o.to_place || ''}): ${m[1]}."],
  ["اتضاف مستخدم (${row.username}) بدور ${row.role}.", "User (${row.username}) added with role ${row.role}."],
  ["اتضافت الشاحنة ${code}${plate ? ' (' + plate + ')' : ''}.", "Truck ${code}${plate ? ' (' + plate + ')' : ''} added."],
  ["نقلة جديدة بانتظار اعتمادك", "A new trip is awaiting your approval"],
  ["مدير الأوبريشن أنشأ النقلة ${code}. محتاجة اعتماد المدير التنفيذي والأدمن.", "The operations manager created trip ${code}. It needs the CEO's and the admin's approval."],
  ["نقلة بانتظار اعتمادك", "A trip is awaiting your approval"],
  ["القيد ${code}${row && row.type ? ' (' + row.type + ')' : ''} اتلغى. راجع سجل الحسابات.", "Entry ${code}${row && row.type ? ' (' + row.type + ')' : ''} was voided. Check the accounts log."],
  ["النقلة ${code}: اتقفلت تسويتها. راجع كشف حسابك للتفاصيل.", "Trip ${code}: its settlement is closed. Check your statement for details."],
  ["بلاغ عجز ${code} على النقلة ${row && row.operation || ''}. راجعه وخذ قرارك.", "Shortage report ${code} on trip ${row && row.operation || ''}. Review it and decide."],
  ["البلاغ ${code}${row.title ? ' (' + String(row.title).slice(0, 60) + ')' : ''}: ${String(row.status || '')}.", "Report ${code}${row.title ? ' (' + String(row.title).slice(0, 60) + ')' : ''}: ${String(row.status || '')}."],
  ["اتسجل السائق ${row && row.name || code}.", "Driver ${row && row.name || code} registered."],
  ["مصروف ${code}${row && row.category ? ' (' + row.category + ')' : ''} بانتظار الاعتماد.", "Expense ${code}${row && row.category ? ' (' + row.category + ')' : ''} awaiting approval."],
  ["العهدة ${code} على النقلة ${row && row.operation || ''}: ${t}.", "Advance ${code} on trip ${row && row.operation || ''}: ${t}."],
  ["فاتورة الإيجار ${code} على النقلة ${row && row.operation || ''}: ${t}.", "Rent invoice ${code} on trip ${row && row.operation || ''}: ${t}."],
  ["المفاتيح دي من إشعارات فعلية اتبعتت. ضيف أي مفتاح منها في settings.notif_priority عشان ياخد أولوية (urgent / normal / low).", "These keys come from notifications actually sent. Add any of them to settings.notif_priority to give it priority (urgent / normal / low)."],
];
function tplRegex(t) {
  const parts = String(t).split(/\$\{[^}]*\}/);
  return new RegExp('^' + parts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)') + '$');
}
function tplFill(e) {
  const parts = String(e).split(/\$\{[^}]*\}/);
  return (m) => { let out = parts[0]; for (let i = 1; i < parts.length; i++) out += (m[i] || '') + parts[i]; return out; };
}
const TPLP = TPL.map(([a, b]) => [tplRegex(a), tplFill(b)]);
function tplEn(src) {
  for (const [re, fn] of TPLP) {
    const m = re.exec(src);
    if (!m) continue;
    const v = fn(m);
    // الإنجليزي الناتج لازم ميكونش فيه عربي من القالب نفسه (القيم اللي جوه قد تكون عربي وده مقبول)
    const skeleton = String(fn(m.map((x, i) => (i === 0 ? '' : 'X')))).replace(/X/g, '');
    if (!/[\u0600-\u06FF]/.test(skeleton)) return v;
  }
  return null;
}

const AR = /[\u0600-\u06FF]/;
function en(text) {
  const src = String(text == null ? '' : text).trim();
  if (!src) return '';
  if (!AR.test(src)) return src;
  let out = src;
  for (const [ar, e] of MAP) { if (out.indexOf(ar) >= 0) out = out.split(ar).join(' ' + e + ' '); }
  out = out.replace(/\s{2,}/g, ' ').replace(/\s+([،.:;!?])/g, '$1').trim();
  if (!AR.test(out)) return out;
  const t = tplEn(src);   // NOTIFY-EN-026: قوالب الإشعارات (فيها بيانات) قبل التسليم بلا ترجمة
  if (t) return t;
  return null;
}
module.exports = { en, MAP, cleanName, humanKey, sanitize, problems, placeName, tripLabel, tripLabelByCode, offerLabel };
