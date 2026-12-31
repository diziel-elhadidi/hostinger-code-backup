'use strict';
// test/boot-cols-222136154.test.cjs — قرار محمد 222136154
// بيثبت حاجتين على قاعدة ناقصة (زي برود بالظبط):
//  ١) أعمدة الإقلاع في db.js بتتضاف لوحدها قبل أي استخدام.
//  ٢) createFromSignup بينجح بعد الإضافة (كان بيفشل بـ no such column: national_id).
const path = require('node:path'); const fs = require('node:fs'); const os = require('node:os');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-bootcols-'));
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

// ١) قاعدة من schema.sql (بدون الأعمدة) — قبل أي إقلاع
const { DatabaseSync } = require('node:sqlite');
const raw = new DatabaseSync(path.join(DIR, 'app.db'));
raw.exec(fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8'));
for (const [t, c] of [['agents', 'national_id'], ['task', 'agreed']]) {
  if (raw.prepare('PRAGMA table_info("' + t + '")').all().some((r) => r.name === c)) raw.exec('ALTER TABLE "' + t + '" DROP COLUMN "' + c + '"');
}
const pre = (t) => raw.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name);
const preAgents = pre('agents'), preTask = pre('task');
try { raw.prepare("INSERT INTO task(code,title,status) VALUES(?,?,?)").run('BOOTCOLS-T1','بند تعبئة الاختبار','مفتوح'); } catch (e) { console.log('تنبيه: صف task قبل الإقلاع فشل — ' + e.message); }
raw.close();

// ٢) الإقلاع
const D = require('../db'); const AG = require('../agent');
const cols = (t) => D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name);
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

ok(preAgents.indexOf('national_id') < 0, 'قبل الإقلاع: agents.national_id ناقص (زي برود)', preAgents.join(','));
ok(preTask.indexOf('agreed') < 0, 'قبل الإقلاع: task.agreed ناقص (زي برود)');
ok(cols('agents').indexOf('national_id') >= 0, 'بعد الإقلاع: agents.national_id اتضاف لوحده');
ok(cols('task').indexOf('agreed') >= 0, 'بعد الإقلاع: task.agreed اتضاف لوحده');

// ٢ب) task.agreed بيتعبّى من title، وباقي الأعمدة بتفضل NULL (صفر تعبئة)
const trow = D.db.prepare("SELECT title, agreed FROM task WHERE code='BOOTCOLS-T1'").get();
ok(!!trow && trow.agreed === trow.title, 'task.agreed اتعبّى من title', trow ? String(trow.agreed) : 'لا صف');
try {
  D.db.prepare("INSERT INTO agents(code,name,status) VALUES(?,?,?)").run('BOOTCOLS-A1', 'وكيل من غير رقم قومي', 'نشط');
  const arow = D.db.prepare("SELECT national_id FROM agents WHERE code='BOOTCOLS-A1'").get();
  ok(!!arow && arow.national_id === null, 'agents.national_id nullable — صفر تعبئة', arow ? String(arow.national_id) : 'لا صف');
} catch (e) { ok(false, 'agents.national_id nullable — صفر تعبئة', e.message); }

// ٣) createFromSignup بعد الإضافة
D.db.prepare("INSERT INTO users(username,role,name,active) VALUES(?,?,?,1)").run("bootcols_u1","sales","مستخدم تيست");
const u = D.db.prepare('SELECT * FROM users WHERE username=?').get('bootcols_u1');
let code = null, err = null;
try {
  code = AG.createFromSignup({ name: 'وكيل أعمدة الإقلاع', phone: '01000000000', address: 'القاهرة', contact: '', note: '' }, u,
    { national_id: '29001011234567' }, { username: 'admin' }, (m) => { const e = new Error(m); e.status = 400; throw e; });
} catch (e) { err = e.message; }
ok(!err && !!code, 'createFromSignup نجح بعد إضافة العمود', err || '');
if (code) {
  const row = D.db.prepare('SELECT national_id FROM agents WHERE code=?').get(code);
  ok(!!row, 'صف الوكيل اتكتب');
  ok(row && String(row.national_id || '').length > 0, 'national_id اتخزن فعليًا في الصف', row ? String(row.national_id) : 'لا صف');
}
console.log('\n== ' + pass + ' ناجح / ' + fail + ' فاشل ==');
process.exit(fail ? 1 : 0);
