'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const D = path.join(ROOT, '..', 'restore-drill-archtest');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };
try {
  fs.rmSync(D, { recursive: true, force: true });
  fs.mkdirSync(path.join(D, 'files'), { recursive: true });
  fs.writeFileSync(path.join(D, '.drill'), '');
  fs.copyFileSync(path.join(ROOT, '..', 'ops-data', 'app.db'), path.join(D, 'app.db'));
  fs.writeFileSync(path.join(D, 'files', 'x.txt'), 'hello');
  process.env.DATA_DIR = D;
  process.env.DZ_ARCHIVE_HOUR = '0';
  const A = require(path.join(ROOT, 'backuparchive'));
  (async () => {
    const r1 = await A.dailyTick();
    ok('ناقص + عدت الساعة = بيبني', r1.built === true, JSON.stringify(r1));
    const r2 = await A.dailyTick();
    ok('موجود النهاردة = بيتخطى', r2.built === false && r2.reason === 'exists', JSON.stringify(r2));
    process.env.DZ_ARCHIVE_HOUR = '23';
    const r3 = await A.dailyTick();
    ok('قبل الساعة = مبنيش', r3.built === false, JSON.stringify(r3));
    fs.rmSync(D, { recursive: true, force: true });
    console.log('daily-archive: ' + pass + ' pass, ' + fail + ' fail');
    process.exit(fail ? 1 : 0);
  })();
} catch (e) { console.log('SETUP_FAIL ' + e.message); process.exit(1); }
