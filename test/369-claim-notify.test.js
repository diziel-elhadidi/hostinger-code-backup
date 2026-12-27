'use strict';
// test/369-claim-notify.test.js — مهلة إخطار شركة التأمين: ٢٤ ساعة من تاريخ الحادث (بند ٣٦٩).
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const SRC = fs.readFileSync(path.join(__dirname, '..', 'claimfile.js'), 'utf8');
ok(/const HOURS_TO_NOTIFY = 24;/.test(SRC), 'المهلة ٢٤ ساعة معرّفة في الكود');
ok(/notifyBy: addHours\(i\.date, HOURS_TO_NOTIFY\)/.test(SRC), 'notifyBy محسوبة من تاريخ الحادث + المهلة');

const DIR = path.join(os.homedir(), '.dz-test-369');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };
} catch (e) {}
try {
  const pp = require.resolve('../procsafe');
  require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } };
} catch (e) {}

const CF = require('../claimfile');
ok(CF.HOURS_TO_NOTIFY === 24, 'الثابت المصدَّر = ٢٤', String(CF.HOURS_TO_NOTIFY));

// حساب notifyBy: ٢٤ ساعة بالظبط من الحادث
const inc = '2026-12-10T08:00:00.000Z';
const by = new Date(new Date(inc).getTime() + 24 * 3600 * 1000).toISOString();
const claim = { notifyBy: by, notifiedAt: null };

// قبل المهلة: مش متأخر
ok(CF.isLate(claim, '2026-12-10T20:00:00.000Z') === false, 'قبل ٢٤ ساعة → مش متأخر');
// عند المهلة بالظبط: لسه مش متأخر (الشرط > وليس >=)
ok(CF.isLate(claim, by) === false, 'عند لحظة المهلة بالظبط → لسه مش متأخر');
// بعد المهلة بدقيقة: متأخر
ok(CF.isLate(claim, '2026-12-11T08:01:00.000Z') === true, 'بعد ٢٤ ساعة → متأخر');
// إخطار جوه المهلة: مش متأخر
ok(CF.isLate({ notifyBy: by, notifiedAt: '2026-12-10T22:00:00.000Z' }, '2026-12-20T00:00:00.000Z') === false, 'إخطار جوه المهلة → مش متأخر حتى لو الوقت الحالي بعدها');
// إخطار بعد المهلة: متأخر
ok(CF.isLate({ notifyBy: by, notifiedAt: '2026-12-12T09:00:00.000Z' }, '2026-12-20T00:00:00.000Z') === true, 'إخطار بعد المهلة → متأخر');
// من غير notifyBy: مش متأخر (مفيش مطالبة مفتوحة)
ok(CF.isLate({}, '2026-12-20T00:00:00.000Z') === false, 'مفيش notifyBy → مفيش تأخير');

// مفتوح من الحادث: notifyBy = الحادث + ٢٤ ساعة (كود الحادث مطلوب — openFromIncident بياخد {code,date,policy} وdeps.seq)
const opened = CF.openFromIncident({ code: 'INC-T9', date: inc, policy: 'P-1', party: 'عميل', amount: 1000 }, { seq: 7 });
ok(opened && opened.ok === true, 'فتح مطالبة من حادث كامل', opened && opened.code);
const obj = opened && opened.claim;
const diff = obj && obj.notifyBy ? (new Date(obj.notifyBy).getTime() - new Date(inc).getTime()) / 3600000 : null;
ok(Math.round(diff) === 24, 'المطالبة المفتوحة: notifyBy = الحادث + ٢٤ ساعة', String(diff));
ok(obj && obj.number === 'CLM-20261210-0007', 'رقم المطالبة من التاريخ والتسلسل', obj && obj.number);
ok(CF.openFromIncident({ date: inc }).code === 'INCIDENT_MISSING', 'حادث من غير كود → INCIDENT_MISSING');
