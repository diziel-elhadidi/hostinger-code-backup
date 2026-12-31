'use strict';
// assetv.js — بصمة نسخة الأصول (asset version).
// بتحسب رقم ١٠ حروف من محتوى الملفات الفعلية في قايمة release-files.json (مش من الهاشز المخزّنة،
// لأن المانيفست بيتحدّث وقت الريلِيز بس). server.js بيستخدمها في ?v= لكل الأصول.
// SCHEMA-FINGERPRINT (٢٩ ديسمبر ٢٠٢٦): schema.sql وschema-cols.json بقوا جوه القايمة — تغيير السكيما
//   بقى يغيّر البصمة، وقبل كده كان بيعدّي من غير ما أي حاجة تشوفه (٥٣٣ جدول ناقص على برود محدش شافهم).
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');

function hashFile(root, rel) {
  try { return crypto.createHash('sha1').update(fs.readFileSync(path.join(root, rel))).digest('hex'); } catch (e) { return null; }
}
function manifest(root) {
  try { const m = JSON.parse(fs.readFileSync(path.join(root || __dirname, 'release-files.json'), 'utf8')); return (m && m.hashes) || {}; } catch (e) { return {}; }
}
function manifestFiles(root) { return Object.keys(manifest(root)).sort(); }
function covers(root, rel) { return manifestFiles(root).includes(String(rel)); }
function compute(root) {
  const r = root || __dirname; const h = manifest(r); const files = Object.keys(h).sort();
  if (!files.length) return null;
  return crypto.createHash('sha1').update(files.map((f) => f + ':' + (hashFile(r, f) || h[f] || '')).join('|')).digest('hex').slice(0, 10);
}
module.exports = { compute, covers, manifest, manifestFiles, hashFile };
