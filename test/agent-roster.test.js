'use strict';
// ============================================================================
// test/agent-roster.test.js — روستر وكلاء الأقسام والخطوط (أمر محمد ٢١ ديسمبر 2026)
//
// اللي بيثبته الاختبار ده (كل بند من شروط محمد):
//   ١) كل وكيل جديد له سقف يومي وسقف شهري، والسقف بيتطبق فعلًا على التسجيل.
//   ٢) كل وكيل له مفتاح إيقاف، ومقفول افتراضيًا، والمفتاح بيوقفه فعلًا.
//   ٣) صلاحيات كل وكيل من نظام الصلاحيات الموجود (meta.entities read + دور meta.ROLES).
//   ٤) كل وكيل له راوت موجود فعلًا في الكود.
//   ٥) مفيش وكيل يوافق على شغله ولا يراجعه.
//   ٦) الفلوس: اقتراح مالي مايتعمدش من غير المالك.
//   ٧) الموظف مايتعمدش قبل مراجعة مسؤوله/تنفيذي بلوكه.
//
//   node test/agent-roster.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// مجلد بيانات مؤقت بنفس قاعدة test/_drill.js: اسم يبدأ dz-test- + ملف .drill.
// لو run-all حاطط DATA_DIR صالح (دريل) بنستخدمه زي ما هو.
if (!process.env.DATA_DIR) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-agentroster-'));
  fs.writeFileSync(path.join(d, '.drill'), '');
  process.env.DATA_DIR = d;
  process.on('exit', () => { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) { } });
}
process.env.DZ_TEST_PINNED_DATA_DIR = '1';

let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; console.log('ok   - ' + msg); } else { fail++; console.log('FAIL - ' + msg); } }
function throws(fn) { try { fn(); return false; } catch (e) { return e; } }

// المالك في الاختبار: بديل لـbackupx (قاعدة الاختبار ملهاش حسابات مالك)
const bxPath = require.resolve('../backupx');
require.cache[bxPath] = { id: bxPath, filename: bxPath, loaded: true, exports: { isOwner: (u) => !!u && String(u.username) === 'owner1', ownerNames: () => ['owner1'] }, children: [], paths: [] };

const M = require('../meta');
const OA = require('../opsagents');
const R = require('../ops/agent_roster');

const reg = R.registerAll();
const A = OA.AGENTS;

// ---------------------------------------------------------------- ١) العدد والبنية
const execs = Object.keys(A).filter((k) => A[k].kind === 'exec');
const mgrs = Object.keys(A).filter((k) => A[k].kind === 'manager');
const emps = Object.keys(A).filter((k) => A[k].kind === 'employee');
ok(execs.length === 5, '٥ تنفيذيين — واحد لكل بلوك (طلع ' + execs.length + ')');
ok(mgrs.length === 1 && mgrs[0] === 'mgr.ops', 'مسؤول واحد بس في بلوك التشغيل (طلع ' + mgrs.join(',') + ')');
ok(emps.length === R.DEPTS.length + R.LINES.length, 'وكيل لكل قسم (' + R.DEPTS.length + ') ولكل خط (' + R.LINES.length + ') = ' + emps.length);
// 2026-12-21: الحساب الـ٤٣ هو «موظف الذاكرة» (memory.keeper) — registerAll بيضيفه بعد الـ٦ مدققين
// (ops/agent_roster.js:629 و:773). مش حساب أدمن ومش زيادة غير متوقعة: دوره executive وكتبه على knowledge_entries بس.
ok(reg.created === 5 + 1 + R.DEPTS.length + R.LINES.length + 6 + 1, 'إجمالي المسجلين ' + reg.created);
ok(R.KEEPER && R.KEEPER.key === 'memory.keeper' && reg.agents.some((a) => a.key === 'memory.keeper'), 'موظف الذاكرة مسجل ضمن الوكلاء');
ok(R.LINES.length === 12, '١٢ خط عمل (طلع ' + R.LINES.length + ')');
ok(R.STOPPED.length > 0, 'فيه أقسام واقفة متسجلة: ' + R.STOPPED.length);

