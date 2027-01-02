'use strict';
// ============================================================================
// payterms.js — TERMS-ACCEPT-RECORD-V1 (بند ٦ من قايمة الفلوس، ٢٨ ديسمبر ٢٠٢٦)
//
//   «تسجيل قبول شروط الدفع بإصدار وتاريخ ومين قبل، لحظة الطلب — والبوابة تتحقق
//    من القبول المسجل مش من وجود pay_terms».
//
//   اللي كان: pay_terms مجرد حقل في الفورم (وقايمة إجبارية في العروض). مش بيسجل
//   إن العميل **شاف** الشروط ولا **وافق** عليها، ولا بإصدار إيه. فمفيش دليل لو
//   الإصدار اتغيّر أو العميل قال «أنا ماوافقتش».
//
//   اللي هنا: سجل قبول مستقل (user_id · party · version · accepted_at · ip · ua)،
//   والقرار في دالة واحدة `accepted(u)` — البوابة تسألها، مش تسأل الفورم.
//   مفيش فلوس هنا: السجل إثبات موافقة، مش حركة مالية ولا تغيير سعر.
// ============================================================================
const D = require('./db');

// الإصدار الحالي لنص شروط الدفع. تغييره من الإعدادات (pay_terms_version) بيخلي
// كل الحسابات تحتاج قبول جديد — وده المقصود: نص جديد = قبول جديد.
const DEFAULT_VERSION = 'v1';
function currentVersion() {
  let v = '';
  try { v = String((D.getSettings() || {}).pay_terms_version || '').trim(); } catch (e) { v = ''; }
  return (v || DEFAULT_VERSION).slice(0, 40);
}

// نص الشروط: بيتقرا من الإعدادات لو موجود، وإلا النص الافتراضي المختصر.
// (المحتوى نفسه قرار محمد — الكود مابيخترعش شروط.)
function termsText() {
  let t = '';
  try { t = String((D.getSettings() || {}).pay_terms_text || '').trim(); } catch (e) { t = ''; }
  return t.slice(0, 8000);
}

function record(u, version, meta) {
  if (!u || !u.id) throw new Error('مفيش حساب');
  const v = String(version || currentVersion()).slice(0, 40);
  const at = D.now();
  const m = meta || {};
  D.db.prepare('INSERT INTO pay_terms_acceptances(user_id, party, version, accepted_at, ip, ua) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id, version) DO NOTHING')
    .run(u.id, (u.party || null), v, at, String(m.ip || '').slice(0, 60) || null, String(m.ua || '').slice(0, 200) || null);
  return accepted(u);
}

// القبول المسجل للحساب على الإصدار الحالي — ده اللي البوابة بتسأل عنه.
function accepted(u) {
  const need = currentVersion();
  const out = { required_version: need, accepted: false, accepted_version: null, accepted_at: null, accepted_by: null };
  if (!u || !u.id) return out;
  try {
    const cur = D.db.prepare('SELECT version, accepted_at FROM pay_terms_acceptances WHERE user_id=? AND version=?').get(u.id, need);
    if (cur) return Object.assign(out, { accepted: true, accepted_version: cur.version, accepted_at: cur.accepted_at, accepted_by: u.name || u.username || null });
    const any = D.db.prepare('SELECT version, accepted_at FROM pay_terms_acceptances WHERE user_id=? ORDER BY id DESC LIMIT 1').get(u.id);
    if (any) return Object.assign(out, { accepted_version: any.version, accepted_at: any.accepted_at, accepted_by: u.name || u.username || null });
  } catch (e) { /* جدول لسه مااتعملش = مفيش قبول مسجل (فشل مغلق) */ }
  return out;
}

// ---------- البوابة (بند ٥: إطلاق pay_terms_accept_mode) ----------
// off: مفيش فحص · warn: بيسجل ومابيمنعش · enforce: بيمنع الطلب لحد ما القبول المسجل يبقى على الإصدار الحالي.
// الافتراضي warn: الإطلاق قرار محمد — الكود بيمشي على الوضع اللي في الإعدادات بس.
const MODES = ['off', 'warn', 'enforce'];
function mode() {
  let v = '';
  try { v = String((D.getSettings() || {}).pay_terms_accept_mode || '').trim().toLowerCase(); } catch (e) { v = ''; }
  return MODES.includes(v) ? v : 'warn';
}
function gate(u) {
  // PAYTERMS-NO-TEXT (١ يناير ٢٠٢٧): مفيش نص منشور ⇒ مفيش حاجة يوافق عليها — تخطي، مش منع (كان بيوقف كل طلب على مستند فاضي).
  try { if (!String(termsText() || '').trim()) return { ok: true, mode: mode(), skipped: 'NO_TEXT' }; } catch (e) { }
  const md = mode();
  if (md === 'off') return { ok: true, mode: md, skipped: true };
  const st = accepted(u);
  if (st.accepted) return { ok: true, mode: md, accepted_at: st.accepted_at };
  if (md === 'warn') {
    try { D.audit((u && u.username) || 'system', 'pay_terms_warn', 'pay_terms', st.required_version, { party: (u && u.party) || null }); } catch (e) {}
    return { ok: true, mode: md, warning: 'PAY_TERMS_NOT_ACCEPTED', required_version: st.required_version };
  }
  return { ok: false, mode: md, code: 'PAY_TERMS_NOT_ACCEPTED', required_version: st.required_version };
}

