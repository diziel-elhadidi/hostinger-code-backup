'use strict';
// 2026-12-19 (أمر main): بيانات التيست في دريل بالقاعدة (dz-test-* + .drill) — قبل كده كان
// DATA_DIR بيقع على <repo>/data ويتقبل باستثناء الـCI الواسع اللي اتشال.
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('bol566vers-');
// بند ٥٦٦: إصدارات البوليصة v3.1 / v2.1 — رقم واحد ظاهر، ومفيش v4/v3 خالص.
const fs = require('fs');
const path = require('path');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };

const B = require('../bol');
const T = B.BOL_TERMS, C = B.BOL_COPIES;
const keys = Object.keys(T);
ok('client terms key is v3.1', keys.includes('AGR-C-v3.1'), keys.join(','));
ok('supplier terms key is v2.1', keys.includes('AGR-S-v2.1'), keys.join(','));
ok('no old v3/v2 keys', !keys.includes('AGR-C-v3') && !keys.includes('AGR-S-v2'));
ok('client copy prints v3.1', C.client.agr === 'AGR-C-v3.1', C.client.agr);
ok('consignee copy prints v3.1', C.consignee.agr === 'AGR-C-v3.1', C.consignee.agr);
ok('carrier copy prints v2.1', C.carrier.agr === 'AGR-S-v2.1', C.carrier.agr);
ok('catalog kept 8 items each', (T['AGR-C-v3.1'] || []).length >= 8 && (T['AGR-S-v2.1'] || []).length >= 8, (T['AGR-C-v3.1'] || []).length + '/' + (T['AGR-S-v2.1'] || []).length);

const src = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
ok('bol.js never mentions AGR-C-v4', !src.includes('AGR-C-v4'));
ok('bol.js never mentions AGR-S-v3', !src.includes('AGR-S-v3'));
ok('no second version number in the print (v${terms_version} gone)', !/v\$\{esc\(s\.terms_version\)\}/.test(src));
// PENDING-MSG-ID (قرار محمد عبر main، ٢٢ ديسمبر): الشريط العلوي بيحمل كود المستند BOL-C-v1/BOL-S-v1،
// وكود الاتفاق AGR-C-v3.1/S-v2.1 فضل في عنوان الشروط وسطر الاتفاق بس.
ok('doc code shown in the strip', /strip-r"><span class="strip-note" dir="ltr">\$\{esc\(C\.doc\)\}/.test(src));
ok('version shown in the terms header', /الشروط وبنود الاتفاق · <span dir="ltr"[^>]*>\$\{esc\(C\.agr\)\}/.test(src));
// 2026-12-21 (قرار محمد عبر main، باتش bol-decisions-no-liab): صندوق حدود المسؤولية اتشال من البوليصة
ok('liability box removed', !/class="liab"/.test(src));
// ٢٢ ديسمبر ٢٠٢٦ (TEST-EDIT-CITES-DECISION 222136154 — عبر main): النافذة ٤٠٠ حرف كانت بتقيس المسافة مش وجود السطر.
// النص المعتمد بقى أطول: الصفة الإنجليزية وقعت على ٤٥٣ حرف في نص b26266b8، و٤٩٩ حرف في النص الحالي المعتمد.
// الفحص غرضه «سطر الصفة موجود» → النافذة اتوسّعت لـ٩٠٠ (نافذة f59d3c05 + فحص تعارض الكتالوج 083a08bf، الاتنين محفوظين).
ok('capacity line still there', /class="cap"[\s\S]{0,900}freight broker/i.test(src));
ok('meta codes updated', /client: 'AGR-C-v3\.1', supplier: 'AGR-S-v2\.1'/.test(src));

console.log('\n566: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
