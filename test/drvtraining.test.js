'use strict';
// ============================================================================
// البند: «تدريب واختبار السواقين» (Driver training and testing)
//
// فحص الاسم قبل البناء: «تدريب» موجودة ككلمة في seo/cargo/disputeguide، و«تقييم السواق» موجود
// في ملف السائق (drivers.power / power_label) وفي rating.js — وكلها تقييم شغل، مش تدريب.
// مفيش محتوى تدريب ولا اختبار ولا نتيجة على ملف السواق.
//
// اللي بيثبته الاختبار:
//   ١) الوحدة لازم فيها سؤال واحد على الأقل، وكل سؤال له اختيارين وإجابة صح برقم صحيح.
//   ٢) الأسئلة اللي بتروح للسواق من غير الإجابة الصح.
//   ٣) التصحيح على السيرفر: النسبة والنجاح على نسبة الوحدة.
//   ٤) النتيجة بتتسجل على ملف السواق (training_state / training_score)، والسواق يشوف وحداته بس.
//   ٥) الوحدة المتوقفة مابتدخلش اختبار، والسواق مايعملش وحدة تدريب (الصلاحية).
//
//   node test/drvtraining.test.js
// ============================================================================
const H = require('./_stubdb');
const env = H.install();
const D = env.D;
const { ok, done } = H.runner();

D.db.exec('CREATE TABLE drivers (code TEXT PRIMARY KEY, name TEXT, user_id INTEGER)');
D.db.prepare('INSERT INTO drivers(code,name,user_id) VALUES(?,?,?)').run('DR-1', 'محمد السواق', 7001);
D.db.prepare('INSERT INTO drivers(code,name,user_id) VALUES(?,?,?)').run('DR-2', 'سواق تاني', 7002);

const TR = require('../drvtraining');
const OPS = { username: 'ops1', role: 'operations' };
const DRIVER = { id: 7001, username: 'drv1', role: 'driver' };

// ---------- ١: إنشاء وحدة ----------
let noQ = null;
try { TR.createModule({ title: 'أمان الطريق' }, OPS); } catch (e) { noQ = e; }
ok(!!noQ && noQ.status === 400, 'وحدة من غير أسئلة بتترفض', noQ && noQ.message);
let badAns = null;
try { TR.createModule({ title: 'أمان', questions: [{ q: 'س؟', options: ['أ', 'ب'], answer: 5 }] }, OPS); } catch (e) { badAns = e; }
ok(!!badAns && badAns.status === 400, 'إجابة صح برقم غلط بترفض', badAns && badAns.message);
let wrongRole = null;
try { TR.createModule({ title: 'أمان', questions: [{ q: 'س؟', options: ['أ', 'ب'], answer: 0 }] }, DRIVER); } catch (e) { wrongRole = e; }
ok(!!wrongRole && wrongRole.status === 403, 'السواق مايعملش وحدة تدريب (403)', wrongRole && wrongRole.message);
const mod = TR.createModule({
  title: 'أمان الطريق', title_en: 'Road safety',
  questions: [
    { q: 'إيه أول حاجة تعملها قبل التحرك؟', q_en: 'First thing before moving?', options: ['فحص الفرامل', 'تشغيل الراديو'], answer: 0 },
    { q: 'أقصى زيادة مسموحة فوق الحد؟', q_en: 'Max overload?', options: ['٥٪', '٣٠٪'], answer: 1 },
    { q: 'لازم تربط الحمولة؟', q_en: 'Secure the load?', options: ['أيوه', 'لأ'], answer: 0 },
  ], pass_score: 70,
}, OPS);
ok(/^TM-\d{4}$/.test(mod.code) && Number(mod.active) === 1, 'الوحدة اتفتحت (TM-####) وفعّالة', [mod.code, mod.active]);
ok(JSON.parse(mod.questions).length === 3, 'الأسئلة اتخزنت', mod.questions && mod.questions.length);

