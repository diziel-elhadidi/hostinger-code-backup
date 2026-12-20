'use strict';
// ============================================================================
// test/71-expense-proof.test.js — UJ-EXP-08: إثبات كل مصروف
//   كل مصروف لازم يعدّي بقائمة الإثبات: مرجع · إيصال مرفوع · تحقق محاسب.
//   الاعتماد على مسار extras.js (approve) بيمنع أي مصروف من غير إثبات.
//   node test/71-expense-proof.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-71');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db'); const PP = require('../payproof');
const u = { username: 'acc1', name: 'محاسب' };

D.db.prepare('INSERT INTO expenses(code,date,category,amount,status,details) VALUES(?,?,?,?,?,?)').run('EX-71', '2026-12-20', 'وقود', 500, 'بانتظار الاعتماد', 'اختبار إثبات');

// ١) مصروف من غير مرجع ولا إيصال ولا تحقق → مرفوض
let r = PP.proofOf('expenses', { code: 'EX-71' }, false, u);
ok(r.missing === true, 'مصروف من غير أي إثبات → مرفوض', r);
ok(typeof PP.MSG === 'string' && PP.MSG.indexOf('مرجع') > 0 && PP.MSG.indexOf('إيصال') > 0 && PP.MSG.indexOf('تحقق محاسب') > 0, 'رسالة الرفض بتشرح التلات طرق للإثبات');

// ٢) مرجع العملية → مقبول ومتسجل «مرجع»
r = PP.proofOf('expenses', { code: 'EX-71', ref_no: 'TRX-71' }, false, u);
ok(r.patch && r.patch.pay_proof === 'مرجع', 'رقم المرجع كفاية وبيتسجل «مرجع»', r.patch);

// ٣) إيصال مرفوع → «إيصال»
D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)")
  .run('expenses', 'EX-71', 'إيصال / فاتورة', 'receipt.jpg', 'image/jpeg', 1200, 'store/x.jpg', null, D.now(), 'acc1');
r = PP.proofOf('expenses', { code: 'EX-71' }, false, u);
ok(r.patch && r.patch.pay_proof === 'إيصال', 'الإيصال المرفوع كفاية وبيتسجل «إيصال»', r.patch);

// ٤) تحقق المحاسب (بعلامة مسجلة: مين وامتى) → «تحقق محاسب»
r = PP.proofOf('expenses', { code: 'EX-72' }, true, u);
ok(r.patch && r.patch.pay_proof === 'تحقق محاسب' && r.patch.pay_by === 'محاسب' && !!r.patch.pay_at, 'تحقق المحاسب بيتسجل بعلامة (مين + تاريخ)', r.patch);

// ٥) الإثبات إجباري على المصروف دايمًا (مش اختياري حسب النوع)
ok(PP.proofOf('expenses', { code: 'EX-73' }, false, u).missing === true, 'كل مصروف بيتطلب إثبات، مش نوع معين بس');

// ٦) مسار الاعتماد على السيرفر بيمنع الاعتماد من غير إثبات (need_proof)
const extras = fs.readFileSync(path.join(__dirname, '..', 'extras.js'), 'utf8');
ok(extras.indexOf("PP.proofOf('expenses', x, b.verified === true, u)") > 0, 'مسار اعتماد المصروف بينده payproof على expenses');
ok(extras.indexOf('need_proof: true') > 0, 'الرفض بيرجع need_proof للشاشة');

console.log(fail ? '\nFAILED 71 — ' + fail + '/' + (pass + fail) : '\nOK 71 — ' + pass + '/' + pass + ' فحص: إثبات كل مصروف (مرجع · إيصال · تحقق محاسب)');
process.exit(fail ? 1 : 0);
