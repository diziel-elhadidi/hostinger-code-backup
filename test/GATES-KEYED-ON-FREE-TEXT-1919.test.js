'use strict';
// test/GATES-KEYED-ON-FREE-TEXT-1919.test.js — «موافقة العميل على العربية: الحالة والقرار قوايم مش نص حر»
// شرط الإقفال: دليل — شحنة #1، خطوة التعيين · الحالة والقرار قوايم، والبوابة مابتتأثرش بنص عربي.
const path = require('node:path'); const os = require('node:os'); const fs = require('node:fs');
const N = require('./_named')('GATES-KEYED-ON-FREE-TEXT-1919');
const DIR = path.join(os.homedir(), '.dz-test-gates1919-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const M = require('../meta');
const SK = require('../statuskeys');
const field = (() => { try { return (M.entities.operations.fields || []).find((f) => f.k === 'client_ok'); } catch (e) { return null; } })();
(async () => {
  N.ok(!!field, '١) حقل client_ok معرّف في meta على النقلات', { found: !!field });
  N.ok(!!field && field.t === 'select', '٢) نوعه «قايمة» مش نص حر', { type: field && field.t });
  const opts = (field && (field.opts || field.options)) || [];
  N.ok(opts.length === 3 && opts.indexOf('موافق') >= 0 && opts.indexOf('مرفوض') >= 0, '٣) القايمة مقفولة على ٣ قيم (بانتظار · موافق · مرفوض)', { opts });
  N.ok(SK.isApproved('موافق') === true, '٤) «موافق» = معتمد', {});
  N.ok(SK.isApproved('مرفوض') === false && SK.isApproved('بانتظار موافقة العميل') === false, '٥) «مرفوض» و«بانتظار» مش معتمدين', {});
  N.ok(SK.isApproved('موافق يا باشا') === false, '٦) نص حر فيه كلمة «موافق» **مابيفتحش** البوابة', {});
  N.ok(SK.isApproved('تم') === false && SK.isApproved('OK') === false && SK.isApproved('') === false, '٧) أي نص تاني مش معتمد', {});
  N.ok(opts.indexOf('موافق يا باشا') < 0, '٨) النص الحر مش من قيم القايمة أصلًا', {});
  N.done();
})().catch((e) => { console.log('✗ x GATES-KEYED-ON-FREE-TEXT-1919: الفحص وقع — ' + ((e && e.message) || e)); console.log('COUNTER ok=0 bad=1'); process.exit(1); });
