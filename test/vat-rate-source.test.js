'use strict';
// ============================================================================
// test/vat-rate-source.test.js — نسبة الضريبة من مصدر واحد
//   كانت 0.14 مكتوبة في invoices.js (٤ مواضع) و bol.js، وdocsen.js بيحوّلها لصفر
//   لو الإعداد ناقص ⇒ فاتورة ناقصة وتبان سليمة.
//   node test/vat-rate-source.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-vat-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) {}

const D = require(path.join(ROOT, 'db'));
ok(typeof D.vatRate === 'function', 'فيه دالة واحدة لنسبة الضريبة (D.vatRate)');

D.setSetting('vat_rate', 0.15);
ok(Math.abs(D.vatRate() - 0.15) < 1e-12, 'بترجع اللي في الإعدادات (0.15)', D.vatRate());

D.setSetting('vat_rate', '');
let e1 = null; try { D.vatRate(); } catch (e) { e1 = e; }
ok(!!e1 && e1.code === 'VAT_RATE_MISSING', 'الإعداد الناقص بيرمي VAT_RATE_MISSING (مش 0 ولا 14)', e1 && e1.code);

D.setSetting('vat_rate', 14);
let e2 = null; try { D.vatRate(); } catch (e) { e2 = e; }
ok(!!e2 && e2.code === 'VAT_RATE_INVALID', 'النسبة المكتوبة 14 بدل 0.14 بترمي VAT_RATE_INVALID', e2 && e2.code);

const R = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
for (const f of ['invoices.js', 'docsen.js']) {
  ok(!/\|\|\s*0\.14/.test(R(f)) && !/Number\(S\.vat_rate\)\s*\|\|\s*0/.test(R(f)), f + ': مفيش نسبة مكتوبة أو صفر بدل الإعداد');
}
ok(!/: 0\.14;/.test(R('bol.js')), 'bol.js: مفيش 0.14 كاحتياطي');

console.log(fail ? ('\nFAILED — ' + pass + '/' + (pass + fail)) : ('\nALL OK — ' + pass + ' فحص'));
process.exit(fail ? 1 : 0);
