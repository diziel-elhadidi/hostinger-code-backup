'use strict';
// BANK-ACCOUNT-ADD-FORM-MISSING — الـAPI بيضيف حساب بنكي (bank.js:196)، والشاشة لازم تكون بتضيفه.
// التيست بيشغّل الـAPI فعليًا (مش بيقرا نص) وبيتحقق من مسار الشاشة.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const DIR = path.join(os.homedir(), '.dz-test-bankadd');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) { }
const ROOT = path.join(__dirname, '..');
const D = require('../db');
const B = require('../bank');
let ok = 0, bad = 0;
const t = (n, c, x) => { if (c) { ok++; console.log('✓ ' + n); } else { bad++; console.log('✗ ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 180) : '')); } };
const bad_ = (m) => { const e = new Error(m); e.isBad = true; return e; };
const ctx = (method, p, body) => {
  let out = null, code = 200;
  return {
    ctx: { req: {}, res: {}, p, method, u: { username: 'qa-acc', role: 'accountant' }, send: (res, c, b) => { code = c; out = b; }, readBody: async () => body || {}, bad: bad_, forbid: (m) => { const e = new Error(m); e.status = 403; return e; }, nf: (m) => { const e = new Error(m); e.status = 404; return e; } },
    get: () => ({ code, out }),
  };
};
(async () => {
  const c1 = ctx('POST', ['bank', 'accounts'], { code: 'BNK-QA-1', label: 'حساب اختبار', bank: 'بنك مصر', account_no: '12345', opening_balance: 5000, opening_date: '2026-12-01' });
  let threw = null;
  try { await B.route(c1.ctx); } catch (e) { threw = e; }
  t('BANK-ACCOUNT-ADD-FORM-MISSING · الـAPI بيضيف حساب بنكي', !threw && c1.get().out && c1.get().out.code === 'BNK-QA-1', threw ? threw.message : c1.get().out);
  const row = D.db.prepare("SELECT * FROM bank_accounts WHERE code='BNK-QA-1'").get();
  t('BANK-ACCOUNT-ADD-FORM-MISSING · الحساب اتسجل فعلًا في الجدول', !!row && row.bank === 'بنك مصر', row);
  t('BANK-ACCOUNT-ADD-FORM-MISSING · الرصيد الافتتاحي بيتحفظ', !!row && Number(row.opening_balance) === 5000, row && row.opening_balance);
  const c2 = ctx('POST', ['bank', 'accounts'], { code: 'BNK-QA-1', label: 'مكرر' });
  let dup = null; try { await B.route(c2.ctx); } catch (e) { dup = e; }
  t('BANK-ACCOUNT-ADD-FORM-MISSING · كود مكرر بيترفض', !!dup, null);
  const app = (() => { try { return fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8'); } catch (e) { return ''; } })();
  const posts = app.match(/api\('bank\/accounts'[^)]*method: 'POST'/g) || [];
  t('BANK-ACCOUNT-ADD-FORM-MISSING · الشاشة فيها POST لإضافة حساب', posts.length > 0, 'مفيش POST لـbank/accounts في public/app.js — الشاشة بتقرا بس');
  t('BANK-ACCOUNT-ADD-FORM-MISSING · الفورم فيه الحقول الخمسة (اسم · بنك · رقم · عملة · رصيد افتتاحي)', /'aria-label': 'اسم الحساب'/.test(app) && /'aria-label': 'البنك'/.test(app) && /'aria-label': 'رقم الحساب'/.test(app) && /'aria-label': 'العملة'/.test(app) && /'aria-label': 'الرصيد الافتتاحي'/.test(app), null);
  t('BANK-ACCOUNT-ADD-FORM-MISSING · الفورم عربي وإنجليزي', /Add bank account/.test(app) && /إضافة حساب بنكي/.test(app), null);
  t('BANK-ACCOUNT-ADD-FORM-MISSING · خطأ الكود المكرر بيتعرض', /الكود مستخدم بالفعل/.test(app) && /Code already used/.test(app), null);
  console.log('\nالنتيجة: نجح ' + ok + ' · فشل ' + bad);
  process.exit(bad ? 1 : 0);
})();
