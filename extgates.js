'use strict';
// ============================================================================
// extgates.js — مفاتيح الميزات الخارجية التسع (أمر main، ٢١ ديسمبر ٢٠٢٦)
//
// تسع ميزات الكود بتاعها بيتبني، بس عمرها ما هتشتغل قبل تعاقد أو حساب خارجي:
// واتساب · الفاتورة الإلكترونية · الإيصال الإلكتروني · توقيع العقود · بيع التأمين
// · التليماتكس · I-Score · محفظة السواق والدفع الفوري · تمويل الفواتير.
//
// القاعدة اللي بنشتغل بيها:
//   • كل ميزة ورا مفتاح إعداد واحد، مقفول افتراضيًا (مفيش صف في settings = مقفول).
//   • المفتاح مقفول = رد واضح بالعربي والإنجليزي «مش متاحة دلوقتي» + سببها (ناقص إيه)،
//     مش استثناء ولا 500 ولا 200 كاذبة بتقول «تم».
//   • المفتاح مفتوح = الكود بيكمل عادي. المفتاح مش بديل عن التعاقد، هو القفل بتاعه.
//
// القراءة من هنا بس (مصدر واحد للحقيقة). الكتابة من مسار الإعدادات، أدمن، ومسجّلة في التدقيق.
// ============================================================================
const D = require('./db');

const GATES = [
  { item: 1, code: 'WHATSAPP', key: 'whatsapp_enabled',
    ar: 'ربط واتساب', en: 'WhatsApp Business link',
    need_ar: 'حساب WhatsApp Business API معتمد', need_en: 'an approved WhatsApp Business API account' },
  { item: 2, code: 'ETA_INVOICE', key: 'eta_enabled',
    ar: 'الفاتورة الإلكترونية (ETA)', en: 'ETA e-invoice',
    need_ar: 'شهادة الختم الإلكتروني وتسجيل المنشأة عند مصلحة الضرائب', need_en: 'an e-seal certificate and ETA seller registration' },
  { item: 3, code: 'ETA_RECEIPT', key: 'eta_receipt_enabled',
    ar: 'الإيصال الإلكتروني', en: 'ETA e-receipt',
    need_ar: 'نفس شهادة الختم وتسجيل المنشأة عند المصلحة', need_en: 'the same e-seal certificate and ETA seller registration' },
  { item: 4, code: 'CONTRACT_ESIGN', key: 'contract_esign_enabled',
    ar: 'التوقيع والختم الإلكتروني للعقود', en: 'Contract e-signature and e-seal',
    need_ar: 'مزوّد توقيع إلكتروني معتمد', need_en: 'an accredited e-signature provider' },
  { item: 5, code: 'INSURANCE_SALE', key: 'insurance_sale_enabled',
    ar: 'بيع التأمين على النقلة', en: 'Trip insurance sale',
    need_ar: 'تعاقد مع الوطنية وشركتين تأمين', need_en: 'a contract with Al-Wataniya and two insurers' },
  { item: 6, code: 'TELEMATICS', key: 'telematics_enabled',
    ar: 'التليماتكس (جهاز التتبع)', en: 'Telematics (tracking device)',
    need_ar: 'أجهزة تتبع متعاقد عليها', need_en: 'contracted tracking devices' },
  { item: 7, code: 'ISCORE', key: 'iscore_enabled',
    ar: 'استعلام I-Score', en: 'I-Score credit check',
    need_ar: 'اتفاقية استعلام مع I-Score', need_en: 'an I-Score enquiry agreement' },
  { item: 8, code: 'WALLET_PAYOUT', key: 'wallet_payout_enabled',
    ar: 'محفظة السواق والدفع الفوري', en: 'Driver wallet and InstaPay payout',
    need_ar: 'شريك دفع وترخيص', need_en: 'a payment partner and licence' },
  { item: 9, code: 'INVOICE_FACTORING', key: 'invoice_factoring_enabled',
    ar: 'تمويل الفواتير (factoring)', en: 'Invoice factoring',
    need_ar: 'بنك أو شريك تمويل', need_en: 'a bank or funding partner' },
];

