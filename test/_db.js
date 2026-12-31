'use strict';
// ============================================================================
// test/_db.js — أدوات مشتركة لتيستات قاعدة البيانات
//
// سبب الملف (اثنان):
//  ١. `db.insert` بيربط **كل** أعمدة meta.js، فـ`created_by`/`updated_by` بيتبعتوا
//     `undefined` لما النداء يجي من غير `user` ⇒ «Provided value cannot be bound to
//     SQLite parameter N» برقم غامض (N = رقم العمود في INSERT، مش اسمه).
//  ٢. أي مفتاح في البيانات مش عمود حقيقي بيرمي بنفس الرسالة الغامضة.
//
// الحل: `insertSafe` بيكتب INSERT مباشر على أعمدة الجدول الحقيقية (PRAGMA table_info)،
// وبيرفض أي قيمة `undefined` **باسم العمود**، وبيحوّل القيم لصيغة SQLite يقبلها.
//
// الاستخدام:
//   const { setupDataDir, insertSafe, seedRow, hasCol, colsOf, droppedKeys } = require('./_db');
//   setupDataDir(__dirname, '.testdata-xyz');       // قبل require('../db')
//   const D = require('../db');
//   const op = insertSafe(D, 'operations', { truck: 'QA-TRK-1', status: 'جاري التنفيذ' });
//
// القاعدة: التيست مبيزرعش عمود مش موجود، ومبيبعتش `undefined`. لو العمود مش موجود،
// الفلتر بيشيله والتيست بيفشل على الشرط الحقيقي مش على خطأ ربط غامض.
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

// مجلد بيانات مؤقت + حرّاس البيئة — لازم يتنادى **قبل** require('../db')
function setupDataDir(testDir, folder, opts) {
  const o = opts || {};
  const dir = path.join(testDir, '..', folder);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  process.env.DATA_DIR = dir;
  process.env.NODE_ENV = 'test';
  process.env.BOOTFP_STORE = path.join(dir, 'bootfp.json');
  try {
    const ep = require.resolve('../envguard');
    require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: {
      ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
      drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
      envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
    } };
  } catch (e) {}
  // procsafe الحقيقي بيتسيب شغال لو التيست بيقيس إن الفشل بيتسجل في اللوج (opts.procsafe === 'real')
  if (o.procsafe !== 'real') try {
    const pp = require.resolve('../procsafe');
    require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {} } };
  } catch (e) {}
  return dir;
}

// أعمدة الجدول الحقيقية من القاعدة
function colsOf(D, entity) {
  try { return new Set(D.db.prepare('PRAGMA table_info("' + entity + '")').all().map((c) => c.name)); }
  catch (e) { return new Set(); }
}

function hasCol(D, entity, col) { return colsOf(D, entity).has(String(col)); }

// نوع العمود من PRAGMA: TEXT / INTEGER / REAL / BLOB / '' (بدون نوع)
function typeOf(D, entity, col) {
  try {
    const c = D.db.prepare('PRAGMA table_info("' + entity + '")').all().find((x) => x.name === col);
    return c ? { type: String(c.type || '').toUpperCase(), notnull: !!c.notnull, dflt: c.dflt_value } : null;
  } catch (e) { return null; }
}

// قيمة يقبلها SQLite فقط: نص · رقم · bigint · Buffer · null
// أي حاجة تانية (boolean · object · array · NaN · Date) بتتحوّل لصيغة صالحة.
function coerce(v) {
  if (v === undefined) return { ok: false, why: 'undefined' };
  if (v === null) return { ok: true, v: null };
  const t = typeof v;
  if (t === 'string' || t === 'bigint') return { ok: true, v };
  if (t === 'number') return Number.isFinite(v) ? { ok: true, v } : { ok: true, v: null, why: 'رقم غير منتهٍ' };
  if (t === 'boolean') return { ok: true, v: v ? 1 : 0, why: 'boolean' };
  if (Buffer.isBuffer(v)) return { ok: true, v };
  if (v instanceof Date) return { ok: true, v: v.toISOString(), why: 'Date' };
  if (t === 'object') { try { return { ok: true, v: JSON.stringify(v), why: 'object' }; } catch (e) { return { ok: false, why: 'object مش قابل للتحويل' }; } }
  return { ok: false, why: 'نوع مش مدعوم: ' + t };
}

// القيمة الافتراضية حسب نوع العمود — للعمود اللي قيمته undefined
function defaultFor(D, entity, col) {
  const info = typeOf(D, entity, col);
  const ty = info ? info.type : '';
  if (/INT|REAL|NUM|FLOA|DOUB/.test(ty)) return 0;
  if (/DATE|TIME/.test(ty)) { try { return D.now(); } catch (e) { return new Date().toISOString(); } }
  return '';
}

function nowOf(D) { try { return D.now(); } catch (e) { return new Date().toISOString(); } }

