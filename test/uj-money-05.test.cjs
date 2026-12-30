'use strict';
// test/uj-money-05.test.cjs — بند UJ-MONEY-05: قاعدة الـ٥٠٠٠ موحّدة على مساري الرصيد الدائن.
// قبل ٢٠ ديسمبر كان فيه قاعدتين لفلوس واحدة: invoices.addCredit بيعمل «رد مطلوب» عند ٥٠٠٠ وأكتر،
// وcredits.add (دفعة الزيادة من كولباك إيزي كاش) كان بيكتب «رصيد» على طول. نفس الفلوس، حكمين مختلفين.
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || path.join(__dirname, '..', '.testdata-uj-money-05');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db'); const IV = require('../invoices'); const CR = require('../credits')(D);
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;
IV.ensureClientCredits();

ok(IV.CREDIT_REFUND_MIN === 5000, 'الحد معرّف في مكان واحد: invoices.CREDIT_REFUND_MIN = ٥٠٠٠', String(IV.CREDIT_REFUND_MIN));
const src = fs.readFileSync(path.join(__dirname, '..', 'credits.js'), 'utf8');
ok(!/\b5000\b/.test(src), 'credits.js مافيهوش رقم ٥٠٠٠ مكتوب بإيده — بيقرا الحد من invoices');
ok(/CREDIT_REFUND_MIN/.test(src), 'credits.js بياخد الحد من invoices.CREDIT_REFUND_MIN');

// مسار كولباك الدفع الزيادة (credits.add): تحت الحد = رصيد يتخصم
CR.add({ party: 'M5-A', amount: 700, bolId: 1, bolNo: 'B-1', ref: 'M5-REF-700' });
const r700 = db.prepare("SELECT amount,remaining,refund_state FROM client_credits WHERE ref='M5-REF-700'").get();
ok(r700 && r700.refund_state === 'رصيد' && Math.round(r700.remaining) === 700, 'credits.add ٧٠٠ = «رصيد» و remaining=٧٠٠', JSON.stringify(r700));
ok(IV.creditOf('M5-A', 'جنيه') === 700, 'creditOf بتشوف الـ٧٠٠', String(IV.creditOf('M5-A', 'جنيه')));

// فوق الحد = رد مطلوب، ومش رصيد متاح
CR.add({ party: 'M5-B', amount: 6000, bolId: 2, bolNo: 'B-2', ref: 'M5-REF-6000' });
const r6000 = db.prepare("SELECT amount,remaining,refund_state FROM client_credits WHERE ref='M5-REF-6000'").get();
ok(r6000 && r6000.refund_state === 'رد مطلوب' && Math.round(r6000.remaining) === 0, 'credits.add ٦٠٠٠ = «رد مطلوب» و remaining=٠', JSON.stringify(r6000));
ok(IV.creditOf('M5-B', 'جنيه') === 0, 'الـ٦٠٠٠ مش محسوبة رصيد متاح', String(IV.creditOf('M5-B', 'جنيه')));

// نفس الحكم من المسار التاني (invoices.addCredit) — الفلوس تتصرف بنفس الطريقة مهما كان الباب
const a700 = IV.addCredit({ party: 'M5-C', cur: 'جنيه', amount: 700, source: 'اختبار', ref: 'M5-INV-700', user: { username: 'acc' } });
const a6000 = IV.addCredit({ party: 'M5-D', cur: 'جنيه', amount: 6000, source: 'اختبار', ref: 'M5-INV-6000', user: { username: 'acc' } });
ok(a700 && a700.state === 'رصيد' && IV.creditOf('M5-C', 'جنيه') === 700, 'invoices.addCredit ٧٠٠ = نفس حكم credits.add', JSON.stringify(a700));
ok(a6000 && a6000.state === 'رد مطلوب' && IV.creditOf('M5-D', 'جنيه') === 0, 'invoices.addCredit ٦٠٠٠ = نفس حكم credits.add', JSON.stringify(a6000));

// الحد نفسه: ٤٩٩٩.٩٩ رصيد، ٥٠٠٠ بالظبط رد مطلوب
CR.add({ party: 'M5-E', amount: 4999.99, bolId: 3, bolNo: 'B-3', ref: 'M5-REF-JUST' });
CR.add({ party: 'M5-F', amount: 5000, bolId: 4, bolNo: 'B-4', ref: 'M5-REF-EDGE' });
const j = db.prepare("SELECT refund_state FROM client_credits WHERE ref='M5-REF-JUST'").get();
const e = db.prepare("SELECT refund_state FROM client_credits WHERE ref='M5-REF-EDGE'").get();
ok(j && j.refund_state === 'رصيد', '٤٩٩٩.٩٩ تحت الحد = رصيد', JSON.stringify(j));
ok(e && e.refund_state === 'رد مطلوب', '٥٠٠٠ بالظبط = رد مطلوب (الحد شامل)', JSON.stringify(e));

console.log('\n' + pass + ' pass · ' + fail + ' fail');
if (OWN) fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