// ---------- ٢: الأسئلة للسواق من غير الإجابة ----------
const pub = TR.publicQuestions(JSON.parse(mod.questions));
ok(pub.length === 3 && pub.every((q) => !('answer' in q)), 'الأسئلة اللي بتروح للسواق من غير الإجابة الصح', pub[0]);
ok(pub[0].options.length === 2 && pub[0].q_en, 'الاختيارات والإنجليزي موجودين', pub[0]);

// ---------- ٣: التصحيح ----------
const g = TR.grade(JSON.parse(mod.questions), [0, 0, 0], 70);
ok(g.score === 67 && g.passed === false && g.wrong.join(',') === '2', '٢ صح من ٣ = ٦٧٪ ورسوب على ٧٠٪', g);
const g2 = TR.grade(JSON.parse(mod.questions), [0, 1, 0], 70);
ok(g2.score === 100 && g2.passed === true && g2.wrong.length === 0, '٣ صح = ١٠٠٪ ونجاح', g2);

// ---------- ٤: المحاولة والنتيجة على ملف السواق ----------
const a1 = TR.attempt(mod.code, { answers: [0, 0, 0] }, DRIVER);
ok(a1.score === 67 && a1.passed === false, 'محاولة راسبة اتسجلت بنتيجتها', [a1.score, a1.passed]);
ok(D.db.prepare("SELECT training_state FROM drivers WHERE code='DR-1'").get().training_state === 'قيد التدريب', 'حالة السواق على ملفه: قيد التدريب');
const a2 = TR.attempt(mod.code, { answers: [0, 1, 0] }, DRIVER);
ok(a2.passed === true && a2.state === 'مجتاز', 'بعد النجاح في كل الوحدات: مجتاز', [a2.passed, a2.state]);
const drvRow = D.db.prepare("SELECT training_state, training_score FROM drivers WHERE code='DR-1'").get();
ok(drvRow.training_state === 'مجتاز' && drvRow.training_score === 100, 'النتيجة مكتوبة على ملف السواق', drvRow);
ok(TR.attemptsOf('DR-1').length === 2, 'المحاولتين محفوظتين في السجل', TR.attemptsOf('DR-1').length);

// ---------- ٥: الصلاحيات والإيقاف ----------
let staffAttempt = null;
try { TR.attempt(mod.code, { answers: [0, 1, 0] }, OPS); } catch (e) { staffAttempt = e; }
ok(!!staffAttempt && staffAttempt.status === 403, 'حساب ستاف من غير سجل سواق مايقدّمش اختبار (403)', staffAttempt && staffAttempt.message);
const other = TR.summaryFor('DR-2');
ok(other.state === 'قيد التدريب' && other.modules.length === 1 && other.modules[0].passed === false, 'سواق تاني مايتأثرش بنتيجة غيره', other);
TR.deactivate(mod.code, { reason: 'نسخة قديمة' }, OPS);
let off = null;
try { TR.attempt(mod.code, { answers: [0, 1, 0] }, DRIVER); } catch (e) { off = e; }
ok(!!off && off.status === 400, 'الوحدة المتوقفة مابتدخلش اختبار', off && off.message);

// ---------- المسار: السواق يشوف وحداته بس ----------
const sent = [];
const ctx = (p, method, u, body) => ({ p, method, u, url: new URL('http://x/'), res: {}, readBody: async () => (body || {}), send: (res, code, b) => sent.push({ code, b }) });
(async () => {
  await TR.route(ctx(['training', 'me'], 'GET', DRIVER));
  ok(sent.length === 1 && Array.isArray(sent[0].b.modules), 'مسار «تدريبي» بيرجّع وحدات السواق', sent[0] && sent[0].b && sent[0].b.state);
  ok(sent[0].b.modules.every((m) => !('answer' in (m.questions[0] || {}))), 'المسار مايبعتش الإجابات الصح للسواق');
  let staffOnly = null;
  try { await TR.route(ctx(['training', 'driver', 'DR-1'], 'GET', DRIVER)); } catch (e) { staffOnly = e; }
  ok(!!staffOnly && staffOnly.status === 403, 'السواق مايفتحش ملف تدريب حد تاني', staffOnly && staffOnly.message);
  done('drvtraining');
})();
