'use strict';
// TRACK-PUBLIC-LINK-DECISION — قرار محمد ٢٦ ديسمبر ٦:٣٤ م: التتبع العام بلينك يفضل شغال.
// القياس: اللينك بيرد بالحالة والمرحلة والموقع، ومايطلّعش اللوحة ولا السعر ولا تليفون السواق ولا شاشة داخلية.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const DIR = path.join(os.homedir(), '.dz-test-publink');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) { }
const D = require('../db'); const PT = require('../pubtrack');
let ok = 0, bad = 0;
const t = (n, c, x) => { if (c) { ok++; console.log('✓ ' + n); } else { bad++; console.log('✗ ' + n + (x ? ' :: ' + String(x).slice(0, 160) : '')); } };
const db = D.db;
db.exec('CREATE TABLE IF NOT EXISTS track_points (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT, lat REAL, lng REAL, acc REAL, speed REAL, ts INTEGER)');
for (const c of ['to_place', 'from_place', 'is_test', 'client_price', 'supplier_price', 'truck', 'driver']) { try { db.exec('ALTER TABLE operations ADD COLUMN ' + c + ' TEXT'); } catch (e) { } }
db.prepare("INSERT INTO operations(code,status,approval,from_place,to_place,client_price,supplier_price,truck,driver) VALUES('OP-PUB-1','في الطريق','معتمد','القاهرة','أسيوط','25000','18000','س ط ص 9876','DRV-2')").run();
try { db.prepare("INSERT INTO drivers(code,name) VALUES('DRV-2','سيد إبراهيم')").run(); } catch (e) { }
db.prepare('INSERT INTO track_points(operation,lat,lng,acc,speed,ts) VALUES(?,?,?,?,?,?)').run('OP-PUB-1', 27.18, 31.18, 10, 0, Date.now() - 5 * 60000);
const no = PT.ensureTrackNo('OP-PUB-1');
const d = PT.payload(no);
const flat = JSON.stringify(d || {});
t('TRACK-PUBLIC-LINK-DECISION · اللينك العام بيرد بالبيانات', !!d && d.track_no === no, flat.slice(0, 120));
t('TRACK-PUBLIC-LINK-DECISION · الحالة والمرحلة ظاهرين', !!d && !!d.status && !!d.stage, d && d.stage);
t('TRACK-PUBLIC-LINK-DECISION · آخر موقع ظاهر', !!d && !!d.last_position, flat.slice(0, 120));
t('TRACK-PUBLIC-LINK-DECISION · مفيش سعر ولا مبلغ ولا تكلفة', !/price|amount|cost|margin|invoice|total/i.test(flat), null);
t('TRACK-PUBLIC-LINK-DECISION · مفيش تليفون سواق', !/\b01\d{9}\b/.test(flat) && !/phone|mobile/i.test(flat), null);
t('TRACK-PUBLIC-LINK-DECISION · كود النقلة الداخلي ما بيفتحش التتبع', PT.payload('OP-PUB-1') === null, null);
t('TRACK-PUBLIC-LINK-DECISION · رقم غلط بيرد فاضي', PT.payload('DZ0000000000') === null, null);
console.log('\nالنتيجة: نجح ' + ok + ' · فشل ' + bad);
process.exit(bad ? 1 : 0);
