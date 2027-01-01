'use strict';
// ============================================================================
// SCHEMA-FINGERPRINT (٢٩ ديسمبر ٢٠٢٦) — schema.sql وschema-cols.json كانوا بره بصمة النسخة،
//   فتعديل السكيما كان بيعدّي من غير ما أي حاجة تشوفه (٥٣٣ جدول ناقص على برود محدش شافهم قبل الإقلاع).
//   node test/schema-fingerprint-guard.test.js
//   بيقفل: (١) الملفين جوه قايمة البصمة · (٢) تغيير أي واحد فيهم بيغيّر البصمة · (٣) ملف مش في القايمة
//   تغييره مابيغيّرش البصمة (يعني القايمة هي اللي بتحرس) · (٤) createMissingTables بيسدّ الفرق بين
//   قاعدة قديمة والسكيما الحالية.
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');
const A = require(path.join(ROOT, 'assetv'));
const SB = require(path.join(ROOT, 'schemaboot'));

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

// ---------- ١+٢) القايمة بتحرس الملفين ----------
ok(A.covers(ROOT, 'schema.sql'), 'SCHEMA-FINGERPRINT: schema.sql داخل قايمة البصمة في release-files.json');
ok(A.covers(ROOT, 'schema-cols.json'), 'SCHEMA-FINGERPRINT: schema-cols.json داخل قايمة البصمة في release-files.json');

const v1 = A.compute(ROOT);
ok(/^[0-9a-f]{10}$/.test(String(v1)), 'SCHEMA-FINGERPRINT: البصمة ١٠ حروف hex', v1);
ok(A.compute(ROOT) === v1, 'SCHEMA-FINGERPRINT: نفس المحتوى ⇒ نفس البصمة');

// ---------- ٣) تغيير المحتوى بيغيّر البصمة ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-fp-'));
const mk = (dir, files, manifestKeys) => {
  fs.mkdirSync(dir, { recursive: true });
  const hashes = {};
  for (const [name, body] of Object.entries(files)) { fs.writeFileSync(path.join(dir, name), body); hashes[name] = 'x'; }
  const keys = manifestKeys || Object.keys(files);
  const h = {}; for (const k of keys) h[k] = hashes[k] || 'x';
  fs.writeFileSync(path.join(dir, 'release-files.json'), JSON.stringify({ hashes: h }));
  return dir;
};
const dA = mk(path.join(tmp, 'a'), { 'schema.sql': 'CREATE TABLE t1(a);\n', 'app.js': 'x' });
const vA = A.compute(dA);
fs.appendFileSync(path.join(dA, 'schema.sql'), '-- تعديل\n');
const vA2 = A.compute(dA);
ok(vA !== vA2, 'SCHEMA-FINGERPRINT: تعديل schema.sql بيغيّر البصمة', vA + ' → ' + vA2);

const dB = mk(path.join(tmp, 'b'), { 'schema-cols.json': '{"tables":{}}\n', 'app.js': 'x' });
const vB = A.compute(dB);
fs.appendFileSync(path.join(dB, 'schema-cols.json'), ' ');
ok(vB !== A.compute(dB), 'SCHEMA-FINGERPRINT: تعديل schema-cols.json بيغيّر البصمة');

// ---------- ٤) ملف بره القايمة: تغييره مابيغيّرش البصمة (القايمة هي الحارس) ----------
const dC = mk(path.join(tmp, 'c'), { 'schema.sql': 'CREATE TABLE t1(a);\n', 'app.js': 'x' }, ['app.js']);
const vC = A.compute(dC);
fs.appendFileSync(path.join(dC, 'schema.sql'), '-- تعديل مش محروس\n');
ok(vC === A.compute(dC), 'SCHEMA-FINGERPRINT: لو schema.sql اتشال من القايمة، تعديله مابيبانش في البصمة (الاختبار اللي فوق بيفشل)');

// ---------- ٥) createMissingTables بيسدّ الفرق ----------
const oldSchema = path.join(tmp, 'old-schema.sql');
fs.writeFileSync(oldSchema, 'CREATE TABLE IF NOT EXISTS a_only(id INTEGER PRIMARY KEY);\nCREATE TABLE IF NOT EXISTS b_only(id INTEGER PRIMARY KEY);\n');
const dbFile = path.join(tmp, 'old.db');
const db = new DatabaseSync(dbFile);
SB.applyOn(db, { schemaPath: oldSchema, colsPath: path.join(tmp, 'none.json') });
const before = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => String(r.name)));
ok(before.has('a_only') && before.has('b_only') && !before.has('operations'), 'SCHEMA-FINGERPRINT: قاعدة قديمة فيها جدولين بس', [...before]);
const res = SB.createMissingTables(db, { schemaPath: path.join(ROOT, 'schema.sql') });
const after = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => String(r.name)));
ok(after.has('operations') && after.has('bols') && after.has('debt_plans'), 'SCHEMA-FINGERPRINT: createMissingTables عمل جداول السكيما الحالية', { created: (res.created || []).length, failed: (res.failed || []).slice(0, 3) });
ok(!(res.failed || []).length, 'SCHEMA-FINGERPRINT: مفيش جدول فشل إنشاؤه', (res.failed || []).slice(0, 3));

// ---------- ٦) الخمسة بتوع SCHEMA-MISSING-COLUMNS-29 لسه في السكيما ----------
const sch = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
for (const t of ['debt_plans', 'debt_installments', 'debt_invoices', 'deposit_receipts', 'client_truck_asks'])
  ok(new RegExp('CREATE\\s+TABLE\\s+(IF\\s+NOT\\s+EXISTS\\s+)?["`\\[]?' + t + '\\b', 'i').test(sch), 'SCHEMA-FINGERPRINT: ' + t + ' معرّف في schema.sql');

console.log('SCHEMA-FINGERPRINT: ' + pass + ' ناجح · ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