// ---------------------------------------------------------------- ١-ب) الستة مدققين
const auds = Object.keys(A).filter((k) => A[k].kind === 'auditor');
ok(auds.length === 6, '٦ مدققين — عام + واحد لكل بلوك (طلع ' + auds.length + ')');
ok(R.AUDITORS.length === 6 && auds.indexOf('audit.all') >= 0, 'المدقق العام مسجل: audit.all');
const audAll = A['audit.all'];
ok(audAll && Array.isArray(audAll.blocks) && audAll.blocks.length === 5, 'المدقق العام بيشوف البلاكات الخمسة');
const perBlock = auds.filter((k) => k !== 'audit.all');
let audScopeBad = [];
for (const k of perBlock) {
  const a = A[k];
  if (!Array.isArray(a.blocks) || a.blocks.length !== 1 || a.blocks[0] !== a.block) audScopeBad.push(k);
}
ok(audScopeBad.length === 0, 'كل مدقق بلوك نطاقه بلوكه بس' + (audScopeBad.length ? ' — ' + audScopeBad.join(',') : ''));
let audBad = [];
for (const k of auds) {
  const a = A[k];
  const c = OA.capsOf(k);
  if (a.money) audBad.push(k + ': بيصرف');
  if (a.needs_review) audBad.push(k + ': محتاج مراجعة من تنفيذي');
  if (a.reviewer) audBad.push(k + ': بيراجعه ' + a.reviewer);
  if (!(c.day === 10 && c.month === 100)) audBad.push(k + ': سقف ' + c.day + '/' + c.month);
}
ok(audBad.length === 0, 'المدققون: مفيش صرف، مفيش مراجعة من تنفيذي، سقف ١٠/١٠٠' + (audBad.length ? ' — ' + audBad.slice(0, 3).join(' | ') : ''));
ok(OA.isOn('audit.all') === false, 'المدقق مقفول افتراضيًا زي الباقي');
OA.setOn('audit.all', true, 'qa');
const audRun = OA.runAgent('audit.all');
OA.setOn('audit.all', false, 'qa');
ok(audRun && !audRun.off && audRun.made === 0, 'دورة المدقق قرأت ومالقتش حاجة تتكتب (made=0)');
ok(Array.isArray(audRun && audRun.findings), 'دورة المدقق رجّعت ملاحظات كقايمة — قراءة بس');

// ---------------------------------------------------------------- ٢) السقوف
let capBad = [];
for (const k of Object.keys(A)) {
  const c = OA.capsOf(k);
  if (!(c.day > 0) || !(c.month > 0)) capBad.push(k);
}
ok(capBad.length === 0, 'كل وكيل له سقف يومي وشهري' + (capBad.length ? ' — ناقص: ' + capBad.join(',') : ''));

// السقف بيتطبق فعلًا: نسقّف وكيل على ٢ في اليوم ونسجل ٣
const D = require('../db');
D.setSetting('agent_dev_code_cap_day', 2, 'qa');
let made = 0;
const dayTag = new Date().toISOString().slice(0, 10);
for (let i = 0; i < 3; i++) {
  made += OA.putSuggestion({ agent: 'dev.code', kind: 'defect_open', ref_entity: 'dev_defects', ref_code: 'X' + i,
    title: 'عطل تجربة ' + i, reason: 'اختبار السقف', payload: {}, dedupe: 'dev.code|cap|' + i + '|' + dayTag }) ? 1 : 0;
}
ok(made === 2, 'السقف اليومي وقف عند ٢ (اتسجل ' + made + ' من ٣)');
D.setSetting('agent_dev_code_cap_day', 20, 'qa');

