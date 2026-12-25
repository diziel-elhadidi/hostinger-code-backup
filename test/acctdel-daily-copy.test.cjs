'use strict';
// test/acctdel-daily-copy.test.cjs — نسخة واحدة في اليوم، مش نسخة لكل نداء
const assert = require('assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-acctdel-'));
fs.writeFileSync(path.join(DIR, '.drill'), '1');
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
const BK = path.join(DIR, 'bk'); fs.mkdirSync(BK, { recursive: true });
process.env.DZ_ACCT_DEL_BACKUP_DIR = BK;
const AD = require('../accountdel');
const a = AD.backupNow('req1'), b = AD.backupNow('req2');
assert.strictEqual(a, b, 'نداءين في نفس اليوم لازم يرجّعوا نفس الملف: ' + a + ' != ' + b);
assert.ok(/acctdel-\d{4}-\d\d-\d\d\.db$/.test(a), 'اسم الملف لازم يكون باليوم: ' + a);
assert.strictEqual(AD.backupNow('manual-test'), a, 'الراوت اليدوي كمان لازم يرجّع نسخة اليوم');
const files = fs.readdirSync(BK).filter((x) => x.endsWith('.db'));
assert.strictEqual(files.length, 1, 'لازم ملف واحد بس في اليوم، لقيت ' + files.length);
console.log('OK ' + path.basename(a));
