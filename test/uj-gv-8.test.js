'use strict';
// uj-gv-8.test.js — UJ-GV-8 «تعارض المصالح والإفصاح» (WP-27)
// الإفصاح بيتسجل بوصف، والساري بيمنع صاحبه من الاعتماد على الطرف، والرفع بسبب مكتوب.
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
const C = require(path.join(ROOT, 'conflicts'));
const u = { username: 'mgr1', role: 'operations' };
const bad = (fn) => { try { fn(); return null; } catch (e) { return e; } };

ok(C.list().length === 0 && C.hasConflict('mgr1', 'OWN-1') === false, 'من غير إفصاح: مفيش تعارض', C.list().length);
let noParty = bad(() => C.declare({ kind: 'شريك', description: 'علاقة' }, u));
ok(noParty && /الطرف/.test(noParty.message), 'إفصاح من غير طرف مرفوض', noParty && noParty.message);
let noKind = bad(() => C.declare({ party_code: 'OWN-1', kind: 'قرابة بعيدة', description: 'x' }, u));
ok(noKind && /نوع العلاقة/.test(noKind.message), 'نوع علاقة غير معروف مرفوض', noKind && noKind.message);
let noDesc = bad(() => C.declare({ party_code: 'OWN-1', kind: 'شريك' }, u));
ok(noDesc && /وصف/.test(noDesc.message), 'إفصاح من غير وصف مرفوض', noDesc && noDesc.message);

const d = C.declare({ party_code: 'OWN-1', kind: 'شريك', description: 'شريك في شركة المالك' }, u);
ok(d.ok && d.id > 0 && d.user === 'mgr1' && d.party_code === 'OWN-1', 'الإفصاح بيتسجل على صاحبه والطرف', d);
ok(C.hasConflict('mgr1', 'OWN-1') === true, 'بقى فيه تعارض ساري على OWN-1', true);
ok(C.hasConflict('mgr1', 'OWN-2') === false, 'ومفيش على طرف تاني', C.hasConflict('mgr1', 'OWN-2'));
ok(C.hasConflict('mgr2', 'OWN-1') === false, 'ولا على موظف تاني', C.hasConflict('mgr2', 'OWN-1'));
let blocked = bad(() => C.assertNoConflict(u, 'OWN-1'));
ok(blocked && blocked.status === 403, 'الحارس بيمنع الاعتماد على الطرف (٤٠٣)', blocked && blocked.message);
ok(C.assertNoConflict(u, 'OWN-2') === true, 'وبيعدّي على طرف مالهوش علاقة', true);
const dup = C.declare({ party_code: 'OWN-1', kind: 'شريك', description: 'تاني' }, u);
ok(dup.duplicate === true && dup.id === d.id, 'نفس الإفصاح مابيتكررش', dup);
let noReason = bad(() => C.clear(d.id, {}, u));
ok(noReason && /سبب/.test(noReason.message), 'رفع الإفصاح من غير سبب مرفوض', noReason && noReason.message);
const cl = C.clear(d.id, { reason: 'بعت حصته' }, { username: 'boss', role: 'admin' });
ok(cl.ok && cl.active === 0, 'الرفع بسبب بيقفل الإفصاح', cl);
ok(C.hasConflict('mgr1', 'OWN-1') === false && C.assertNoConflict(u, 'OWN-1') === true, 'وبعد الرفع مفيش منع', true);
ok(C.list({ user: 'mgr1' }).length === 1 && C.list({ user: 'mgr1', activeOnly: true }).length === 0, 'السجل بيحفظ الإفصاح المرفوع (مفيش حذف)', C.list({ user: 'mgr1' }).length);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
