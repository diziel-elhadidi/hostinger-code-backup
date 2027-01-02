'use strict';
// EXPENSE-LIMIT-BYPASS-ON-APPROVE — سقف اعتماد المصروف على الإنشاء والاعتماد والتعديل
// (٢ يناير ٢٠٢٧: السقف كان على الإنشاء بس، والاعتماد والتعديل بيمشوا من غير ما يبصّوا له)
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdatael');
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
const EL = require('../expenselimit');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const ADMIN = { username: 'adm', role: 'admin' };
const ACC = { username: 'acc', role: 'accountant' };      // مدير حسابات — يعتمد عادي، مش فوق السقف
const SALES = { username: 'sal', role: 'sales' };

// ٠) السقف من الإعدادات، والافتراضي ٥٬٠٠٠
ok(EL.cap() === 5000, '٠) السقف الافتراضي ٥٬٠٠٠', EL.cap());

// ١) الحدود: ٤٬٠٠٠ و٥٬٠٠٠ يعدّوا · ٥٬٠٠١ يحتاج اعتماد
ok(EL.exceeds(4000) === false, '١) ٤٬٠٠٠ مش فوق السقف');
ok(EL.exceeds(5000) === false, '١ب) ٥٬٠٠٠ مش فوق السقف (الحد نفسه داخل)');
ok(EL.exceeds(5001) === true, '١ج) ٥٬٠٠١ فوق السقف');

// ٢) الاعتماد: فوق السقف لغير المخوّل ⇒ مرفوض
{ const r = EL.checkApprove({ amount: 5001 }, ACC);
  ok(r.ok === false && r.code === 'EXPENSE_ABOVE_CAP', '٢) مدير الحسابات يعتمد ٥٬٠٠١ ⇒ مرفوض', r); }
// ٢ب) وللمخوّل ⇒ يعدّي
{ const r = EL.checkApprove({ amount: 5001 }, ADMIN);
  ok(r.ok === true && r.above === true, '٢ب) الأدمن يعتمد ٥٬٠٠١ ⇒ يعدّي (وبيتسجل)', r); }
// ٢ج) تحت السقف ⇒ أي معتمد يعدّي
{ const r = EL.checkApprove({ amount: 4000 }, ACC);
  ok(r.ok === true && r.above === false, '٢ج) ٤٬٠٠٠ ⇒ يعدّي من غير استثناء', r); }

// ٣) التعديل: رفع من ٤٬٠٠٠ لـ٥٠٬٠٠٠ لغير المخوّل ⇒ يتحوّل «بانتظار الاعتماد»
{ const r = EL.applyEditLimit({ amount: 4000, status: 'معتمد' }, { amount: 50000 }, ACC);
  ok(r.escalated === true && r.patch.status === 'بانتظار الاعتماد', '٣) تعديل لـ٥٠٬٠٠٠ ⇒ بانتظار الاعتماد', r.patch); }
// ٣ب) نفس التعديل من الأدمن ⇒ يعدّي زي ما هو
{ const r = EL.applyEditLimit({ amount: 4000, status: 'معتمد' }, { amount: 50000 }, ADMIN);
  ok(r.escalated === false && r.patch.status === undefined, '٣ب) الأدمن يرفع لـ٥٠٬٠٠٠ ⇒ من غير تصعيد', r); }
// ٣ج) تعديل تحت السقف ⇒ ما بيتغيّرش
{ const r = EL.applyEditLimit({ amount: 4000 }, { amount: 4500 }, ACC);
  ok(r.escalated === false, '٣ج) تعديل لـ٤٬٥٠٠ ⇒ مفيش تصعيد'); }

// ٤) السقف بيتقرا من الإعدادات — مش رقم محفور
{ D.setSetting('expense_approve_limit', 8000, 'tester');
  ok(EL.cap() === 8000, '٤) السقف بيتبع الإعداد (٨٬٠٠٠)', EL.cap());
  ok(EL.exceeds(7000) === false && EL.exceeds(9000) === true, '٤ب) الحدود اتحركت مع الإعداد');
  D.setSetting('expense_approve_limit', 5000, 'tester'); }

// ٥) البوابات موصولة في الملفات الصحيحة (مش كلام — قراءة الملفات)
{ const ex = fs.readFileSync(path.join(__dirname, '..', 'extras.js'), 'utf8');
  ok(/checkApprove\(x, u\)/.test(ex), '٥) مسار الاعتماد (extras.js) بينادي checkApprove');
  const sv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  ok(/applyEditLimit\(ex, patch, u\)/.test(sv), '٥ب) مسار التعديل (server.js) بينادي applyEditLimit');
  ok(/expense_approve_limit/.test(sv), '٥ج) مسار الإنشاء لسه بيقرا نفس الإعداد'); }

console.log(fail ? ('EXPENSE-LIMIT-BYPASS-ON-APPROVE: ' + fail + ' فحص فاشل') : 'EXPENSE-LIMIT-BYPASS-ON-APPROVE PASS');
process.exit(fail ? 1 : 0);
