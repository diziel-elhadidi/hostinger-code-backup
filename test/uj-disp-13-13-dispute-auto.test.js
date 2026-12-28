'use strict';
// ============================================================================
// test/uj-disp-13-13-dispute-auto.test.js — UJ-DISP-13-13 «الإجراء الأوتوماتيكي لكل نوع نزاع»
//
// اللي كان: إجراء مكتوب لكل نوع في disputeguide.js (خطوات مرتّبة · مين يعملها · الدليل · التصعيد)،
// لكن **بيتفتح بضغطة** — الحادث كان بيتسجل ومفيش إجراء بيبدأ، فالحادث بيفضل بلا إجراء لحد ما حد يفتكر.
// اللي بقى (٢٨ ديسمبر ٢٠٢٦): أي حادث جديد بيفتح إجراء نوعه أوتوماتيك، بخطواته وأول ٣٠ دقيقة،
// وبيسجّل «مين بدأه = النظام» في التدقيق، والإقفال مستحيل وأول ٣٠ دقيقة لسه مفتوحة.
//
//   node test/uj-disp-13-13-dispute-auto.test.js
// ============================================================================
const H = require('./_evharness').boot('disp1313');
const D = H.D;
const DG = require('../disputeguide');
const META = require('../meta');

const iso = () => new Date().toISOString().slice(0, 10);
const types = (() => { try { return (D.getSettings().lists || {}).incident_types || META.DEFAULT_LISTS.incident_types; } catch (e) { return META.DEFAULT_LISTS.incident_types; } })();

(async () => {
  H.ins('parties', { code: 'CL-D1', name: 'شركة العميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000801', client_class: 'شركة' });
  const ops1 = H.user('ops-d1', 'operations');
  const OPS = { id: ops1, username: 'ops-d1', name: 'مسؤول تشغيل', role: 'operations' };

  // ---------- الكتالوج: كل نوع في الإعدادات ليه إجراء ----------
  const cat = DG.catalog();
  H.ok('13-13) كل نوع نزاع في الإعدادات ليه إجراء مكتوب (' + types.length + ' نوع)', cat.length === types.length && cat.every((x) => x.steps >= 3), JSON.stringify(cat.map((x) => x.type + '=' + x.steps)));

  // ---------- الأوتوماتيك: حادث جديد ⇒ إجراء بادئ لوحده ----------
  const inc = D.insert('incidents', { date: iso(), type: 'حادث مروري', severity: 'جسيم', status: 'مفتوح', title: 'حادث على طريق أسيوط', details: 'تصادم بسيط' }, 'admin');
  const run = D.db.prepare('SELECT * FROM dispute_runs WHERE incident=?').get(inc) || null;
  H.ok('13-13) الحادث الجديد فتح إجراء أوتوماتيك من غير أي ضغطة', !!run, inc);
  H.ok('13-13) الإجراء متسجل باسم «النظام» (مش مستني حد)', !!run && String(run.started_by || '') === 'النظام', run && run.started_by);
  H.ok('13-13) الإجراء مربوط بنوع الحادث الصح', !!run && String(run.playbook || '') === DG.canonical('حادث مروري'), run && run.playbook);
  H.ok('13-13) البدء مسجّل في التدقيق', !!D.db.prepare("SELECT 1 FROM audit WHERE action='dispute_guide_start' AND code=?").get(inc), 'no audit');

  // ---------- الخطوات: مرتّبة · أول ٣٠ دقيقة · تصعيد ----------
  const st = DG.state(inc);
  H.ok('13-13) الإجراء فيه خطوات مرقّمة بالترتيب', !!st && Array.isArray(st.steps) && st.steps.length >= 3 && st.steps[0].n === 1 && st.steps[1].n === 2, st && st.steps.length);
  H.ok('13-13) فيه خطوات «أول ٣٠ دقيقة»', !!st && st.progress.first30 >= 1, st && st.progress.first30);
  H.ok('13-13) كل خطوة لها مسؤول ودليل', !!st && st.steps.every((s) => !!s.who && !!s.ev), st && st.steps.slice(0, 2).map((s) => s.who + '/' + s.ev));
  H.ok('13-13) فيه نقطة تصعيد في الإجراء', !!st && st.steps.some((s) => !!s.esc), st && st.steps.filter((s) => s.esc).length);

  // ---------- التنفيذ: تعليم خطوة بيسجّل مين وامتى ----------
  const first = st.steps[0].k;
  DG.tick(inc, first, OPS, 'اتصلت بالطريق والدفاع المدني');
  const st2 = DG.state(inc);
  const doneStep = (st2.steps || []).find((s) => s.k === first) || {};
  H.ok('13-13) الخطوة اتعلّمت خلصت', doneStep.done === true, JSON.stringify(doneStep).slice(0, 160));
  H.ok('13-13) الخطوة مسجّلة باسم المنفّذ ووقته', String(doneStep.done_by || '') === 'مسؤول تشغيل' && !!doneStep.done_at, JSON.stringify({ by: doneStep.done_by, at: doneStep.done_at }));
  H.ok('13-13) تقدم الإجراء بيزيد', st2.progress.done > st.progress.done, st2.progress.done);

  // ---------- الإقفال: ممنوع وأول ٣٠ دقيقة لسه مفتوحة ----------
  let ce = null; try { DG.close(inc, OPS, 'خلص'); } catch (e) { ce = e; }
  H.ok('13-13) الإقفال مرفوض وأول ٣٠ دقيقة لسه مفتوحة', !!ce && /أول ٣٠ دقيقة/.test(ce.message), ce && ce.message);

  // ---------- نوع مش في الإجراءات ⇒ إجراء «أخرى» (مفيش نوع بلا إجراء) ----------
  const inc2 = D.insert('incidents', { date: iso(), type: 'نوع جديد مش متعرّف', severity: 'متوسط', status: 'مفتوح', title: 'حادث بنوع جديد' }, 'admin');
  const run2 = D.db.prepare('SELECT * FROM dispute_runs WHERE incident=?').get(inc2) || null;
  H.ok('13-13) نوع مش معروف ⇒ بياخد إجراء «أخرى» أوتوماتيك (مفيش حادث بلا إجراء)', !!run2 && !!run2.playbook, run2 && run2.playbook);

  // ---------- نفس الحادث مايفتحش إجراءين ----------
  const before = D.db.prepare('SELECT COUNT(*) c FROM dispute_runs WHERE incident=?').get(inc).c;
  try { DG.start(inc, OPS); } catch (e) {}
  const after = D.db.prepare('SELECT COUNT(*) c FROM dispute_runs WHERE incident=?').get(inc).c;
  H.ok('13-13) إجراء واحد لكل حادث (مفيش تكرار)', Number(before) === 1 && Number(after) === 1, before + ' → ' + after);

  process.exit(H.done('uj-disp-13-13-dispute-auto'));
})().catch((e) => { console.log('SETUP_FAIL ' + (e && e.stack || e)); process.exit(1); });
