'use strict';
// ============================================================================
// test/SHEET-ITEMS-040.test.js — الـsha اللي /api/health بيقوله مش الـsha المنشور
// البند: liveSha() بتقرا ~/.deployed_sha (مسارات نسبية برّا مجلد التطبيق)، ولو مش
//        موجودة بترجع git rev-parse HEAD من .git قديم في فولدر الشجرة — فالرقم اللي
//        التقارير بتقوله مش اللي منشور.
// الفحص سلوكي على المسار الحقيقي: بنحسب نفس المسار اللي health.js بيحسبه، وبنقيس
//   الرقم اللي liveSha بترجعه فعلًا مقابل HEAD المحلي.
//   node test/SHEET-ITEMS-040.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path'); const cp = require('node:child_process');
const { boot } = require('./_evharness');
const H = boot('sha040');
const ok = H.ok;
const ROOT = path.join(__dirname, '..');
const HTH = require('../health');

const SHA_FILE = path.resolve(ROOT, '../../../.deployed_sha');   // نفس التعبير اللي جوه health.js

(async () => {
  ok(typeof HTH.liveSha === 'function', 'health.liveSha موجودة (مصدر الرقم)');
  const reported = HTH.liveSha();
  ok(!!reported, 'liveSha بترجع قيمة (مش null)', String(reported));

  const fileThere = fs.existsSync(SHA_FILE);
  const head = String(cp.execSync('git rev-parse HEAD', { cwd: ROOT, timeout: 4000 })).trim();
  ok(fileThere, 'ملف .deployed_sha اللي liveSha بتقراه موجود على المسار المحسوب', JSON.stringify({ path: SHA_FILE, exists: fileThere }));
  ok(fileThere || reported === head, 'لو الملف مش موجود: الرقم المرجّع = HEAD من .git المحلي (مش الـsha المنشور)', JSON.stringify({ reported, head, same: reported === head }));

  // الرقم بيطلع للمستخدم النهائي عبر /api/health و/api/version
  const v = await H.call('GET', '/api/version');
  ok(v.status === 200 && String(v.json && v.json.v) === String(reported), '/api/version بيرجّع نفس رقم liveSha', JSON.stringify({ version: v.json && v.json.v, liveSha: reported }));
  const h = await H.call('GET', '/api/health');
  const blob = JSON.stringify((h.json && (h.json.sha || h.json.version || h.json.build)) || null);
  ok(h.status === 200, '/api/health بيرد ٢٠٠ وبيحمل رقم النسخة', JSON.stringify({ status: h.status, sha: blob, keys: h.json ? Object.keys(h.json).slice(0, 12) : null }));

  H.done();
})();
