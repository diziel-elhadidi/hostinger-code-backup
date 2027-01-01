'use strict';
// test/notify-silence.test.js — نمط فشل الإشعار (٢١ ديسمبر ٢٠٢٦): الإشعار اللي بيقع بيتسجل، مابيسكتش.
//   node test/notify-silence.test.js
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-notify-silence');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };
} catch (e) { }
try {
  const pp = require.resolve('../procsafe');
  require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } };
} catch (e) { }

const D = require('../db');
const NF = require('../notifyfail');
const NT = require('../notify');

// ١) الجدول بيتعمل لوحده
NF.ensure();
const t = D.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='notify_failures'").get();
ok(t && t.name === 'notify_failures', 'جدول فشل الإشعارات موجود');

// ٢) record بيكتب السبب والمرجع
NF.record({ module: 'test', ref: 'tag-x', recipients: 3 }, new Error('قناة مقفولة'));
let rows = NF.list({ limit: 5 });
ok(rows.length === 1, 'سطر فشل واحد اتسجل', JSON.stringify(rows));
ok(/قناة مقفولة/.test(String(rows[0].error)), 'السبب مكتوب في السطر');
ok(rows[0].ref === 'tag-x' && Number(rows[0].recipients) === 3, 'المرجع وعدد المستلمين متسجلين', JSON.stringify(rows[0]));

// ٣) safe بيسجل الفشل بدل ما يبلعه
const r = NT.safe(() => { throw new Error('فشل متعمد'); }, { module: 'test.safe', ref: 'tag-safe' });
ok(r === 0, 'safe بيرجّع صفر زي ما كان (العقد القديم)');
rows = NF.list({ limit: 5 });
ok(rows.some((x) => x.ref === 'tag-safe' && /فشل متعمد/.test(String(x.error))), 'safe سجّل سبب الفشل في notify_failures', JSON.stringify(rows.map((x) => x.ref)));

// ٤) notify نفسه لما يقع بيسجل بالـtag ويرمي
D.db.exec('DROP TABLE notifications');
let threw = null;
try { NT.notify([1], { title: 'ت', body: 'ب', tag: 'tag-raw' }); } catch (e) { threw = e; }
ok(threw, 'notify بيرمي لما الإدراج يفشل (مش بيسكت)');
rows = NF.list({ limit: 10 });
ok(rows.some((x) => x.ref === 'tag-raw'), 'notify سجّل الفشل بالـtag', JSON.stringify(rows.map((x) => x.ref)));

// ٥) العدد من وقت معيّن
ok(NF.countSince('2000-01-01T00:00:00.000Z') >= 3, 'countSince بيعد الأسطر', String(NF.countSince('2000-01-01T00:00:00.000Z')));

console.log(fail ? `\nFAILED (${fail})` : '\nكل الاختبارات نجحت');
process.exit(fail ? 1 : 0);