const norm = (x) => String(x == null ? '' : x).trim().toLowerCase();
function find(codeOrKey) {
  const s = norm(codeOrKey);
  return GATES.find((g) => norm(g.code) === s || norm(g.key) === s) || null;
}
const KEYS = GATES.map((g) => g.key);

// الفلاج: مفيش صف = مقفول. أي قيمة غير واضحة = مقفول (الأمان أولًا).
function enabled(codeOrKey) {
  const g = find(codeOrKey);
  if (!g) return false;
  try {
    const r = D.db.prepare('SELECT v FROM settings WHERE k=?').get(g.key);
    if (!r) return false;
    let v = r.v;
    try { v = JSON.parse(v); } catch (e) { /* قيمة نصية قديمة */ }
    if (v === true) return true;
    if (typeof v === 'number') return v === 1;
    return ['1', 'true', 'on', 'yes'].includes(norm(v));
  } catch (e) { return false; }
}

function message(g) {
  return {
    ar: 'الميزة دي مش متاحة دلوقتي: ' + g.ar + '. محتاجة ' + g.need_ar + '، وهتشتغل لما يتوفر ويتفتح مفتاحها من الإعدادات.',
    en: 'This feature is not available yet: ' + g.en + '. It needs ' + g.need_en + '; it will stay off until that is in place and its switch is turned on in settings.',
  };
}

// جسم الرد الموحّد: {error, error_en} — الواجهة بتختار بلغتها (نفس قاعدة httperr.js)
function notAvailable(codeOrKey) {
  const g = find(codeOrKey);
  if (!g) return { error: 'ميزة غير معروفة', error_en: 'Unknown feature', code: 'FEATURE_UNKNOWN' };
  const m = message(g);
  return { error: m.ar, error_en: m.en, code: 'FEATURE_NOT_AVAILABLE', feature: g.code, key: g.key };
}

// حالة ميزة واحدة — للشاشات (بدون كتابة)
function state(codeOrKey) {
  const g = find(codeOrKey);
  if (!g) return null;
  const m = message(g);
  return { item: g.item, code: g.code, key: g.key, name_ar: g.ar, name_en: g.en, available: enabled(g.key), need_ar: g.need_ar, need_en: g.need_en, message_ar: m.ar, message_en: m.en };
}
function list() { return GATES.map((g) => state(g.code)); }

// الفتح/الإغلاق: بيتنادى من مسار الإعدادات بعد فحص إن اللي بيفتح أدمن.
// القيمة boolean عشان eta_enabled تقرأها invoices.js بـ === true (مصدر واحد للقيمة).
function set(codeOrKey, on, actor) {
  const g = find(codeOrKey);
  if (!g) throw new Error('مفتاح ميزة غير معروف: ' + codeOrKey);
  const before = enabled(g.key);
  D.setSetting(g.key, !!on, actor || 'system');
  const after = enabled(g.key);
  if (before !== after) {
    try { D.audit(actor || 'system', after ? 'ext_gate_on' : 'ext_gate_off', 'settings', g.key, { feature: g.code, before, after, at: new Date().toISOString() }); } catch (e) { /* التدقيق ما يعطّلش الحفظ */ }
  }
  return { before, after };
}

// راوت قراءة: GET /api/ext/status (كل الميزات) و GET /api/ext/<code> (ميزة واحدة)
async function route(ctx) {
  const { res, p, method, send } = ctx;
  if (!p || p[0] !== 'ext' || method !== 'GET') return false;
  if (p[1] === 'status') return send(res, 200, { gates: list(), note_ar: 'كل ميزة مقفولة لحد ما تعاقدها يتوفر ويتفتح مفتاحها من الإعدادات.', note_en: 'Every feature stays off until its contract is in place and its switch is turned on in settings.' }), true;
  const st = state(p[1]);
  if (!st) return false;
  return send(res, 200, st), true;
}

module.exports = { GATES, KEYS, find, enabled, state, list, set, message, notAvailable, route };
