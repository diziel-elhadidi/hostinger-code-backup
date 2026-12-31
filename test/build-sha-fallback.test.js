'use strict';
// test/build-sha-fallback.test.js — 2026-12-22
//   البند: برود بيتنشر بملفات من غير .git، فـ`git rev-parse HEAD` بيرجّع null
//   و`/api/health` بيفقد المصدر الوحيد المؤكد للكود الشغال.
//   الفحص بيحمي **ترتيب** سلسلة الاحتياط: git ← .deployed_commit ← .deployed_sha
//   والترتيب ده مقصود: .deployed_sha أثبت إنه بيكدب (فضل 6b9c387b بعد نشرة 6b4d42c0)،
//   فممنوع يبقى قبل .deployed_commit.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, label, extra) => { if (c) { pass++; console.log('✓ ' + label); } else { fail++; console.log('✗ ' + label + (extra === undefined ? '' : ' :: ' + JSON.stringify(extra))); } };

// ١) فيه سلسلة احتياط أصلاً
ok(/const BUILD_SHA = \(\(\) => \{/.test(SRC), 'BUILD_SHA معرّفة كسلسلة مش محاولة واحدة');
ok(/deployed_commit/.test(SRC), 'الاحتياطي الأول .deployed_commit موجود');
ok(/deployed_sha/.test(SRC), 'الاحتياطي الأخير .deployed_sha موجود');

// ٢) الترتيب: git قبل deployed_commit قبل deployed_sha
const iGit = SRC.indexOf("execSync('git rev-parse HEAD'");
const iCommit = SRC.indexOf("'.deployed_commit'");
const iSha = SRC.indexOf("'.deployed_sha'");
ok(iGit > 0 && iCommit > 0 && iSha > 0, 'التلات مسارات موجودة في الكود', { iGit, iCommit, iSha });
ok(iGit < iCommit, 'git rev-parse بيتجرب قبل .deployed_commit');
ok(iCommit < iSha, '.deployed_commit بيتجرب قبل .deployed_sha (اللي بيكدب)');

// ٣) بعد فشل git، الكود بيكمّل للملفات بدل ما يرجّع null على طول (ده اللي كان بيضيّع المصدر)
const iCatch = SRC.indexOf('} catch (e) {}', iGit);
const iEnd = SRC.indexOf('})();', iGit);
ok(iCatch > 0 && iEnd > iCatch && SRC.slice(iCatch, iEnd).indexOf('.deployed_commit') >= 0,
  'بعد فشل git بيكمّل لـ.deployed_commit مش بيرجّع null على طول');
const block = SRC.slice(iGit - 400, iSha + 400);

// ٤) القراءة بتقصّر لـ١٠ حروف زي باقي النظام
ok(/slice\(0, 10\)/.test(block), 'الرقم بيتقصّر لـ١٠ حروف (نفس شكل /api/health)');

console.log((fail ? '✗ FAILED' : '✓ OK') + ' — ' + pass + ' عدّوا · ' + fail + ' فشلوا');
process.exit(fail ? 1 : 0);
