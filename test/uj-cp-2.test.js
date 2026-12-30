'use strict';
// uj-cp-2.test.js — UJ-CP-2 «سقف لكل نوع تعويض» (WP-29)
// كل نوع تعويض له سقف؛ النوع اللي مالهوش سقف مقفول مش مفتوح؛ وفوق السقف بيترفض بالرقم.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const C = require(path.join(ROOT, 'compcaps'));
const admin = { username: 'boss', role: 'admin' }, ops = { username: 'ops1', role: 'operations' };
const bad = (fn) => { try { fn(); return null; } catch (e) { return e; } };

ok(C.list().length === 0, 'من غير سقوف: القايمة فاضية', C.list().length);
ok(C.checkAmount('تلف بضاعة', 100).why === 'NO_CAP' && C.checkAmount('تلف بضاعة', 100).ok === false, 'نوع من غير سقف = مقفول مش مفتوح', C.checkAmount('تلف بضاعة', 100));
let notAdmin = bad(() => C.setCap('تلف بضاعة', 5000, ops));
ok(notAdmin && notAdmin.status === 403, 'غير الإدارة العليا مايعدلش السقف (٤٠٣)', notAdmin && notAdmin.message);
let noKind = bad(() => C.setCap('', 5000, admin));
ok(noKind && /نوع التعويض/.test(noKind.message), 'نوع فاضي مرفوض', noKind && noKind.message);
let zero = bad(() => C.setCap('تلف بضاعة', 0, admin));
ok(zero && /أكبر من صفر/.test(zero.message), 'سقف صفر مرفوض', zero && zero.message);
let nan = bad(() => C.setCap('تلف بضاعة', 'abc', admin));
ok(nan && /رقم/.test(nan.message), 'سقف مش رقم مرفوض', nan && nan.message);

const s = C.setCap('تلف بضاعة', 5000, admin, 'قرار ٢٥ ديسمبر');
ok(s.ok && s.cap === 5000 && s.before === null, 'السقف بيتسجل', s);
ok(C.capOf('تلف بضاعة') === 5000, 'وقراءته بترجع نفس الرقم', C.capOf('تلف بضاعة'));
const within = C.checkAmount('تلف بضاعة', 4000);
ok(within.ok === true && within.why === 'WITHIN_CAP' && within.over === 0, 'مبلغ تحت السقف بيعدّي', within);
const over = C.checkAmount('تلف بضاعة', 6000);
ok(over.ok === false && over.why === 'OVER_CAP' && over.over === 1000, 'فوق السقف بيترفض ومكتوب الزيادة كام', over);
const up = C.setCap('تلف بضاعة', 7000, admin, 'رفع السقف');
ok(up.ok && up.before === 5000 && C.capOf('تلف بضاعة') === 7000, 'تعديل السقف بيسجل الرقم القديم', up);
ok(C.list().length === 1, 'نوع واحد بس في القايمة (تعديل مش إضافة)', C.list().length);
C.setCap('تأخير سداد', 2000, admin);
ok(C.list().length === 2 && C.checkAmount('تأخير سداد', 2000).ok === true, 'سقف تاني مستقل، والحد بالظبط مسموح', C.list().map((r) => r.kind));
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
