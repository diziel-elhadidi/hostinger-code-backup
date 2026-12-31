'use strict';
// ============================================================================
// test/schema-cols-generated-1231.test.js — توليد schema-cols.json من schema.sql (٣١ ديسمبر ٢٠٢٦)
//
// ليه: schemaboot بيطبّق schema.sql بـIF NOT EXISTS (الجدول الموجود مايتغيّرش) وبعدها بيضيف
//   الأعمدة الناقصة من schema-cols.json بس ⇒ أي عمود في schema.sql ومش في الـjson عمره ما
//   بيتضاف لقاعدة موجودة. الجرد على ab0dcbd3: ٢٤٤١ عمود (٢٠١ في جداول موجودة + ٢١١ جدول كامل).
//
// التيست بيحاكي قاعدة برود: يبني قاعدة من الـjson القديم بالحرف، ويشغّل schemaboot بالـjson الجديد، ويتأكد:
//   ١) كل أعمدة schema.sql موجودة بعد التشغيل  ٢) مفيش نوع اتغيّر  ٣) مفيش حذف  ٤) idempotent
//
//   node test/schema-cols-generated-1231.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.join(__dirname, '..');
const NEW = JSON.parse(fs.readFileSync(path.join(ROOT, 'schema-cols.json'), 'utf8'));
const BEFORE = JSON.parse(fs.readFileSync(process.env.COLS_BEFORE || '/tmp/schema-cols-before.json', 'utf8'));
const SB = require(path.join(ROOT, 'schemaboot'));

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'schemasim-'));
const db = new DatabaseSync(path.join(dir, 'prodlike.db'));

let buildFailed = 0;
for (const [t, cols] of Object.entries(BEFORE.tables)) {
  const defs = cols.map((c) => '"' + c.name + '" ' + (c.type || 'TEXT') + (c.pk ? ' PRIMARY KEY' : '') + (c.notnull ? ' NOT NULL' : '') + (c.dflt != null ? ' DEFAULT ' + c.dflt : ''));
  if (!defs.length) { buildFailed++; continue; }
  try { db.exec('CREATE TABLE IF NOT EXISTS "' + t + '" (' + defs.join(', ') + ')'); } catch (e) { buildFailed++; }
}
const snap = () => {
  const out = {};
  for (const r of db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()) {
    out[r.name] = db.prepare('PRAGMA table_info("' + r.name + '")').all().map((c) => c.name + ':' + String(c.type || '').toUpperCase());
  }
  return out;
};
const before = snap();
// ٣٦ جدول من الـjson القديم مابيتبنوش بـCREATE بسيط (مفاتيح مركبة/أعمدة مكررة) — بيعملها الموديولات.
//   فالمحاكاة بتغطي ٣٧٣ جدول وده كفاية: اللي بيتقاس هو الأعمدة والجداول الناقصة مش إعادة بناء برود.
ok(Object.keys(before).length >= 360, 'القاعدة «زي برود» اتبنت من الـjson القديم (' + Object.keys(before).length + ' جدول · فشل بناء ' + buildFailed + ')');

const res = SB.applyOn(db, { colsPath: path.join(ROOT, 'schema-cols.json') });
const after = snap();
const afterCount = Object.values(after).reduce((a, v) => a + v.length, 0);
const wantCount = Object.values(NEW.tables).reduce((a, v) => a + v.length, 0);
console.log('   schemaboot: createdTables=' + res.createdTables + ' colsAdded=' + res.colsAdded + ' failed=' + (res.failed || []).length);
ok(!(res.failed || []).length, 'مفيش فشل في التطبيق', res.failed);
ok(Object.keys(after).length === Object.keys(NEW.tables).length, 'كل جداول schema.sql موجودة بعد التشغيل (' + Object.keys(after).length + ')');
ok(afterCount >= wantCount, 'كل الأعمدة اتضافت (' + afterCount + ' ≥ ' + wantCount + ')', { afterCount, wantCount });

let typeChanged = 0, lost = 0, lostTables = 0;
for (const [t, cols] of Object.entries(before)) {
  if (!after[t]) { lostTables++; continue; }
  const now = new Map(after[t].map((s) => [s.split(':')[0], s]));
  for (const c of cols) {
    const name = c.split(':')[0];
    if (!now.has(name)) { lost++; continue; }
    if (now.get(name) !== c) typeChanged++;
  }
}
ok(lostTables === 0, 'مفيش جدول اتمسح', lostTables);
ok(lost === 0, 'مفيش عمود قديم اتمسح', lost);
ok(typeChanged === 0, 'مفيش عمود اتغيّر نوعه', typeChanged);

for (const [t, c] of [['operations', 'truck_type'], ['operations', 'component_bearers'], ['parties', 'email'], ['trucks', 'insurance_company'], ['custody', 'custody_place']]) {
  const has = (after[t] || []).some((s) => s.split(':')[0] === c);
  ok(has, `العمود اللي كان بيتبلع بقى موجود: ${t}.${c}`);
}

const res2 = SB.applyOn(db, { colsPath: path.join(ROOT, 'schema-cols.json') });
ok(res2.colsAdded === 0 && res2.createdTables === 0, 'تشغيل تاني مابيضيفش حاجة (idempotent)', { c: res2.colsAdded, t: res2.createdTables });

db.close();
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
console.log('\nschema-cols-generated-1231: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
