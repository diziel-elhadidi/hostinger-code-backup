'use strict';
// test/hold-audit.test.js — 2026-12-22 · الإشعارات المحبوسة (سؤال main)
//
// السؤال: الإشعارات اللي خلص وقت صمتها بتتحرر ولا بتقعد للأبد؟ لو «جاهز للتحرير» رقم كبير،
// مؤقّت الإطلاق مش شغال على برود — وده عيب حقيقي.
// ops/hold-audit.js بيقيس ده على نسخة قراءة بس.
//
// بيفشل على الكود القديم (مفيش ops/hold-audit.js) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const { spawnSync } = require('node:child_process');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

let H = null;
try { H = require(path.join(ROOT, 'ops', 'hold-audit')); } catch (e) { H = null; }
ok(!!H && typeof H.audit === 'function', 'فيه ops/hold-audit.js');
if (!H) { console.log('\nFAILED: مفيش hold-audit.js'); process.exit(1); }

function mkDb(rows) {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE notifications (id INTEGER PRIMARY KEY, user_id INTEGER, title TEXT, hold_until TEXT)');
  db.exec('CREATE TABLE action_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, action TEXT)');
  const ins = db.prepare('INSERT INTO notifications(id,user_id,title,hold_until) VALUES(?,?,?,?)');
  let i = 1;
  for (const r of rows) ins.run(i++, 1, 'n', r);
  return db;
}

// ---- ١) تراكم: ٣ خلص وقتهم + ٢ لسه في النافذة → المؤقّت مش شغال ----
let db = mkDb(['2000-01-01 00:00:00', '2000-01-02 00:00:00', '2000-01-03 00:00:00', '2999-01-01 00:00:00', '2999-01-02 00:00:00']);
let r = H.audit(db);
ok(r.holds.total_held === 5, 'إجمالي المحبوس ٥', JSON.stringify(r.holds));
ok(r.holds.releasable_now === 3, 'جاهز للتحرير ٣', JSON.stringify(r.holds));
ok(r.holds.waiting === 2, 'لسه في النافذة ٢', JSON.stringify(r.holds));
ok(/STUCK/.test(r.verdict), 'الحكم: المؤقّت مش شغال', r.verdict);
ok(r.oldest === '2000-01-01 00:00:00', 'أقدم واحد خلص وقته', String(r.oldest));

// ---- ٢) سليم: كله لسه في النافذة ----
db = mkDb(['2999-01-01 00:00:00']);
r = H.audit(db);
ok(r.holds.releasable_now === 0 && /^OK/.test(r.verdict), 'سليم لما مفيش تراكم', r.verdict);

// ---- ٣) مفيش حبوس ----
db = mkDb([]);
r = H.audit(db);
ok(r.holds.total_held === 0 && /^OK/.test(r.verdict), 'مفيش حبوس = OK', r.verdict);

// ---- ٤) العمود مش موجود ----
const bare = new DatabaseSync(':memory:');
bare.exec('CREATE TABLE notifications (id INTEGER PRIMARY KEY, title TEXT)');
r = H.audit(bare);
ok(!!r.error && /hold_until/.test(r.error), 'بيقول إن العمود مش موجود', String(r.error));

// ---- ٥) CLI على ملف: قراءة بس وبيخرج 1 عند التراكم ----
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hold-'));
const p = path.join(dir, 'app.db');
const fdb = new DatabaseSync(p);
fdb.exec('CREATE TABLE notifications (id INTEGER PRIMARY KEY, user_id INTEGER, title TEXT, hold_until TEXT)');
fdb.exec('CREATE TABLE action_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, action TEXT)');
fdb.prepare('INSERT INTO notifications(id,user_id,title,hold_until) VALUES(1,1,\'n\',?)').run('2000-01-01 00:00:00');
fdb.close();
const run = spawnSync(process.execPath, [path.join(ROOT, 'ops', 'hold-audit.js'), p], { encoding: 'utf8' });
ok(run.status === 1, 'CLI بيخرج 1 عند التراكم', String(run.status));
ok(/جاهز للتحرير دلوقتي: 1/.test(run.stdout || ''), 'CLI بيطبع الأرقام التلاتة', (run.stdout || '').split('\n')[1] || '');
const chk = new DatabaseSync(p, { readOnly: true });
ok(Number(chk.prepare('SELECT COUNT(*) c FROM notifications WHERE hold_until IS NOT NULL').get().c) === 1, 'السكربت ما حرّرش أي إشعار');
chk.close();
const src = fs.readFileSync(path.join(ROOT, 'ops', 'hold-audit.js'), 'utf8');
ok(/readOnly: true/.test(src), 'بيفتح القاعدة قراءة بس');

fs.rmSync(dir, { recursive: true, force: true });
console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
process.exit(fail ? 1 : 0);