async function route({ req, res, p, method, u, send, readBody, bad, ctx }) {
  if (p[0] !== 'pay-terms') return false;
  if (method === 'GET' && !p[1]) {
    return send(res, 200, Object.assign({ text: termsText() }, accepted(u))), true;
  }
  if (method === 'POST' && p[1] === 'accept') {
    const b = (await readBody(req)) || {};
    if (b.accepted !== true) throw bad('يجب الموافقة على شروط الدفع أولًا');
    const v = String(b.version || '').trim() || currentVersion();
    if (v !== currentVersion()) throw bad('نص شروط الدفع اتغيّر — اقرأ الإصدار الحالي ووافق عليه');
    const st = record(u, v, { ip: (ctx && ctx.ip) || '', ua: String((req && req.headers && req.headers['user-agent']) || '') });
    try { D.audit(u.username, 'pay_terms_accept', 'pay_terms', v, { party: u.party || null }); } catch (e) {}
    return send(res, 200, Object.assign({ ok: true }, st)), true;
  }
  return false;
}

// ===== catalogue of payment-term codes (from release; used by delivergate/portal) =====
const CODES = ['immediate', 'advance', 'on_delivery', 'credit'];
const LABELS = { immediate: 'فوري', advance: 'مقدم', on_delivery: 'بعد التفريغ', credit: 'آجل بعدد أيام' };
const ALIASES = {
  immediate: 'immediate', 'فوري': 'immediate', فورى: 'immediate',
  // TERMS-ONE-LIST: القيم اللي كانت في القايمتين القديمتين ومالهاش مقابل هنا — بتتحول لكود موجود
  cash: 'immediate', 'كاش': 'immediate', 'نقدي': 'immediate',
  advance: 'advance', 'مقدم': 'advance',
  on_delivery: 'on_delivery', 'بعد التفريغ': 'on_delivery', 'عند التفريغ': 'on_delivery', delivery: 'on_delivery',
  'عند التسليم': 'on_delivery', 'دفع عند التسليم': 'on_delivery',
  credit: 'credit', 'آجل بعدد أيام': 'credit', 'آجل': 'credit', 'اجل': 'credit', 'credit30': 'credit', credit60: 'credit', credit90: 'credit',
  // CREDIT-ALLOWED-ADMIN-GATE (قرار main ٢ يناير ٢٠٢٧): **التقسيط = آجل** — تصنيف مش رقم.
  // قبل كده «تقسيط ٣ أقساط» كان بيرجع unknown، وunknown بيتحوّل كاش ⇒ بوابة الآجل بتعدّيه.
  'تقسيط': 'credit', 'تقسيط ٣ أقساط': 'credit', 'تقسيط ١٢ شهر': 'credit', installment: 'credit', installments: 'credit'
};
const norm = (s) => String(s == null ? '' : s).trim().replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/\s+/g, ' ').toLowerCase();

// TERMS-ONE-LIST (٣١ ديسمبر ٢٠٢٦): تصنيف واحد لكل النظام — كاش · آجل · غير معروف.
//   قبل كده كان فيه قايمتين مختلفتين: credit-gate.js:10 وinvoices.js:737.
//   «immediate» كانت كاش في الأولى وغير معروفة في التانية، فطلب «فوري» كان بيدخل بوابة الائتمان.
//   أي حد محتاج يصنّف شرط دفع بيسأل الدالة دي — مفيش قايمة تانية في الكود.
const CASH_CODES = ['immediate', 'advance', 'on_delivery'];
function classify(value) {
  const c = codeOf(value);
  if (!c) return 'unknown';
  return CASH_CODES.includes(c) ? 'cash' : 'credit';
}

// بيرجّع الكود القانوني أو null لو مش معروف (مفيش تخمين)
function codeOf(value) {
  const v = norm(value);
  if (!v) return null;
  for (const k of Object.keys(ALIASES)) if (norm(k) === v) return ALIASES[k];
  // credit + رقم أيام (credit30 · credit 45)
  // ٣١ ديسمبر ٢٠٢٦: «آجل ٣٠ يوم» عربي كان بيرجع unknown فيتفهم كاش — بقى credit مع عدد الأيام.
  const m = v.match(/^(?:credit|آجل|اجل)\s*(\d{1,3})?$/);
  if (m) return 'credit';
  // «آجل 30 يوم» / «آجل 30» / «اجل ٤٥ يوم» — الحقل حر النص في meta (pay_terms: text)
  // واللي متخزّن على برود صيغ مختلفة. من غير السطر ده، «آجل 30 يوم» بيرجع null
  // فبوابة التسليم تفتكره «مش آجل» وتقفل شركة ليها آجل. (الرقم أيام مش شرط.)
  const mc = v.match(/^ا?جل\s*[0-9\u0660-\u0669]{0,3}\s*(يوم|يومان|شهر|شهور)?$/);
  if (mc) return 'credit';
  // التقسيط بصيغه: «تقسيط ٣ أقساط» · «تقسيط ١٢ شهر» · «installment 6»
  const mi = v.match(/^(?:credit|ا?جل|تقسيط|installments?)\s*([0-9\u0660-\u0669]{1,3})?\s*(اقساط|أقساط|شهر|شهور|months?)?$/);
  if (mi) return 'credit';
  return null;
}
function labelOf(value) { const c = codeOf(value); return c ? LABELS[c] : null; }
// آجل = معلومة مش منع. البوابة بتقرا من الخريطة — مش من بادئة نص.
function isCredit(value) { return codeOf(value) === 'credit'; }
function isKnown(value) { return codeOf(value) !== null; }

module.exports = { CASH_CODES, classify, route, currentVersion, termsText, record, accepted, gate, mode, MODES, DEFAULT_VERSION, CODES, LABELS, ALIASES, codeOf, labelOf, isCredit, isKnown };
