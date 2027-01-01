'use strict';
// قرار محمد 2026-12-21 (تصحيح على قرار 2026-12-13): ١٠٪ عربون حجز · ٥٠٪ عند التحميل · ٤٠٪ عند التفريغ.
// النسب من الإعدادات (pay_sched_deposit / pay_sched_after_load / pay_sched_before_unload).
// توافق خلفي: إن لم يوجد pay_sched_deposit نقرأ pay_sched_contract مكانه (النظام القديم).
// أي مجموع ليس ١٠٠ أو رقم سالب = رجوع للأصل (١٠/٥٠/٤٠)، وليس تقسيمًا خاطئًا.
// آخر بند بيمسك فرق التقريب، فالمجموع دايماً = إجمالي العرض بالظبط.
const D = require('./db');

// أمر-٢٨٣: الافتراضي **مكان واحد** — meta.js DEFAULT_SETTINGS. مفيش أرقام مكتوبة هنا تاني.
const DEF = () => { const d = require('./meta').DEFAULT_SETTINGS || {}; return [+d.pay_sched_deposit, +d.pay_sched_after_load, +d.pay_sched_before_unload]; };
let _cache = null, _at = 0;
function pcts() {
  const now = Date.now();
  if (_cache && now - _at < 30000) return _cache;
  let out = DEF();
  try {
    const s = D.getSettings() || {};
    const a = s.pay_sched_deposit != null && s.pay_sched_deposit !== '' ? s.pay_sched_deposit : s.pay_sched_contract;
    const b = s.pay_sched_after_load, c = s.pay_sched_before_unload;
    const A = a == null || a === '' ? NaN : +a, B = b == null || b === '' ? NaN : +b, C = c == null || c === '' ? NaN : +c;
    const ok = [A, B, C].every((x) => Number.isFinite(x) && x >= 0) && Math.abs(A + B + C - 100) < 1e-9;
    out = ok ? [A, B, C] : DEF();
  } catch (e) { out = DEF(); }
  _cache = out; _at = now;
  return out;
}

function base(f) {
  if (!f) return null;
  // ٢٥ ديسمبر ٢٠٢٦ ١١:٠٠م (قرار محمد): الأساس = إجمالي اللي العميل بيدفعه (السعر + الخدمة + الإداري)،
  // مش الأطنان × السعر. المصدر الواحد للحساب هو pricelayer — مش حساب تاني هنا.
  // الأساس الخام من دالة التطبيع المشتركة (pricelayer.normalizePrice) — تفسير واحد للسعر،
  // وبعدين pricelayer بيضيف الخدمة والإداري. مفيش نسخة تانية من منطق «السعر × الطن» هنا.
  let PL = null, gross = null;
  try { PL = require('./pricelayer'); gross = PL.normalizePrice(f); } catch (e) { PL = null; }
  // مفيش أساس سعر (وحدة/أساس غايب) ⇒ مفيش جدول سداد. مفيش ضرب × الطن هنا — ده مكان واحد بس (normalizePrice).
  if (!(gross > 0)) return null;
  if (PL) {
    try {
      const svc = +f.service_fee || +f.ins_amount || +f.insurance || +f.pass_through || 0;
      const cs = String(f.case_type || f.case || 'single') === 'consolidated' ? 'consolidated' : 'single';
      const s = PL.splitPrice(gross, cs, null, svc);
      // M-436 (قرار محمد ١ يناير عبر main): الإداري بقى **جوّه** سعر العميل ⇒ الأساس = T + الخدمة.
      //   كان `return +s.invoice` لوحده، فبعد ما الإداري دخل جوّه T الخدمة (٢٬٢٠٠) بقت برّه الأساس.
      //   لسه نفس قرار ٢٥ ديسمبر «الأساس = إجمالي اللي العميل بيدفعه» — اللي اتغيّر إن الإداري مابيتزودش تاني.
      if (s && s.ok && +s.invoice > 0) return +(+s.invoice + svc).toFixed(2);
    } catch (e) {}
  }
  // مفيش توزيع (سعر مالك مش مسجّل) ⇒ اللي العميل بيدفعه لسه السعر + الخدمة — مفيش إداري يتزود.
  return +(+gross + (+f.service_fee || +f.ins_amount || +f.insurance || +f.pass_through || 0)).toFixed(2);
}

function schedule(f) {
  const tot = base(f);
  if (!(tot > 0)) return null;
  const [a, b, c] = pcts();
  const r2 = (v) => Math.round(v * 100) / 100;
  // ٢٥ ديسمبر ١١:٠٠م (قرار محمد): الدفعات بالجنيه الصحيح، والقرش الزايد بيتحمّل على أكبر دفعة،
  // ومجموع التلاتة لازم يساوي الإجمالي بالقرش — مش يتقرّب.
  const p1 = Math.round(tot * a / 100), p2 = Math.round(tot * b / 100), p3 = r2(tot - p1 - p2);
  return {
    total: r2(tot),
    parts: [
      { key: 'deposit', label: 'عربون الحجز', pct: a, amount: p1 },
      { key: 'after_load', label: 'عند التحميل', pct: b, amount: p2 },
      { key: 'before_unload', label: 'عند التفريغ', pct: c, amount: p3 },
    ],
  };
}

module.exports = { schedule, pcts };
