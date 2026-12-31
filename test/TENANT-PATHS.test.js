'use strict';
// test/TENANT-PATHS.test.js — مسارات الشركات من الملفات = نفس مسارات envguard بالحرف
//   node test/TENANT-PATHS.test.js
//
// الملف ده هو شرط التحويل: envguard.js مابيتغيّرش قبل ما التيست ده يعدّي،
// وبعده بيتحول يقرا من tenantpaths.js في كوميت منفصل.

const path = require('node:path');
const fs = require('node:fs');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

const ROOT = path.join(__dirname, '..');
const TP = require('../tenantpaths');
const EG = require('../envguard');

// ١) مسارات ديزل من ملفها = ROOTS الحالية في envguard بالحرف
const egRoots = EG.ROOTS || {};
const fileRoots = TP.rootsFor('diziel') || {};
for (const env of Object.keys(egRoots)) {
  ok(fileRoots[env] === egRoots[env], 'مسار ' + env + ' مطابق لـenvguard', fileRoots[env] + ' ≠ ' + egRoots[env]);
}
for (const env of Object.keys(fileRoots)) {
  if (fileRoots[env]) ok(!!egRoots[env], 'envguard فيه مسار للبيئة ' + env);
}

// ٢) الحارس نفسه ما اتلمسش: لسه بيحمي، ولسه مش موصول بالطبقة
const egSrc = fs.readFileSync(path.join(ROOT, 'envguard.js'), 'utf8');
ok(/ROOTS\s*=\s*\{/.test(egSrc), 'envguard لسه فيه ROOTS زي ما هي (مفيش تحويل في الكوميت ده)');
ok(egSrc.indexOf('tenantpaths') === -1, 'envguard مش موصول بـtenantpaths لحد دلوقتي');

// ٣) حل المسار → الشركة
ok(TP.tenantOfPath(egRoots.test) === 'diziel', 'مسار التيست بيتحل على ديزل');
ok(TP.tenantOfPath(egRoots.dashboard + '/app.db') === 'diziel', 'ملف جوه مجلد البيانات بيتحل على ديزل');
ok(TP.tenantOfPath('/tmp/dz-test-x') === null, 'مسار برّه مجلدات الشركات مابيتحلش على شركة');
ok(TP.tenantOfPath('') === null, 'مسار فاضي مابيتحلش');

// ٤) شركة مجهولة مابترجعش مسارات مخترعة
ok(TP.rootsFor('nope') === null, 'شركة مش موجودة مابترجعش مسارات');

console.log((fails ? '✗ فشل ' : '✓ نجح ') + (checks - fails) + ' · فشل ' + fails);
process.exit(fails ? 1 : 0);
