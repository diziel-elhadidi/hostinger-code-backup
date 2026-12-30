'use strict';
// migrate-to-2026-12-23-clientclass.test.js — 2026-12-25 (أمر main)
//   الفراغ: الران بيفتح القاعدة كبذرة (DZ_SRC_DB) والتيستات بتعمل نسخها، فـ migrate()
//   مابيتشغّلش على ops-data/app.db نفسه — والإصدار فضل 2026-12-20-roadexp في نتيجة الران.
//   التيست ده بيحوّل قاعدة كاملة لإصدار قديم ويشغّل migrate() في عملية منفصلة (زي البوت)
//   ويتحقق: الإصدار بقى 2026-12-23-clientclass · الجداول رجعت · الداتا زي ما هي.
//   node test/migrate-to-2026-12-23-clientclass.test.js
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };
const OLD_VER = '2026-12-20-roadexp', NEW_VER = '2026-12-23-clientclass';
const DROP = ['idem_keys', 'share_links', 'money_events', 'plan_proofs', 'task_notes'];
const DIR = path.join(os.homedir(), 'dz-test-migrate-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, DRILL_ROOT: '/x', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', assertDrill: () => {} } }; } catch (e) {}
const D = require(path.join(ROOT, 'db'));
const dbFile = path.join(DIR, 'app.db');
const q = (sql) => D.db.prepare(sql).get();
const tables = () => new Set(D.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name));
const now = D.now();
D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('MIG-P1', 'طرف قبل الترقية', 'عميل', 'نشط', now);
D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('MIG-P2', 'طرف تاني', 'مورد', 'نشط', now);
D.db.prepare('INSERT INTO operations(code,offer,truck,status,c_rate,c_cur,qty_plan,created_at) VALUES(?,?,?,?,?,?,?,?)').run('MIG-OP1', 'MIG-OF1', 'MIG-TR1', 'جاري التنفيذ', 1000, 'جنيه', 10, now);
const before = { parties: q('SELECT COUNT(*) n FROM parties').n, ops: q('SELECT COUNT(*) n FROM operations').n };
ok(before.parties >= 2 && before.ops >= 1, '٠) داتا قبل الترقية متزرعة', JSON.stringify(before));
ok(String(q("SELECT v FROM settings WHERE k='schema_ver'").v).indexOf(NEW_VER) > -1, '٠ب) قاعدة جديدة بتتولد على ' + NEW_VER);
const t0 = tables();
const present = DROP.filter((t) => t0.has(t));
ok(present.length >= 3, '١) جداول الكود موجودة قبل المحاكاة', JSON.stringify(present));
for (const t of present) D.db.exec('DROP TABLE IF EXISTS "' + t + '"');
D.db.prepare("UPDATE settings SET v=? WHERE k='schema_ver'").run(JSON.stringify(OLD_VER));
const afterDrop = tables();
ok(present.every((t) => !afterDrop.has(t)), '٢) القاعدة بقت قديمة: الجداول اتشالت', JSON.stringify(present));
ok(String(q("SELECT v FROM settings WHERE k='schema_ver'").v).indexOf(OLD_VER) > -1, '٢ب) schema_ver بقى ' + OLD_VER);
const child = spawnSync(process.execPath, ['-e', 'require(process.argv[1])', path.join(ROOT, 'db.js')], { cwd: ROOT, env: Object.assign({}, process.env, { DATA_DIR: DIR, NODE_ENV: 'test' }), encoding: 'utf8', timeout: 120000 });
ok(child.status === 0, '٣) migrate() اشتغل في عملية منفصلة ورجّع 0', 'rc=' + child.status + ' · ' + String(child.stderr || '').slice(-300));
const v = new DatabaseSync(dbFile);
const vq = (sql) => v.prepare(sql).get();
const ver = vq("SELECT v FROM settings WHERE k='schema_ver'").v;
ok(String(ver).indexOf(NEW_VER) > -1, '٤) الإصدار بقى ' + NEW_VER, String(ver));
const tAfter = new Set(v.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name));
const missing = present.filter((t) => !tAfter.has(t));
ok(missing.length === 0, '٥) الجداول اللي اتشالت رجعت', 'ناقص: ' + JSON.stringify(missing));
ok(tAfter.size >= t0.size, '٥ب) عدد الجداول رجع للي كان أو أكتر', t0.size + ' → ' + tAfter.size);
const afterP = vq('SELECT COUNT(*) n FROM parties').n, afterO = vq('SELECT COUNT(*) n FROM operations').n;
ok(afterP === before.parties && afterO === before.ops, '٦) الداتا القديمة زي ما هي', JSON.stringify({ before, after: { parties: afterP, ops: afterO } }));
const p1 = vq("SELECT name FROM parties WHERE code='MIG-P1'");
ok(!!p1 && p1.name === 'طرف قبل الترقية', '٦ب) صف بعينه بنفس القيمة بعد الترقية', JSON.stringify(p1));
const cols = new Set(v.prepare('PRAGMA table_info(operations)').all().map((c) => c.name));
ok(['trip_scope', 'from_place_id', 'to_place_id'].every((c) => cols.has(c)), '٧) أعمدة الميجريت موجودة بعد الترقية', JSON.stringify([...cols].filter((c) => c === 'trip_scope' || c.endsWith('_place_id'))));
v.close();
ok(new RegExp("SCHEMA_VER = '" + NEW_VER + "'").test(fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8')), '٨) SCHEMA_VER في الكود = ' + NEW_VER);
console.log(fail ? ('FAIL ' + fail + ' من ' + (pass + fail)) : ('كله نجح (' + pass + ')'));
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
process.exit(fail ? 1 : 0);
