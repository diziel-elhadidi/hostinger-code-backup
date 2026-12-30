'use strict';
// test/payterms-codes-1225.test.js — قرار محمد ٢٥ ديسمبر: شروط الدفع أكواد
//   (١) كل لافتة عربية بترجع الكود الصح   (٢) كل كود مقبول في القايمة (مفيش كود بيتريق)
//   (٣) delivergate بيشوف الشروط: طلب جديد on_delivery + نقلة قديمة credit30
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };
const DIR = path.join(os.homedir(), '.dz-test-payterms-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { } } }; } catch (e) {}
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) {}
const D = require(path.join(ROOT, 'db'));
const M = require(path.join(ROOT, 'meta'));
const P = require(path.join(ROOT, 'portal'));
const DG = require(path.join(ROOT, 'delivergate'));
const K = require(path.join(ROOT, 'compute'));

const MAP = P.PAY_TERMS_CODE;
ok(!!MAP, 'الماب مُصدَّر من portal.js');
const want = { 'فوري': 'immediate', 'مقدم': 'advance', 'بعد التفريغ': 'on_delivery', 'عند التسليم': 'on_delivery', 'دفع عند التسليم': 'on_delivery', 'آجل': 'credit', 'آجل بعدد أيام': 'credit30' };
for (const [lbl, code] of Object.entries(want)) ok(MAP[lbl] === code, 'لافتة «' + lbl + '» → ' + code, MAP[lbl]);
const codes = ['immediate', 'advance', 'on_delivery', 'credit', 'credit30'];
const opts = ((D.getSettings().lists || {}).pay_terms) || (M.FIXED && M.FIXED.pay_terms) || [];
for (const c of codes) ok(opts.indexOf(c) > -1, 'الكود ' + c + ' مقبول في قايمة الحقل', JSON.stringify(opts));
for (const c of codes) ok(MAP[c] === c, 'الكود ' + c + ' بيعدي زي ما هو (مش بيتريق)', MAP[c]);

// delivergate: نفس دالة القرار — بتقرا الشروط من النقلة وإلا من العرض (offers.pay_terms)
const mkComp = (opCode, offCode, offTerms, opTerms) => ({
  maps: {
    ops: new Map([[opCode, { code: opCode, offer: offCode, status: 'جاري التنفيذ', pay_terms: opTerms, c_cur: 'جنيه' }]]),
    off: new Map([[offCode, { code: offCode, pay_terms: offTerms }]])
  },
  R: { operations: [] }
});
const rNew = DG.check('OP-NEW-1', mkComp('OP-NEW-1', 'OFF-NEW-1', 'on_delivery', undefined));
const rOld = DG.check('OP-OLD-1', mkComp('OP-OLD-1', 'OFF-OLD-1', 'credit30', undefined));
const rCopy = DG.check('OP-CPY-1', mkComp('OP-CPY-1', 'OFF-CPY-1', 'credit30', 'on_delivery'));
ok(String(rNew.terms || '') === 'on_delivery', 'delivergate شايف on_delivery من العرض (طلب جديد)', JSON.stringify(rNew.terms));
ok(String(rOld.terms || '') === 'credit30', 'delivergate شايف credit30 من العرض (نقلة قديمة زي ١٣٠ صف برود)', JSON.stringify(rOld.terms));
ok(String(rCopy.terms || '') === 'on_delivery', 'نسخة النقلة بتغلب العرض لما تكون موجودة', JSON.stringify(rCopy.terms));

console.log('\npayterms-codes: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
