'use strict';
// test/pricing-service-fee-1225.test.js — قرار محمد ٢٥ ديسمبر ٩:٥٠م (بند الخدمة/التأمين خارج التقسيم)
// العقد بالأرقام: سعر النقلة ١٠٬٠٠٠ · بند الخدمة (التأمين) ٢٬٢٠٠.
//   الأساس = سعر النقلة زي ما هو · العربية ٩٬٣٠٠ · عمولة ٧٠٠ (٧٪ — قرار 282224113؛ منها وكيل ٢٠٠) · الإداري ٣٦٦ (٣٪ على ١٢٬٢٠٠) · العميل ١٢٬٥٦٦
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-pricesvc-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
let eg = null; try { eg = require.resolve('../envguard'); } catch (e) { eg = null; }
if (eg) require.cache[eg] = { id: eg, filename: eg, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };
const PL = require('../pricelayer');
let pass = 0, fail = 0;
const eq = (label, got, want) => { if (Math.abs(+got - want) < 0.005) { pass++; console.log('PASS ' + label + ' = ' + got); } else { fail++; console.log('FAIL ' + label + ' :: got ' + got + ' want ' + want); } };
const r = PL.splitPrice(10000, 'single', null, 2200);
eq('الأساس = سعر النقلة (مش P − تأمين)', r.base, 10000);
eq('نصيب العربية', r.cost_budget, 9300);
eq('عمولة ديزل ٧٪', r.comm, 700);
eq('وكيل ٢٪', r.agent, 200);
eq('الإداري ٣٪ على (السعر + الخدمة)', r.admin, 366);
eq('العميل بيدفع (السعر + الخدمة + الإداري)', r.invoice, 12566);
eq('مفيش خصم تأمين من العربية', r.cost_budget, 10000 - r.comm);
const z = PL.splitPrice(10000, 'single', null, 0);
eq('بدون خدمة: الإداري ٣٪ على ١٠٬٠٠٠', z.admin, 300);
eq('بدون خدمة: العميل بيدفع ١٠٬٣٠٠', z.invoice, 10300);
eq('بدون خدمة: العربية ٩٬٣٠٠', z.cost_budget, 9300);
console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
process.exit(fail ? 1 : 0);
