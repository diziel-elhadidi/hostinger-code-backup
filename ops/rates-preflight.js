'use strict';
// ============================================================================
// ops/rates-preflight.js — فحص **قبل** النشر: مفاتيح النسب موجودة في إعدادات البيئة؟
//
// السبب (قرار main ٣١ ديسمبر ٢٠٢٦): الكود بقى مابيرجعش لرقم افتراضي — إعداد ناقص =
// RATES-NOT-CONFIGURED. لو الفحص ده جرى بعد النشر، التسعير كله بيقف على برود.
// فالبوابة بتشغّله **قبل** الفليب، وأي مفتاح ناقص = ممنوع النشر.
//
// الاستخدام:
//   node ops/rates-preflight.js --db /path/app.db
//   node ops/rates-preflight.js --data-dir /path/to/data
//   DATA_DIR=/path node ops/rates-preflight.js
// كود الخروج: ٠ = كل المفاتيح موجودة · ١ = ناقص · ٢ = مفيش قاعدة
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

const REQUIRED = ['truck_pct', 'agent_commission_pct', 'diesel_client_pct', 'diesel_truck_pct'];
// القيم القديمة: موجودة بس معناها اتغيّر — تحذير مش نجاح صامت
const STALE = { diesel_pct: [0.18, 0.20, 0.08], diesel_client_pct: [0.08], diesel_truck_pct: [0.08] };

function arg(name, def) { const i = process.argv.indexOf('--' + name); if (i < 0) return def; const v = process.argv[i + 1]; return v && !v.startsWith('--') ? v : true; }

function dbPath() {
  const d = arg('db', null); if (d && d !== true) return String(d);
  const dir = arg('data-dir', null) || process.env.DATA_DIR || null;
  if (dir && dir !== true) return path.join(String(dir), 'app.db');
  return null;
}

function readSettings(file) {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(file, { readOnly: true });
  const out = {};
  for (const r of db.prepare('SELECT k,v FROM settings').all()) {
    try { out[r.k] = JSON.parse(r.v); } catch (e) { out[r.k] = r.v; }
  }
  return out;
}

function check(file) {
  const s = readSettings(file);
  const missing = REQUIRED.filter((k) => s[k] == null || s[k] === '');
  const stale = [];
  for (const k of Object.keys(STALE)) {
    const v = Number(s[k]);
    if (s[k] != null && STALE[k].some((x) => Math.abs(x - v) < 1e-9)) stale.push({ key: k, value: v });
  }
  return { ok: missing.length === 0, missing, stale };
}

function main() {
  const file = dbPath();
  if (!file) { console.error('RATES-PREFLIGHT  لازم --db أو --data-dir أو DATA_DIR'); return 2; }
  if (!fs.existsSync(file)) { console.error('RATES-PREFLIGHT  مفيش قاعدة على ' + file); return 2; }
  let r;
  try { r = check(file); } catch (e) { console.error('RATES-PREFLIGHT  فشل قراءة الإعدادات: ' + e.message); return 2; }
  for (const st of r.stale) console.log('RATES-PREFLIGHT  تحذير: ' + st.key + ' = ' + st.value + ' (قيمة الموديل القديم — الجدول الجديد غيرها)');
  if (!r.ok) { console.error('RATES-PREFLIGHT  FAIL: مفاتيح ناقصة في الإعدادات: ' + r.missing.join(' · ') + ' — النشر ممنوع قبل تسجيلها.'); return 1; }
  console.log('RATES-PREFLIGHT  OK: ' + REQUIRED.join(' · ') + ' موجودة.');
  return 0;
}

if (require.main === module) process.exit(main());
module.exports = { REQUIRED, STALE, check, readSettings, main };
