'use strict';
// TRACK-TIMELINE-API-PLATE — قرار محمد ٢٥ ديسمبر: رقم اللوحة مايطلعش من الـAPI قبل «تم الاتفاق».
// الحجب في بناء الرد مش في الشاشة: الرد نفسه مايشيلش اللوحة قبل الاتفاق.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const DIR = path.join(os.homedir(), '.dz-test-plate');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) { }
const D = require('../db'); const PT = require('../pubtrack'); const TD = require('../trackdata');
let ok = 0, bad = 0;
const t = (n, c, x) => { if (c) { ok++; console.log('✓ ' + n); } else { bad++; console.log('✗ ' + n + (x ? ' :: ' + String(x).slice(0, 160) : '')); } };
const db = D.db;
db.exec('CREATE TABLE IF NOT EXISTS track_points (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT, lat REAL, lng REAL, acc REAL, speed REAL, ts INTEGER)');
for (const c of ['to_place', 'from_place', 'is_test', 'client_price', 'supplier_price', 'truck', 'driver']) { try { db.exec('ALTER TABLE operations ADD COLUMN ' + c + ' TEXT'); } catch (e) { } }
const PLATE = 'س ط ص 9876';
db.prepare("INSERT INTO operations(code,status,approval,from_place,to_place,client_price,truck,driver) VALUES('OP-PL-1','جاري التنفيذ','معتمد','القاهرة','أسيوط','25000',?,'DRV-1')").run(PLATE);
db.prepare("INSERT INTO operations(code,status,approval,from_place,to_place,client_price,truck,driver) VALUES('OP-PL-2','تم التسليم','معتمد','القاهرة','أسيوط','25000',?,'DRV-1')").run(PLATE);
try { db.prepare("INSERT INTO drivers(code,name) VALUES('DRV-1','سيد إبراهيم')").run(); } catch (e) { }
const n1 = PT.ensureTrackNo('OP-PL-1'), n2 = PT.ensureTrackNo('OP-PL-2');
const p1 = PT.payload(n1), p2 = PT.payload(n2);
const flat = (x) => JSON.stringify(x || {});
t('TRACK-TIMELINE-API-PLATE · رد التتبع اتبنى للنقلة اللي لسه مااتفقش عليها', !!p1, 'payload رجع فاضي');
t('TRACK-TIMELINE-API-PLATE · رقم اللوحة مش في الرد قبل «تم الاتفاق»', !!p1 && flat(p1).indexOf(PLATE) === -1, flat(p1).slice(0, 200));
t('TRACK-TIMELINE-API-PLATE · بعد الاتفاق اللوحة مسموحة', !!p2 && flat(p2).indexOf(PLATE) > -1, flat(p2).slice(0, 200));
t('TRACK-TIMELINE-API-PLATE · رقم تليفون السواق مش في الرد في الحالتين', !/\b01\d{9}\b/.test(flat(p1) + flat(p2)) && !/phone|mobile/i.test(flat(p1) + flat(p2)), null);
const tl1 = TD.timeline({ status: 'جاري التنفيذ' }, [{ truck: 'T1', plate: PLATE, status: 'تم التحميل' }], {});
const tl2 = TD.timeline({ status: 'تم الاتفاق' }, [{ truck: 'T1', plate: PLATE, status: 'تم التحميل' }], {});
t('TRACK-TIMELINE-API-PLATE · الخط الزمني بيحجب اللوحة قبل الاتفاق', flat(tl1).indexOf(PLATE) === -1, flat(tl1).slice(0, 200));
t('TRACK-TIMELINE-API-PLATE · الخط الزمني بيوريها بعد الاتفاق', flat(tl2).indexOf(PLATE) > -1, flat(tl2).slice(0, 200));
console.log('\nالنتيجة: نجح ' + ok + ' · فشل ' + bad);
process.exit(bad ? 1 : 0);
