'use strict';
// test/uj-82-payoutgate.test.js — بند ٨٢: بوابة صرف المورد.
//   القاعدة: مفيش صرف للمورد قبل ما يتحصّل من العميل ما يغطي المصروف نفسه — مش بس «التحصيل أكبر من صفر».
//   الوضع من payout_gate_mode (block افتراضي) والاستثناء لمسؤول مالي بسبب مكتوب.
//   node test/uj-82-payoutgate.test.js
require('./_harness').prepare('payoutgate82');
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const PG = require('../payoutgate');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// --- ١) موصولة في مسار التسوية ---
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/require\('\.\/payoutgate'\)\.enforce\(o\.code, u, b\)/.test(SRV), 'server.js بينده payoutgate.enforce في مسار التسوية');
ok(!/if \(!\(collected > 0\)\)/.test(SRV), 'الشرط القديم (التحصيل = صفر بس) اتشال');

// --- ٢) سلوك البوابة على قاعدة مزيّفة (وحدة، مش التطبيق) ---
let SETTINGS = { payout_gate_mode: 'block' };
const OP = { code: 'OP-P1', status: 'في الطريق', offer: null, client_price: 10000, c_cur: 'جنيه', sinv: 5000, s_cur: 'جنيه' };
let LEDGER = [];
const fakeDb = {
  prepare(sql) {
    return {
      get: () => (sql.includes('FROM operations') ? OP : null),
      all: () => (sql.includes('ledger') ? LEDGER : [])
    };
  }
};
PG.setDb({ db: fakeDb, getSettings: () => SETTINGS, setSetting: (k, v) => { SETTINGS[k] = v; }, noTest: () => '' });
const uPlain = { username: 'acc-1', role: 'accountant', name: 'محاسب' };

SETTINGS.payout_gate_mode = 'block';
const r0 = PG.check('OP-P1');
ok(r0.payout === 5000 && r0.collected === 0 && r0.missing === 5000, 'المصروف ٥٠٠٠ والمحصّل ٠ → ناقص ٥٠٠٠', { payout: r0.payout, collected: r0.collected, missing: r0.missing });

// تحصيل صغير (١٠٠) مايفتحش صرف ٥٠٠٠ — ده جوهر البند
LEDGER = [{ operation: 'OP-P1', offer: null, net: 100, currency: 'جنيه' }];
const r1 = PG.enforce('OP-P1', uPlain, {});
ok(r1.ok === false, 'تحصيل ١٠٠ جنيه مش بيفتح صرف ٥٠٠٠ (القديم كان بيفتحه)', { collected: r1.collected, payout: r1.payout });
ok(/ناقص/.test(r1.message || ''), 'الرسالة بتقول الناقص كام', (r1.message || '').slice(0, 70));

// تحصيل يغطي المصروف → مفتوح
LEDGER = [{ operation: 'OP-P1', offer: null, net: 5000, currency: 'جنيه' }];
const r2 = PG.enforce('OP-P1', uPlain, {});
ok(r2.ok === true && r2.collected === 5000, 'تحصيل يغطي المصروف → الصرف مفتوح');

// وضع warn: بيسجل ومش بيمنع
LEDGER = [];
SETTINGS.payout_gate_mode = 'warn';
const r3 = PG.enforce('OP-P1', uPlain, {});
ok(r3.ok === true && r3.warn === true, 'وضع warn: بيسجل تحذير ومش بيمنع');

// وضع off: مفيش بوابة
SETTINGS.payout_gate_mode = 'off';
const r4 = PG.enforce('OP-P1', uPlain, {});
ok(r4.ok === true && r4.why === 'OFF', 'وضع off: البوابة مقفولة');

// مشغّل عادي مش بيمرقّي بسبب مكتوب
SETTINGS.payout_gate_mode = 'block';
const r5 = PG.enforce('OP-P1', uPlain, { override_reason: 'سبب مكتوب طويل كفاية للتجاوز' });
ok(r5.ok === false, 'محاسب عادي + سبب مكتوب = لسه ممنوع (الاستثناء لمسؤول مالي بس)');

// نقلة مش موجودة أو ملغاة
const OP2 = Object.assign({}, OP, { code: 'OP-P2', status: 'ملغاة' });
const fakeDb2 = { prepare: (sql) => ({ get: () => (sql.includes('FROM operations') ? OP2 : null), all: () => [] }) };
PG.setDb({ db: fakeDb2, getSettings: () => SETTINGS, setSetting: () => {}, noTest: () => '' });
const r6 = PG.enforce('OP-P2', uPlain, {});
// 2026-12-22 (قرار محمد عبر main، رسالة 217817210): الحارس يفضل مقفول عند العطل —
// النقلة الملغاة بقت مقفولة زي أي حالة مش قابلة للحساب. الحكم القديم (ok:true) اتغيّر بقرار، مش لإرضاء الكود.
ok(r6.ok === false && r6.why === 'CANCELED', 'نقلة ملغاة → الصرف مقفول (قرار ٢٢ ديسمبر)');

console.log(fails ? '\nFAILED uj-82-payoutgate — ' + fails + '/' + checks : '\nOK uj-82-payoutgate — ' + checks + '/' + checks + ' فحص: بوابة صرف المورد بتمنع الصرف قبل تحصيل يغطي المصروف، والأوضاع والاستثناء');
process.exit(fails ? 1 : 0);
