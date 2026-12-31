'use strict';
// ============================================================================
// test/def-347-perm-matrix.test.js — DEF-347 · UJ-ADMIN-03 (٣١ ديسمبر ٢٠٢٦)
//
// نص البند: «التعديل يُحفظ في إعداد ويُطبَّق على نفس القوائم التي يفحصها السيرفر؛ والحذف لا يتوسع،
//   والأدمن لا يُزال من أي قائمة، ولا أحد يمنح صلاحية لا يملكها.»
//
// اللي كان: جدول caps واحد ودالة can() واحدة (القاعدة ١ متحققة بالبناء)، لكن:
//   • caps.grant كان بيمنح أي حد أي قدرة — مفيش فحص «إنت شايلها؟».
//   • caps.revoke كان بيسحب من المالك والأدمن زي أي حساب.
//   • مفيش فحص «الحذف لا يتوسع» في مكان واحد.
//
// اللي بيتأكد هنا: الأربعة كلهم، وإن المنع بيرجع بسبب وكود مش بيخبّي نفسه.
//
//   node test/def-347-perm-matrix.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-def347-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertWrite: () => { }, isDrillDir: () => true, DRILL_ROOT: DIR } }; } catch (e) {}
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) {}
const D = require(path.join(ROOT, 'db'));
const C = require(path.join(ROOT, 'caps'));
const G = require(path.join(ROOT, 'permguard'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };

// تجهيز حسابات: مالك · أدمن · موظف · موظف تاني
const now = D.now();
const mkUser = (username, role) => D.db.prepare('INSERT INTO users(username,name,role,active,created_at) VALUES(?,?,?,?,?)').run(username, username, role, 1, now);
mkUser('owner347', 'owner'); mkUser('admin347', 'admin'); mkUser('emp347', 'operations'); mkUser('emp347b', 'operations');
const OWNER = 'owner347', ADMIN = 'admin347', EMP = 'emp347', EMP2 = 'emp347b';
// المالك معروف للنظام بأسماء محمد — بنحقن الاسم في قايمة المالكين
try { const B = require(path.join(ROOT, 'backupx')); B.isOwner = (u) => String((u && u.username) || '').toLowerCase() === OWNER; B.ownerNames = () => [OWNER]; } catch (e) { }

// ١) المنح: حد مش شايل القدرة مايقدرش يمنحها
const noCap = G.grantAllowed(EMP, 'screen:offers:approve');
ok(noCap.ok === false && noCap.code === 'NO_SELF_CAP', '١) موظف مش شايل القدرة مايقدرش يمنحها', noCap);
C.grant({ subject: EMP, cap: 'screen:offers:approve', by: OWNER });
ok(C.can({ username: EMP, role: 'operations' }, 'screen:offers:approve') === true, '١) القدرة اتكتبت في الجدول اللي السيرفر بيفحص منه');
const withCap = G.grantAllowed(EMP, 'screen:offers:approve');
ok(withCap.ok === true && withCap.via === 'holds_cap', '١) اللي شايل القدرة يقدر يمنحها', withCap);
ok(G.grantAllowed(OWNER, 'anything:any').ok === true, '١) المالك دايمًا يقدر يمنح');
ok(G.grantAllowed('system-name-not-a-user', 'screen:x:view').via === 'actor_unknown', '١) اسم نظام مش حساب بيتسجل مش بيتقفل', G.grantAllowed('system-name-not-a-user', 'screen:x:view'));
ok(G.grantAllowed(ADMIN, 'money:gate_override').ok === false, '١) الأدمن مش شايل قدرة مايقدرش يمنحها', G.grantAllowed(ADMIN, 'money:gate_override'));

// ٢) المنح من مسار caps نفسه بيرفض التوسّع (مش بس الدالة)
let threw = null; try { C.grant({ subject: EMP2, cap: 'money:gate_override', by: EMP }); } catch (e) { threw = { msg: e.message, status: e.status, code: e.code }; }
ok(threw && threw.status === 403 && threw.code === 'NO_SELF_CAP', '٢) caps.grant بيرفض منح قدرة مش شايلها', threw);

// ٣) الأدمن مايتشالش منه أي قدرة، والمالك كمان
const rAdmin = G.revokeAllowed(ADMIN);
ok(rAdmin.ok === false && rAdmin.code === 'ADMIN_PROTECTED', '٣) الأدمن محمي من السحب', rAdmin);
const rOwner = G.revokeAllowed(OWNER);
ok(rOwner.ok === false && rOwner.code === 'OWNER_PROTECTED', '٣) المالك محمي من السحب', rOwner);
let threw2 = null; try { C.revoke({ subject: ADMIN, cap: 'screen:offers:approve', by: OWNER }); } catch (e) { threw2 = { msg: e.message, status: e.status, code: e.code }; }
ok(threw2 && threw2.status === 403 && threw2.code === 'ADMIN_PROTECTED', '٣) caps.revoke بيرفض سحب قدرة من أدمن', threw2);
ok(G.revokeAllowed(EMP).ok === true, '٣) السحب من موظف عادي مسموح', G.revokeAllowed(EMP));

// ٤) الحذف لا يتوسع: أي قدرة ظهرت بعد التعديل ومكانتش قبله = توسّع
const before = G.effectiveCaps(EMP);
const w1 = G.widenCheck(before, before);
ok(w1.ok === true, '٤) نفس القايمة = مفيش توسّع', w1);
const w2 = G.widenCheck(before, before.concat(['fin:ledger:edit']));
ok(w2.ok === false && w2.added.indexOf('fin:ledger:edit') >= 0, '٤) قدرة زيادة بعد الحذف = توسّع مرفوض', w2);
const w3 = G.widenCheck(before, []);
ok(w3.ok === true, '٤) شيل قدرة = تضييق (مسموح)', w3);

// ٤-ب) قوايم الإعدادات: الأدمن مايتشالش من أي قايمة أدوار
const L1 = { roles: ['admin', 'operations', 'sales'], nested: { staff: ['admin', 'accountant'] }, free: ['a', 'b'] };
ok(G.listsKeepAdmin(L1, L1).ok === true, '٤-ب) نفس القوايم = مفيش حذف', G.listsKeepAdmin(L1, L1));
const drop1 = G.listsKeepAdmin(L1, { roles: ['operations', 'sales'], nested: { staff: ['admin', 'accountant'] }, free: ['a', 'b'] });
ok(drop1.ok === false && drop1.dropped[0] === 'roles', '٤-ب) شيل الأدمن من قايمة = مرفوض وباسم القايمة', drop1);
const drop2 = G.listsKeepAdmin(L1, { roles: ['admin', 'operations'], nested: { staff: ['accountant'] }, free: ['a'] });
ok(drop2.ok === false && drop2.dropped.join(',') === 'nested.staff', '٤-ب) الحذف جوه قايمة متداخلة بيتلقط', drop2);
ok(G.listsKeepAdmin(L1, { roles: ['admin', 'operations', 'sales', 'newrole'], nested: { staff: ['admin'] }, free: [] }).ok === true, '٤-ب) الزيادة أو حذف غير الأدمن مسموح');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/listsKeepAdmin\(_cur, b\.lists\)/.test(SRV), '٤-ب) حفظ الإعدادات بيسأل الحارس قبل الكتابة');
ok(/settings_admin_list_drop/.test(SRV), '٤-ب) المحاولة بتتسجل في التدقيق');

// ٥) المسار بيرجع 403 بسبب، مش 500
const SRC = fs.readFileSync(path.join(ROOT, 'caps.js'), 'utf8');
ok(/permguard'\)\.grantAllowed/.test(SRC), '٥) caps.grant بيقرا القاعدة من permguard');
ok(/permguard'\)\.revokeAllowed/.test(SRC), '٥) caps.revoke بيقرا القاعدة من permguard');
ok(/catch \(e\) \{ return send\(res, e\.status \|\| 400, \{ error: e\.message, code: e\.code \|\| null \}\)/.test(SRC), '٥) الراوت بيرجع الحالة والسبب');

// ٦) نفس المصدر: can() بيقرا الجدول مباشرة (مفيش كاش يخالف القاعدة ١)
ok(/SELECT 1 FROM caps WHERE subject=\? AND cap=\? AND revoked_at IS NULL/.test(SRC), '٦) can() بيقرا الجدول الحالي كل مرة (القاعدة ١)');

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail === 0 ? 0 : 1);
