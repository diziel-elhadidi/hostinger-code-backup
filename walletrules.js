'use strict';
// ============================================================================
// walletrules.js — قواعد محفظة العميل والعملات في مكان واحد
//
// قرار محمد ٢٩ ديسمبر ٢٠٢٦ (عبر main، ٥:٤٩ م):
//   ١) الشحن: إنستاباي + تحويل بنكي + كاش في المكتب. **مفيش فيزا**.
//      والرصيد مايتحركش قبل اعتماد الحسابات أو الأدمن.
//   ٢) الاسترجاع: يرجع على **نفس القناة** اللي دخل منها، ويعتمده **محمد أو الأدمن**.
//      حد الـ٥٠٠٠ («رد مطلوب») **مش** حد للمحفظة.
//   ٣) سعر الصرف: الحسابات تدخّله **يوميًا** من **سعر البنك المركزي**، ويتحفظ **بتاريخ العملية**،
//      والتقارير بتتحول للجنيه **إجباري**.
//
// القيم بتتقرا من settings (مفتاح wallet_rules) — مكان واحد، وتتغير من الإعدادات من غير نشر كود.
// أي قراءة بتقع على الافتراضي المسجَّل هنا، والافتراضي ده هو قرار محمد بالحرف.
// ============================================================================
const D = require('./db');

const KEY = 'wallet_rules';

const DEFAULTS = {
  wallet: {
    methods: ['إنستاباي', 'تحويل بنكي', 'كاش'],      // مفيش فيزا (قرار محمد)
    confirm_roles: ['admin', 'acc_mgr', 'fin_mgr'],   // اعتماد وصول فلوس الشحن
    refund_roles: ['admin'],                          // الاسترجاع: محمد (admin) أو الأدمن
    refund_same_channel: true,                        // يرجع على نفس القناة اللي دخل منها
    credit_refund_min_applies: false,                 // الـ٥٠٠٠ مش حد للمحفظة
  },
  fx: {
    source: 'البنك المركزي المصري',
    entry_roles: ['accountant', 'acc_mgr', 'fin_mgr', 'admin'],   // الحسابات تدخّل السعر يوميًا
    rate_date: 'operation_date',                                  // السعر بيتحفظ بتاريخ العملية
    report_currency: 'EGP',                                       // التقارير بالجنيه إجباريًا
    rate_required_for_reports: true,                              // مفيش رقم بالجنيه من غير سعر — null مش صفر
  },
};

function pick(base, over) {
  const out = {};
  for (const k of Object.keys(base)) {
    const b = base[k], o = over && over[k];
    if (b && typeof b === 'object' && !Array.isArray(b)) out[k] = pick(b, o || {});
    else out[k] = (o === undefined ? b : o);
  }
  return out;
}

function all() {
  let stored = null;
  try { stored = (D.getSettings() || {})[KEY] || null; } catch (e) { stored = null; }
  return pick(DEFAULTS, stored || {});
}
const wallet = () => all().wallet;
const fx = () => all().fx;
const methods = () => wallet().methods.slice();
const isMethod = (m) => methods().includes(String(m || '').trim());
const confirmRoles = () => wallet().confirm_roles.slice();
const refundRoles = () => wallet().refund_roles.slice();
const refundSameChannel = () => wallet().refund_same_channel !== false;
const creditRefundMinApplies = () => wallet().credit_refund_min_applies === true;
const fxEntryRoles = () => fx().entry_roles.slice();
const fxSource = () => fx().source;
const reportCurrency = () => fx().report_currency || 'EGP';

// تعديل القواعد — من الإعدادات (أدمن) بس، وكل تعديل بيتسجل.
function save(patch, user) {
  const cur = all();
  const next = pick(DEFAULTS, Object.assign({}, cur, patch || {}));
  D.setSetting(KEY, next, (user && user.username) || 'system');
  try { D.audit((user && user.username) || 'system', 'wallet_rules_change', 'settings', KEY, { wallet: next.wallet, fx: next.fx }); } catch (e) { }
  return next;
}

// ---------- سعر الصرف ----------
const EGP = new Set(['EGP', 'LE', 'L.E', 'جنيه', 'جنية', 'ج.م', 'ج.م.']);
const isEGP = (cur) => EGP.has(String(cur == null ? '' : cur).trim().toUpperCase()) || EGP.has(String(cur == null ? '' : cur).trim());

// السعر المعتمد لعملة في تاريخ: أحدث سعر مسجَّل قبل أو في نفس التاريخ (نفس قاعدة v_ledger_unified).
// مفيش سعر ⇒ null (مش صفر ولا واحد).
function rateFor(cur, date, isTest) {
  if (isEGP(cur)) return { rate: 1, rate_date: date || null, source: 'الجنيه' };
  const c = String(cur || '').trim().toUpperCase();
  if (!c) return null;
  let r = null;
  try {
    // isTest: لازم يكون صح صريح — القيمة النصية '0' كانت بتتحسب «اختبار» فيضيع السعر بصمت.
    const _t = (isTest === true || isTest === 1 || isTest === '1') ? 1 : 0;
    r = D.db.prepare('SELECT rate_to_egp, rate_date FROM fx_rates WHERE currency=? AND rate_date<=COALESCE(?,?) AND COALESCE(is_test,0)=? ORDER BY rate_date DESC LIMIT 1')
      .get(c, date || '', '9999-12-31', _t);
  } catch (e) {
    // جدول مش موجود/خطأ قاعدة = مفيش سعر، بس بيتسجل — مش صفر صامت.
    try { require('./procsafe').note('fx_rate_lookup_failed', e, { where: 'walletrules.rateFor', currency: c }); } catch (x) { }
    return null;
  }
  if (!r) return null;
  // المصدر عمود جديد (٢٩/١٢) — قاعدة قديمة ممكن ماتكونش خدته لسه، فالسعر مايتلغيش بسببه.
  let src = fxSource();
  try { const s2 = D.db.prepare('SELECT source FROM fx_rates WHERE currency=? AND rate_date=?').get(c, r.rate_date); if (s2 && s2.source) src = s2.source; } catch (e) { }
  return { rate: Number(r.rate_to_egp), rate_date: r.rate_date, source: src };
}

// تحويل مبلغ للجنيه. مفيش سعر ⇒ null (قاعدة المركز: ممنوع جمع عملتين بسعر ١).
function toEGP(amount, cur, date, isTest) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return null;
  const r = rateFor(cur, date, isTest);
  if (!r || !Number.isFinite(r.rate) || r.rate <= 0) return null;
  return Math.round(n * r.rate * 100) / 100;
}

module.exports = { KEY, DEFAULTS, all, wallet, fx, methods, isMethod, confirmRoles, refundRoles, refundSameChannel, creditRefundMinApplies, fxEntryRoles, fxSource, reportCurrency, save, isEGP, rateFor, toEGP };
