'use strict';
// APPS-STORE-ONLY — أمر محمد ٣٠/١٢ ١٠:١٥: صفحة /apps بتعرض لينك Google Play لكل تطبيق
// (client · staff · partner) ومفيش أي APK مباشر من الموقع.
const named = require('./_named')('APPS-STORE-ONLY');
const fs = require('node:fs'), path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public/app.js'), 'utf8');
try {
  const a = src.indexOf('function appsSheet');
  const b = src.indexOf('function appsBtn', a);
  const sheet = a === -1 ? '' : src.slice(a, b === -1 ? a + 4000 : b);
  named.ok(sheet.length > 200, 'لقيت دالة appsSheet');
  named.ok(sheet.indexOf('APK[kind]') === -1, 'مفيش زرار APK في صفحة التحميل');
  named.ok(!/download:\s*''/.test(sheet), 'مفيش أي لينك تحميل ملف مباشر في صفحة التحميل');
  for (const pkg of ['app.diziel.client', 'app.diziel.staff', 'app.diziel.partner']) {
    named.ok(src.indexOf(pkg) !== -1, 'باكدج المتجر موجود: ' + pkg);
  }
  named.ok(/PLAY_STORE\[kind\]\s*\?/.test(sheet), 'لينك المتجر بيتعرض لكل تطبيق');
  named.done();
} catch (e) { named.ok(false, 'الفحص وقع', String(e && e.message || e)); named.done(); }
