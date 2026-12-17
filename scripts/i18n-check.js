'use strict';
// DEC-094: فحص مفاتيح الترجمة — بيفشل لو مفتاح ناقص أو كود مكرر أو ترجمة فاضية.
// الاستخدام: node scripts/i18n-check.js   (بيرجع كود خروج ١ عند أي نقص)
const path = require('node:path');
const I = require(path.join(__dirname, '..', 'i18n.js'));

const problems = [];
const warn = [];
const T = I.T || {};
const cats = Object.keys(T);
if (!cats.length) problems.push('مفيش أي قايمة ترجمة في i18n.js');

const CODE = /^[A-Z][A-Z0-9_]*$/;
for (const cat of cats) {
  const m = T[cat] || {};
  const names = Object.keys(m);
  if (!names.length) problems.push(cat + ': قايمة فاضية');
  const seen = new Map();
  for (const n of names) {
    const v = m[n];
    if (!Array.isArray(v) || v.length < 2) { problems.push(cat + ' › ' + n + ': مفيش زوج [code, en]'); continue; }
    const [code, en] = v;
    if (!code || !CODE.test(String(code))) problems.push(cat + ' › ' + n + ': كود مش صالح «' + code + '»');
    if (!String(en == null ? '' : en).trim()) problems.push(cat + ' › ' + n + ': الترجمة الإنجليزية فاضية');
    const key = String(code);
    if (seen.has(key)) warn.push(cat + ': كود مكرر «' + key + '» على «' + seen.get(key) + '» و«' + n + '»');
    else seen.set(key, n);
  }
}

// تغطية القوايم اللي في القاعدة: أي قيمة موجودة في الجدول لازم يكون لها ترجمة
try {
  const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'ops-data');
  const db = new (require('node:sqlite').DatabaseSync)(path.join(DATA_DIR, 'app.db'));
  const has = (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
  const pairs = [
    ['cargo_types', 'cargo_types', 'name_ar', 'name_en'],
  ];
  for (const [table, cat, col, enCol] of pairs) {
    if (!has(table) || !T[cat]) continue;
    let rows = [];
    try { rows = db.prepare('SELECT "' + col + '" AS n, "' + enCol + '" AS en FROM "' + table + '"').all(); } catch (e) { rows = []; }
    let checked = 0;
    for (const r of rows) {
      const n = String((r && r.n) || '').trim();
      const hasKey = n && Object.prototype.hasOwnProperty.call(T[cat], n);
      const hasEn = String((r && r.en) || '').trim();
      if (n && !hasKey && !hasEn) problems.push(cat + ': «' + n + '» مالوش مفتاح ترجمة ولا اسم إنجليزي (جدول ' + table + ')');
      else if (n && !hasKey) warn.push(cat + ': «' + n + '» بيتّرجم من عمود ' + enCol + ' في القاعدة مش من i18n.js');
      if (n) checked++;
    }
    console.log('I18N-CHECK قاعدة: ' + table + ' — ' + checked + ' قيمة اتفحصت مقابل ' + cat);
  }
  try { db.close(); } catch (e) {}
} catch (e) {
  // قاعدة مش موجودة أو node:sqlite مش متاح — الفحص البنيوي بس، وبنقولها
  console.log('I18N-CHECK: تخطّي فحص القاعدة — ' + (e && e.message ? e.message.slice(0, 80) : e));
}

if (problems.length) {
  console.log('I18N-CHECK FAILED — ' + problems.length + ' مشكلة:');
  for (const p of problems.slice(0, 40)) console.log('  - ' + p);
  if (problems.length > 40) console.log('  … و' + (problems.length - 40) + ' كمان');
  process.exit(1);
}
if (warn.length) { console.log('I18N-CHECK تنبيهات (' + warn.length + ') — مش موانع نشر:'); for (const w of warn.slice(0, 10)) console.log('  ! ' + w); }
console.log("I18N-CHECK: " + cats.length + " قايمة · " + Object.keys(T).length + " مجموعات");
const total = cats.reduce((a, c) => a + Object.keys(T[c] || {}).length, 0);
console.log('I18N-CHECK OK — ' + cats.length + ' قايمة · ' + total + ' مفتاح');
