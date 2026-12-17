'use strict';
// بند ٣٧: مطابقة لقطة الحسابات القديمة — قراءة فقط، من غير db.js ومن غير أي كتابة.
//   node scripts/perms-legacy-check.js <مسار app.db>
// خروج 0 = كل حسابات البوابة النشطة داخلة اللقطة. خروج 1 = ناقص حساب أو أكتر: وقف.
const { DatabaseSync } = require('node:sqlite');
const file = process.argv[2];
if (!file) { console.error('الاستعمال: node scripts/perms-legacy-check.js <app.db>'); process.exit(2); }
const db = new DatabaseSync(file, { readOnly: true });
const accKey = (u) => u.id + '|' + (u.created_at || '');   // نفس portal.js
const all = db.prepare("SELECT id, created_at, active FROM users WHERE role='portal'").all();
const active = all.filter((u) => u.active);
const row = db.prepare("SELECT v FROM settings WHERE k='portal_perms_legacy_ids'").get();
const snap = new Set(row ? JSON.parse(row.v) : all.map(accKey));
const missing = active.filter((u) => !snap.has(accKey(u)));
console.log('اللقطة:', row ? 'مكتوبة في القاعدة' : 'لسه ما اتكتبتش — ده اللي هيتكتب أول تشغيل');
console.log('حسابات البوابة:', all.length, '| النشطة:', active.length, '| في اللقطة:', snap.size);
console.log('نشطة ومش في اللقطة:', missing.length, missing.slice(0, 20).map((u) => u.id).join(','));
console.log('من غير created_at:', all.filter((u) => !u.created_at).length);
process.exit(missing.length ? 1 : 0);
