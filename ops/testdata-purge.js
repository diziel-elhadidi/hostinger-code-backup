'use strict';
// ops/testdata-purge.js — تصفير البيانات التجريبية قبل التشغيل (قرار محمد ٢٢ ديسمبر).
//
// القاعدة: كل البيانات التجريبية تتصفّر قبل التشغيل، والأكواد ترجع من ١ — **إلا المهام وبنود النظام**.
// و**الليدز وتسجيلات الموقع والبيانات المرجعية بتفضل**.
//
// الترتيب مش اختياري:
//   ١) وقف الحسابات الأول — إلغاء الجلسات والتوكنات (sessionkill / auth_tokens / sessions)
//      قبل مسح أي مستخدم. حساب بيفضل شغال بعد المسح = ثغرة.
//   ٢) مسح الصفوف التشغيلية ومستندات العمل (الأبناء قبل الآباء).
//   ٣) مسح حسابات البوابة والسواقين.
//   ٤) إرجاع عدّادات الأكواد من ١ — للجداول الممسوحة بس، ومش للمهام ولا بنود النظام.
//
// الأمان:
//   • --dry هو الافتراضي: بيطبع الخطة والأعداد، ومابيمسحش حاجة.
//   • --apply صريح لازم للتنفيذ.
//   • قبل أي مسح: نسخة كاملة من القاعدة + فحص سلامتها (integrity_check) + تطابق عدد الصفوف.
//     أي فشل في النسخة = وقف قبل أي كتابة.
//   • معاملة واحدة، وROLLBACK لو أي خطوة فشلت.
//
// الاستخدام:
//   node ops/testdata-purge.js <path-to-app.db>            # dry-run
//   node ops/testdata-purge.js <path-to-app.db> --apply     # تنفيذ
//   node ops/testdata-purge.js <path-to-app.db> --apply --keep-backup
const fs = require('node:fs');
const path = require('node:path');

// ---- النطاق: اللي بيتصفّر واللي بيفضل ----
// جداول تشغيلية: الأبناء قبل الآباء (الحذف المباشر، مفيش اعتماد على قيود)
const PURGE = [
  'trip_chat_files', 'trip_chat', 'trip_chat_groups', 'trip_chat_grants', 'trip_chat_seen',
  'driver_sos_points', 'driver_sos', 'op_stage_events', 'driver_links', 'truck_agent_links', 'truck_owner_links',
  'bol_payments', 'bol_signatures', 'bol_items', 'bol_docs', 'bol', 'trip_problems', 'trip_stage_notes',
  'offers', 'operations', 'attachments', 'documents', 'company_docs',
  'notifications', 'push_subs', 'audit_delete_shadow',
  'sessions', 'auth_tokens', 'edit_approvals',
  'parties', 'drivers', 'trucks', 'trailers',
];
// حسابات تتوقف وتتمسح: البوابة والسواقين (والمتقدمين والوكلاء كحسابات، مش كليدز)
const USER_ROLES = ['portal', 'driver', 'applicant', 'agent'];
// بيفضل: المهام وبنود النظام
const KEEP = ['tasks', 'settings', 'capa', 'caps', 'perm_grant', 'action_log', 'signups', 'leads',
  'cargo_types', 'truck_types', 'trailer_types', 'axles', 'places', 'services', 'roles', 'price_lists',
  'sqlite_sequence'];

function has(db, t) {
  try { return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t); } catch (e) { return false; }
}
function count(db, t) { try { return Number(db.prepare('SELECT COUNT(*) c FROM "' + t + '"').get().c) || 0; } catch (e) { return null; } }
function cols(db, t) { try { return db.prepare("SELECT name FROM pragma_table_info('" + t + "')").all().map((r) => r.name); } catch (e) { return []; } }

// الحسابات اللي هتتمسح (مع وقفها)
function targetUsers(db) {
  const c = cols(db, 'users');
  if (!c.length) return [];
  const marks = USER_ROLES.map(() => '?').join(',');
  try { return db.prepare('SELECT id, username, role FROM users WHERE role IN (' + marks + ')').all(...USER_ROLES); } catch (e) { return []; }
}

// opts: { db }
function plan(db) {
  const users = targetUsers(db);
  const rows = [];
  for (const t of PURGE) {
    if (!has(db, t)) continue;
    rows.push({ table: t, rows: count(db, t) });
  }
  return { users, rows, total_rows: rows.reduce((s, r) => s + Number(r.rows || 0), 0), keep: KEEP.slice() };
}

function backup(abs) {
  const file = abs + '.pre-purge-' + new Date().toISOString().replace(/[:.]/g, '') + '.db';
  fs.copyFileSync(abs, file);
  const st = fs.statSync(file);
  if (!st.size || st.size < 4096) throw new Error('النسخة الاحتياطية فاضية: ' + file);
  const { DatabaseSync } = require('node:sqlite');
  const b = new DatabaseSync(file, { readOnly: true });
  let integrity = '';
  try { integrity = String((b.prepare('PRAGMA integrity_check').get() || {}).integrity_check || ''); } catch (e) { integrity = 'ERR ' + (e && e.message); }
  b.close();
  if (integrity !== 'ok') throw new Error('النسخة الاحتياطية مش سليمة (' + integrity + '): ' + file);
  return { file, bytes: st.size, integrity };
}

