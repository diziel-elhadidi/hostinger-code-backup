'use strict';
// 2026-12-19 (أمر main): ترقية جدول tasks على قاعدة موجودة — إضافة أعمدة schema.sql من غير فقدان صف واحد.
// السبب: قاعدة جديدة كانت بتفشل في optask.ensureEdit (أعمدة ناقصة) فكل تعديل موظف يرجع 428.
const fs = require('node:fs'), path = require('node:path'), { spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const D = require('./_drill').mk('tasksup');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + JSON.stringify(x) : '')); } };
const DBF = path.join(D, 'app.db');
{
  const db = new DatabaseSync(DBF);
  db.exec('CREATE TABLE tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, title TEXT, status TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT)');
  db.prepare("INSERT INTO tasks(code,title,status) VALUES('T-OLD','صف قديم','جديدة')").run();
  db.close();
}
const script = "const D=require(" + JSON.stringify(path.join(__dirname, '..', 'db')) + ");" +
  "const OP=require(" + JSON.stringify(path.join(__dirname, '..', 'optask')) + ");" +
  "const code=OP.ensureEdit('تعديل اختبار الترقية','selftest');" +
  "console.log('OK '+code);";
const r = spawnSync(process.execPath, ['-e', script], { env: Object.assign({}, process.env, { DATA_DIR: D }), encoding: 'utf8', timeout: 90000 });
const _lastErr = String(r.stderr || '').split('\n').filter(function (l) { return /Error|SQL|no column|ENV GUARD|constraint/.test(l); }).slice(-2).join(' | ').slice(0, 220);
ok(r.status === 0, 'تشغيل db.js على قاعدة بالشكل القديم — ' + _lastErr, { rc: r.status, err: (r.stderr || '').slice(-200) });
ok(/OK /.test(r.stdout || ''), 'إنشاء المهمة الآلية نجح', (r.stdout || '').slice(-200));
{
  const db = new DatabaseSync(DBF);
  const cols = new Set(db.prepare('PRAGMA table_info(tasks)').all().map((x) => x.name));
  for (const c of ['auto_key', 'sec_audience', 'sec_sensitive', 'sec_level', 'close_criteria', 'origin_source', 'origin_ref', 'target_output', 'target_receiver', 'kind', 'scope', 'pct']) ok(cols.has(c), 'عمود اتضاف: ' + c);
  const old = db.prepare("SELECT COUNT(*) c FROM tasks WHERE code='T-OLD'").get();
  ok(old && old.c === 1, 'الصف القديم لسه موجود (مفيش فقدان)', old);
  const n = db.prepare('SELECT COUNT(*) c FROM tasks').get();
  ok(n && n.c === 2, 'صف المهمة الجديدة اتضاف', n);
  db.close();
}
try { fs.rmSync(D, { recursive: true, force: true }); } catch (e) { }
console.log(fails ? '\nFAILED ' + fails + '/' + checks : '\nOK ' + checks + '/' + checks);
process.exit(fails ? 1 : 0);
