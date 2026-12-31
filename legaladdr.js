'use strict';
// ============================================================================
// UJ-LEGAL-ADDR-01 (2026-12-22): استبدال عنوان الشركة في الصفحات القانونية في مكان واحد.
// سبب البند: مسار /account-deletion كان بيبعت الملف خام قبل بلوك الاستبدال، فـ__ADDR__
// ظهر حرفيًا على الصفحة الحية. كل مسار قانوني (terms · privacy · account-deletion · en)
// لازم يعدّي من هنا.
//   fill(html, company_address, company_phone)
//   - فيه عنوان: العلامات بتتشال والعنوان بيتحط مكان __ADDR__
//   - مفيش عنوان: بلوك العنوان بيتشال بالكامل، وأي «. __ADDR__.» بتبقى «.»،
//     وأي فاصل « · » حوالين __ADDR__ بيتشال (PROD-TERMS-NO-ADDRESS)
//   - 2026-12-22 (بند PROD-TERMS-NO-ADDRESS): الفاصل اللي جنب العنوان (· أو |) بيتشال معاه.
//     قبل كده الفوتر كان بيطلع «البري.  · حذف الحساب» — فاصل معلق ومسافتين، وده أسوأ من السكوت
//     لأنه بيقول للزائر «فيه حاجة ناقصة هنا».
// ============================================================================
// ٢٣ ديسمبر ٢٠٢٦ (قرار محمد): نسبة عمولة الوكيل في صفحة الشروط بتتقرا من الإعداد.
// السيرفر بيسجّل المزوّد عند البوت (server.js)؛ ولو مش مسجّل (فحص الريبو/التيستات)
// بنستخدم الافتراضي من ratedefaults.js — نفس الرقم، مش رقم تاني.
let agentPctProvider = null;
function setAgentPctProvider(fn) { agentPctProvider = typeof fn === 'function' ? fn : null; }
// TERMS-NUMBER-FROM-SETTINGS (أمر main ٣١ ديسمبر ٢٠٢٦): رقم على صفحة قانونية عامة مايتكتبش في HTML
// ومايجيش من الافتراضي المكتوب في الكود — بيتقرا من الإعداد الشغال. قبل كده الصفحة كانت بتطبع
// الافتراضي ٢٪ دايمًا حتى لو الإعداد ٣٪ (setAgentPctProvider مكانش بيتنادى من أي مكان).
function liveAgentPctText() {
  try { const PL = require('./pricelayer'); return require('./ratedefaults').fmt(PL.ratesForFresh('single').agent_pct).ar; }
  catch (e) { return require('./ratedefaults').fmt(require('./ratedefaults').DEFAULT_AGENT_PCT).ar; }
}

// نسب السداد الشغالة (١٠ · ٥٠ · ٤٠ افتراضيًا) من paysched — نفس اللي بيتحسب على العميل.
function detOverText() {
  try { const v = +((require('./db').getSettings() || {}).det_over_pct); const n = Number.isFinite(v) && v >= 0 ? v : 10; return String(Math.round(n * 100) / 100).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]) + '٪'; }
  catch (e) { return '١٠٪'; }
}

function payPctText(i) {
  try { const v = +require('./paysched').pctsFresh()[i]; return String(Math.round(v * 100) / 100).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]) + '٪'; }
  catch (e) { return '—'; }
}

function agentPctText() {
  try {
    const v = agentPctProvider ? agentPctProvider() : liveAgentPctText();
    return String(v == null ? '' : v).trim();
  } catch (e) { return liveAgentPctText(); }
}

function fill(htm, address, phone) {
  const s0 = String(htm == null ? '' : htm).replace(/__AGENT_COMM_PCT__/g, agentPctText())
    // CONTACT-WHATSAPP-FROM-SETTINGS: صفحات القانون فيها نفس زرار الواتساب — بيتقرا من الإعدادات كمان
    .replace(/__CONTACT_WHATSAPP__/g, (() => { try { return require('./contactfill').url(); } catch (e) { return 'mailto:info@diziel.com'; } })())
    // TERMS-PAY-SCHED-FROM-SETTINGS (أمر main ٣١ ديسمبر ٢٠٢٦): نسب السداد على صفحة قانونية
    // والنظام بينفّذها (paysched.js) ⇒ بتتقرا من نفس الإعداد، مش نص مكتوب بإيد.
    .replace(/__PAY_DEPOSIT_PCT__/g, payPctText(0))
    .replace(/__PAY_AFTER_LOAD_PCT__/g, payPctText(1))
    .replace(/__PAY_BEFORE_UNLOAD_PCT__/g, payPctText(2))
    // DET-OVER-PCT: نسبة الزيادة فوق وقت التحميل المسموح — نفس رقم التنفيذ (compute.detReviewPct)
    .replace(/__DET_OVER_PCT__/g, detOverText());
  const ph = String(phone == null ? '' : phone).trim();
  // PROD-PERSONAL-PHONE (2026-12-22): رقم الشركة من الإعدادات؛ company_phone فاضي للأبد
  // فبلوك التليفون بيتشال بالكامل (مش بيسيب خانة فاضية ولا فاصل معلّق).
  let s = ph
    ? s0.replace(/__PHONE_BLOCK_OPEN__/g, '').replace(/__PHONE_BLOCK_CLOSE__/g, '').replace(/__PHONE__/g, ph)
    : s0.replace(/__PHONE_BLOCK_OPEN__[\s\S]*?__PHONE_BLOCK_CLOSE__/g, '').replace(/__PHONE__/g, '');
  const addr = String(address == null ? '' : address).trim();
  // ADDRESS-FROM-SETTINGS (أمر main ٣١ ديسمبر ٢٠٢٦): العنوان في JSON-LD (PostalAddress) بقى من الإعداد.
  // الإعداد فاضي ⇒ الكائن كله يتشال (عنوان غلط في PostalAddress بيوصل لجوجل — أسوأ من عنوان ناقص).
  s = s.replace(/__ADDR_JSONLD__/g, addr ? '"address": {"@type": "PostalAddress", "streetAddress": ' + JSON.stringify(addr) + ', "addressCountry": "EG"}' : '')
    // الفاصلة اللي قبل الكائن لازم تتشال معاه، وإلا JSON-LD بيبقى `, ,` أو `, }` — بنضّفها هنا
    .replace(/,\s*,\s*/g, ', ')
    .replace(/,\s*}/g, '}');
  if (addr) return s.replace(/__ADDR_BLOCK_OPEN__/g, '').replace(/__ADDR_BLOCK_CLOSE__/g, '').replace(/__ADDR__/g, addr);
  return s
    .replace(/__ADDR_BLOCK_OPEN__[\s\S]*?__ADDR_BLOCK_CLOSE__/g, '')
    .replace(/\.\s*__ADDR__\./g, '.')
    // PROD-TERMS-NO-ADDRESS (2026-12-22): فاصل معلّق « · » حوالين __ADDR__ (فوتر /terms)
    .replace(/__ADDR__\s*·\s*/g, '')
    .replace(/\s*·\s*__ADDR__/g, '')
    // 2026-12-22 (الفرع): الفاصل ممكن يكون | أو • كمان، وممكن يكون على الناحيتين حوالين __ADDR__.
    .replace(/\s*[·|•]\s*__ADDR__\s*[·|•]\s*/g, ' · ')
    .replace(/\s*[·|•]\s*__ADDR__/g, '')
    .replace(/__ADDR__\s*[·|•]\s*/g, '')
    .replace(/__ADDR__/g, '');
}
module.exports = { fill, setAgentPctProvider };
