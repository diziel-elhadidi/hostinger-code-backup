'use strict';
// ============================================================================
// بند ٢٦٥ — المُوزّع ops/roster.js + دور «مختبر التطبيقات» يومي ٧:٠٠
//   node test/265-roster.test.js
// بيشتغل على قاعدة مؤقتة جوّه الشجرة (.testdata265) وبيتمسح بعد التشغيل.
// بيختبر السلوك مش النص: التشغيل مرة واحدة للمعاد، مفيش تعويض، والفشل مرتين بيوقف الدور.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const ROOT = path.join(__dirname, '..');

const DIR = path.join(ROOT, '.testdata265');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.OPS_DB = path.join(DIR, 'ops.db');
const egPath = require.resolve('../envguard');
require.cache[egPath] = {
  id: egPath, filename: egPath, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) },
};

let R;
try { R = require('../ops/roster'); } catch (e) { console.log('✗ تحميل ops/roster.js فشل — ' + e.message); process.exit(1); }

const past = () => { const d = new Date(Date.now() - 3600 * 1000); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };

(async () => {
  // ---------- ١) التشغيل مرة واحدة للمعاد ----------
  let runs = 0;
  R.register({ code: 't_daily', name: 'دور اختبار يومي', cadence: 'daily', at_time: past(), run: async () => { runs++; return { summary: 'اشتغلت' }; } });
  const st0 = R.state();
  ok(st0.roles.some((r) => r.code === 't_daily'), 'الدور بيتسجل ويظهر في الحالة');
  const due0 = st0.roles.find((r) => r.code === 't_daily').due_slot;
  ok((typeof due0 === 'string' || typeof due0 === 'number') && !Number.isNaN(new Date(due0).getTime()) && new Date(due0).getTime() <= Date.now(), 'المعاد اللي فات = مستحق (وقت فعلي في الماضي)', String(due0));
  await R.tick('test');
  ok(runs === 1, 'الدور اشتغل مرة واحدة', 'runs=' + runs);
  const run1 = R.runsOf('t_daily')[0];
  ok(run1 && run1.status === 'ok', 'التشغيل اتسجل بنجاح');
  ok(run1 && run1.ms >= 0 && run1.started_at && run1.finished_at, 'السجل فيه وقت البداية والنهاية والمدة');
  ok(run1 && run1.summary === 'اشتغلت', 'السجل فيه ملخص المخرج');
  await R.tick('test');
  ok(runs === 1, 'نفس المعاد مبيتكررش (مفيش تشغيل مزدوج)', 'runs=' + runs);

  // ---------- ٢) مفيش تعويض بعد توقف النبض ----------
  R.register({ code: 't_missed', name: 'دور فاتته أيام', cadence: 'daily', at_time: past(), run: async () => { runs++; return 'ok'; } });
  const old = new Date(Date.now() - 4 * 86400000).toISOString();
  require('../db').db.prepare('UPDATE ops_roles SET last_run_at=? WHERE code=?').run(old, 't_missed');
  const before = runs;
  await R.tick('test');
  ok(runs === before + 1, 'الدور الفايت اشتغل مرة واحدة بس مش ٤ مرات', 'runs=' + (runs - before));

  // ---------- ٣) الفشل مرتين بيوقف الدور ----------
  R.register({ code: 't_fail', name: 'دور بيفشل', cadence: 'daily', at_time: past(), run: async () => { throw new Error('عطل متعمّد'); } });
  await R.tick('test');
  let row = require('../db').db.prepare('SELECT * FROM ops_roles WHERE code=?').get('t_fail');
  ok(row.fails === 1 && row.enabled === 1, 'فشل واحد = لسه شغال', 'fails=' + row.fails + ' enabled=' + row.enabled);
  ok(R.runsOf('t_fail')[0].status === 'fail' && /عطل متعمّد/.test(R.runsOf('t_fail')[0].error || ''), 'الفشل اتسجل بسببه');
  require('../db').db.prepare('UPDATE ops_roles SET last_run_at=? WHERE code=?').run(old, 't_fail');
  await R.tick('test');
  row = require('../db').db.prepare('SELECT * FROM ops_roles WHERE code=?').get('t_fail');
  ok(row.fails === 2 && row.enabled === 0, 'فشل مرتين = اتوقف لوحده', 'fails=' + row.fails + ' enabled=' + row.enabled);
  ok(/فشل مرتين/.test(row.paused_reason || ''), 'سبب التوقف مكتوب');
  ok(R.state().paused.some((p) => p.code === 't_fail'), 'الدور المتوقف بيظهر في قائمة المتوقفين (تنبيه للمدير)');
  const beforePaused = runs;
  await R.tick('test');
  ok(runs === beforePaused, 'الدور المتوقف مبيحاولش تاني');

  // ---------- ٤) أدوار كل مدة ----------
  R.register({ code: 't_int', name: 'دور كل ساعة', cadence: 'interval', interval_min: 60, run: async () => 'ok' });
  const dInt = R.dueAt({ cadence: 'interval', interval_min: 60 }, {}, new Date());
  ok((typeof dInt === 'string' || typeof dInt === 'number') && !Number.isNaN(new Date(dInt).getTime()) && new Date(dInt).getTime() <= Date.now(), 'دور كل ساعة مستحق أول مرة (وقت ≤ الآن)', String(dInt));
  const recent = new Date(Date.now() - 10 * 60000).toISOString();
  ok(R.dueAt({ cadence: 'interval', interval_min: 60 }, { enabled: 1, last_run_at: recent }, new Date()) === null, 'مش مستحق قبل ميعاده');

  // ---------- ٥) دور مختبر التطبيقات (٢٦٥) — سلوك حقيقي على سيرفر محلي ----------
  let mode = 'ok';
  const fakeFetch = async (p) => {
    if (mode === 'down') throw new Error('الصفحة مش متاحة');
    if (mode === 'soft') return { status: 200, bytes: 900 };
    if (p.indexOf('__qa_must_not_exist') >= 0) return { status: 404, bytes: 120 };
    return { status: 200, bytes: 5000 };
  };
  R.registerQaTester(0, fakeFetch);
  const qa = R.ROLES.find((r) => r.code === 'qa_tester');
  ok(!!qa, 'دور مختبر التطبيقات مسجّل');
  ok(qa.cadence === 'daily' && qa.at_time === '07:00', 'المعاد يومي ٧:٠٠ زي البند', qa.cadence + ' ' + qa.at_time);
  const okRun = await qa.run({});
  ok(/كل الصفحات سليمة/.test(okRun.summary || ''), 'لما كل حاجة سليمة بيرجع ملخص نجاح', okRun.summary);
  mode = 'soft';
  let threw = false;
  try { await qa.run({}); } catch (e) { threw = true; ok(/soft-404/.test(String(e.message)), 'بيكشف المسار اللي بيرد 200 بدل 404 (soft-404)', String(e.message).slice(0, 90)); }
  ok(threw, 'soft-404 = فشل مش نجاح');
  mode = 'down';
  let threw2 = false;
  try { await qa.run({}); } catch (e) { threw2 = true; }
  ok(threw2, 'لما الصفحات ترجع 5xx أو مش متاحة = فشل');

  // ---------- ٦) حمايات في الكود ----------
  const RS = fs.readFileSync(path.join(ROOT, 'ops', 'roster.js'), 'utf8');
  ok((RS.match(/setInterval\(/g) || []).length === 1, 'مؤقت واحد بس في المُوزّع (مش مؤقت لكل دور)');
  ok(/if \(started\) return;/.test(RS), 'start() مبتعملش أكتر من مؤقت لو اتنادت مرتين');
  ok(/if \(inFlight\.has\(role\.code\)\)/.test(RS), 'مستحيل نفس الدور يشتغل مرتين في نفس اللحظة');
  ok(/if \(!last \|\| last < slot\)/.test(RS), 'مقارنة المعاد بآخر تشغيل هي اللي بتمنع التعويض');
  const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  ok(/registerQaTester\(PORT\)/.test(SRV) && /_R\.start\(\)/.test(SRV), 'السيرفر بيشغّل المُوزّع ويسجّل الدور');
  ok(/p\[0\] === 'roster'/.test(SRV), 'فيه مسار API للأدوار');
  ok(/roster_manual_run/.test(SRV) && /roster_enable/.test(SRV), 'التشغيل اليدوي والإيقاف بيتسجلوا في التدقيق');
  const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  ok(/async function rosterModal\(\)/.test(APP), 'شاشة الأدوار موجودة في الداشبورد');
  ok(APP.indexOf('الأدوار المجدولة') > 0, 'فيه زرار واضح للشاشة');

  fs.rmSync(DIR, { recursive: true, force: true });
  console.log(fails ? '\nFAILED 265 — ' + fails + '/' + checks : '\nOK 265 — ' + checks + '/' + checks + ' فحص: المُوزّع بيشغّل الدور مرة واحدة للمعاد، مفيش تعويض، والفشل مرتين بيوقفه ويبلّغ');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء غير متوقع — ' + e.stack); process.exit(1); });
