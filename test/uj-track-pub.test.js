'use strict';
// UJ-TRACK-PUB — رقم التتبع العام ثابت ومقروء (اللينك اللي بيتبعت للعميل كان بيرد ٤٠٤).
// السلوك المتوقع: رقم واحد لكل نقلة، بيتخزن، ونفس الرقم بيرجع في كل نداء — مش بيتولّد من جديد.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-g3btrack-'));
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const party = D.insert('parties', { name: 'عميل التتبع', type: 'عميل مباشر', phone: '01000000401', approval: 'معتمد' }, 'test');
const offer = D.insert('offers', { client: party, status: 'تم التسليم', from_place: 'العاشر', to_place: 'القاهرة', tons: 10, truck_type: 'تريلا' }, 'test');
const op = D.insert('operations', { offer: offer, client: party, status: 'في الطريق' }, 'test');
const PT = require('../pubtrack');
ok(typeof PT.ensureTrackNo === 'function', 'دالة إصدار رقم التتبع موجودة');
const a = PT.ensureTrackNo(op);
ok(/^DZ[A-Z0-9]{10}$/.test(String(a || '')), 'الرقم بصيغة DZ + ١٠ حروف', a);
const b = PT.ensureTrackNo(op);
ok(a === b, 'نفس الرقم بيرجع في النداء التاني (ثابت)', { a, b });
const row = D.db.prepare('SELECT track_no FROM operations WHERE code=?').get(op);
ok(row && row.track_no === a, 'الرقم متخزن على النقلة', row);
ok(a !== String(op), 'الرقم مش كود النقلة الداخلي');
console.log((fail ? 'FAIL' : 'PASS') + ' ' + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
