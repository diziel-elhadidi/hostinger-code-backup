'use strict';
// DRILL-TEMPLATE-EMPTY (٢٦ ديسمبر ٢٠٢٦ — قرار محمد ٢:١٢ص (ج)):
//   قالب الحفر بيتبنى من **مخطط برود الفاضي** (جداول/أعمدة/indexes بس) — صفر صفوف،
//   ومفيش قراءة من private-backups ولا أي باك أب برود، ومفيش نسخ ولا scrub.
//   node test/drill-template-empty-1226.test.js
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); };
const seed = require('./_drillseed');

const SRC = fs.readFileSync(path.join(__dirname, '_drillseed.js'), 'utf8');
ok(!/private-backups-diziel/.test(SRC), 'مفيش أي مسار لنسخ برود جوه _drillseed');
ok(seed.latestBackup() === null, 'latestBackup مقفولة (بترجع null) — القالب مابيقراش باك أب');
ok(fs.existsSync(seed.SCHEMA_FILE), 'ملف مخطط برود الفاضي موجود في الشجرة', path.basename(seed.SCHEMA_FILE));
ok(/mig-schema-1226\.sql/.test(SRC), 'الترحيلات بتتطبّق بعد المخطط (mig-schema-1226)');

const T = path.join(os.tmpdir(), 'dz-tpl-empty-' + process.pid + '.db');
try { fs.rmSync(T, { force: true }); } catch (e) {}
const r = seed.buildFromSchema(T);
ok(r.ok === true, 'بناء القالب من المخطط نجح', r.reason || 'ok');
ok(r.rows && r.rows.operations === 0 && r.rows.drivers === 0 && r.rows.parties === 0 && r.rows.users === 0 && r.rows.settings === 0,
  'صفر صفوف في operations وdrivers وparties وusers وsettings', r.rows);
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(T, { readOnly: true });
const tbl = db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get().c;
const idx = db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='index' AND name NOT LIKE 'sqlite_%'").get().c;
let total = 0, nonzero = [];
for (const t of db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((x) => x.name)) {
  let c = -1; try { c = db.prepare('SELECT count(*) c FROM "' + String(t).replace(/"/g, '""') + '"').get().c; } catch (e) { c = -1; }
  if (c > 0) { nonzero.push(t + '=' + c); total += c; }
}
db.close();
ok(tbl >= 594, 'عدد الجداول ≥ ٥٩٤ (مخطط برود + ترحيلات الإصدار)', { tables: tbl, indexes: idx });
ok(total === 0, 'إجمالي الصفوف في القالب = صفر (كل الجداول)', { total, nonzero: nonzero.slice(0, 5) });
try { fs.rmSync(T, { force: true }); } catch (e) {}
console.log(fails ? '\nFAILED TPL — ' + fails + '/' + checks : '\nOK TPL — ' + checks + '/' + checks + ' فحص: القالب من مخطط فاضي، صفر صفوف');
process.exit(fails ? 1 : 0);
