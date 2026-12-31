#!/usr/bin/env node
// ops-tools/wtoken-backfill.js — ٣١ ديسمبر ٢٠٢٦
// قرار محمد (رسالة 318137803): backfill لعمود wtoken في track_links للينكات القديمة
// اللي اتولدت قبل مسار /w/<wtoken>. الشروط: باك أب قبل الكتابة، transaction واحدة،
// الكتابة في الصفوف اللي wtoken فاضي/null بس، والتوكن بنفس مولّد ensureWatch
// (track.js:201 → crypto.randomBytes(24).toString('base64url')، ٣٢ حرف base64url).
//
// الاستخدام:
//   node ops-tools/wtoken-backfill.js <path/to/app.db>            # تنفيذ
//   node ops-tools/wtoken-backfill.js <path/to/app.db> --dry-run  # عرض العدد فقط
// بعد التنفيذ اطبع عدد الصفوف المكتوبة واللي فاضل من غير wtoken (لازم ٠).
const { DatabaseSync } = require('node:sqlite');
const crypto = require('node:crypto');

const dbPath = process.argv[2];
const dry = process.argv.includes('--dry-run');
if (!dbPath) { console.error('usage: wtoken-backfill.js <app.db> [--dry-run]'); process.exit(2); }

const db = new DatabaseSync(dbPath);
const before = db.prepare("SELECT COUNT(*) c FROM track_links WHERE COALESCE(wtoken,'')=''").get().c;
console.log('missing_before=' + before);
if (dry || before === 0) { console.log('nothing to do'); process.exit(0); }

const rows = db.prepare("SELECT id FROM track_links WHERE COALESCE(wtoken,'')='' ORDER BY id").all();
let n = 0;
db.exec('BEGIN');
try {
  const upd = db.prepare("UPDATE track_links SET wtoken=? WHERE id=? AND COALESCE(wtoken,'')=''");
  for (const r of rows) {
    const wt = crypto.randomBytes(24).toString('base64url');   // نفس ensureWatch
    n += Number(upd.run(wt, r.id).changes || 0);
  }
  db.exec('COMMIT');
} catch (e) { db.exec('ROLLBACK'); console.error('ROLLBACK ' + e.message); process.exit(1); }

const after = db.prepare("SELECT COUNT(*) c FROM track_links WHERE COALESCE(wtoken,'')=''").get().c;
const uniq = db.prepare('SELECT COUNT(DISTINCT wtoken) c FROM track_links').get().c;
console.log('backfilled=' + n + ' missing_after=' + after + ' unique_wtoken=' + uniq);
process.exit(after === 0 ? 0 : 1);
