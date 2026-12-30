'use strict';
// uj-inv-3.test.js — UJ-INV-3 «المستثمر المحتمل» (WP-28)
// سجل باسم وتواصل، مرحلة من قايمة، والانتقال مرحلة مرحلة؛ القفز أو الرجوع محتاج سبب مكتوب.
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
const I = require(path.join(ROOT, 'invprospects'));
const u = { username: 'mgr1', role: 'operations' };
const bad = (fn) => { try { fn(); return null; } catch (e) { return e; } };

ok(I.STAGES.length === 6 && I.STAGES[0] === 'تم التعريف', 'قايمة المراحل معرّفة', I.STAGES);
let noName = bad(() => I.create({ contact: 'x@y.com' }, u));
ok(noName && /اسم/.test(noName.message), 'من غير اسم مرفوض', noName && noName.message);
let noContact = bad(() => I.create({ name: 'صندوق أ' }, u));
ok(noContact && /تواصل/.test(noContact.message), 'من غير تواصل مرفوض', noContact && noContact.message);
let badStage = bad(() => I.create({ name: 'صندوق أ', contact: 'a@b.com', stage: 'مرحلة مخترعة' }, u));
ok(badStage && /مرحلة/.test(badStage.message), 'مرحلة غير معروفة مرفوضة', badStage && badStage.message);
const p1 = I.create({ name: 'صندوق أ', contact: 'a@b.com', source: 'معرض القاهرة' }, u);
ok(p1.ok && p1.code === 'INV-001' && p1.stage === 'تم التعريف', 'السجل بيتعمل بكود ومرحلة أولى', p1);
const p2 = I.create({ name: 'مستثمر فردي', contact: '01000000000' }, u);
ok(p2.code === 'INV-002', 'الكود بيتزود لوحده', p2.code);
ok(I.list().length === 2, 'القايمة فيها الاتنين', I.list().length);
const s1 = I.setStage('INV-001', { stage: 'اجتماع أول' }, u);
ok(s1.ok && s1.from === 'تم التعريف' && s1.stage === 'اجتماع أول', 'الانتقال للمرحلة اللي بعدها مسموح', s1);
let jump = bad(() => I.setStage('INV-001', { stage: 'اتفاق' }, u));
ok(jump && /سبب/.test(jump.message), 'القفز مراحل محتاج سبب مكتوب', jump && jump.message);
const jump2 = I.setStage('INV-001', { stage: 'اتفاق', reason: 'طلبوا التعجيل' }, u);
ok(jump2.ok && I.rowOf('INV-001').stage === 'اتفاق' && /طلبوا التعجيل/.test(I.rowOf('INV-001').notes), 'وبسبب مكتوب بيعدّي والسبب متسجل', I.rowOf('INV-001').notes);
const rej = I.setStage('INV-002', { stage: 'مرفوض' }, u);
ok(rej.ok && I.rowOf('INV-002').stage === 'مرفوض', 'الرفض مسموح من أي مرحلة', rej);
let same = I.setStage('INV-002', { stage: 'مرفوض' }, u);
ok(same.unchanged === true, 'نفس المرحلة = مفيش تغيير', same);
let missing = bad(() => I.setStage('INV-999', { stage: 'اتفاق' }, u));
ok(missing && missing.status === 404, 'سجل مش موجود = ٤٠٤', missing && missing.status);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
