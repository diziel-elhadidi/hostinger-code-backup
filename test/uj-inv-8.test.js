'use strict';
// uj-inv-8.test.js — UJ-INV-8 «مين يشوف الأرقام» (WP-28)
// أرقام المستثمرين للإدارة العليا بس؛ أي حد تاني بمنحة صريحة بمدة؛ والمنحة بتنتهي أو تتلغي بسبب مكتوب.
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
const A = require(path.join(ROOT, 'invaccess'));
const admin = { username: 'boss', role: 'admin' }, ops = { username: 'ops1', role: 'operations' }, acc = { username: 'acc1', role: 'accountant' };
const bad = (fn) => { try { fn(); return null; } catch (e) { return e; } };

ok(A.canSeeNumbers(admin) === true && A.canSeeNumbers({ username: 'x', role: 'executive' }) === true, 'الإدارة العليا بتشوف الأرقام من غير منحة', true);
ok(A.canSeeNumbers(ops) === false && A.canSeeNumbers(acc) === false, 'الأوبريشن والمحاسب لأ', [A.canSeeNumbers(ops), A.canSeeNumbers(acc)]);
let denied = bad(() => A.assertCanSeeNumbers(ops));
ok(denied && denied.status === 403, 'الحارس بيرفض ٤٠٣', denied && denied.message);
let notAdmin = bad(() => A.grant({ user: 'acc1' }, ops));
ok(notAdmin && notAdmin.status === 403, 'المنح من الإدارة العليا بس', notAdmin && notAdmin.message);
let self = bad(() => A.grant({ user: 'boss' }, admin));
ok(self && /لنفسك/.test(self.message), 'مايتديش منحة لنفسه', self && self.message);
const g = A.grant({ user: 'acc1', days: 14, note: 'مراجعة التقييم' }, admin);
ok(g.ok && g.user === 'acc1' && g.to_date > g.from_date, 'المنحة بتتسجل بمدة', g);
ok(A.canSeeNumbers(acc) === true, 'بعد المنحة المحاسب بيشوف', A.canSeeNumbers(acc));
ok(A.canSeeNumbers(ops) === false, 'وغيره لسه ممنوع', A.canSeeNumbers(ops));
let dup = bad(() => A.grant({ user: 'acc1' }, admin));
ok(dup && /سارية/.test(dup.message), 'منحة تانية وهو عنده سارية مرفوضة', dup && dup.message);
let noReason = bad(() => A.revoke(g.id, {}, admin));
ok(noReason && /سبب/.test(noReason.message), 'الإلغاء من غير سبب مرفوض', noReason && noReason.message);
const rv = A.revoke(g.id, { reason: 'خلصت المراجعة' }, admin);
ok(rv.ok && A.canSeeNumbers(acc) === false, 'بعد الإلغاء الرؤية بتقفل', rv);
ok(A.rows().length === 1 && A.rows()[0].active === false && A.rows()[0].revoke_reason === 'خلصت المراجعة', 'المنحة محفوظة كأثر مش متمسوحة', A.rows()[0]);
const old = A.grant({ user: 'acc1', days: 1 }, admin);
D.db.prepare('UPDATE investor_access SET from_date=?, to_date=? WHERE id=?').run('2026-01-01', '2026-01-02', old.id);
ok(A.canSeeNumbers(acc) === false, 'منحة انتهت مدتها مابتديش رؤية', A.canSeeNumbers(acc));
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