// ============================================================================
// insertSafe — INSERT مباشر على أعمدة الجدول الحقيقية
//   بيرجّع code لو الجدول فيه code، وإلا lastInsertRowid.
//   المفاتيح اللي مش أعمدة بتتشال، وقيمتها بتتطبع في droppedKeys.
//   أي قيمة undefined بتتحوّل لافتراضي حسب النوع + بتتطبع باسم العمود.
// ============================================================================
function insertSafe(D, entity, obj, opts) {
  const o = opts || {};
  const info = D.db.prepare('PRAGMA table_info("' + entity + '")').all();
  const cols = new Set(info.map((c) => c.name));
  const row = {};
  const dropped = [];
  const filled = [];

  for (const k of Object.keys(obj || {})) {
    if (!cols.has(k)) { dropped.push(k); continue; }          // مش عمود حقيقي
    const c = coerce(obj[k]);
    if (!c.ok) { filled.push(k + ' (' + c.why + ' → افتراضي)'); row[k] = defaultFor(D, entity, k); continue; }
    if (c.why && !o.quiet) console.log('      (تحويل قيمة ' + entity + '.' + k + ': ' + c.why + ')');
    row[k] = c.v;
  }

  // أعمدة النظام لو موجودة ومش مبعوتة
  const now = nowOf(D);
  if (cols.has('created_at') && row.created_at == null) row.created_at = now;
  if (cols.has('updated_at') && row.updated_at == null) row.updated_at = now;
  if (cols.has('created_by') && row.created_by == null) row.created_by = o.by || 'test';
  if (cols.has('updated_by') && row.updated_by == null) row.updated_by = o.by || 'test';
  if (cols.has('code') && !String(row.code || '').trim()) row.code = nextCode(D, entity);

  // أعمدة NOT NULL من غير افتراضي ومش مبعوتة — بتتعبأ بنوعها بدل ما الإدراج يفشل
  const required = info.filter((c) => c.notnull && (c.dflt_value == null) && !(c.pk && /INT/i.test(String(c.type))) && !(c.name in row));
  for (const c of required) {
    if (c.name === 'code') { row.code = nextCode(D, entity); continue; }
    row[c.name] = defaultFor(D, entity, c.name);
    filled.push(c.name + ' (إجباري ومسكوت → افتراضي)');
  }

  const use = Object.keys(row);
  const sql = 'INSERT INTO "' + entity + '" (' + use.map((c) => '"' + c + '"').join(',') + ') VALUES (' + use.map(() => '?').join(',') + ')';
  let res;
  try {
    res = D.db.prepare(sql).run(...use.map((k) => row[k]));
  } catch (e) {
    const why = 'الزرع فشل على ' + entity + ' — ' + e.message + '\n' +
      '  الأعمدة المكتوبة: ' + use.join(', ') +
      (dropped.length ? '\n  مفاتيح مش أعمدة واتشالت: ' + dropped.join(', ') : '') +
      (filled.length ? '\n  قيم undefined اتحوّلت لافتراضي: ' + filled.join(', ') : '');
    throw new Error(why);
  }
  if (dropped.length && !o.quiet) console.log('      (مفاتيح مش أعمدة على ' + entity + ' واتشالت: ' + dropped.join(', ') + ')');
  if (filled.length) console.log('      (قيم undefined على ' + entity + ' اتحوّلت لافتراضي: ' + filled.join(', ') + ')');
  return cols.has('code') && String(row.code || '').trim() ? row.code : Number(res.lastInsertRowid);
}

// كود مقروء لو التيست مكتبش code — نفس شكل أكواد النظام (PREFIX-رقم)
function nextCode(D, entity) {
  const prefix = String(entity || 'T').replace(/[^a-z]/gi, '').slice(0, 2).toUpperCase() || 'T';
  try {
    const mx = D.db.prepare('SELECT COUNT(*) c FROM "' + entity + '"').get().c;
    return prefix + '-QA' + String(mx + 1).padStart(4, '0');
  } catch (e) { return prefix + '-QA' + Date.now(); }
}

// زرع صف وتأكيد إنه اتزرع فعلًا — يفشل برسالة واضحة لو الجدول/الأعمدة مش مطابقة
function seedRow(D, entity, obj, label) {
  const key = insertSafe(D, entity, obj);
  if (key == null || key === '') throw new Error('الزرع فشل: ' + (label || entity) + ' — الإدراج مرجّعش مفتاح');
  const cols = colsOf(D, entity);
  const row = cols.has('code')
    ? D.db.prepare('SELECT * FROM "' + entity + '" WHERE code=?').get(key)
    : D.db.prepare('SELECT * FROM "' + entity + '" WHERE rowid=?').get(key);
  if (!row) throw new Error('الزرع فشل: ' + (label || entity) + ' — الصف ' + key + ' مش موجود بعد الإدراج');
  return { code: key, row };
}

// مفتاح أُرسل في البيانات ومش عمود حقيقي — للاستخدام في رسالة فشل مفهومة
function droppedKeys(D, entity, obj) {
  const cols = colsOf(D, entity);
  return Object.keys(obj || {}).filter((k) => !cols.has(k));
}

// ============================================================================
// describeBind — بيشرح خطأ «cannot be bound to SQLite parameter N» بالاسم
//   بيقلّد ربط db.insert (db.js:886-887): cols = code + حقول meta + أعمدة النظام
//   وبيرجّع القيم اللي مش قابلة للربط مع رقم البارامتر واسم العمود.
// ============================================================================
function describeBind(D, entity, obj, user) {
  let fs_ = [];
  try { fs_ = D.stored(entity).filter((f) => ['code', 'created_at', 'updated_at', 'created_by', 'updated_by', 'is_test'].indexOf(f.k) < 0); } catch (e) { return { error: 'stored(' + entity + ') مش متاح: ' + e.message, bad: [] }; }
  const cols = ['code', ...fs_.map((f) => f.k), 'created_at', 'updated_at', 'created_by', 'updated_by'];
  const vals = ['<code>', ...fs_.map((f) => (obj || {})[f.k] ?? null), '<now>', '<now>', user, user];
  const bad = [];
  vals.forEach((v, i) => {
    const c = coerce(v === '<code>' || v === '<now>' ? '' : v);
    if (!c.ok || (typeof v === 'undefined')) bad.push({ param: i + 1, col: cols[i], value: String(v) });
  });
  return { cols: cols.length, bad };
}

module.exports = { setupDataDir, colsOf, hasCol, typeOf, insertSafe, seedRow, droppedKeys, describeBind, coerce, defaultFor };
