'use strict';
// UI-159 (قرار محمد ٢٥ ديسمبر): نوع المستند كان نص حر — «رخصه» أو «رخصة» مش بتتطابق مع أنواع البوابة،
//   فالمستند مش بيتحسب. الموديول ده بيوحّد النص العربي ويحوّله لنوع قياسي واحد، وبيقول النوع محتاج تاريخ انتهاء ولا لأ.
const T = {
  DL: 'رخصة قيادة',
  VEH: 'رخصة عربية',
  ID: 'بطاقة / سجل تجاري',
  INS: 'التأمين',
  WAY: 'بوليصة شحن',
  POD: 'إثبات تسليم (POD)',
  ROAD: 'مصروفات طريق',
  OTHER: 'أخرى',
  NID: 'بطاقة الرقم القومي',
  TAX: 'بطاقة ضريبية',
  CRIM: 'صحيفة الحالة الجنائية',
  INV: 'إيصال / فاتورة'
};
const ALIASES = [
  [T.DL, ['رخصه قياده', 'رخصه سواقه', 'رخصة سواقه', 'رخصه السواق', 'رخصه سواق', 'رخصه القياده', 'driving license', 'dl']],
  [T.VEH, ['ترخيص', 'رخصه', 'رخصه عربيه', 'ترخيص عربيه', 'ترخيص المركبه', 'رخصه المركبه', 'vehicle license']],
  [T.ID, ['سجل تجاري', 'بطاقة / سجل تجاري', 'commercial register']],
  [T.NID, ['بطاقه', 'بطاقه الرقم القومي', 'بطاقة الرقم القومي', 'national id']],
  [T.TAX, ['البطاقه الضريبيه', 'بطاقه ضريبيه', 'بطاقة ضريبية', 'tax card']],
  [T.CRIM, ['صحيفه الحاله الجنائيه', 'صحيفة الحالة الجنائية', 'فيش', 'فيش جنائي', 'criminal record']],
  [T.INV, ['فاتوره', 'فاتورة', 'ايصال', 'invoice', 'receipt']],
  [T.INS, ['تامين', 'وثيقه تامين', 'بوليصة تامين', 'insurance']],
  [T.WAY, ['بوليصه', 'بوليصة شحن', 'waybill', 'bol']],
  [T.POD, ['اثبات تسليم', 'ايصال استلام', 'pod', 'proof of delivery']],
  [T.ROAD, ['مصروف طريق', 'مصروفات الطريق', 'ايصال مصروف', 'road expense']]
];
function normAr(v) {
  return String(v == null ? '' : v)
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')      // تشكيل وتطويل
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim().toLowerCase()
    .split(' ').map((w) => (w.length > 3 && w.startsWith('ال') ? w.slice(2) : w)).join(' ');
}
function canon() {
  const parts = [...arguments].map(normAr).filter(Boolean);
  if (!parts.length) return null;
  const hay = parts.join(' ');
  // الأطول الأول: «رخصة قيادة» قبل «رخصة»
  const flat = [];
  for (const [canonical, alts] of ALIASES) { flat.push([canonical, normAr(canonical)]); for (const a of alts) flat.push([canonical, normAr(a)]); }
  flat.sort((a, b) => b[1].length - a[1].length);
  for (const [canonical, needle] of flat) if (needle && (' ' + hay + ' ').includes(' ' + needle + ' ')) return canonical;
  for (const [canonical, needle] of flat) if (needle && hay.includes(needle)) return canonical;
  return null;
}
const NEEDS_EXPIRY = [T.DL, T.VEH, T.INS, T.ID, T.NID, T.TAX];
const expiryRequired = (kind) => NEEDS_EXPIRY.includes(canon(kind) || kind);
module.exports = { T, normAr, canon, expiryRequired, NEEDS_EXPIRY };
