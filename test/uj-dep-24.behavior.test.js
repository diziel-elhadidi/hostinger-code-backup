'use strict';
// ============================================================================
// test/uj-dep-24.behavior.test.js — UJ-DEP-24
//   القرار (محمد ٢١ ديسمبر): جدول السداد ١٠٪ عربون حجز · ٥٠٪ عند التحميل · ٤٠٪ عند التفريغ.
//   قبل الإصلاح `6ae32be6`: الافتراضي في meta.js كان ١٠ / ٦٠ / ٣٠ ⇒ الشاشة بتوري العميل
//   القسط الكبير بعد التحميل ٦٠٪ والتفريغ ٣٠٪.
//   الفحص: القيم اللي السيرفر بيرجّعها للشاشة (pcts + الراوت العام /api/pay-sched)
//   والمبالغ الفعلية في جدول السداد على عرض ١٠ طن × ١٠٠٠ = ١٠٠٠٠.
// ============================================================================
const H = require('./_evharness').boot('dep24');
const D = H.D;

// قاعدة فاضية: مفيش إعدادات pay_sched محفوظة ⇒ الافتراضي من meta.js هو اللي بيتحكم.
const fresh = () => { const p = require.resolve('../paysched'); delete require.cache[p]; return require('../paysched'); };

const PS = fresh();
const q = PS.pcts();
H.ok(q.join('/') === '10/50/40', 'UJ-DEP-24: النسب اللي بتروح للشاشة = ١٠/٥٠/٤٠', q.join('/'));

const s = PS.schedule({ tons: 10, price: 1000, trucks_needed: 1, unit: 'طن' });
const rows = (s && (s.rows || s.parts || s.schedule)) || [];
const sum = (re) => rows.filter((r) => re.test(String(r.label || r.name || r.title || r.stage || ''))).reduce((a, r) => a + (+r.amount || 0), 0);
const T = s && s.total;
H.ok(!!s && T > 0, 'UJ-DEP-24: جدول السداد اتحسب', T);
H.ok(rows.length === 3, 'UJ-DEP-24: الجدول ٣ بنود', rows.map((r) => (r.label || r.stage) + ':' + r.amount).join(' | '));
H.ok(Math.abs(sum(/تحميل|load/i) - T * 0.5) <= 1, 'UJ-DEP-24: قسط التحميل ٥٠٪ من الإجمالي', sum(/تحميل|load/i) + ' من ' + T);
H.ok(Math.abs(sum(/تفريغ|unload/i) - T * 0.4) <= 1, 'UJ-DEP-24: قسط التفريغ ٤٠٪ من الإجمالي', sum(/تفريغ|unload/i) + ' من ' + T);

(async () => {
  const r = await H.call('GET', '/api/pay-sched', {});
  const b = r && r.json;
  H.ok(r && r.status === 200 && !!b && b.deposit === 10 && b.after_load === 50 && b.before_unload === 40,
    'UJ-DEP-24: الراوت العام بيرجّع ١٠/٥٠/٤٠', b && [b.deposit, b.after_load, b.before_unload].join('/'));
  H.done('UJ-DEP-24');
})();
