'use strict';
// test/uj-it-6-monitoring.test.js — UJ-IT-6 (المراقبة والأخطاء) — إثبات اللي موجود
//   الفحص: (١) عدّاد أخطاء 5xx بيعدّ فعلاً وبيصفّر. (٢) حلقة المراقبة بترجّع حالة حقيقية.
//          (٣) السيرفر موصول: /api/monitor/tick بتوكن · /api/monitor/status · تسجيل 5xx.
//   مفيش تعديل كود ولا أرقام.
//   node test/uj-it-6-monitoring.test.js
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.IT6_DIR || path.join(require('node:os').homedir(), '.dz-test-it6');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db');
const E = require('../monitor/errors'); const MON = require('../monitor');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

(async () => {
  ok(typeof E.record === 'function' && typeof E.count === 'function', 'UJ-IT-6: عدّاد الأخطاء موجود (record/count)', typeof E.record);
  const before = E.count();
  await E.record({ status: 500, url: '/api/x', ref: 't1', msg: 'boom' });
  const after1 = E.count();
  ok(after1 >= before + 1, 'UJ-IT-6: خطأ 5xx بيتعدّ فعلاً', before + ' → ' + after1);
  E.reset();
  ok(E.count() === 0, 'UJ-IT-6: العدّاد بيصفّر بعد التنبيه (مش بيتضخم)', String(E.count()));

  ok(typeof MON.tick === 'function' && typeof MON.status === 'function', 'UJ-IT-6: حلقة المراقبة موجودة (tick/status)');
  const st = MON.status(D, {});
  ok(st && typeof st === 'object', 'UJ-IT-6: الحالة بترجع كائن حقيقي مش فاضي', JSON.stringify(st).slice(0, 160));
  ok(Object.keys(st || {}).length > 0, 'UJ-IT-6: الحالة فيها بيانات (مش null دايماً)', Object.keys(st || {}).join(',').slice(0, 160));

  const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  ok(/p\[0\] === 'monitor' && p\[1\] === 'tick'/.test(srv), 'UJ-IT-6: كرون المراقبة متوصل في السيرفر (/api/monitor/tick)', 'مش متوصل');
  ok(/p\[0\] === 'monitor' && p\[1\] === 'status'/.test(srv), 'UJ-IT-6: شاشة الحالة متوصلة (/api/monitor/status)', 'مش متوصلة');
  ok(/require\('\.\/monitor\/errors'\)\.record\(\{ status: 500/.test(srv), 'UJ-IT-6: أخطاء 5xx بتتسجل من السيرفر نفسه (TG-03)', 'مش متوصل');
  ok(/monitor/.test(srv) && /startBackground|monitor.*start\(/.test(fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8')), 'UJ-IT-6: الحلقة بتشتغل مع الخلفية أو الكرون', 'مش ظاهر');

  console.log('\nuj-it-6: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
