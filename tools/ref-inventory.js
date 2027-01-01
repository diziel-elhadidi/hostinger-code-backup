'use strict';
// ============================================================================
// ref-inventory.js — جرد الفرق بين بيانات مرجعية على قاعدتين (١ يناير ٢٠٢٧، طلب main)
//
// قراءة بس. مابيكتبش ومابيحذفش على أي قاعدة. الاتصال readOnly من الطرفين.
//
//   # عدّ على قاعدة واحدة
//   node tools/ref-inventory.js --db /path/to/app.db
//
//   # قارن تيست ببرود
//   node tools/ref-inventory.js --db /path/test/app.db --compare /path/prod/app.db --labels تيست,برود
//
// المخرجات: جدول واحد — الجدول · صفوف التيست · صفوف البرود · الفرق · ٥ صفوف نموذج ناقصة.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const DB = arg('db', path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'app.db'));
const OTHER = arg('compare', null);
const LABELS = String(arg('labels', 'A,B')).split(',');
const SAMPLES = Number(arg('samples', 5)) || 5;

if (!fs.existsSync(DB)) { console.log('مفيش قاعدة على ' + DB); process.exit(1); }
if (OTHER && !fs.existsSync(OTHER)) { console.log('مفيش قاعدة للمقارنة على ' + OTHER); process.exit(1); }

const open = (p) => new DatabaseSync(p, { readOnly: true });
const A = open(DB), B = OTHER ? open(OTHER) : null;

// الجداول المرجعية: قايمة أساسية + أي جدول اسمه ref_* أو *_types أو *_rules
const BASE = ['caps', 'perm_grant', 'perm_shadow', 'settings', 'roles', 'fees', 'tariffs', 'moneydocs', 'money_confirms',
  'cargo_types', 'trailer_types', 'client_cargo_types', 'ref_prices', 'ref_price_items', 'check_rules', 'cand_rules',
  'dash_rules', 'auto_rules', 'owner_incentive_rules', 'code_seq', 'seq', 'ui_lists', 'lists'];
const tablesOf = (db) => {
  try { return db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name); }
  catch (e) { return []; }
};
const tA = tablesOf(A), tB = B ? tablesOf(B) : [];
const pick = new Set(BASE.filter((t) => tA.includes(t) || tB.includes(t)));
for (const t of new Set([...tA, ...tB])) {
  if (/^ref_/.test(t) || /_types$/.test(t) || /_rules$/.test(t)) pick.add(t);
}
const count = (db, t) => { if (!db) return null; try { return db.prepare('SELECT COUNT(*) c FROM "' + t + '"').get().c; } catch (e) { return null; } };
// مفتاح طبيعي للصفوف: code ثم name ثم k ثم id
const keyCol = (db, t) => {
  try {
    const cols = db.prepare('PRAGMA table_info("' + t + '")').all().map((c) => c.name);
    for (const c of ['code', 'k', 'name', 'key', 'id']) if (cols.includes(c)) return c;
  } catch (e) { }
  return null;
};
const keysOf = (db, t) => {
  const kc = keyCol(db, t); if (!kc) return [];
  try { return db.prepare('SELECT "' + kc + '" v FROM "' + t + '"').all().map((r) => String(r.v == null ? '' : r.v)).filter(Boolean); }
  catch (e) { return []; }
};

console.log('قاعدة A: ' + DB + ' (' + (fs.statSync(DB).size / 1048576).toFixed(1) + 'MB)');
if (B) console.log('قاعدة B: ' + OTHER + ' (' + (fs.statSync(OTHER).size / 1048576).toFixed(1) + 'MB)');
console.log('');

const rows = [];
for (const t of [...pick].sort()) {
  const ca = count(A, t), cb = B ? count(B, t) : null;
  const diff = B ? (ca || 0) - (cb || 0) : null;
  let missing = [];
  if (B && diff !== null && diff !== 0) {
    const ka = new Set(keysOf(A, t)), kb = new Set(keysOf(B, t));
    const target = diff > 0 ? kb : ka;               // اللي ناقص في القاعدة الأقل
    const source = diff > 0 ? ka : kb;
    missing = [...source].filter((k) => !target.has(k)).slice(0, SAMPLES);
  }
  rows.push({ t, ca, cb, diff, missing });
}

const pad = (s, n) => { s = String(s == null ? '—' : s); return s + ' '.repeat(Math.max(0, n - s.length)); };
console.log(pad('الجدول', 22) + pad(LABELS[0] || 'A', 10) + pad(LABELS[1] || 'B', 10) + pad('الفرق', 8) + '٥ صفوف نموذج ناقصة');
console.log('-'.repeat(110));
for (const r of rows) {
  console.log(pad(r.t, 22) + pad(r.ca, 10) + pad(r.cb, 10) + pad(r.diff, 8) + (r.missing.length ? r.missing.join(' · ') : ''));
}
const withDiff = rows.filter((r) => r.diff);
console.log('\nجداول فيها فرق: ' + withDiff.length + ' من ' + rows.length);
console.log('جداول فاضية على B: ' + rows.filter((r) => r.cb === 0).map((r) => r.t).join(' · '));
console.log('\n(قراءة بس — مفيش أي كتابة على أي قاعدة)');
try { A.close(); } catch (e) { }
try { B && B.close(); } catch (e) { }
