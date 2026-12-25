'use strict';
// uj-vr-10-sharp.test.js — UJ-VR-10 «سجل التحقق لكل حساب»
// سجل ملحق (append-only): مفيش تعديل ولا حذف، وأحدث حالة لكل نوع هي اللي بتتحسب، والتكرار بنفس المرجع مابيتسجلش تاني.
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
const V = require(path.join(ROOT, 'veriflog'));
const uid = 4242;

const e1 = V.log(uid, 'phone', 'verified', { by: 'ops1' });
ok(!!e1.id && e1.user_id === uid && e1.kind === 'phone' && e1.status === 'verified', 'التحقق من التليفون بيتسجل في السجل', e1);
let badKind = null;
try { V.log(uid, 'shoe', 'verified'); } catch (e) { badKind = e; }
ok(badKind && badKind.status === 400, 'نوع تحقق غير معروف مرفوض', badKind && badKind.message);
let badStatus = null;
try { V.log(uid, 'phone', 'maybe'); } catch (e) { badStatus = e; }
ok(badStatus && badStatus.status === 400, 'حالة تحقق غير معروفة مرفوضة', badStatus && badStatus.message);
let badUser = null;
try { V.log('x', 'phone', 'verified'); } catch (e) { badUser = e; }
ok(badUser && badUser.status === 400, 'رقم حساب غير صحيح مرفوض', badUser && badUser.message);

const dup = V.log(uid, 'email', 'verified', { ref: 'mail-1' });
const dup2 = V.log(uid, 'email', 'verified', { ref: 'mail-1' });
ok(dup2.skipped === true && dup2.id === dup.id, 'نفس المرجع مابيتسجلش مرتين (idempotent)', dup2);

const s1 = V.state(uid);
ok(s1.kinds.phone.status === 'verified', 'الحالة الموحّدة بتقول التليفون متحقق', s1.kinds.phone);
ok(s1.kinds.face.status === 'none', 'واللي مفيش عليه حدث حالته none مش verified', s1.kinds.face);
ok(V.events(uid).length === 2, 'السجل فيه حدثين بس (تليفون + إيميل)', V.events(uid).length);

V.log(uid, 'phone', 'revoked', { by: 'ops2', note: 'رقم اتغيّر' });
const s2 = V.state(uid);
ok(s2.kinds.phone.status === 'revoked', 'الحدث الأحدث بيقلب الحالة (revoked)', s2.kinds.phone);
ok(V.events(uid, 'phone').length === 2, 'والحدث القديم لسه في السجل — مفيش تعديل ولا حذف', V.events(uid, 'phone').length);
ok(V.events(uid, 'phone')[0].status === 'revoked', 'والأحدث بييجي الأول', V.events(uid, 'phone')[0].status);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
