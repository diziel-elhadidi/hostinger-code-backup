'use strict';
// ============================================================================
// restoredrill.js — اختبار استرجاع شهري على بيئة منفصلة (بند ٣٨٧ — ١٨ ديسمبر ٢٠٢٦)
// الفكرة: أول كل شهر، بنستورد أحدث نسخة احتياطية على بيئة الاسترجاع المنفصلة (مش قاعدة الشغل)،
// بنقارن الهاشات وأعداد الصفوف بـops/restore-verify.js، وبنحفظ النتيجة. نجاح = ١٠٠٪ أو مفيش نجاح.
//   - مفيش أي كتابة على قاعدة الشغل: restore-verify.js نفسه بيرفض أي مسار جوه domains/.
//   - الشغل بيتمرة واحدة في الشهر، وبيرجع { skipped } لو الشهر ده اتعمل.
//   - النتيجة بتتسجل في جدول restore_drills + التدقيق، وبتظهر في status().
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const D = require('./db');

D.db.exec(`CREATE TABLE IF NOT EXISTS restore_drills (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  month TEXT NOT NULL,
  backup TEXT,
  ok INTEGER NOT NULL DEFAULT 0,
  tables INTEGER,
  operations INTEGER,
  detail TEXT)`);

const ENV_DIR = process.env.DZ_RESTORE_ENV || path.join(require('node:os').homedir(), 'restore-env');

function monthOf(day) { return String(day || D.now().slice(0, 10)).slice(0, 7); }
function dayOfMonth(day) { return +String(day || D.now().slice(0, 10)).slice(8, 10); }

function lastDrill() { try { return D.db.prepare('SELECT * FROM restore_drills ORDER BY id DESC LIMIT 1').get() || null; } catch (e) { return null; } }
function doneThisMonth(day) { const m = monthOf(day); try { return !!D.db.prepare('SELECT 1 FROM restore_drills WHERE month=? AND ok=1 LIMIT 1').get(m); } catch (e) { return false; } }

// أحدث نسخة احتياطية جاهزة
function latestBackup() {
  try {
    const dir = path.join(D.DATA_DIR, 'backups');
    if (!fs.existsSync(dir)) return null;
    // الترتيب بتاريخ النسخة اللي في الاسم (زي ما الليلية بتسميها)، وبعدين بوقت التعديل
    const dateOf = (f) => { const m = String(f).match(/(\d{4}-\d{2}-\d{2})/); return m ? m[1] : ''; };
    // DRILL-BACKUP-FORMATS (١ يناير ٢٠٢٧): الليلية بتكتب `.db` خام في نفس المجلد — الفلتر القديم
    //   كان بيقبل `.dzbk|.zip` بس، فكان بيقول «مفيش نسخة» والنسخ موجودة. بقى يقبل الاتنين.
    const files = fs.readdirSync(dir).filter(f => /\.(dzbk|zip|db|db\.gz)$/.test(f) && !/\.(wal|shm)$/.test(f)).map(f => ({ f, p: path.join(dir, f), d: dateOf(f), t: fs.statSync(path.join(dir, f)).mtimeMs }))
      .sort((a, b) => String(b.d).localeCompare(String(a.d)) || b.t - a.t);
    return files.length ? files[0].p : null;
  } catch (e) { return null; }
}

function record(day, backup, out) {
  const ok = !!(out && out.ok === true);
  const detail = out ? JSON.stringify(out).slice(0, 4000) : 'مفيش نتيجة';
  D.db.prepare('INSERT INTO restore_drills(at,month,backup,ok,tables,operations,detail) VALUES(?,?,?,?,?,?,?)')
    .run(D.now(), monthOf(day), backup ? path.basename(backup) : null, ok ? 1 : 0, (out && out.tables) || null, (out && out.operations) || null, detail);
  try { D.audit('النظام', ok ? 'restore_drill_ok' : 'restore_drill_fail', 'settings', 'restore', { backup: backup ? path.basename(backup) : null, tables: out && out.tables, operations: out && out.operations, month: monthOf(day) }); } catch (e) {}
  return { ok, out };
}

// التشغيل الفعلي: بينادي ops/restore-verify.js على النسخة، ويرجع نتيجته
function run(day, backup, runner) {
  const from = backup || latestBackup();
  if (!from) return record(day, null, { ok: false, error: 'لا توجد نسخة احتياطية للاسترجاع' });
  const dest = path.join(ENV_DIR, 'data', 'app.db');
  const outFile = path.join(ENV_DIR, 'last-drill.json');
  try { fs.mkdirSync(path.dirname(dest), { recursive: true }); } catch (e) {}
  let res = null;
  try {
    const _spawn = runner || ((args) => require('node:child_process').spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 300000 }));
    const r = _spawn([path.join(__dirname, 'ops', 'restore-verify.js'), '--from', from, '--dest', dest, '--force', '--json-out', outFile]);
    const raw = (r && r.stdout) || '';
    try { res = JSON.parse(fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : raw); } catch (e) { res = { ok: false, error: 'لا يوجد JSON من restore-verify', status: r && r.status, stderr: String((r && r.stderr) || '').slice(0, 400) }; }
    if (res && res.ok === undefined) res.ok = !!(r && r.status === 0 && !res.error);
  } catch (e) { res = { ok: false, error: String((e && e.message) || e) }; }
  return record(day, from, res);
}

// بينادي من الليلية: أول الشهر، مرة واحدة، ومش هيعمل حاجة باقي الشهر
function maybeRun(opts) {
  const day = (opts && opts.day) || D.now().slice(0, 10);
  if (dayOfMonth(day) !== 1) return { skipped: true, why: 'مش أول الشهر' };
  if (doneThisMonth(day)) return { skipped: true, why: 'الشهر ده اتعمل' };
  // DRILL-NO-BACKUP-SKIP: مفيش نسخة ⇒ «متخطّى» بسببه، مش «فشل». الفشل الحقيقي هو النسخة اللي بتفشل.
  const _from = (opts && opts.backup) || latestBackup();
  if (!_from) return { skipped: true, why: 'no_local_backup' };
  return run(day, _from, opts && opts.runner);
}

function status() {
  const last = lastDrill();
  const day = D.now().slice(0, 10);
  const _lb = latestBackup();
  return { last: last || null, done_this_month: doneThisMonth(day), due: dayOfMonth(day) === 1 && !doneThisMonth(day), env: ENV_DIR, backup_found: !!_lb, backup: _lb ? path.basename(_lb) : null, skip_reason: _lb ? null : 'no_local_backup' };
}

module.exports = { maybeRun, run, status, latestBackup, lastDrill, doneThisMonth, monthOf, dayOfMonth, ENV_DIR };
