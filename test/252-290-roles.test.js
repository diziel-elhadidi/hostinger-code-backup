'use strict';
// ============================================================================
// الموجة الأولى من الأدوار المجدولة — ٢٥٢ · ٢٨٠ · ٢٨٤ · ٢٨٨ · ٢٩٠
//   node test/252-290-roles.test.js
// بيتأكد إن كل دور مسجّل بمعاده الصح، وبيطلّع ملخص حقيقي من قاعدة فاضية
// من غير ما يوقع، وإن المُوزّع بيشغّلهم ويسجلهم.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const ROOT = path.join(__dirname, '..');

const DIR = path.join(ROOT, '.testdata_roles');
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

let R, RR;
try { R = require('../ops/roster'); RR = require('../ops/roster_roles'); } catch (e) { console.log('✗ تحميل الأدوار فشل — ' + e.message); process.exit(1); }

(async () => {
  RR.registerAll(R);
  const by = (c) => R.ROLES.find((r) => r.code === c);

  // ---------- التسجيل والمعاد ----------
  const SPEC = [
    ['ops_watch', 'interval', 120, null, null],
    ['sales_assistant', 'daily', null, '09:30', null],
    ['accounts_report', 'weekly', null, '09:00', [0, 3]],
    ['data_quality', 'weekly', null, '10:00', null],
    ['executive', 'weekly', null, '08:00', null],
  ];
  for (const [code, cadence, interval, at, weekdays] of SPEC) {
    const r = by(code);
    ok(!!r, 'الدور مسجّل: ' + code);
    if (!r) continue;
    ok(r.cadence === cadence, code + ' — التكرار ' + cadence, r.cadence);
    if (at) ok(r.at_time === at, code + ' — المعاد ' + at, r.at_time);
    if (interval) ok(r.interval_min === interval, code + ' — كل ' + interval + ' دقيقة', String(r.interval_min));
    if (weekdays) ok(JSON.stringify(r.weekdays) === JSON.stringify(weekdays), code + ' — أيام الأسبوع', JSON.stringify(r.weekdays));
  }

  // ---------- كل دور بيطلّع ملخص حقيقي من قاعدة فاضية ----------
  const runOf = async (code) => { const r = by(code); try { return await r.run({}); } catch (e) { return { error: e.message }; } };
  const w = await runOf('ops_watch');
  ok(!w.error && /نقلة واقفة|حادثة|عرض|عجز/.test(w.summary || ''), '٢٨٤ مراقب التشغيل بيرجع ملخص تشغيل', w.error || w.summary);
  const s = await runOf('sales_assistant');
  ok(!s.error && /متابعة مستحقة|عميل محتمل/.test(s.summary || ''), '٢٨٨ مساعد المبيعات بيرجع متابعات النهاردة', s.error || s.summary);
  const a = await runOf('accounts_report');
  ok(!a.error && /عهدة مفتوحة|مستحق/.test(a.summary || ''), '٢٨٠ تقرير الحسابات بيرجع عهد ومستحقات', a.error || a.summary);
  const d = await runOf('data_quality');
  ok(!d.error && /نواقص بيانات|مكتملة/.test(d.summary || ''), '٢٩٠ جودة البيانات بيرجع نواقص', d.error || d.summary);
  const e = await runOf('executive');
  ok(!e.error && /أوامر الأسبوع/.test(e.summary || ''), '٢٥٢ المديرة التنفيذية بيرجع أوامر الأسبوع', e.error || e.summary);

  // ---------- الأحد والأربع ----------
  const ar = by('accounts_report');
  const t = new Date('2026-12-20T12:00:00');   // الأحد
  const slot = R.lastSlot(ar, t);
  ok(slot.getDay() === 0, 'تقرير الحسابات — أقرب معاد يوم الأحد', String(slot));
  const t2 = new Date('2026-12-16T12:00:00');  // الأربع
  ok(R.lastSlot(ar, t2).getDay() === 3, 'تقرير الحسابات — بيشتغل كمان الأربع', String(R.lastSlot(ar, t2)));
  const t3 = new Date('2026-12-14T12:00:00');  // الاتنين
  ok(R.lastSlot(ar, t3).getDay() === 0, 'تقرير الحسابات — الاتنين بيرجع لأقرب معاد فات (الأحد)', String(R.lastSlot(ar, t3)));

  // ---------- نبضة واحدة بتشغّل اللي مستحق وتسجله ----------
  const before = R.state().roles.length;
  ok(before >= 5, 'كل الأدوار ظاهرة في حالة المُوزّع', String(before));
  const ran = await R.tick('test');
  ok(ran.length >= 1, 'النبضة شغّلت الأدوار المستحقة', String(ran.length));
  const logged = R.runsOf('ops_watch').length;
  ok(logged >= 1, 'تشغيل مراقب التشغيل اتسجل في السجل', String(logged));
  const after = await R.tick('test');
  ok(after.length === 0, 'النبضة التانية فورًا مفيش حاجة مستحقة (مفيش تكرار)', String(after.length));

  // ---------- الواجهة والسيرفر ----------
  const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  ok(/roster_roles'\)\.registerAll\(_R\)/.test(SRV), 'السيرفر بيسجّل أدوار الموجة الأولى');
  const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  ok(APP.indexOf('rosterModal') > 0, 'شاشة الأدوار موجودة');

  fs.rmSync(DIR, { recursive: true, force: true });
  console.log(fails ? '\nFAILED 252-290 — ' + fails + '/' + checks : '\nOK 252-290 — ' + checks + '/' + checks + ' فحص: خمسة أدوار مسجّلين بمعادهم، بيطلّعوا ملخصات حقيقية، والمُوزّع بيشغّلهم مرة واحدة');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء غير متوقع — ' + e.stack); process.exit(1); });
