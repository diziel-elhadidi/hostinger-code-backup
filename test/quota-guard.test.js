'use strict';
// ============================================================================
// حارس الحصة: مايمسحش غير مخلفات التيست القديمة، ومايشتغلش قبل ٨٥٪
//   node test/quota-guard.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { shouldClean, pctOf, isCleanable, sweep } = require('../quotaguard');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

ok(shouldClean(90, 102, 85) === true, '٩٠ من ١٠٢ = نضّف');
ok(shouldClean(80, 102, 85) === false, '٨٠ من ١٠٢ = سيب');
ok(shouldClean(86.7, 102, 85) === true, 'الحد ٨٥٪ بالظبط');
ok(Math.round(pctOf(51, 102)) === 50, 'النسبة بتتحسب صح');
ok(isCleanable('restore-drill-x', 61, 60) === true, 'دريل قديم = ينضّف');
ok(isCleanable('restore-drill-x', 30, 60) === false, 'دريل جديد = يتساب (التيست شغال عليه)');
ok(isCleanable('gate-20260101', 400, 360) === true, 'نسخة بوابة قديمة = تنضّف');
ok(isCleanable('gate-20260101', 10, 360) === false, 'نسخة بوابة جديدة = تتساب');
ok(isCleanable('ops-data', 9999, 1) === false, 'الداتا عمرها ما تتمسح');
ok(isCleanable('private-backups-diziel', 9999, 1) === false, 'النسخ الاحتياطية عمرها ما تتمسح');
ok(isCleanable('nodejs', 9999, 1) === false, 'الكود عمره ما يتمسح');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qg-'));
fs.mkdirSync(path.join(tmp, 'restore-drill-old'));
fs.mkdirSync(path.join(tmp, 'restore-drill-new'));
fs.mkdirSync(path.join(tmp, 'keepme'));
const old = path.join(tmp, 'restore-drill-old');
fs.utimesSync(old, new Date(Date.now() - 7200e3), new Date(Date.now() - 7200e3));
const r = sweep(tmp, Date.now(), 60, 360);
ok(r.removed === 1, 'مسح واحد بس (القديم)', String(r.removed));
ok(!fs.existsSync(old), 'الدريل القديم اتمسح');
ok(fs.existsSync(path.join(tmp, 'restore-drill-new')), 'الدريل الجديد فضل');
ok(fs.existsSync(path.join(tmp, 'keepme')), 'المجلد اللي مش بتاعنا فضل');
fs.rmSync(tmp, { recursive: true, force: true });

console.log((fails ? '✗ ' : '✓ ') + checks + ' فحص، ' + fails + ' فشل');
process.exit(fails ? 1 : 0);
