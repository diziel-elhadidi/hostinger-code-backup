'use strict';
// ============================================================================
// auditfail.js — أي فشل في سجل الحركة/التدقيق بيتكتب في ملف، مش يضيع في catch فاضي.
// 2026-12-23 (أمر main، عيلة AUDIT-FALLBACK): إقرار عهدة أو تفويض بيتكتب في القاعدة
// وسطر تدقيقه بيتبلع — يعني التزام مالي من غير أثر. الفشل دلوقتي بيروح
// `audit-fallback.log` جنب قاعدة البيانات، ولو الملف نفسه فشل بيروح stderr.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

function dir() {
  if (process.env.DATA_DIR) return String(process.env.DATA_DIR);
  try { const D = require('./db'); if (D && D.DATA_DIR) return String(D.DATA_DIR); } catch (e) {}
  return path.join(__dirname, 'data');
}
function file() { return path.join(dir(), 'audit-fallback.log'); }

function write(meta, err) {
  const m = meta || {};
  const line = JSON.stringify(Object.assign({ at: new Date().toISOString(), source: 'audit' }, m, { error: String((err && err.message) || err || 'فشل السجل') }));
  try { fs.mkdirSync(dir(), { recursive: true }); fs.appendFileSync(file(), line + '\n'); }
  catch (e) { try { process.stderr.write('auditfail: ' + line + '\n'); } catch (x) {} }
  return line;
}

module.exports = { write, file, dir };
