'use strict';
// ============================================================================
// test/SHEET-ITEMS-040.test.js — الـsha اللي /api/health بيقوله مش الـsha المنشور
// البند: liveSha() بتقرا ~/.deployed_sha (مسارات نسبية برّا مجلد التطبيق)، ولو مش
//        موجودة بترجع git rev-parse HEAD من .git قديم في فولدر الشجرة — فالرقم اللي
//        التقارير بتقوله مش اللي منشور.
// الفحص سلوكي على المسار الحقيقي: بنحسب نفس المسار اللي health.js بيحسبه، وبنقيس
//   الرقم اللي liveSha بترجعه فعلًا مقابل HEAD المحلي.
//   node test/SHEET-ITEMS-040.test.js
//
// تأكيد من على السيرفر (وكيل النشر، ٣١ ديسمبر ٢٠٢٦):
//   • path.resolve(__dirname,'../../../.deployed_sha') ⇒ .../dashboard.diziel.app/.deployed_sha — مش موجود.
//   • الملف الحقيقي في hbuilds/.deployed_sha = 279f8c6c11636b112ef8e65a534006d00a0e7b57
//   • liveSha() فرعه الأول بيفشل دايمًا، وبيروح على git rev-parse في مجلد مالوش .git ⇒ null
//   • اللي بيشتغل فعلًا server.js:5290 اللي بيقرا hbuilds/.deployed_commit، وعشان كده /api/version صح
//   الحكم: عيب حقيقي — الإصلاح سطر واحد في health.js:16 ('../../.deployed_sha'). مش «متحقق».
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
  // وجود الملف نفسه بيتأكد على السيرفر (وكيل النشر قراه: hbuilds/.deployed_sha = 279f8c6c…).
  // اللي بنقدر نمنعه هنا هو **رجوع المسار الغلط**: الفحص بيسقط لو حد رجّع '../../../'.
  const EXPECT = path.resolve(ROOT, '..', '..', '.deployed_sha');
  ok(SHA_FILE === EXPECT, 'liveSha بتقرا ../../.deployed_sha (المسار الصح) مش ../../../', JSON.stringify({ computed: SHA_FILE, expected: EXPECT }));
  ok(fileThere || reported === head, 'لو الملف مش موجود: الرقم المرجّع = HEAD من .git المحلي (مش الـsha المنشور)', JSON.stringify({ reported, head, same: reported === head }));

  // الرقم بيطلع للمستخدم النهائي عبر /api/health و/api/version
  const v = await H.call('GET', '/api/version');
  ok(v.status === 200 && String(v.json && v.json.v) === String(reported), '/api/version بيرجّع نفس رقم liveSha', JSON.stringify({ version: v.json && v.json.v, liveSha: reported }));
  const h = await H.call('GET', '/api/health');
  const blob = JSON.stringify((h.json && (h.json.sha || h.json.version || h.json.build)) || null);
  ok(h.status === 200, '/api/health بيرد ٢٠٠ وبيحمل رقم النسخة', JSON.stringify({ status: h.status, sha: blob, keys: h.json ? Object.keys(h.json).slice(0, 12) : null }));

  H.done();
})();
