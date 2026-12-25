'use strict';
// uj-cp-1.test.js — UJ-CP-1 «سياسة تعويضات معلنة» (WP-29)
// المسودة مش سياسة. المعلنة هي المنشورة بس، والنسخ القديمة بتفضل محفوظة برقمها ومين نشرها.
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
const P = require(path.join(ROOT, 'comppolicy'));
const admin = { username: 'boss', role: 'admin' }, exec = { username: 'exec1', role: 'executive' }, ops = { username: 'ops1', role: 'operations' };
const bad = (fn) => { try { fn(); return null; } catch (e) { return e; } };

ok(P.current() === null && P.history().length === 0, 'قبل أي حاجة: مفيش سياسة معلنة', P.current());
let notAdmin = bad(() => P.saveDraft('نص', ops));
ok(notAdmin && notAdmin.status === 403, 'غير الإدارة العليا مايكتبش السياسة (٤٠٣)', notAdmin && notAdmin.message);
let empty = bad(() => P.saveDraft('   ', admin));
ok(empty && /نص السياسة/.test(empty.message), 'مسودة فاضية مرفوضة', empty && empty.message);
const d = P.saveDraft('التعويض عن تلف البضاعة بسقف ٥٠٠٠ ج', exec);
ok(d.ok && d.status === 'مسودة' && d.id > 0, 'المسودة بتتحفظ كمسودة', d);
ok(P.current() === null, 'والمسودة مش سياسة معلنة', P.current());
const d2 = P.saveDraft('نص معدّل', admin);
ok(d2.updated === true && d2.id === d.id && P.history().length === 1, 'مسودة واحدة بس — التعديل بيكتب فوقها', P.history().length);
let noDraft = bad(() => P.publish(null, admin));
ok(noDraft === null, 'النشر بياخد نص المسودة', true);
ok(P.history().length === 1, 'مفيش نسخة زيادة', P.history().length);
const cur = P.current();
ok(cur && cur.status === 'منشورة' && cur.version === 1 && cur.text === 'نص معدّل' && cur.published_by === 'boss', 'المنشورة نسخة ١ بنص المسودة ومين نشرها', cur && { v: cur.version, by: cur.published_by });
const d3 = P.saveDraft('سياسة ديسمبر — نسخة ٢', admin);
ok(P.current().version === 1 && P.draft().id === d3.id, 'مسودة جديدة مابتغيّرش المعلنة', { cur: P.current().version, draft: P.draft().id === d3.id });
const pub2 = P.publish(null, exec);
ok(pub2.version === 2 && P.current().version === 2, 'النشر التاني بيعمل نسخة ٢', pub2);
const h = P.history();
ok(h.length === 2 && h.filter((r) => r.status === 'منشورة').length === 1, 'نسخة معلنة واحدة بس والباقي مؤرشف', h.map((r) => [r.version, r.status]));
ok(h.find((r) => r.version === 1 && r.status === 'مؤرشفة'), 'النسخة القديمة محفوظة كأرشيف مش متمسوحة', h.map((r) => r.status));
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
