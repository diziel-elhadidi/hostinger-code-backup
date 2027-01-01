#!/usr/bin/env node
'use strict';
// ops-tools/disk-require-check.js — فحص القرص بعد الـcheckout: كل require نسبي في الملفات المحددة
// لازم له ملف موجود.
// ٢ يناير ٢٠٢٧ (تنضيف الكود): المنطق اتحوّل لـops/require-scan.js — نسخة واحدة يستخدمها هو
// وops/preflight-requires.js. قبل كده كان فيه نسختين من نفس الفحص، وواحدة منهم (preflight) كانت
// بتغلط على الكومنتات.
// الاستخدام: node ops-tools/disk-require-check.js <root> <file...>
const path = require('path');
const { checkFiles } = require('../ops/require-scan');
const ROOT = path.resolve(process.argv[2] || '.');
const files = process.argv.slice(3).filter(Boolean);
const r = checkFiles(ROOT, files);
let missing = 0;
for (const m of r.missing) {
  if (m.spec === '(الملف نفسه مش موجود)') { console.log('DISK_FILE_MISSING ' + m.file); missing++; continue; }
  console.log('DISK_REQUIRE_MISSING ' + m.file + ' -> ' + m.spec); missing++;
}
console.log('DISK_REQUIRE_CHECK files=' + files.length + ' requires=' + r.checked + ' missing=' + missing);
process.exit(missing ? 1 : 0);
