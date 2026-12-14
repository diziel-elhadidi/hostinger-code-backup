'use strict';
// زر «باك أب الآن» + استرجاع محمي مُسجَّل في action_log.
// بيستخدم نفس المسار المعتمد: VACUUM INTO + نزع الأسرار + zipaes.encryptZip + verifyFile (backupx/nightly).
// مفيش أي طريقة موازية: كل التنفيذ جوه backupx.run / nightly.run.
const fs = require('node:fs');
const path = require('node:path');
const D = require('./db');
const BX = require('./backupx');
const NI = require('./nightly');

function dbBytes() { try { return fs.statSync(path.join(D.DATA_DIR, 'app.db')).size; } catch { return null; } }

function lastBackupInfo() {
  const info = NI.info();
  const note = String(info.verify_note || '');
  const m = /(\d+)\s*جدول/.exec(note);
  const files = (() => { try { return BX.files(); } catch { return []; } })();
  const newest = files[0] || null;
  return {
    auto: { enabled: !!info.enabled, last_ok: info.last_ok, last_at: info.last_at, last_note: info.last_note, last_success_at: info.last_success_at },
    verify: { ok: info.verify_ok == null ? null : !!info.verify_ok, at: info.verify_at || null, note: note || null, tables: m ? +m[1] : null, integrity: /تمام|ok/i.test(note) ? 'ok' : (note ? 'مش متأكد' : null) },
    newest: newest ? { name: newest.name, bytes: newest.bytes, at: newest.at, sha: newest.sha } : null,
    files_count: files.length,
    counts: BX.counts(),
    db_bytes: dbBytes()
  };
}

function logActionLog(user, action, name, detail, ok, err) {
  // action_log: بنكتب الأعمدة اللي موجودة فعلًا بس (السكيما بتختلف بين النسخ)
  try {
    const cols = D.db.prepare("PRAGMA table_info('action_log')").all().map(r => r.name);
    const row = {
      ts: new Date().toISOString(), at: new Date().toISOString(),
      user: user, actor: user, username: user, who: user,
      kind: 'backup', type: 'backup', action: action, act: action, surface: 'backup',
      entity: 'backup', entity_id: name, target: name, ref: name,
      detail: detail, note: detail, output_ref: name,
      ok: ok ? 1 : 0, success: ok ? 1 : 0, err: err || null, error: err || null
    };
    const use = Object.keys(row).filter(k => cols.includes(k));
    if (!use.length) return false;
    D.db.prepare(`INSERT INTO action_log(${use.join(',')}) VALUES(${use.map(() => '?').join(',')})`).run(...use.map(k => row[k]));
    return true;
  } catch (e) { try { D.audit(user, 'action_log_write_fail', 'backup', name, { err: String(e.message).slice(0, 120) }); } catch {} return false; }
}

async function now(user) {
  const r = await NI.run(user);   // نفس مسار النسخة الليلية: sealed password + VACUUM INTO + scrub + zipaes + verify
  if (!r || !r.ok) { const msg = (r && r.error) || 'فشل غير معروف'; logActionLog(user, 'backup_now', null, msg, false, msg); return { ok: false, error: msg }; }
  const st = lastBackupInfo();
  logActionLog(user, 'backup_now', r.name, `نسخة فورية: ${r.bytes} بايت · ${st.verify.tables || '؟'} جدول`, true, null);
  return Object.assign({ ok: true, at: new Date().toISOString() }, st, { created: { name: r.name, bytes: r.bytes, sha: r.sha, duplicate: !!r.duplicate } });
}

function restore(user, body, bad) {
  const name = String(body.name || ''), bp = String(body.backup_password || '');
  if (String(body.confirm_text || '') !== 'استرجاع') throw bad('اكتب كلمة التأكيد: استرجاع');
  const r = BX.restoreTables(user, name, bp, body.tables);
  if (!r.ok) { logActionLog(user, 'backup_restore', name, r.error, false, r.error); throw bad(r.error); }
  logActionLog(user, 'backup_restore', name, 'استرجاع ' + r.restored.map(x => x.table + ': ' + x.before + ' ← ' + x.after).join(' · ') + ' · نسخة أمان: ' + r.safety, true, null);
  return r;
}

async function handle(user, body, bad) {
  const action = String(body.action || 'now');
  if (action === 'now') return now(user);
  if (action === 'status') return Object.assign({ ok: true }, lastBackupInfo());
  if (action === 'restore') return restore(user, body, bad);
  throw bad('عملية غير معروفة');
}

module.exports = { handle, now, restore, lastBackupInfo, logActionLog };
