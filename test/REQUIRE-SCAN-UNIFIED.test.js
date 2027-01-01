'use strict';
// ============================================================================
// REQUIRE-SCAN-UNIFIED.test.js — فحص واحد للـrequire النسبي، مش اتنين
//   كان فيه: ops/preflight-requires.js (بيمشي الشجرة بـregex، بيحسب الكومنتات ⇒ فشل كاذب)
//   وops-tools/disk-require-check.js (سكانر صح، بيتنادى على ملفات). اتوحّدوا على ops/require-scan.js.
//   الفحص ده: (١) الاستخراج بيفهم الكومنتات والنصوص، (٢) الاتنين بيحكموا نفس الحكم على نفس الشجرة،
//   (٣) مفيش نسخة تانية من المنطق.
//   التشغيل: node test/REQUIRE-SCAN-UNIFIED.test.js
// ============================================================================
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('node:child_process');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + String(x).slice(0, 240) : ''))); };
const S = require(path.join(ROOT, 'ops', 'require-scan.js'));

// ١) الكومنتات والنصوص
t('١) require جوه كومنت سطر مش استدعاء', S.findRequires("// require('./x')\nconst a = 1;\n").length === 0);
t('٢) require جوه كومنت بلوك مش استدعاء', S.findRequires("/* require('./x')\n require('./y') */\n").length === 0);
t('٣) require جوه نص (subprocess) مش استدعاء', S.findRequires('spawn(process.execPath, ["-e", "require(\'./db\')"]);').length === 0);
t('٤) الاستدعاء الحقيقي بيتقرا', JSON.stringify(S.findRequires("const a = require('./b');")) === JSON.stringify(['./b']));
t('٥) المسار المتغير require(\'./\' + n) مش ملف ثابت', S.findRequires("const a = require('./' + n);").length === 0);
t('٦) require لمكتبة (مش نسبي) مش موضوعنا', S.findRequires("const fs = require('node:fs');").length === 0);

// ٢) الحكم على شجرة حقيقية — الاتنين بنفس النتيجة
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'reqscan-'));
fs.writeFileSync(path.join(T, 'b.js'), 'module.exports = 1;\n');
fs.writeFileSync(path.join(T, 'a.js'), "const b = require('./b');\nconst c = require('./c');\n// require('./commented-out')\n");
const pre = spawnSync(process.execPath, [path.join(ROOT, 'ops', 'preflight-requires.js'), T], { encoding: 'utf8' });
const disk = spawnSync(process.execPath, [path.join(ROOT, 'ops-tools', 'disk-require-check.js'), T, 'a.js'], { encoding: 'utf8' });
const preOut = (pre.stdout || '') + (pre.stderr || ''), diskOut = (disk.stdout || '') + (disk.stderr || '');
t('٧) البوابة الشاملة بتلقط الناقص الحقيقي بس (مش الكومنت)', pre.status === 1 && /MISSING a\.js → \.\/c/.test(preOut) && !/commented-out/.test(preOut), preOut.slice(0, 200));
t('٨) فحص الملفات بيدي نفس الحكم بالحرف', disk.status === 1 && /DISK_REQUIRE_MISSING a\.js -> \.\/c/.test(diskOut) && !/commented-out/.test(diskOut), diskOut.slice(0, 200));
t('٩) الاتنين عدّوا نفس عدد الاستدعاءات (2: b وc)', /requires=2 /.test(preOut) && /requires=2 /.test(diskOut), { pre: preOut.split('\n')[0], disk: diskOut.trim() });

// ٣) مفيش نسخة تانية من منطق الاستخراج
const preSrc = fs.readFileSync(path.join(ROOT, 'ops', 'preflight-requires.js'), 'utf8');
const diskSrc = fs.readFileSync(path.join(ROOT, 'ops-tools', 'disk-require-check.js'), 'utf8');
t('١٠) الاتنين بيستخدموا ops/require-scan.js', /require\('\.\/require-scan'\)/.test(preSrc) && /require\('\.\.\/ops\/require-scan'\)/.test(diskSrc));
t('١١) مفيش نسخة تانية من الدالة (findRequires) فيهم', !/function findRequires/.test(preSrc) && !/function findRequires/.test(diskSrc));

// ٤) الشجرة الحقيقية عدّت بالفحص الموحّد
const real = spawnSync(process.execPath, [path.join(ROOT, 'ops', 'preflight-requires.js'), ROOT], { encoding: 'utf8' });
t('١٢) الشجرة الحالية: صفر require مفقود', /PREFLIGHT_OK/.test(real.stdout || ''), (real.stdout || '').split('\n').slice(0, 4).join(' | '));

fs.rmSync(T, { recursive: true, force: true });
console.log('\nREQUIRE-SCAN-UNIFIED: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
