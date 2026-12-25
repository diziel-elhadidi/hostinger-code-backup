'use strict';
// DB-BOOT-COUNTERS (2026-12-25، أمر main): كل بوت كان بيطبع «db.js: trucks.trailer_plate — _added is not defined»
// بعد ما الـALTER بينجح — العدّاد _added معرّف في بلوك تاني، فالزيادة بترمي ReferenceError وتتاكل في catch.
// الفحص: قاعدة فيها trucks بلا trailer_plate ⇒ بوت جديد: مفيش الخطأ، العمود اترجع، والعدّاد طبع ١.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const DIR = require('./_drill').mk('dbboot-');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 400) : '')); } else { pass++; console.log('ok ' + l); } };
const dbFile = path.join(DIR, 'app.db');
let hadCol = true;
try { const d = new DatabaseSync(dbFile); hadCol = d.prepare('PRAGMA table_info("trucks")').all().map((c) => c.name).includes('trailer_plate'); d.close(); } catch (e) { console.log('setup: ' + e.message); }
ok(hadCol === false, 'DB-BOOT: الحالة اللي بتفجّر العيب موجودة — trucks بلا trailer_plate قبل الإقلاع');
const r = spawnSync(process.execPath, ['-e', 'require("./db")'], {
  cwd: ROOT, encoding: 'utf8', timeout: 180000,
  env: Object.assign({}, process.env, { DATA_DIR: DIR, NODE_ENV: 'test', DZ_SCHEMA_VERBOSE: '1' }),
});
const out = String(r.stdout || '') + String(r.stderr || '');
ok(r.status === 0, 'DB-BOOT: الإقلاع نجح', 'status=' + r.status + ' :: ' + out.slice(-300));
ok(!/is not defined/.test(out), 'DB-BOOT: مفيش «is not defined» في لوج الإقلاع', (out.match(/[^\n]*is not defined[^\n]*/g) || []).slice(0, 3));
ok(!/trucks\.trailer_plate — /.test(out), 'DB-BOOT: مسار trucks.trailer_plate مابقاش بيطبع خطأ', (out.match(/[^\n]*trailer_plate[^\n]*/g) || []).slice(0, 3));
ok(/أعمدة trucks\.trailer_plate المضافة = 1/.test(out), 'DB-BOOT: عدّاد العمود طلع ١ (الـALTER اشتغل واتعدّ)', (out.match(/[^\n]*trailer_plate[^\n]*/g) || []).slice(0, 3));
try { const d = new DatabaseSync(dbFile); const cols = d.prepare('PRAGMA table_info("trucks")').all().map((c) => c.name); d.close(); ok(cols.includes('trailer_plate'), 'DB-BOOT: trucks.trailer_plate رجعت بعد الإقلاع'); } catch (e) { ok(false, 'DB-BOOT: قراءة الأعمدة', e.message); }
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
console.log('\n' + (fail ? 'FAIL' : 'OK') + ' db-boot-counters — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
