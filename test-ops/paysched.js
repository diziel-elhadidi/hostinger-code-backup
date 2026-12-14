'use strict';
// قرار محمد 2026-12-13: ١٠٪ عربون حجز · ٦٠٪ عند التحميل · ٣٠٪ عند التفريغ.
// النسب من الإعدادات (pay_sched_deposit / pay_sched_after_load / pay_sched_before_unload).
// توافق خلفي: لو pay_sched_deposit مش موجود، بنقرا pay_sched_contract مكانه (النظام القديم).
// أي مجموع مش ١٠٠ أو رقم سالب = رجوع للأصل (١٠/٦٠/٣٠)، مش تقسيم غلط.
// آخر بند بيمسك فرق التقريب، فالمجموع دايماً = إجمالي العرض بالظبط.
const D = require('./db');

const DEF = [10, 60, 30];
let _cache = null, _at = 0, _ver = -1;
function pcts() {
  const now = Date.now();
  let ver = -1; try { ver = D.getVersion(); } catch (e) { ver = -1; }   // 2026-12-13: الكاش يتبطّل مع أي تغيير إعدادات، مش بمؤقت ٣٠ ثانية
  if (_cache && ver === _ver) return _cache;
  let out = DEF;
  try {
    const s = D.getSettings() || {};
    const a = s.pay_sched_deposit != null && s.pay_sched_deposit !== '' ? s.pay_sched_deposit : s.pay_sched_contract;
    const b = s.pay_sched_after_load, c = s.pay_sched_before_unload;
    const A = a == null || a === '' ? NaN : +a, B = b == null || b === '' ? NaN : +b, C = c == null || c === '' ? NaN : +c;
    const ok = [A, B, C].every((x) => Number.isFinite(x) && x >= 0) && Math.abs(A + B + C - 100) < 1e-9;
    out = ok ? [A, B, C] : DEF;
  } catch (e) { out = DEF; }
  _cache = out; _at = now; _ver = ver;
  return out;
}

function base(f) {
  if (!f) return null;
  const t = +f.tons, p = +f.price, n = +f.trucks_needed;
  if (t > 0 && p > 0) return t * p;
  if (n > 0 && p > 0) return n * p;
  return null;
}

function schedule(f) {
  const tot = base(f);
  if (!(tot > 0)) return null;
  const [a, b, c] = pcts();
  const r2 = (v) => Math.round(v * 100) / 100;
  const p1 = r2(tot * a / 100), p2 = r2(tot * b / 100), p3 = r2(tot - p1 - p2);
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
