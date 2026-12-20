'use strict';
// test/disputeguide-13.test.cjs — UJ-DISP-13 «الاستجابة السريعة لكل نوع»
//   node test/disputeguide-13.test.cjs
// بيشتغل على قاعدة مؤقتة من الصفر. مفيش أي لمس لبرود ولا لملفات المشروع.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-disp13-' + process.pid);   // db.js بيرفض /tmp
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const G = require('../disputeguide');

// ---------- ١) الكتالوج ----------
const DEF = ['حادث', 'تلف بضاعة', 'تأخير', 'نزاع مالي', 'شكوى عميل', 'شكوى مورد', 'مخالفة / غرامة', 'تقييم سلبي', 'أخرى'];
for (const t of DEF) {
  const pb = G.playbookFor(t);
  ok(pb.key !== 'أخرى' || t === 'أخرى', 'نوع من الإعدادات ليه إجراء مخصوص: ' + t, 'رجع ' + pb.key);
  ok(pb.steps.length >= 5, 'إجراء ' + t + ' فيه ٥ خطوات على الأقل', String(pb.steps.length));
}

const NEW = ['غش في الوزن أو المستندات', 'حجز العربية (مرور أو جمارك)', 'وفاة', 'سرقة بضاعة', 'سرقة العربية أو وقود'];
for (const t of NEW) {
  const pb = G.playbookFor(t);
  ok(pb.key === t, 'النوع الجديد (من wp-10) ليه إجراء بنفس اسمه: ' + t, 'رجع ' + pb.key);
  ok(pb.steps.some((s) => s.ph === 0), 'إجراء ' + t + ' بيبدأ بخطوة في أول ٥ دقائق');
}

// ---------- ٢) غطاء أول ٣٠ دقيقة ----------
for (const k of Object.keys(G.PLAYBOOKS)) {
  const pb = G.playbookFor(k);
  const phs = new Set(pb.steps.map((s) => s.ph));
  ok(phs.has(0) && phs.has(1) && phs.has(2), 'إجراء ' + k + ' مغطي أول ٣٠ دقيقة (٣ مراحل)');
  const bad = pb.steps.filter((s) => !s.t || !s.who || !s.ev || !s.d);
  ok(bad.length === 0, 'كل خطوات ' + k + ' فيها اسم ومين بيعملها والدليل والتفصيل', bad.map((s) => s.k).join(','));
  const keys = pb.steps.map((s) => s.k);
  ok(new Set(keys).size === keys.length, 'مفاتيح خطوات ' + k + ' مفيش فيها تكرار');
}

// ---------- ٣) المطابقة والبدائل ----------
ok(G.canonical('حادث مروري') === 'حادث', 'alias: حادث مروري → حادث', G.canonical('حادث مروري'));
ok(G.canonical('عطل العربية') === 'عطل', 'alias: عطل العربية → عطل', G.canonical('عطل العربية'));
ok(G.canonical('سرقة') === 'سرقة بضاعة', 'alias: سرقة → سرقة بضاعة', G.canonical('سرقة'));
ok(G.canonical('حجز جمارك') === 'حجز العربية (مرور أو جمارك)', 'alias: حجز جمارك → حجز العربية', G.canonical('حجز جمارك'));
ok(G.canonical('حاجة غريبة خالص') === 'أخرى', 'نوع مجهول → الإجراء العام', G.canonical('حاجة غريبة خالص'));

// ---------- ٤) التشغيل على حادث حقيقي ----------
const inc = D.insert('incidents', { date: '2026-12-20', type: 'حادث', severity: 'جسيم', status: 'مفتوح', title: 'حادث تجريبي', details: 'تفاصيل' }, 'tester');
ok(!!inc && /^IC-/.test(inc), 'اتعمل حادث تجريبي', String(inc));

let st = G.state(inc);
ok(st.ok && st.steps.length >= 5, 'قراءة الإجراء على الحادث', JSON.stringify(st.progress || {}));
ok(st.run === null && st.progress.done === 0, 'قبل البدء: مفيش تشغيل ولا خطوة منفذة');

let threw = false; try { G.tick(inc, 'safe_place', { username: 't' }); } catch (e) { threw = /ابدأ/.test(e.message); }
ok(threw, 'مينفعش تعلم خطوة قبل بدء الإجراء');

st = G.start(inc, { username: 'ops1', name: 'مسؤول تشغيل' });
ok(st.started === true && st.run && st.run.status === 'جارية', 'بدء الإجراء بيسجل التشغيل');

