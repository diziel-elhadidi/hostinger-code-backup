'use strict';
// قراءة بس (مراجعة ٠٤): بيعدّ مين هيدخل في لقطة «الحسابات القديمة» من غير أي كتابة.  node tools/perms-snapshot-count.js <مسار app.db>
const { DatabaseSync } = require('node:sqlite');
const file = process.argv[2]; if (!file) { console.error('اكتب مسار app.db'); process.exit(2); }
const db = new DatabaseSync(file, { readOnly: true });
const rows = db.prepare("SELECT active, perms FROM users WHERE role='portal'").all();
const members = rows.map((r) => { try { return JSON.parse(r.perms || '{}') || {}; } catch (e) { return {}; } }).filter((p) => p.member === true);
console.log(JSON.stringify({
  snapshot_total: rows.length,
  active: rows.filter((r) => r.active).length,
  inactive: rows.filter((r) => !r.active).length,
  members: members.length,
  members_missing_driver_phone_or_map: members.filter((p) => p.driver_phone === undefined || p.map === undefined).length,
  already_snapshotted: !!db.prepare("SELECT 1 FROM settings WHERE k='portal_perms_legacy_ids'").get(),
}));