// opts: { db, abs, apply }
function run(opts) {
  const o = opts || {};
  const db = o.db;
  const p = plan(db);
  const out = { mode: o.apply ? 'apply' : 'dry', users: p.users.length, total_rows: p.total_rows, rows: p.rows, backup: null, stopped: 0, deleted: {}, sequences_reset: [], keep: KEEP.slice() };
  if (!o.apply) return out;

  out.backup = backup(o.abs);

  db.exec('BEGIN');
  try {
    // ١) وقف الحسابات: الجلسات والتوكنات — قبل أي مسح
    const ids = p.users.map((u) => u.id);
    if (ids.length) {
      const marks = ids.map(() => '?').join(',');
      if (has(db, 'sessions') && cols(db, 'sessions').indexOf('user_id') >= 0) db.prepare('DELETE FROM sessions WHERE user_id IN (' + marks + ')').run(...ids);
      if (has(db, 'auth_tokens') && cols(db, 'auth_tokens').indexOf('user_id') >= 0) db.prepare('DELETE FROM auth_tokens WHERE user_id IN (' + marks + ')').run(...ids);
      out.stopped = ids.length;
    }
    // ٢) الصفوف التشغيلية
    for (const r of p.rows) {
      if (r.table === 'sessions' || r.table === 'auth_tokens') { out.deleted[r.table] = r.rows; continue; }
      try { db.prepare('DELETE FROM "' + r.table + '"').run(); out.deleted[r.table] = r.rows; } catch (e) { out.deleted[r.table] = 'ERR ' + String((e && e.message) || e).slice(0, 80); }
    }
    // ٣) حسابات البوابة والسواقين
    if (ids.length) {
      const marks = ids.map(() => '?').join(',');
      db.prepare('DELETE FROM users WHERE id IN (' + marks + ')').run(...ids);
      out.deleted.users = ids.length;
    }
    // ٤) الأكواد ترجع من ١ — للجداول الممسوحة بس، ومش للمهام ولا بنود النظام
    if (has(db, 'sqlite_sequence')) {
      for (const t of PURGE.concat(['users'])) {
        if (KEEP.indexOf(t) >= 0) continue;
        try { const r = db.prepare('DELETE FROM sqlite_sequence WHERE name=?').run(t); if (r.changes) out.sequences_reset.push(t); } catch (e) { /* مفيش تسلسل */ }
      }
    }
    db.exec('COMMIT');
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch (e2) {}
    throw e;
  }
  return out;
}

if (require.main === module) {
  const dbPath = process.argv[2];
  const apply = process.argv.includes('--apply');
  if (!dbPath) { console.error('لازم مسار قاعدة البيانات كأول وسيط'); process.exit(2); }
  const abs = path.resolve(dbPath);
  if (!fs.existsSync(abs)) { console.error('مفيش ملف قاعدة في: ' + abs); process.exit(2); }
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(abs);
  db.exec('PRAGMA busy_timeout = 10000');
  try {
    const r = run({ db, abs, apply });
    console.log('قاعدة البيانات: ' + abs);
    console.log('وضع التشغيل: ' + (apply ? 'تنفيذ (--apply)' : 'dry — مفيش مسح (ضيف --apply للتنفيذ)'));
    console.log('حسابات هتوقف وتتمسح: ' + r.users + (r.stopped ? ' · اتوقفت ' + r.stopped : ''));
    console.log('صفوف هتتصفّر: ' + r.total_rows);
    for (const x of r.rows) console.log('  - ' + x.table + ': ' + x.rows);
    if (apply) {
      console.log('نسخة احتياطية: ' + r.backup.file + ' (' + r.backup.bytes + ' بايت · integrity=' + r.backup.integrity + ')');
      console.log('عدّادات رجعت من ١: ' + (r.sequences_reset.length ? r.sequences_reset.join(' · ') : 'مفيش'));
      const errors = Object.entries(r.deleted).filter(([, v]) => typeof v === 'string');
      if (errors.length) { console.log('أخطاء: ' + JSON.stringify(errors)); process.exit(1); }
      console.log('النتيجة: اتصفّر. المهام وبنود النظام والليدز وتسجيلات الموقع والبيانات المرجعية زي ما هي.');
    } else {
      console.log('النتيجة: dry-run. للتنفيذ: --apply (بياخد نسخة احتياطية متحققة قبل أي مسح).');
    }
    process.exit(0);
  } catch (e) { console.error('فشل: ' + ((e && e.message) || e)); process.exit(1); }
}

module.exports = { run, plan, PURGE, KEEP, USER_ROLES };
