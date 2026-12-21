'use strict';
// هجرة client_credits — إضافة أعمدة بس، من غير إعادة بناء ولا تغيير اسم عمود.
// (قرار محمد ٢٠ ديسمبر: «متغيّرش اسم عمود. زوّد بس.» — عشان مفيش نافذة يكون فيها الكود القديم مكسور.)
//
// الوضع على برود: الجدول اتعمل من credits.js (مخطط ٧ ديسمبر) وفيه:
//   id, party_code, amount, cur, bol_id, bol_no, ref, source, created_at
// invoices.js بيكتب ويقرا بأعمدة تانية: currency, remaining, refund_state, source_ref, at, created_by, note
// فـaddCredit بترمي "no column named currency"، وcreditOf كانت بتبلع الخطأ وترجع صفر.
// الهجرة دي بتضيف الأعمدة الناقصة بقيم افتراضية، والأعمدة القديمة بتفضل زي ما هي.
//
// الاستخدام:
//   node ops/migrate-credits-unify.js <path-to-app.db>            # فحص بس (افتراضي)
//   node ops/migrate-credits-unify.js <path-to-app.db> --apply    # كتابة فعلية

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const dbPath = process.argv[2];
const apply = process.argv.includes('--apply');
if (!dbPath) { console.error('لازم مسار قاعدة البيانات كأول وسيط'); process.exit(2); }
const abs = path.resolve(dbPath);
if (!fs.existsSync(abs)) { console.error('مفيش ملف قاعدة في: ' + abs); process.exit(2); }
const st = fs.statSync(abs);
if (st.size < 4096) { console.error('الملف صغير أوي (' + st.size + ' بايت) — مش قاعدة بيانات حقيقية: ' + abs); process.exit(2); }

// كل عمود جديد: nullable أو ليه default — عشان أي INSERT قديم يفضل يعدي.
const ADD = [
  ["currency", "currency TEXT NOT NULL DEFAULT 'جنيه'"],
  ['remaining', 'remaining REAL NOT NULL DEFAULT 0'],
  ['refund_state', "refund_state TEXT DEFAULT 'رصيد'"],
  ['source_ref', 'source_ref TEXT'],
  ['at', 'at TEXT'],
  ['created_by', 'created_by TEXT'],
  ['note', 'note TEXT'],
];
const LEGACY = ['id', 'party_code', 'amount', 'cur', 'bol_id', 'bol_no', 'ref', 'source', 'created_at'];

const db = new DatabaseSync(abs);
db.exec('PRAGMA busy_timeout = 10000');
const cols = db.prepare('PRAGMA table_info(client_credits)').all();
if (!cols.length) { console.error('مفيش جدول client_credits في: ' + abs); process.exit(2); }
const names = cols.map(c => c.name);
const rows = db.prepare('SELECT COUNT(*) c FROM client_credits').get().c;
const missing = ADD.filter(a => !names.includes(a[0]));
const lostLegacy = LEGACY.filter(n => !names.includes(n));

console.log('قاعدة البيانات: ' + abs);
console.log('وضع التشغيل: ' + (apply ? 'كتابة فعلية (--apply)' : 'فحص بس — مفيش كتابة'));
console.log('الأعمدة الحالية: ' + names.join(','));
console.log('صفوف الجدول: ' + rows);
console.log('أعمدة هتتضاف: ' + (missing.length ? missing.map(m => m[0]).join(',') : 'مفيش'));
if (lostLegacy.length) console.log('تنبيه — أعمدة قديمة ناقصة (مش من شغلنا): ' + lostLegacy.join(','));

if (!missing.length) { console.log('النتيجة: الجدول فيه كل الأعمدة، مفيش حاجة تتعمل.'); process.exit(0); }
if (!apply) { console.log('النتيجة: فحص بس. للتنفيذ ضيف --apply (وبعد نسخة احتياطية متحققة).'); process.exit(0); }

const backup = abs + '.pre-credits-addcols-' + new Date().toISOString().replace(/[:.]/g, '') + '.db';
db.exec("VACUUM INTO '" + backup.replace(/'/g, "''") + "'");
const bstat = fs.statSync(backup);
if (bstat.size < 4096) { console.error('النسخة اللي اتاخدت فاضية — وقفت.'); process.exit(1); }
const bdb = new DatabaseSync(backup);
const icheck = bdb.prepare('PRAGMA integrity_check').all();
const brow = bdb.prepare('SELECT COUNT(*) c FROM client_credits').get().c;
bdb.close();
const icheckVal = icheck && icheck[0] ? Object.values(icheck[0])[0] : null;
if (String(icheckVal) !== 'ok' || brow !== rows) {
  console.error('النسخة الاحتياطية مش مطابقة (' + icheckVal + ' · صفوف ' + brow + ' من ' + rows + ') — وقفت قبل أي كتابة.');
  process.exit(1);
}
console.log('نسخة احتياطية: ' + backup + ' (' + bstat.size + ' بايت) · integrity_check=ok · صفوف ' + brow);

db.exec('BEGIN');
try {
  for (const m of missing) db.exec('ALTER TABLE client_credits ADD COLUMN ' + m[1]);
  // الصفوف القديمة: الصف بيفضل ظاهر للكود الجديد (٠ صف على برود، بس بنغطي الحالة لو فيه صفوف)
  if (rows > 0) {
    if (names.includes('cur')) db.exec("UPDATE client_credits SET currency = COALESCE(NULLIF(cur,''),'جنيه') WHERE currency = 'جنيه'");
    db.exec('UPDATE client_credits SET remaining = amount WHERE remaining = 0 AND amount > 0');
    if (names.includes('created_at')) db.exec('UPDATE client_credits SET at = created_at WHERE at IS NULL');
    if (names.includes('ref')) db.exec('UPDATE client_credits SET source_ref = ref WHERE source_ref IS NULL');
  }
  db.exec('COMMIT');
} catch (e) {
  db.exec('ROLLBACK');
  console.error('فشلت الهجرة واترجع كل حاجة: ' + ((e && e.message) || e));
  process.exit(1);
}

const after = db.prepare('PRAGMA table_info(client_credits)').all().map(c => c.name);
const afterRows = db.prepare('SELECT COUNT(*) c FROM client_credits').get().c;
const haveOld = LEGACY.filter(n => names.includes(n)).every(n => after.includes(n));
const haveNew = ADD.every(a => after.includes(a[0]));
const ok = haveOld && haveNew && afterRows === rows;
console.log('بعد الهجرة: ' + after.join(','));
console.log('صفوف بعد الهجرة: ' + afterRows);
console.log('القديم موجود: ' + (haveOld ? 'أيوه' : 'لأ') + ' · الجديد موجود: ' + (haveNew ? 'أيوه' : 'لأ'));
console.log('النتيجة: ' + (ok ? 'تم — إضافة بس، مفيش عمود اتشال' : 'فشل'));
console.log('الرجوع لو احتاج: انسخ الملف ' + backup + ' مكان ' + abs + ' وأعد تشغيل الخدمة.');
process.exit(ok ? 0 : 1);
