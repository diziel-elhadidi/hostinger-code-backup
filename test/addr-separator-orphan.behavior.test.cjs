'use strict';
// ============================================================================
// ADDR-SEPARATOR-ORPHAN — مفيش فاصل معلّق لما العنوان فاضي
//   النصوص القانونية فيها __ADDR__ محاط بفاصل « · » أو « | » أو « • »؛ لما العنوان
//   فاضي لازم الفاصل يتشال معاه، مايفضلش « · · » ولا فاصل في الأول/الآخر.
//   الإصلاح: f8cf502d · الأب: f8cf502d^
// ============================================================================
const LA = require('../legaladdr');
let pass = 0, fail = 0;
const CODE = 'ADDR-SEPARATOR-ORPHAN';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + JSON.stringify(String(x)).slice(0, 200) : '')); } };
const clean = (s) => !/__ADDR__/.test(s) && !/[·|•]\s*[·|•]/.test(s) && !/^\s*[·|•]/.test(s) && !/[·|•]\s*$/.test(s);
const t1 = LA.fill('العنوان: · __ADDR__ · القاهرة', '', '');
ok('« · » حوالين عنوان فاضي بيتشال', clean(t1), t1);
const t2 = LA.fill('العنوان: | __ADDR__ | القاهرة', '', '');
ok('« | » حوالين عنوان فاضي بيتشال', clean(t2), t2);
const t3 = LA.fill('العنوان: • __ADDR__ • القاهرة', '', '');
ok('« • » حوالين عنوان فاضي بيتشال', clean(t3), t3);
const t4 = LA.fill('العنوان: · __ADDR__ · القاهرة', '١٢ شارع النيل', '');
ok('بالعنوان: النص ظاهر والفاصل مكانه', /١٢ شارع النيل/.test(t4) && !/__ADDR__/.test(t4), t4);
const t5 = LA.fill('العنوان: · __ADDR__ · القاهرة', '', '');
ok('والفاصل مايفضلش في النص', t5.indexOf('·  ·') < 0 && t5.indexOf('· ·') < 0, t5);
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