// ---------------------------------------------------------------- ٣) مفتاح الإيقاف
ok(OA.isOn('dev.code') === false && OA.isOn('mgr.ops') === false, 'كل الوكلاء الجدد مقفولين افتراضيًا');
ok(OA.runAgent('dev.code').off === true, 'الوكيل المقفول مايشتغلش لما يتطلب');
OA.setOn('dev.code', true, 'qa');
const ran = OA.runAgent('dev.code');
ok(ran && typeof ran.scanned === 'number' && !ran.off, 'المفتاح شغّله فعلاً ورجع نتيجة حقيقية');
OA.setOn('dev.code', false, 'qa');
ok(OA.isOn('dev.code') === false, 'المفتاح وقّفه تاني');

// ---------------------------------------------------------------- ٤) الصلاحيات
let permBad = [];
for (const k of Object.keys(A)) {
  const a = A[k];
  if (!a.kind || a.kind === 'legacy') continue;
  const p = a.perms;
  if (!p || !M.ROLES[p.role] || !Array.isArray(p.entities) || !p.entities.length) { permBad.push(k + ': بلا صلاحية'); continue; }
  for (const e of p.entities) {
    if (!M.entities[e] || !M.entities[e].read.includes(p.role)) permBad.push(k + ': ' + e + ' مش مقروء لـ' + p.role);
  }
  const writes = Array.isArray(a.writes) ? a.writes : [];
  const keeperOk = a.kind === 'keeper' && writes.length === 1 && writes[0] === 'knowledge_entries';
  if (p.actions.join(',') !== 'read') permBad.push(k + ': الوكيل بياخد أكتر من قراءة');
  if (writes.length && !keeperOk) permBad.push(k + ': كتابة على ' + writes.join(','));
}
ok(permBad.length === 0, 'صلاحيات كل وكيل من meta.entities ودور موجود، وقراءة بس' + (permBad.length ? ' — ' + permBad.slice(0, 4).join(' | ') : ''));
ok(throws(() => R.permsOf({ key: 'x', role: 'sales', entities: ['ledger'] })) instanceof Error, 'دور ممنوع من الكيان = تسجيل مرفوض (مفيش صلاحية مخترعة)');

