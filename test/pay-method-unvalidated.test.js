'use strict';
// ============================================================================
// PAY-METHOD-UNVALIDATED — بند من الموانع
//   العيب: «شيك مؤجل ٩٠ يوم» اتقبل كوسيلة سداد. الفحص (paymethod.js) كان على الطلب (offers.pay_method) بس،
//   فأي حقل «method» على كيان تاني (مصروف · عهدة · دفتر · سند) كان بيقبل أي نص.
//   الإصلاح: (١) القايمة = pay_methods ∪ payment_methods (الشاشات بتستخدم الاتنين)
//            (٢) الفحص في prepare() على أي حقل pay_method/method لأي كيان.
//   node test/pay-method-unvalidated.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };

let SETTINGS = { lists: { pay_methods: ['كاش', 'تحويل بنكي', 'إنستاباي', 'محفظة إيزي كاش', 'شيك'], payment_methods: ['نقدي', 'تحويل بنكي', 'شيك'] } };
stub('../db', { getSettings: () => SETTINGS });
stub('../meta', { DEFAULT_LISTS: { pay_methods: ['كاش'], payment_methods: ['نقدي'] } });
const PM = require('../paymethod');

// ١) القيمة اللي الشيت شافها بتتقبل — لازم تترفض
const bad = PM.check('شيك مؤجل ٩٠ يوم');
ok(bad.ok === false && bad.why === 'NOT_IN_LIST', 'PAY-METHOD: «شيك مؤجل ٩٠ يوم» مرفوض (كان بيتقبل)', JSON.stringify(bad).slice(0, 160));
ok(/مش من القايمة/.test(String(bad.message)), 'PAY-METHOD: الرسالة بتقول السبب والقيم المسموحة');

// ٢) القيم الصح من القايمتين بتتقبل
for (const v of ['كاش', 'تحويل بنكي', 'إنستابي', 'نقدي', 'شيك']) {
  const r = PM.check(v);
  ok(v === 'إنستابي' ? r.ok === false : r.ok === true, 'PAY-METHOD: «' + v + '» ' + (v === 'إنستابي' ? 'مرفوض (مش في القايمة)' : 'مقبول'), JSON.stringify(r.allowed));
}

// ٣) الفاضي مسموح (مش محدد ≠ قيمة غلط)
ok(PM.check('').ok === true && PM.check(null).ok === true, 'PAY-METHOD: الفاضي مسموح (مش محدد)');

// ٤) القايمة موحّدة من الاتنين ومفيش تكرار
ok(PM.list().length === new Set(PM.list()).size, 'PAY-METHOD: القايمة بلا تكرار');
ok(PM.list().includes('كاش') && PM.list().includes('نقدي'), 'PAY-METHOD: القايمة بتجمع pay_methods ∪ payment_methods');

// ٥) الحارس متوصل على أي حقل method لأي كيان (مش الطلب بس)
const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/for \(const _mk of \['pay_method', 'method'\]\)/.test(SRV), 'PAY-METHOD: الفحص في prepare() على pay_method وmethod لأي كيان');
ok(/require\('\.\/paymethod'\)\.assert\(out\[_mk\]\)/.test(SRV), 'PAY-METHOD: الفحص بيرمي 400 عبر paymethod.assert');

console.log('\n' + (fails ? '✗ فشل ' + fails : 'PAY-METHOD-UNVALIDATED: كل الفحوص نجحت'));
process.exit(fails ? 1 : 0);
