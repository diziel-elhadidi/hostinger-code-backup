'use strict';
// test/uj-money-04-dq-proof.test.js — 2026-12-22 · UJ-MONEY-04 (إثبات بدل regex)
//
// الدرس من الـdry-run على برود: ١٣٣ مشغّل · ٠ بالنص المزدوج — يعني البحث النصي في sqlite_master
// مش دليل. الإثبات الحقيقي: نفّذ تعبير VALUES من نص المشغّل نفسه وشوف SQLite هيقول إيه.
// ops/dq-delete-proof.js بيعمل كده — قراءة بس.
//
// بيفشل على الكود القديم (مفيش ops/dq-delete-proof.js) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

let P = null;
try { P = require(path.join(ROOT, 'ops', 'dq-delete-proof')); } catch (e) { P = null; }
ok(!!P && typeof P.proof === 'function', 'فيه ops/dq-delete-proof.js');
if (!P) { console.log('\nFAILED: مفيش dq-delete-proof.js'); process.exit(1); }

// ---- استخراج التعبير ----
ok(P.valuesTuple('CREATE TRIGGER x AFTER DELETE ON t BEGIN INSERT INTO a(b,c,d) VALUES ("t",1,"trigger"); END') === '("t",1,"trigger")', 'بيستخرج التعبير من نص المشغّل');
ok(P.valuesTuple("... VALUES ('t',(SELECT 1),'x') ...") === "('t',(SELECT 1),'x')", 'بيتعامل مع الأقواس المتداخلة');
ok(P.valuesTuple('CREATE TRIGGER y AFTER DELETE ON t BEGIN SELECT 1; END') === null, 'مفيش VALUES = null');

// ---- قاعدة فيها مكسور وسليم ----
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE audit_delete_shadow(id INTEGER PRIMARY KEY, tbl TEXT, rowid_ INTEGER, by_ TEXT)');
db.exec('CREATE TABLE truck_agent_links (id INTEGER PRIMARY KEY, a TEXT)');
db.exec('CREATE TABLE driver_links (id INTEGER PRIMARY KEY, a TEXT)');
// المكسور: نص بين تنصيص مزدوج (اسم عمود مش موجود)
db.exec('CREATE TRIGGER trg_del_truck_agent_links AFTER DELETE ON truck_agent_links BEGIN INSERT INTO audit_delete_shadow(tbl,rowid_,by_) VALUES ("truck_agent_links",1,"trigger"); END');
// السليم: نفس المعنى بتنصيص مفرد
db.exec("CREATE TRIGGER trg_del_driver_links AFTER DELETE ON driver_links BEGIN INSERT INTO audit_delete_shadow(tbl,rowid_,by_) VALUES ('driver_links',1,'trigger'); END");

const r = P.proof(db);
const bad = r.rows.find((x) => x.trigger === 'trg_del_truck_agent_links');
const good = r.rows.find((x) => x.trigger === 'trg_del_driver_links');
ok(!!bad && bad.ok === false && /no such column|no column/i.test(bad.why), 'المشغّل المكسور اتكشف بتشغيل التعبير', JSON.stringify(bad));
ok(!!good && good.ok === true, 'المشغّل السليم عدّى', JSON.stringify(good));
ok(r.failing.length === 1, 'واحد فاشل بس', String(r.failing.length));
ok(r.tables_without_trigger.indexOf('truck_owner_links') >= 0, 'الجداول اللي ملهاش مشغّل بتتقال');

// ---- CLI: قراءة بس وبيخرج بكود الفشل ----
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dqproof-'));
const dbPath = path.join(dir, 'app.db');
fs.copyFileSync('/dev/null', dbPath);   // ملف فاضي، هنعيد بناءه
const w = new DatabaseSync(dbPath);
w.exec('CREATE TABLE audit_delete_shadow(id INTEGER PRIMARY KEY, tbl TEXT, rowid_ INTEGER, by_ TEXT)');
w.exec('CREATE TABLE op_stage_events (id INTEGER PRIMARY KEY, a TEXT)');
w.exec('CREATE TRIGGER trg_del_op_stage_events AFTER DELETE ON op_stage_events BEGIN INSERT INTO audit_delete_shadow(tbl,rowid_,by_) VALUES ("op_stage_events",1,"trigger"); END');
w.close();
const run = spawnSync(process.execPath, [path.join(ROOT, 'ops', 'dq-delete-proof.js'), dbPath], { encoding: 'utf8' });
const out = (run.stdout || '') + (run.stderr || '');
ok(run.status === 1, 'CLI بيخرج 1 لما فيه مشغّل بيوقع', String(run.status));
ok(/trg_del_op_stage_events/.test(out), 'CLI بيسمّي المشغّل', out.split('\n')[1] || '');
const src = fs.readFileSync(path.join(ROOT, 'ops', 'dq-delete-proof.js'), 'utf8');
ok(/readOnly: true/.test(src), 'بيفتح القاعدة قراءة بس');
ok(!/INSERT |UPDATE |DELETE FROM/.test(src.replace(/\/\/.*$/gm, '')), 'مفيش أي كتابة في السكربت');

fs.rmSync(dir, { recursive: true, force: true });
console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
process.exit(fail ? 1 : 0);
