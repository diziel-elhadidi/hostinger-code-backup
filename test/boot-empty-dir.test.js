'use strict';
// test/boot-empty-dir.test.js — الإقلاع في مجلد فاضي: قاعدة جديدة، مجلد جديد، لازم يقوم.
//   2026-12-21 (أمر main): الكود كان بيفترض تخطيط الاستضافة في ٣ مواضع (schema:false · trucks.user_id · مسار بصمة الإقلاع)
//   وكلهم بيقعوا في أي بيئة تانية. الحارس: أي بيئة نضيفة لازم تقوم من الصفر.
//   node test/boot-empty-dir.test.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const ROOT = path.join(__dirname, '..');
// الشجرة دي بتعلن نفسها بيئة تيست محلية بالعلامة اللي الحارس بيقراها (مش stub للحارس)
try { if (!fs.existsSync(path.join(ROOT, '.dz-test-env'))) fs.writeFileSync(path.join(ROOT, '.dz-test-env'), 'local test checkout\n'); } catch (e) { }

// مجلد مؤقت بره /tmp (حارس /tmp بيرفض القواعد هناك) — وبيتحسب دريل بالعلامة زي ما الحارس بيشترط
const BASE = path.join(ROOT, '..', 'dz-tmp');
fs.mkdirSync(BASE, { recursive: true });
const DIR = fs.mkdtempSync(path.join(BASE, 'dz-test-boot-'));
fs.writeFileSync(path.join(DIR, '.drill'), '1');
const HOME_DIR = path.join(DIR, 'home'); fs.mkdirSync(HOME_DIR, { recursive: true });

const env = Object.assign({}, process.env, {
  NODE_ENV: 'test',
  DATA_DIR: DIR,
  HOME: HOME_DIR,
  TMPDIR: BASE,
  BOOTFP_STORE: path.join(HOME_DIR, '.dz-security', 'bootfp.json'),
  DZ_SRC_DB: '',
});
delete env.DZ_SRC_DB;

const run = spawnSync(process.execPath, ['-e', "require('./db'); console.log('BOOT_OK');"], { cwd: ROOT, env, encoding: 'utf8', timeout: 120000 });
const out = String(run.stdout || '') + String(run.stderr || '');
ok(run.status === 0, 'العملية خرجت بصفر في مجلد فاضي', (run.stderr || '').split('\n').slice(0, 3).join(' | '));
ok(/BOOT_OK/.test(out), 'الكود وصل لآخر الإقلاع', out.split('\n').filter(Boolean).slice(-3).join(' | '));
ok(fs.existsSync(path.join(DIR, 'app.db')), 'قاعدة البيانات اتعملت في المجلد الجديد');
ok(!/ENOENT/.test(out), 'مفيش ENOENT في الإقلاع', (out.match(/ENOENT[^\n]*/) || [''])[0]);

// الإقلاع التاني على نفس المجلد لازم يعدي كمان (البصمة مش بتمنع)
const run2 = spawnSync(process.execPath, ['-e', "require('./db'); console.log('BOOT_OK2');"], { cwd: ROOT, env, encoding: 'utf8', timeout: 120000 });
ok(run2.status === 0 && /BOOT_OK2/.test(String(run2.stdout || '')), 'الإقلاع التاني على نفس القاعدة بيعدي', (String(run2.stderr || '')).split('\n')[0]);

fs.rmSync(DIR, { recursive: true, force: true });
console.log(fail ? `\nFAILED (${fail})` : '\nكل الاختبارات نجحت');
process.exit(fail ? 1 : 0);
