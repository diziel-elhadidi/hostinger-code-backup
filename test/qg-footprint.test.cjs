'use strict';
// test/qg-footprint.test.cjs — الحارس بيعدّ النسخ ويحذّر، والاستثناء بالقايمة مش بالاسم
const assert = require('assert');
const QG = require('../quotaguard');
assert.strictEqual(typeof QG.backupFootprint, 'function', 'لازم backupFootprint تكون موجودة');
const bf = QG.backupFootprint();
assert.ok(bf && typeof bf.total_mb === 'number' && bf.total_mb >= 0, 'بصمة النسخ لازم ترجّع total_mb');
assert.ok(Array.isArray(bf.rows) && bf.rows.length >= 6, 'لازم صف لكل مسار نسخ');
assert.ok(bf.rows.every((r) => typeof r.path === 'string' && typeof r.mb === 'number'), 'كل صف: path + mb');
assert.strictEqual(QG.isProtectedName('private-backups-diziel'), true, 'private-backups-diziel محمي');
assert.strictEqual(QG.isProtectedName('account-deletions'), false, 'account-deletions مش محمي');
assert.strictEqual(QG.isProtectedName('my-backup-folder'), false, 'اسم فيه backup بس مش نسخة شرعية = مش محمي');
assert.strictEqual(QG.isProtectedName('Diziel-backup-auto-2026-12-25-1640.dzbk'), true, 'النسخة الليلية الشرعية محمية');
assert.strictEqual(QG.isProtectedName('app.db'), true, 'الداتابيز محمية');
console.log('OK footprint=' + bf.total_mb + 'MB rows=' + bf.rows.length);
