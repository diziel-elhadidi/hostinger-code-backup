'use strict';
// test/uj-money-04-dq-triggers.test.js — 2026-12-22 · UJ-MONEY-04
//
// العيب: ٤ مشغلات على برود بتكتب النص بين علامتي تنصيص مزدوجة، فالحذف من
// truck_agent_links · driver_links · truck_owner_links · op_stage_events بيرمي «no such column».
// السكربت ops/fix-dq-triggers.js بيفحصهم ويصلّحهم — والمطلوب إن الفحص (dry-run) ما يكتبش حاجة،
// والإصلاح ياخد نسخة كاملة من القاعدة الأول.
//
// بيفشل على الكود القديم (مفيش --dry-run صريح) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const SCRIPT = path.join(ROOT, 'ops', 'fix-dq-triggers.js');
const src = fs.readFileSync(SCRIPT, 'utf8');
ok(/--dry-run/.test(src), 'السكربت بيقبل --dry-run صريح');
ok(/VACUUM INTO/.test(src), 'الإصلاح بياخد نسخة كاملة من القاعدة قبل أي تغيير');
ok(/ROLLBACK/.test(src), 'الإصلاح داخل معاملة وبيترجع لو فشل');

// قاعدة صناعية فيها ٤ مشغلات مكسورة + واحد سليم
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dq-'));
const dbPath = path.join(dir, 'app.db');
const db = new DatabaseSync(dbPath);
db.exec('CREATE TABLE audit_delete_shadow(id INTEGER PRIMARY KEY, tbl TEXT, rowid_ INTEGER, by_ TEXT)');
for (const t of ['truck_agent_links', 'driver_links', 'truck_owner_links', 'op_stage_events']) {
  db.exec('CREATE TABLE ' + t + ' (id INTEGER PRIMARY KEY, a TEXT)');
  db.exec('CREATE TRIGGER trg_del_' + t + ' AFTER DELETE ON ' + t + ' BEGIN INSERT INTO audit_delete_shadow(tbl,rowid_,by_) VALUES ("' + t + '",1,"trigger"); END');
}
db.exec("CREATE TRIGGER trg_ok_other AFTER DELETE ON truck_agent_links BEGIN INSERT INTO audit_delete_shadow(tbl,rowid_,by_) VALUES ('truck_agent_links',2,'trigger'); END");
const before = db.prepare("SELECT name, sql FROM sqlite_master WHERE type='trigger' ORDER BY name").all().map((r) => r.name + '|' + r.sql).join('\n');
db.close();

// ---- dry-run: بيلاقي ٤ ومابيكتبش ----
const r = spawnSync(process.execPath, [SCRIPT, dbPath, '--dry-run'], { encoding: 'utf8' });
const out = (r.stdout || '') + (r.stderr || '');
ok(r.status === 0, 'dry-run خرج بصفر', String(r.status));
ok(/فيها نص بين تنصيص مزدوج: 4/.test(out), 'لقى الأربعة', out.split('\n').slice(0, 3).join(' / '));
ok(/trg_del_truck_agent_links/.test(out) && /trg_del_op_stage_events/.test(out), 'بيسمّي المشغلات');
ok(/dry-run/.test(out), 'الوضع مكتوب صريح في المخرجات');

const db2 = new DatabaseSync(dbPath, { readOnly: true });
const after = db2.prepare("SELECT name, sql FROM sqlite_master WHERE type='trigger' ORDER BY name").all().map((x) => x.name + '|' + x.sql).join('\n');
db2.close();
ok(before === after, 'dry-run ما غيّرش أي مشغّل');
ok(fs.readdirSync(dir).filter((f) => /pre-dqfix/.test(f)).length === 0, 'dry-run ما عملش نسخة ولا كتب ملف');

fs.rmSync(dir, { recursive: true, force: true });
console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
process.exit(fail ? 1 : 0);
