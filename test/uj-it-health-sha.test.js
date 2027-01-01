'use strict';
// ============================================================================
// UJ-IT-7 · HEALTH-SHA-UNRELIABLE — /api/health لازم يقول الكوميت الشغّال فعلًا
// قبل: health.js كان بيقرا path.resolve(__dirname,'../../../.deployed_sha') — برّه الشجرة
//       (/home/.deployed_sha) — فـliveSha بيرجع null أو قيمة git من مجلد مش repo.
// بعد: مسار صريح من البيئة ← .deployed_sha في جذر الشجرة ← hbuilds/.deployed_sha ← المسار القديم،
//       وأي قيمة مش sha ست عشري بتترمي.
//   node test/uj-it-health-sha.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const ROOT = path.join(__dirname, '..');

delete process.env.DZ_DEPLOYED_SHA_FILE;
let H;
try { H = require('../health'); } catch (e) { console.log('✗ تحميل health.js فشل — ' + e.message); process.exit(1); }

const SHA = '279f8c6c11636b112ef8e65a534006d00a0e7b57';
const SHA2 = 'abcdef0123456789abcdef0123456789abcdef01';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-health-sha-'));
const hb = path.join(dir, 'hbuilds');
fs.mkdirSync(hb, { recursive: true });

// ---------- الواجهة ----------
ok(typeof H.shaCandidates === 'function', 'health.js بيصدّر shaCandidates');
ok(typeof H.readShaFile === 'function', 'health.js بيصدّر readShaFile');
ok(typeof H.readSha === 'function', 'health.js بيصدّر readSha');
if (typeof H.readSha !== 'function') { console.log('\nFAILS ' + fails + '/' + checks); process.exit(1); }

// ---------- القراءة من ملف ----------
ok(H.readShaFile(path.join(hb, '.deployed_sha')) === null, 'ملف مش موجود = null');
fs.writeFileSync(path.join(hb, '.deployed_sha'), SHA + '\n');
ok(H.readShaFile(path.join(hb, '.deployed_sha')) === SHA, 'بيقرا sha صحيح من الملف');
fs.writeFileSync(path.join(hb, '.deployed_sha'), '  ' + SHA + '  \n');
ok(H.readShaFile(path.join(hb, '.deployed_sha')) === SHA, 'بينضّف المسافات');
fs.writeFileSync(path.join(hb, '.deployed_sha'), '1.0.0\n');
ok(H.readShaFile(path.join(hb, '.deployed_sha')) === null, 'رقم إصدار مش sha = null');
fs.writeFileSync(path.join(hb, '.deployed_sha'), 'VERSION-2026-12-31\n');
ok(H.readShaFile(path.join(hb, '.deployed_sha')) === null, 'نص مش sha = null');
fs.writeFileSync(path.join(hb, '.deployed_sha'), SHA + '\n');

// ---------- الترتيب ----------
const cands = H.shaCandidates(dir);
ok(cands.indexOf(path.join(dir, 'hbuilds', '.deployed_sha')) >= 0, 'hbuilds/.deployed_sha من ضمن المسارات');
ok(cands.indexOf(path.join(dir, '.deployed_sha')) >= 0, 'جذر الشجرة من ضمن المسارات');
const hbAt = cands.indexOf(path.join(dir, 'hbuilds', '.deployed_sha'));
const oldAt = cands.findIndex((p) => /\.\.\/\.\.\/\.\.\/\.deployed_sha$/.test(p.replace(/\\/g, '/')) || p === path.resolve(dir, '../../../.deployed_sha'));
ok(oldAt === -1 || hbAt < oldAt, 'hbuilds بيتقرا قبل المسار القديم اللي بيطلع برّه الشجرة', 'hbuilds@' + hbAt + ' old@' + oldAt);
ok(path.resolve(dir, '../../../.deployed_sha') !== path.join(dir, '.deployed_sha'), 'المسار القديم فعلًا مختلف عن جذر الشجرة (سبب العيب)');

// ---------- السلوك ----------
ok(H.readSha(dir) === SHA, 'readSha بيرجّع sha من hbuilds لما مفيش غيره', String(H.readSha(dir)));
fs.writeFileSync(path.join(dir, '.deployed_sha'), '1.0.0\n');
ok(H.readSha(dir) === SHA, 'قيمة غلط في جذر الشجرة مش بتوقف القراءة', String(H.readSha(dir)));
fs.writeFileSync(path.join(dir, '.deployed_sha'), SHA2 + '\n');
ok(H.readSha(dir) === SHA2, 'جذر الشجرة له الأولوية على hbuilds لما الاتنين صح', String(H.readSha(dir)));
fs.rmSync(path.join(dir, '.deployed_sha'));
fs.rmSync(path.join(hb, '.deployed_sha'));
ok(H.readSha(dir) === null, 'مفيش ملفات = null (مش قيمة مخترعة)', String(H.readSha(dir)));

// ---------- المسار الصريح من البيئة ----------
const envFile = path.join(dir, 'explicit.sha');
fs.writeFileSync(envFile, SHA + '\n');
fs.writeFileSync(path.join(hb, '.deployed_sha'), SHA2 + '\n');
process.env.DZ_DEPLOYED_SHA_FILE = envFile;
ok(H.readSha(dir) === SHA, 'DZ_DEPLOYED_SHA_FILE بيتقدّم على أي ملف تاني', String(H.readSha(dir)));
delete process.env.DZ_DEPLOYED_SHA_FILE;
ok(H.readSha(dir) === SHA2, 'بعد شيل المتغيّر بيرجع للملف العادي', String(H.readSha(dir)));

// ---------- liveSha نفسه ----------
const live = H.liveSha();
ok(live === null || /^[0-9a-f]{7,40}$/i.test(String(live)), 'liveSha بيرجّع sha ست عشري أو null — مش نص غريب', String(live));
ok(H.BUILD_SHA === null || /^[0-9a-f]{7,40}$/i.test(String(H.BUILD_SHA)), 'BUILD_SHA نفس القاعدة', String(H.BUILD_SHA));

// ---------- مربوط بالرد ----------
const hsrc = fs.readFileSync(path.join(ROOT, 'health.js'), 'utf8');
ok(/^function serve\(ctx\)/m.test(hsrc) && /serve, collect, TH/.test(hsrc), 'health.js بيصدّر serve (نقطة /api/health)');
ok(/sha: \(function \(\) \{ const v = liveSha\(\);/.test(hsrc), 'الرد بياخد sha من liveSha مش من رقم ثابت');

fs.rmSync(dir, { recursive: true, force: true });
console.log('\nRESULT ' + (checks - fails) + '/' + checks + (fails ? ' FAILS=' + fails : ' ALL PASS'));
process.exit(fails ? 1 : 0);