// ---------------------------------------------------------------- ٥) الراوت موجود
const codeFiles = fs.readdirSync(path.join(__dirname, '..')).filter((f) => f.endsWith('.js'));
const prefixes = new Set(Object.keys(M.entities));
for (const f of codeFiles) {
  let s = ''; try { s = fs.readFileSync(path.join(__dirname, '..', f), 'utf8'); } catch (e) { continue; }
  for (const m of s.matchAll(/p\[0\] *(?:===|!==) *['"]([a-zA-Z0-9_-]+)['"]/g)) prefixes.add(m[1]);
}
const routeBad = [];
for (const k of Object.keys(A)) {
  const a = A[k]; if (!a.kind || a.kind === 'legacy') continue;
  const r = String(a.route || '');
  const m = /^\/api\/([a-zA-Z0-9_-]+)/.exec(r);
  if (!m) { routeBad.push(k + ': بلا راوت'); continue; }
  if (!prefixes.has(m[1])) routeBad.push(k + ': ' + r + ' مش راوت موجود');
}
ok(routeBad.length === 0, 'كل وكيل له راوت موجود فعلًا في الكود' + (routeBad.length ? ' — ' + routeBad.slice(0, 4).join(' | ') : ''));

// ---------------------------------------------------------------- ٦) مفيش وكيل يوافق على شغله
const empSug = OA.putSuggestion({ agent: 'ops.dispatch', kind: 'dispatch', ref_entity: 'operations', ref_code: 'OP-1',
  title: 'نقلة بلا عربية', reason: 'اختبار', payload: {}, dedupe: 'ops.dispatch|test|OP-1|' + dayTag });
ok(empSug > 0, 'اقتراح الموظف اتسجل');
const selfReview = throws(() => OA.review(empSug, 'ops.dispatch', 'ok'));
ok(selfReview && selfReview.status === 403, 'الموظف مايراجعش شغله بنفسه (403)');
const wrongReview = throws(() => OA.review(empSug, 'exec.dev', 'ok'));
ok(wrongReview && wrongReview.status === 403, 'مراجع من بلوك تاني مرفوض (403)');
const notReviewed = throws(() => OA.decide(empSug, 'accept', { username: 'ops1', role: 'operations' }));
ok(notReviewed && notReviewed.status === 400, 'الموظف مايتعمدش قبل مراجعة مسؤوله (400)');
const rev = OA.review(empSug, 'mgr.ops', 'ok');
ok(rev.review_state === 'ok', 'مسؤول التشغيل راجعه (review_state=ok)');

// ---------------------------------------------------------------- ٧) الفلوس بتقف عند المالك
const moneySug = OA.putSuggestion({ agent: 'fin.collect', kind: 'custody_open', ref_entity: 'custody', ref_code: 'CU-1',
  title: 'عهدة مفتوحة', reason: 'اختبار', payload: { amount: 1000 }, dedupe: 'fin.collect|test|CU-1|' + dayTag });
const mrev = OA.review(moneySug, 'exec.fin', 'ok');
ok(mrev.review_state === 'ok' && mrev.escalated_to === 'owner', 'مراجعة التنفيذي بتصعّد الفلوس للمالك');
const notOwner = throws(() => OA.decide(moneySug, 'accept', { username: 'acc1', role: 'accountant' }));
ok(notOwner && notOwner.status === 403, 'غير المالك مايعتمدش اقتراح مالي (403)');
ok(/محمد|المالك/.test(String(notOwner && notOwner.message)), 'الرسالة بتقول الفلوس لمين: ' + String(notOwner && notOwner.message));
const ownerSug = OA.putSuggestion({ agent: 'fin.collect', kind: 'custody_open', ref_entity: 'custody', ref_code: 'CU-2',
  title: 'عهدة مفتوحة ٢', reason: 'اختبار', payload: { amount: 500 }, dedupe: 'fin.collect|test|CU-2|' + dayTag });
OA.review(ownerSug, 'exec.fin', 'ok');
const ownerOk = OA.decide(ownerSug, 'accept', { username: 'owner1', role: 'admin' });
ok(ownerOk.status === 'accepted', 'المالك اعتمده — الفلوس بتقف عنده بس');

// ---------------------------------------------------------------- ٨) دورة المراجعة نفسها
const fresh = OA.putSuggestion({ agent: 'ops.dispatch', kind: 'dispatch', ref_entity: 'operations', ref_code: 'OP-2',
  title: 'نقلة بلا عربية ٢', reason: 'اختبار الدورة', payload: {}, dedupe: 'ops.dispatch|test|OP-2|' + dayTag });
ok(fresh > 0, 'اقتراح جديد مستني مراجعة قبل الدورة');
const before = OA.listSuggestions('ops.dispatch', 'pending', 50).length;
OA.setOn('mgr.ops', true, 'qa');
const pass1 = OA.runAgent('mgr.ops');
ok(pass1 && pass1.scanned >= 1 && !pass1.off, 'دورة مسؤول التشغيل راجعت المرؤوسين (فحصت ' + (pass1 && pass1.scanned) + ')');
OA.setOn('mgr.ops', false, 'qa');
const reviewedRow = OA.listSuggestions('ops.dispatch', 'pending', 50).find((x) => x.ref_code === 'OP-2');
ok(reviewedRow && reviewedRow.review_state === 'ok', 'الاقتراح بقى مراجَع (review_state=ok) ولسه pending — مفيش تطبيق');
ok(OA.listSuggestions('ops.dispatch', 'pending', 50).length <= before, 'الدورة بتعلّم المراجعة ومابتطبّقش حاجة بنفسها');

// ---------------------------------------------------------------- ٨-ب) تنبيه الواقف (المدقق العام بس)
ok(A['audit.all'].wake === true, 'المدقق العام عنده قدرة تنبيه الوكيل الواقف');
ok(!perBlock.some((k) => A[k].wake), 'مدققين البلوك من غير قدرة التنبيه');
OA.setOn('ops.dispatch', true, 'qa');
const nd1 = R.nudgeCycle(A['audit.all']);
OA.setOn('ops.dispatch', false, 'qa');
ok(nd1 && Array.isArray(nd1.nudged) && nd1.nudged.indexOf('ops.dispatch') >= 0, 'الواقف المفعّل اتسجل تنبيه');
ok(Array.isArray(nd1.moved) && Array.isArray(nd1.escalated) && Array.isArray(nd1.circling), 'المتابعة والتصعيد والدايرة بيترجعوا كقوايم');
const nd2 = R.nudgeCycle(A['audit.all']);
ok(nd2.nudged.indexOf('ops.dispatch') < 0, 'التنبيه مايتكررش قبل نص ساعة');
OA.setOn('ops.dispatch', false, 'qa');
const nd3 = R.nudgeCycle(A['audit.all']);
ok(nd3.nudged.indexOf('ops.dispatch') < 0, 'الوكيل المقفول بمفتاح الإيقاف مش «واقف» — مفيش تنبيه');

// ---------------------------------------------------------------- ٩) موظف الذاكرة
const keep = Object.keys(A).filter((k) => A[k].kind === 'keeper');
ok(keep.length === 1 && keep[0] === 'memory.keeper', 'موظف الذاكرة مسجل: memory.keeper');
const kc = OA.capsOf('memory.keeper');
ok(kc.day === 5 && kc.month === 50, 'سقف موظف الذاكرة منخفض (٥/٥٠) — طلع ' + kc.day + '/' + kc.month);
ok(A['memory.keeper'].money === false && !A['memory.keeper'].reviewer, 'موظف الذاكرة مابيصرفش ومابيراجعوش تنفيذي');
ok(JSON.stringify(A['memory.keeper'].writes) === '["knowledge_entries"]', 'الكتابة على مخزن المعرفة بس');
const dec = R.record({ kind: 'decision', title: 'قرار تجربة', reason: 'سبب', owner: 'محمد', source: 'اختبار', scope: 'ops' });
ok(dec && dec.id > 0, 'قرار اتسجل بالمعرّف ' + (dec && dec.id));
const errRec = R.record({ kind: 'error', title: 'خطأ تجربة', fix: 'اتصلح بكذا', source: 'اختبار' });
ok(errRec && errRec.id > 0, 'خطأ اتسجل بسببه وحله');
ok(throws(() => R.record({ kind: 'decision', title: 'بلا مصدر' })) instanceof Error, 'قرار بلا مصدر مرفوض');
ok(throws(() => R.record({ kind: 'error', title: 'خطأ بلا حل', source: 'x' })) instanceof Error, 'خطأ بلا حل مرفوض');
ok(throws(() => R.record({ kind: 'x', title: 'نوع غلط', source: 'x' })) instanceof Error, 'نوع غير معروف مرفوض');
ok(R.recall('قرار تجربة').length >= 1, 'البحث في الذاكرة بيرجع القرار');
ok(R.briefFor('ops.dispatch').length >= 1, 'الوكيل بيسأل قبل ما يبدأ وبياخد بريف');

// ---------------------------------------------------------------- التقرير
console.log('\n— الحصيلة —');
console.log('وكلاء مسجلين: ' + reg.created + ' (تنفيذيين ' + execs.length + ' · مسؤول ' + mgrs.length + ' · أقسام ' + R.DEPTS.length + ' · خطوط ' + R.LINES.length + ')');
console.log('أقسام واقفة: ' + R.STOPPED.length);
console.log('\n' + pass + ' ok, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
