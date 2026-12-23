'use strict';
// ============================================================================
// test/uj-aiclose-close.test.js — UJ-BG-01: الإغلاق اليومي للمقر (aiclose)
//   الموديول كان ميت بالكامل: صفر ذكر في server.js، والراوتس اللي في تعليقه مش موجودة،
//   وأول ما يتوصّل كان هيبعت إيميل للمالك ويقفل مهام لوحده كل يوم.
//   القرار: التقرير بيتولّد ومابيتبعش · الإقفال التلقائي مطفي افتراضيًا (بزرار).
//   node test/uj-aiclose-close.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-aiclose-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

// ---- بريد مزيّف: بيعدّ الإرسال. ده اللي بيثبت «مفيش إرسال آلي» ----
let MAILS = 0, LAST_TO = null;
const mailPath = require.resolve(path.join(ROOT, 'mail'));
require.cache[mailPath] = { id: mailPath, filename: mailPath, loaded: true, exports: { config: () => ({ host: 'h', port: 465, user: 'u', pass: 'p' }), send: async (msgs) => { MAILS++; LAST_TO = msgs && msgs[0] && msgs[0].to; return { sent: 1 }; } } };

const D = require(path.join(ROOT, 'db'));
// إشعار مزيّف: بنعدّ الإشعارات والمستلمين — الإقفال من غير إشعار كان بيقفل مهمة صاحبها مايعرفش
let NOTIFS = 0; const NOTIF_TO = [];
const ntPath = require.resolve(path.join(ROOT, 'notify'));
require.cache[ntPath] = { id: ntPath, filename: ntPath, loaded: true, exports: { notify: (ids, n) => { NOTIFS++; (ids || []).forEach((i) => NOTIF_TO.push(i)); return (ids || []).length; }, safe: (fn) => { try { return fn(); } catch (e) { return null; } }, staff: () => [], staffExact: () => [] } };
let AC = null;
try { AC = require(path.join(ROOT, 'aiclose')); } catch (e) { console.log('✗ تحميل aiclose فشل: ' + e.message); process.exit(1); }

