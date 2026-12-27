'use strict';
// test/db-write-binding.test.js — طبقة الكتابة D.insert / D.update
// القياس: القيم اللي better-sqlite3 مش بيعرف يربطها (بولي true/false، وundefined في user) كانت بترمي
// «Provided value cannot be bound to SQLite parameter N» — وده كان بيوقف أي فيكستشر بيكتب من المسار الرسمي.
// الصح: الطبقة تحوّل البولي لـ0/1 والـundefined لـnull قبل الربط، والأرقام والنصوص تفضل زي ما هي.
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const DIR = path.join(os.tmpdir(), 'dz-bind-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };
const row = (code) => D.db.prepare('SELECT * FROM tasks WHERE code=?').get(code);
const tryIt = (fn) => { try { return { v: fn() }; } catch (e) { return { e: e }; } };

// ١) قيمة رقمية
const r1 = tryIt(() => D.insert('tasks', { title: 'رقم', priority: 1 }, 'probe'));
ok(!r1.e && !!r1.v, 'D.insert بقيمة رقمية (1) بيمشي', r1.e && r1.e.message);
// ٢) قيمة نصية '1.0'
const r2 = tryIt(() => D.insert('tasks', { title: 'نص', priority: '1.0' }, 'probe'));
ok(!r2.e && !!r2.v, "D.insert بقيمة نصية ('1.0') بيمشي", r2.e && r2.e.message);
// ٣) قيمة بوليانية true
const r3 = tryIt(() => D.insert('tasks', { title: 'بولي', priority: true }, 'probe'));
ok(!r3.e && !!r3.v, 'D.insert بقيمة بوليانية (true) بيمشي', r3.e && r3.e.message);
ok(!!r3.v && Number(row(r3.v).priority) === 1, 'البولي true اتخزن ١', r3.v && row(r3.v).priority);
// ٤) بوليانية false
const r4 = tryIt(() => D.insert('tasks', { title: 'بولي-فولس', priority: false }, 'probe'));
ok(!r4.e && !!r4.v && Number(row(r4.v).priority) === 0, 'البولي false اتخزن ٠', (r4.e && r4.e.message) || (r4.v && row(r4.v).priority));
// ٥) من غير user (undefined)
const r5 = tryIt(() => D.insert('tasks', { title: 'من غير مستخدم' }));
ok(!r5.e && !!r5.v, 'D.insert من غير user بيمشي', r5.e && r5.e.message);
ok(!!r5.v && row(r5.v).created_by === null, 'created_by من غير user = null', r5.v && row(r5.v).created_by);
// ٦) update بقيمة بوليانية
const code6 = r1.v || D.db.prepare('SELECT code FROM tasks LIMIT 1').get().code;
const r6 = tryIt(() => D.update('tasks', code6, { priority: true }, 'probe'));
ok(!r6.e, 'D.update بقيمة بوليانية بيمشي', r6.e && r6.e.message);
ok(Number(row(code6).priority) === 1, 'update خزّن البولي ١', row(code6).priority);
// ٧) update من غير user
const r7 = tryIt(() => D.update('tasks', code6, { title: 'بعد التعديل' }));
ok(!r7.e, 'D.update من غير user بيمشي', r7.e && r7.e.message);
ok(row(code6).updated_by === null, 'updated_by من غير user = null', row(code6).updated_by);
// ٨) undefined في حقل عادي
const r8 = tryIt(() => D.insert('tasks', { title: 'undefined', priority: undefined }, 'probe'));
ok(!r8.e && !!r8.v && row(r8.v).priority === null, 'حقل undefined بيتخزن null', (r8.e && r8.e.message) || (r8.v && row(r8.v).priority));

try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
