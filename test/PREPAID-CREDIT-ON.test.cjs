'use strict';
// PREPAID-CREDIT-ON — البوابة مفعّلة افتراضيًا والتحصيل من ledger (قرار محمد ١ يناير ٢٠٢٧)
// الضوابط: عميل عنده تحصيل معتمد ⇒ بيتحسب · بلا تحصيل ⇒ صفر · معلّق/ملغي ⇒ مش بيتحسب ·
//          البوابة مقفولة بالإعداد ⇒ صفر.
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdatapc');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = { id: egPath, filename: egPath, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };

const D = require('../db');
const CG = require('../credit-gate');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
// setSetting(key, value) — الدالة الحقيقية في db.js (مفيش saveSettings)
const setS = (k, v) => { try { D.setSetting(k, v); } catch (e) { console.log('  (setSetting فشل: ' + e.message + ')'); } };

const CL = 'CL-PC-1';
const ins = (net, operation, review, type, voidf) => D.db.prepare(
  'INSERT INTO ledger(date,type,party,net,currency,review,void,operation,notes) VALUES(?,?,?,?,?,?,?,?,?)'
).run('2027-01-01', type || 'تحصيل من عميل', CL, net, 'جنيه', review || 'معتمد', voidf || '', operation || '', 'اختبار');
try { D.db.prepare('DELETE FROM ledger WHERE party=?').run(CL); } catch (e) {}

// ١) الافتراضي مفعّل — من غير أي إعداد محفوظ
try { D.setSetting('credit_balance_from_receipts', null); } catch (e) {}
ok(CG.prepaidOn() === true, '١) البوابة مفعّلة افتراضيًا (مفيش إعداد محفوظ)');

// ٢) عميل بلا تحصيل ⇒ صفر
ok(CG.prepaidOf(CL) === 0, '٢) بلا تحصيل ⇒ صفر');

// ٣) تحصيل معتمد بلا نقلة ⇒ بيتحسب
ins(2000, '', 'معتمد');
ok(CG.prepaidOf(CL) === 2000, '٣) تحصيل معتمد ⇒ ٢٠٠٠', CG.prepaidOf(CL));

// ٤) معلّق وملغي ⇒ مش بيتحسبوا
ins(500, '', 'معلّق');
ins(700, '', 'معتمد', 'تحصيل من عميل', 'نعم');
ok(CG.prepaidOf(CL) === 2000, '٤) معلّق وملغي مش بيتحسبوا', CG.prepaidOf(CL));

// ٥) البوابة مقفولة بالإعداد ⇒ prepaidOn=false، والقيمة المستخدمة في الحد = صفر
setS('credit_balance_from_receipts', 'off');
ok(CG.prepaidOn() === false, '٥) الإعداد بيقفلها (off)');
{ const indiv = false; const used = (CG.prepaidOn() && !indiv) ? CG.prepaidOf(CL) : 0;
  ok(used === 0, '٥ب) البوابة مقفولة ⇒ القيمة المستخدمة في الحد = صفر', used); }

// ٦) رجّعها مفتوحة ⇒ القيمة رجعت
setS('credit_balance_from_receipts', 'on');
ok(CG.prepaidOn() === true && CG.prepaidOf(CL) === 2000, '٦) مفتوحة تاني ⇒ ٢٠٠٠');

console.log(fail ? ('PREPAID-CREDIT-ON: ' + fail + ' فحص فاشل') : 'PREPAID-CREDIT-ON PASS');
process.exit(fail ? 1 : 0);
