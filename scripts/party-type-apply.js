'use strict';
// TEST-FILTER-ALL: سكربت ترحيل — بيعدّ الأطراف من غير نوع على القاعدة الحقيقية عشان يرفض التطبيق قبل ما يلمسها.
// تطبيق بوابة «نوع الطرف مطلوب» على قاعدة موجودة: node scripts/party-type-apply.js [--data=<ops-data>]
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const PT = require('../partytype');
const dir = (process.argv.find((a) => a.startsWith('--data=')) || '').slice(7) || process.env.DATA_DIR || path.join(__dirname, '..', 'ops-data');
const db = new DatabaseSync(path.join(dir, 'app.db'));
const blank = db.prepare("SELECT COUNT(*) c FROM parties WHERE type IS NULL OR TRIM(type) = ''").get().c;
if (blank) { console.log('مرفوض: فيه ' + blank + ' طرف من غير نوع — صلّحهم الأول'); process.exit(1); }
const n = PT.install(db);
console.log('OK triggers=' + n + ' installed=' + PT.installed(db) + ' blank=' + blank);