(async () => {
const now = new Date().toISOString();
D.db.prepare("INSERT INTO users(username,name,role,active) VALUES('ops1','مشرف العمليات','operations',1)").run();
const insTask = (code, status, extra) => D.db.prepare('INSERT INTO tasks(code,title,status,dept,due,pct,proof_at,created_at,assignee) VALUES(?,?,?,?,?,?,?,?,?)')
  .run(code, 'مهمة ' + code, status, (extra && extra.dept) || 'العمليات', (extra && extra.due) || null, (extra && extra.pct) || 0, (extra && extra.proof) || null, (extra && extra.created_at) || now, (extra && extra.assignee) || 'ops1');
const st = (code) => (D.db.prepare('SELECT status, late_at FROM tasks WHERE code=?').get(code) || {});

let settings = {};   // إعدادات مزيّفة — نفس D.getSettings اللي aiclose بيقرا منه
D.getSettings = () => settings;
// حراسات: على الكود القديم الدوال دي مش موجودة أصلاً، فبنطلع ✗ واضحة مش انهيار
const RR = (typeof AC.readReport === 'function') ? AC.readReport : () => ({ today: '—', open_total: -1, total: -1, depts: [] });
const RT = (typeof AC.reportText === 'function') ? AC.reportText : () => '';
ok(typeof AC.readReport === 'function' && typeof AC.route === 'function', '٠) readReport و route موجودين (الموديول القديم ماكانش فيه لا قراءة منفصلة ولا راوت)');

// ١) القراءة مابتغيّرش حاجة
insTask('AC-1', 'جديدة', { proof: now, pct: 100 });   // مستوفية شرط الإقفال
insTask('AC-2', 'جديدة', { due: '2020-01-01' });      // متأخرة
insTask('AC-3', 'منفذ');
const r0 = RR();
ok(r0 && r0.open_total === 2 && r0.total === 3, '١) readReport بيقرا من غير أي تعديل', JSON.stringify({ open: r0.open_total, total: r0.total }));
ok(st('AC-1').status === 'جديدة' && !st('AC-2').late_at, '١) القراءة مالمستش المهام');
ok(RT(r0).includes('تقرير المقر اليومي'), '١) نص التقرير بيتولد');

// ٢) الجوب: بيولّد ومابيبعتش ومابيقفلش (افتراضي)
settings = {};
const run1 = await AC.dailyRun('timer', { dry: true });
ok(run1.dry === true && run1.sent === 0 && MAILS === 0, '٢) تشغيل الجوب مابيبعتش إيميل', JSON.stringify({ sent: run1.sent, mails: MAILS }));
ok(run1.tick === false, '٢) الإقفال التلقائي مطفي افتراضيًا (aihq_close_auto_tick=off)', String(run1.tick));
ok(st('AC-1').status === 'جديدة', '٢) مفيش مهمة اتقفلت من غير إنسان', st('AC-1').status);
ok(NOTIFS === 0, '٢) ومفيش إشعار إقفال اتبعت — مفيش إقفال أصلاً', String(NOTIFS));

// ٣) الإعداد on = يقفل، لكن لسه مابيبعتش
settings = { aihq_close_auto_tick: 'on' };
const run2 = await AC.dailyRun('timer', { dry: true });
ok(run2.tick === true && st('AC-1').status === 'مكتملة', '٣) لما الإعداد يبقى on الإقفال بيحصل — «مكتملة»', st('AC-1').status);   // «منفذ» مرادف قديم — db.js:717
ok(['جديدة','قيد التنفيذ','بانتظار الاعتماد','مكتملة','ملغاة'].includes(st('AC-1').status), '٣) الحالة من قايمة meta.js:49 الرسمية', st('AC-1').status);
ok(NOTIFS >= 1 && NOTIF_TO.length >= 1, '٣) صاحب المهمة وصله إشعار الإقفال', JSON.stringify({ notifs: NOTIFS, to: NOTIF_TO }));
ok(!!st('AC-2').late_at, '٣) المهمة المتأخرة اتوسمت');
ok(MAILS === 0, '٣) ولسه مفيش إيميل — التوليد مش إرسال', String(MAILS));

// ٤) الإرسال بزرار
const run3 = await AC.dailyRun('manual', { dry: false, tick: false });
ok(MAILS === 1 && run3.sent === 1 && LAST_TO === 'diziel.eg@gmail.com', '٤) الإرسال اليدوي بيبعت للمالك', JSON.stringify({ mails: MAILS, to: LAST_TO }));

// ٥) الراوتس
const call = async (role, method, pth) => {
  let out = null;
  const ctx = { req: {}, res: {}, url: new URL('http://x/api/aihq/close'), p: pth, method, u: { username: role + '1', role },
    send: (r, s, b) => { out = { status: s, body: b }; }, readBody: async () => ({}),
    forbid: (m) => { const e = new Error(m); e.status = 403; return e; }, nf: (m) => { const e = new Error(m); e.status = 404; return e; } };
  const served = typeof AC.route === 'function' ? await AC.route(ctx) : false;
  return { served, out };
};
const g = await call('ops_mgr', 'GET', ['aihq', 'close', 'report']);
ok(g.served === true && g.out.status === 200 && !!g.out.body.report && g.out.body.auto_tick === true, '٥) GET /api/aihq/close/report شغال');
let forbid = null; try { await call('driver', 'GET', ['aihq', 'close', 'report']); } catch (e) { forbid = e; }
ok(!!forbid && forbid.status === 403, '٥) السواق مابيشوفش تقرير المقر', forbid && forbid.message);
D.db.prepare("UPDATE tasks SET status='جديدة', done_at=NULL WHERE code='AC-1'").run();
const t = await call('admin', 'POST', ['aihq', 'close', 'tick']);
ok(t.served === true && t.out.status === 200 && st('AC-1').status === 'مكتملة', '٥) POST .../tick بيقفل بزرار الإدارة — «مكتملة»', st('AC-1').status);   // «منفذ» مرادف قديم — db.js:717
const other = await call('admin', 'GET', ['aihq', 'other']);
ok(other.served === false, '٥) مسار aihq تاني مابيتلمسش');

// ٦) التوصيل في السيرفر (كان صفر ذكر)
// ٧) إثبات إن التايمر بيبدأ فعلًا مع تحميل السيرفر — مش افتراض.
//    بنستبدل موديول aiclose في الكاش قبل تحميل server.js، فبنشوف هل startBackground
//    بينادي start() ولا لأ (server.js بيشغّل startBackground على مستوى الموديول، مش
//    جوه require.main، عشان Passenger/lsnode بيحمّلوا الملف من غير ما يشغّلوه كـmain).
{
  const acPath = require.resolve(path.join(ROOT, 'aiclose'));
  let STARTED = 0;
  const real = require.cache[acPath].exports;
  require.cache[acPath].exports = Object.assign({}, real, { start: () => { STARTED++; } });
  let bootErr = null;
  try { require(path.join(ROOT, 'server')); } catch (e) { bootErr = e; }
  ok(!bootErr, '٧) تحميل server.js نجح', bootErr && bootErr.message);
  ok(STARTED >= 1, '٧) startBackground نادى aiclose.start() وقت التحميل (الجوب مش افتراض)', 'calls=' + STARTED);
  require.cache[acPath].exports = real;
}

const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/require\('\.\/aiclose'\)\.start\(\)/.test(SRV), '٦) الجوب متوصّل في startBackground');
ok(/p\[0\] === 'aihq' && p\[1\] === 'close'/.test(SRV), '٦) الراوتس مركّبة في server.js');
const modSrc = fs.readFileSync(path.join(ROOT, 'aiclose.js'), 'utf8');
ok(/dry: true/.test(modSrc) && /autoTickOn\(\)/.test(modSrc), '٦) الجوب بيولّد بس، والإقفال التلقائي وراء إعداد');

try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
  process.exit(fail ? 1 : 0);
})();
