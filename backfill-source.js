'use strict';
// TEST-FILTER-ALL: وظيفة تعبئة بيانات عند التشغيل — بتشتغل على كل الصفوف بقصد.
// p83: باك-فيل قناة الطلب. «موظف» تبقى «موظف»، والباقي «أخرى»، ولا فارغ. يعمل على القاعدة الموجودة في DATA_DIR/app.db فقط. آمن للتكرار.
const { DatabaseSync } = require('node:sqlite'); const path = require('path');
const db = new DatabaseSync(path.join(process.env.DATA_DIR || '.', 'app.db'));
const has = (t, c) => db.prepare(`PRAGMA table_info("${t}")`).all().some(r => r.name === c);
const out = {};
for (const t of ['offers', 'operations']) {
  if (!has(t, 'channel')) db.exec(`ALTER TABLE "${t}" ADD COLUMN "channel" TEXT`);
  const r = db.prepare(`UPDATE "${t}" SET channel = CASE WHEN source = 'موظف' THEN 'موظف' ELSE 'أخرى' END WHERE channel IS NULL OR channel = ''`).run(); out[t] = r.changes;
}
for (const c of ['src_channel', 'referrer', 'utm', 'heard_from']) if (!has('signups', c)) db.exec(`ALTER TABLE signups ADD COLUMN ${c} TEXT`);
out.signups = db.prepare(`UPDATE signups SET src_channel = 'أخرى' WHERE src_channel IS NULL OR src_channel = ''`).run().changes;
for (const t of ['offers', 'operations']) out[t + '_empty_left'] = db.prepare(`SELECT COUNT(*) n FROM "${t}" WHERE channel IS NULL OR channel = ''`).get().n;
out.signups_empty_left = db.prepare(`SELECT COUNT(*) n FROM signups WHERE src_channel IS NULL OR src_channel = ''`).get().n;
console.log(JSON.stringify(out));
