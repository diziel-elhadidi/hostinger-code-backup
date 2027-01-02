'use strict';
// guard-DEFAULT-MATCH-SETTINGS — أي DEFAULT_* في ratedefaults لازم يطابق الإعدادات المسجّلة.
//   أمر main ٢ يناير ٢٠٢٧: الافتراضي الصامت اللي بيخالف الإعداد هو نفس عيب «الأساس الغلط» — بيمشي في مسار
//   وبيغيّر رقم في مسار تاني. المفتاح اللي في الإعدادات هو الحقيقة؛ الافتراضي fallback بس.
//   الضابط السالب: نغيّر إعداد ونشوف الفحص بيقع — الفحص مش بيقول «صفر مشاكل» قبل ما يثبت إنه بيمسك.
// node test/guard-DEFAULT-MATCH-SETTINGS.test.js
const H = require('./_evharness').boot('defmatch');
const D = H.D;
const RD = require('../ratedefaults');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const r4 = (x) => Math.round((+x + Number.EPSILON) * 10000) / 10000;

// الافتراضي ⇄ مفتاح الإعدادات
const PAIRS = [
  ['DEFAULT_TRUCK_PCT', 'truck_pct'],
  ['DEFAULT_COMM_PCT', 'diesel_pct'],
  ['DEFAULT_AGENT_PCT', 'agent_commission_pct'],
  ['DEFAULT_ADMIN_ON_TOP_PCT', 'admin_fee_pct'],
  ['DEFAULT_INSURANCE_RESERVE_PCT', 'insurance_reserve_pct'],
  ['DEFAULT_VAT_RATE', 'vat_rate'],
];

const S = D.getSettings() || {};
const check = () => {
  const bad = [];
  for (const [k, key] of PAIRS) {
    if (RD[k] == null || S[key] == null || S[key] === '') continue;
    if (r4(RD[k]) !== r4(S[key])) bad.push(k + '=' + RD[k] + ' ≠ ' + key + '=' + S[key]);
  }
  return bad;
};

// ١) الافتراضيات تطابق الإعدادات زي ما هي
const bad0 = check();
ok(bad0.length === 0, '١) كل DEFAULT_* مطابق لمفتاحه في الإعدادات', bad0.join(' · '));

// ٢) الضابط السالب: نغيّر إعداد ⇒ الفحص لازم يمسك
const before = S.truck_pct;
D.setSetting('truck_pct', 0.66);
const S2 = D.getSettings() || {};
const caught = (() => {
  const bad = [];
  for (const [k, key] of PAIRS) {
    if (RD[k] == null || S2[key] == null || S2[key] === '') continue;
    if (r4(RD[k]) !== r4(S2[key])) bad.push(k + ' ≠ ' + key);
  }
  return bad;
})();
ok(caught.length === 1 && caught[0].indexOf('DEFAULT_TRUCK_PCT') === 0, '٢) ضابط سالب: تغيير truck_pct لـ٠٫٦٦ اتكشف', caught.join(' · '));
D.setSetting('truck_pct', before);

// ٣) مفيش مفتاح DEFAULT_COMM_PCT مخالف لـdiesel_pct (المفتاح اللي بيقراه pricelayer)
ok(r4(RD.DEFAULT_COMM_PCT) === r4((D.getSettings() || {}).diesel_pct), '٣) DEFAULT_COMM_PCT = settings.diesel_pct بالقرش', { def: RD.DEFAULT_COMM_PCT, set: (D.getSettings() || {}).diesel_pct });

// ٤) المرادف القديم ما يخالفش الأصل
ok(r4(RD.DEFAULT_DIESEL_COMMISSION_PCT) === r4(RD.DEFAULT_COMM_PCT), '٤) المرادف القديم DEFAULT_DIESEL_COMMISSION_PCT = DEFAULT_COMM_PCT', { a: RD.DEFAULT_DIESEL_COMMISSION_PCT, b: RD.DEFAULT_COMM_PCT });

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
