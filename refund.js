'use strict';
// ============================================================================
// refund.js — REFUND-ON-CANCEL (قرار محمد ٢٨ ديسمبر ٢٠٢٦: «استرداد كامل قبل التحميل»)
//   الشرائح:
//     • قبل التحميل                → استرداد ١٠٠٪ للعميل، الشركة تحتفظ بصفر
//     • بعد التحميل وقبل التفريغ    → استرداد ٥٠٪، الشركة تحتفظ بـ٥٠٪ (تعويض إلغاء)
//     • بعد التفريغ                → استرداد صفر، الشركة تحتفظ بكل المحصَّل
//   الحالة بتتقرا من إثباتات النقلة نفسها، مش من كلام: صور التحميل/وزن التحميل = تم التحميل،
//   إثبات التسليم (POD)/وزن التفريغ/حالة «تم التسليم» = تم التفريغ.
//   الملف ده حساب صافي: مفيش قاعدة بيانات ومفيش كتابة — اللي بيكتب القيود بياخد الخطة من هنا.
// ============================================================================

const N = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;
const r2 = (v) => Math.round(N(v) * 100) / 100;
const blank = (v) => v == null || String(v).trim() === '';

// ===== الإعدادات: النسب قابلة للتغيير بسطر إعداد بدون كود (محمد ممكن يعكس القرار) =====
const SETTING_KEYS = { before_load: 'refund_pct_before_load', loaded: 'refund_pct_loaded', unloaded: 'refund_pct_unloaded' };
function pcts() {
  const out = Object.assign({}, PCT);
  try {
    const st = require('./db').getSettings() || {};
    for (const k of Object.keys(SETTING_KEYS)) {
      const v = st[SETTING_KEYS[k]];
      if (v != null && v !== '' && isFinite(+v) && +v >= 0 && +v <= 100) out[k] = +v;
    }
  } catch (e) { /* مفيش إعدادات = الافتراضي */ }
  return out;
}

const ST = {
  BEFORE: 'before_load',
  LOADED: 'loaded',
  UNLOADED: 'unloaded',
};
const PCT = { before_load: 100, loaded: 50, unloaded: 0 };
const LABEL = {
  before_load: 'قبل التحميل',
  loaded: 'بعد التحميل وقبل التفريغ',
  unloaded: 'بعد التفريغ',
};
// حالات النقلة اللي بتثبت إن التحميل حصل / إن التفريغ حصل
const LOADED_STATUS = new Set(['تم التحميل', 'في الطريق', 'تم التسليم', 'مقفلة مالياً', 'مقفلة']);
const UNLOADED_STATUS = new Set(['تم التسليم', 'مقفلة مالياً', 'مقفلة']);

function stage(op) {
  const o = op || {};
  const st = String(o.status || '').trim();
  const unloadProof = !!o._pod || !blank(o.unload_weight) || !blank(o.unload_units) || !blank(o.unloaded_at) || !blank(o.delivered_at);
  if (UNLOADED_STATUS.has(st) || unloadProof) return ST.UNLOADED;
  const loadProof = N(o._load_photos) > 0 || !blank(o.load_weight) || !blank(o.load_units) || !blank(o.loaded_at) || !blank(o.load_at);
  if (LOADED_STATUS.has(st) || loadProof) return ST.LOADED;
  return ST.BEFORE;
}

// من يحق له الإلغاء بعد دفع: المالك أو المحاسب/مدير الحسابات — لا الأوبريشن ولا الوكلاء
const CANCEL_ROLES = new Set(['accountant', 'acc_mgr']);
function canOverride(u) {
  if (!u) return false;
  if (CANCEL_ROLES.has(String(u.role || '').trim())) return true;
  try { return !!require('./itperms').isOwner(u); } catch (e) { try { return !!require('./backupx').isOwner(u); } catch (e2) { return false; } }
}

// paid = اللي اتحصَّل فعلًا من العميل على النقلة (مش سعر النقلة ولا المستحق)
function plan(paid, op) {
  const st = stage(op);
  const pct = (pcts()[st] != null ? pcts()[st] : PCT[st]);
  const p = Math.max(0, r2(paid));   // مبلغ سالب = صفر، مش استرداد بالسالب
  const refund = r2(p * pct / 100);
  const kept = r2(p - refund);
  return { stage: st, stage_label: LABEL[st], pct, paid: p, refund, kept };
}

// مين بياخد إيه: الاسترداد = إشعار دائن على العميل + صرف نقدي، والباقي إيراد تعويض إلغاء
function accounts(p) {
  const out = [];
  if (p.refund > 0) {
    out.push({ side: 'client', kind: 'credit_note', amount: p.refund, label: 'إشعار دائن للعميل عن إلغاء النقلة (استرداد ' + p.pct + '٪)' });
    out.push({ side: 'client', kind: 'cash_out', amount: p.refund, settles: 'credit_note', label: 'صرف الاسترداد للعميل — بيقفل الإشعار الدائن' });
  }
  if (p.kept > 0) {
    out.push({ side: 'company', kind: 'revenue_cancel', amount: p.kept, label: 'إيراد تعويض إلغاء (الشركة تحتفظ به)' });
  }
  return out;
}

// الإلغاء بعد دفع: إشعار الدائن بيتعمل تلقائي (أثر كامل)، والصرف النقدي مستند بإيد المحاسب
function onCancel(op, code, paid, u) {
  const p = plan(paid, op);
  const out = { operation: code, stage: p.stage, stage_label: p.stage_label, pct: p.pct, paid: p.paid, refund: p.refund, kept: p.kept, credit_note: null, cash_out: null };
  if (p.refund > 0) {
    const CN = require('./creditnotes');
    const cn = CN.create({
      party: String((op && op.client) || '').trim(),
      issue_date: require('./db').now().slice(0, 10),
      subtotal: p.refund, vat_rate: 0,
      reason: 'إلغاء النقلة ' + String(code) + ' — استرداد ' + p.pct + '٪ (' + p.stage_label + ')',
      op_code: String(code), source: 'cancel_refund',
    }, u);
    out.credit_note = (cn && cn.code) || null;
  }
  if (p.refund > 0) out.cash_out = { amount: p.refund, status: 'بانتظار صرف المحاسب', label: 'صرف استرداد للعميل عن إلغاء النقلة ' + String(code) };
  return out;
}

module.exports = { stage, plan, accounts, onCancel, pcts, canOverride, PCT, LABEL, ST, LOADED_STATUS, UNLOADED_STATUS, SETTING_KEYS };