st = G.start(inc, { username: 'ops1' });
ok(st.started === false, 'البدء التاني بيرجع «جاري بالفعل» مش صف مكرر');

st = G.tick(inc, 'safe_place', { username: 'ops1' }, 'المكان اتأمن');
ok(st.steps.find((s) => s.k === 'safe_place').done === true, 'تعليم خطوة كتمّت');
ok(st.steps.find((s) => s.k === 'safe_place').done_by === 'ops1', 'الخطوة مسجّلة باسم مين عملها');
ok(st.progress.first30_done === 1, 'عدّاد أول ٣٠ دقيقة اتزاد', String(st.progress.first30_done));

threw = false; try { G.tick(inc, 'no_such_step', { username: 'ops1' }); } catch (e) { threw = /غير معروفة/.test(e.message); }
ok(threw, 'خطوة مش موجودة في الإجراء بتترفض');

threw = false; try { G.close(inc, { username: 'ops1' }, 'خلاص'); } catch (e) { threw = /أول ٣٠ دقيقة/.test(e.message); }
ok(threw, 'الإقفال ممنوع وفيه خطوة من أول ٣٠ دقيقة مفتوحة');

const first = G.playbookFor('حادث').steps.filter((s) => s.ph === 0).map((s) => s.k);
for (const k of first) G.tick(inc, k, { username: 'ops1' });
st = G.close(inc, { username: 'ops1' }, 'اتقفل بعد التنفيذ');
ok(st.run.status === 'مقفولة' && st.run.closed_by === 'ops1', 'الإقفال بعد تنفيذ خطوات أول ٣٠ دقيقة');

// التراجع
const inc2 = D.insert('incidents', { date: '2026-12-20', type: 'سرقة بضاعة', severity: 'جسيم', status: 'مفتوح', title: 'سرقة تجريبية', details: 'تفاصيل' }, 'tester');
G.start(inc2, { username: 'ops2' });
G.tick(inc2, 'police', { username: 'ops2' });
let s2 = G.undo(inc2, 'police', { username: 'ops2' });
ok(s2.steps.find((s) => s.k === 'police').done === false, 'التراجع بيرجع الخطوة مفتوحة');

// ---------- ٥) اللوحة ----------
const b = G.board();
ok(b.open_incidents >= 2, 'اللوحة بتحسب الحوادث المفتوحة', String(b.open_incidents));
ok(b.running >= 1, 'اللوحة بتحسب الإجراءات الجارية', String(b.running));
ok(b.by_type.some((x) => x.type === 'سرقة بضاعة' && x.running === 1), 'اللوحة بتفصل بالنوع');
ok(b.playbooks.length >= DEF.length, 'اللوحة فيها كتالوج الأنواع', String(b.playbooks.length));

// ---------- ٦) المسارات ----------
const call = async (p, method, body, user) => {
  let out = null, code = 0;
  const send = (res, c, obj) => { code = c; out = obj; };
  const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
  const forbid = (m) => { const e = new Error(m); e.status = 403; throw e; };
  const readBody = async () => body || {};
  const handled = await G.route({ req: {}, res: {}, p, method, u: user, send, readBody, bad, forbid });
  return { handled, code, out };
};
(async () => {
  let r = await call(['disputes', 'guide'], 'GET', null, { username: 'a', role: 'operations' });
  ok(r.handled === true && r.code === 200 && r.out.ok, 'GET /api/disputes/guide بيرجع اللوحة');
  r = await call(['disputes', 'guide', inc2], 'GET', null, { username: 'a', role: 'operations' });
  ok(r.handled === true && r.out.steps.length > 0, 'GET /api/disputes/guide/:code بيرجع الخطوات');
  r = await call(['disputes', 'guide', inc2, 'step'], 'POST', { key: 'ops' }, { username: 'a', role: 'operations' });
  ok(r.out.steps.find((s) => s.k === 'ops').done === true, 'POST step بيعلم الخطوة');
  let forb = false; try { await call(['disputes', 'guide'], 'GET', null, { username: 'p', role: 'client' }); } catch (e) { forb = e.status === 403; }
  ok(forb, 'حساب طرف مش موظف بياخد 403');
  r = await call(['other', 'x'], 'GET', null, { username: 'a', role: 'operations' });
  ok(r.handled === false, 'مسار تاني مش بيتخطف');

  console.log('\n' + (fail ? 'FAILED' : 'ALL PASS') + ' — ' + pass + ' ok / ' + fail + ' failed');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
