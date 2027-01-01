'use strict';
// ============================================================================
// tools/upgrade-test/run.js — اختبار ترقية السكيما (أمر-٢٧٣)
//   يبني قاعدة من schema.sql، يشيل عمود client_class (زي القواعد القديمة)،
//   يشغّل الترقية الحقيقية من db.js، ويتأكد إن الشكل النهائي مطابق للسكيما.
//   node tools/upgrade-test/run.js        ⇒ لازم يطبع ALL SAME: true
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..', '..');
// envguard بيقبل التشغيل على قاعدة دريل بس: اسم restore-drill-* + ملف .drill
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-upg-'));
fs.writeFileSync(path.join(dir, '.drill'), new Date().toISOString());
const dbFile = path.join(dir, 'app.db');

// ١) قاعدة قديمة: من السكيما، من غير العمود الجديد
const sql = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
const seed = new DatabaseSync(dbFile);
seed.exec(sql);
const before = seed.prepare('PRAGMA table_info(parties)').all().map((c) => c.name);
let dropped = false;
if (before.includes('client_class')) { try { seed.exec('ALTER TABLE parties DROP COLUMN client_class'); dropped = true; } catch (e) { /* SQLite قديم */ } }
seed.exec("INSERT INTO settings(k,v) VALUES('schema_ver','\"2026-12-20-roadexp\"') ON CONFLICT(k) DO UPDATE SET v=excluded.v");
seed.close();
console.log('قبل الترقية: client_class موجود؟', dropped ? false : before.includes('client_class'));

// ٢) الترقية الحقيقية — نفس مسار الإقلاع
const r = spawnSync(process.execPath, ['-e', "require('./db'); console.log('BOOTED')"], {
  cwd: ROOT, encoding: 'utf8', env: Object.assign({}, process.env, { DATA_DIR: dir })
});
const bootOk = (r.stdout || '').includes('BOOTED');
if (!bootOk) console.log('الإقلاع فشل:', (r.stderr || '').split('\n').slice(0, 3).join(' | '));

// ٣) الفحص
const after = new DatabaseSync(dbFile, { readOnly: true });
const cols = after.prepare('PRAGMA table_info(parties)').all().map((c) => c.name);
const ver = after.prepare("SELECT v FROM settings WHERE k='schema_ver'").get();
const flag = after.prepare("SELECT 1 x FROM settings WHERE k='client_class_done'").get();
const m = sql.match(/CREATE TABLE IF NOT EXISTS "?parties"? \(([\s\S]*?)\);/i);
const expected = (m ? m[1] : '').split('\n').map((l) => (l.trim().split(/\s+/)[0] || '').replace(/[",]/g, ''))
  .filter((x) => x && !/^(PRIMARY|UNIQUE|FOREIGN|CHECK|CONSTRAINT|\(|\))$/i.test(x));
const same = expected.every((c) => cols.includes(c)) && cols.every((c) => expected.includes(c) || c === 'client_class');

console.log('بعد الترقية: client_class موجود؟', cols.includes('client_class'));
console.log('schema_ver =', String(ver && ver.v).replace(/"/g, ''));
console.log('علم الترقية client_class_done =', !!flag);
console.log('عدد أعمدة parties: سكيما=' + expected.length + ' قاعدة=' + cols.length);
after.close();
fs.rmSync(dir, { recursive: true, force: true });

const okAll = bootOk && cols.includes('client_class') && String(ver && ver.v).replace(/"/g, '') === '2026-12-23-clientclass' && !!flag && same;
console.log('ALL SAME: ' + (okAll ? 'true' : 'false'));
process.exit(okAll ? 0 : 1);
