'use strict';
// ============================================================================
// DRIVER-CUSTODY-ACK-MISSING — الإقرار المزدوج على العهدة
//   node test/custody-ack-double.test.js
//
// البند: بوابة العهدة في مسار السواق (driver.js:238) بتنادي custodyack.bothOk،
// وكان في شك إن الإقرار الحقيقي بيتخزن في مكان تاني فالبوابة بتفضل مقفولة.
// التيست بيسجّل الإقرارين من الموديول الحقيقي (custodyack.clientAck/driverAck)
// ويتأكد إن bothOk بيقراهم فعلاً، وإن المسار بيرفض قبلهم وبعديهم.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-custody');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const C = require('../custodyack');

const mkUser = (username, role, party) => {
  const h = D.hashPw('Pass!2026xxxxxx');
  return Number(D.db.prepare("INSERT INTO users(username,salt,hash,role,active,created_at,party) VALUES(?,?,?,?,1,?,?)")
    .run(username, h.salt, h.hash, role, new Date().toISOString(), party || null).lastInsertRowid);
};
const PARTY = D.insert('parties', { name: 'عميل العهدة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000801', is_test: 0 }, 'test');
const CLIENT_ID = mkUser('cust-client', 'client', PARTY);
const DRV = D.insert('drivers', { name: 'سواق العهدة', phone: '01000000802', status: 'نشط', approval: 'معتمد', license_no: 'L-8', license_exp: '2030-01-01', is_test: 0 }, 'test');
const DRV_ID = mkUser('cust-driver', 'driver', null);
D.db.prepare('UPDATE drivers SET user_id=? WHERE code=?').run(DRV_ID, DRV);
const TR = D.insert('trucks', { head_plate: 'س ع ه 8001', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test');
const { ST } = require('../statuses');
const OFF = D.insert('offers', { client: PARTY, from_place: 'القاهرة', to_place: 'جدة', cargo: 'بضاعة', tons: 20, price: 50000, status: 'تم اتفاق', approval: 'معتمد', date: '2026-12-20', is_test: 0 }, 'test');
const OP = D.insert('operations', { truck: TR, driver: DRV, offer: OFF, start_date: '2026-12-20', status: 'جاري التنفيذ', approval: 'معتمد', has_custody: ST.YES, is_test: 0 }, 'test');
const opRow = () => D.db.prepare('SELECT * FROM operations WHERE code=?').get(OP);
const CLIENT = { id: CLIENT_ID, username: 'cust-client', role: 'client', party: PARTY };
const DRIVER = { id: DRV_ID, username: 'cust-driver', role: 'driver' };

t('قبل أي إقرار: البوابة مقفولة والناقص «الطرفين»', () => {
  const o = opRow();
  ok(C.custodyRequired(o) === true, 'العهدة مش مطلوبة على النقلة');
  ok(C.bothOk(o) === false, 'البوابة مفتوحة قبل الإقرار');
  ok(C.missingSide(o) === 'الطرفين', 'الناقص غلط: ' + C.missingSide(o));
});

t('الإقرار قبل الوصول للتحميل مرفوض ٤٠٩', () => {
  let e = null; try { C.clientAck({ op: OP, user: CLIENT }); } catch (x) { e = x; }
  ok(e && e.status === 409, 'الإقرار المبكر عدّى أو رمى ' + (e && e.status));
});

t('بعد الوصول للتحميل: إقرار العميل بيتسجل والباقي «السواق»', () => {
  D.db.prepare('UPDATE operations SET load_arrived_at=? WHERE code=?').run(new Date().toISOString(), OP);
  const r = C.clientAck({ op: OP, user: CLIENT, note: 'دفعت العهدة' });
  ok(r.ok === true, 'إقرار العميل فشل');
  ok(r.client_ok === true, 'العميل مش متسجل');
  ok(r.both === false, 'الاتنين اتسجلوا من إقرار واحد');
  ok(C.missingSide(opRow()) === 'السواق', 'الناقص غلط بعد إقرار العميل: ' + C.missingSide(opRow()));
  ok(C.bothOk(opRow()) === false, 'البوابة اتفتحت بإقرار العميل لوحده');
});

t('إقرار السواق من غير نسخة النص وبصمتها مرفوض ٤٠٠', () => {
  let e = null; try { C.driverAck({ op: OP, user: DRIVER }); } catch (x) { e = x; }
  ok(e && e.status === 400, 'إقرار بلا نص عدّى أو رمى ' + (e && e.status));
});

t('إقرار السواق بنص غلط مرفوض ٤٠٩', () => {
  let e = null; try { C.driverAck({ op: OP, user: DRIVER, text_version: 'v0', text_hash: 'deadbeef' }); } catch (x) { e = x; }
  ok(e && e.status === 409, 'النص الغلط عدّى أو رمى ' + (e && e.status));
});

t('إقرار السواق بنسخة النص الصح بينجح والباب بيتفتح', () => {
  const info = C.ackTextInfo ? C.ackTextInfo() : null;
  const ver = (info && info.version) || C.ACK_TEXT_VERSION;
  const hash = C.ackTextHash();
  const r = C.driverAck({ op: OP, user: DRIVER, text_version: ver, text_hash: hash });
  ok(r.ok === true, 'إقرار السواق فشل');
  const o = opRow();
  ok(C.state(o).client_ok && C.state(o).driver_ok, 'الطرفين مش مسجلين');
  ok(C.bothOk(o) === true, 'البوابة لسه مقفولة بعد الإقرارين');
  ok(C.missingSide(o) === null || C.missingSide(o) === undefined || C.missingSide(o) === '', 'الناقص لسه بيتقال: ' + C.missingSide(o));
});

t('إقرار تاني لنفس الطرف مرفوض ٤٠٩ (مفيش تكرار)', () => {
  let e = null; try { C.clientAck({ op: OP, user: CLIENT }); } catch (x) { e = x; }
  ok(e && e.status === 409, 'التكرار عدّى أو رمى ' + (e && e.status));
});

t('نقلة من غير عهدة: البوابة مفتوحة والإقرار مرفوض ٤٠٠', () => {
  const TR2 = D.insert('trucks', { head_plate: 'س ع ه 8002', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test');
  const OP2 = D.insert('operations', { truck: TR2, driver: DRV, offer: OFF, start_date: '2026-12-21', status: 'جاري التنفيذ', approval: 'معتمد', is_test: 0 }, 'test');
  const o2 = D.db.prepare('SELECT * FROM operations WHERE code=?').get(OP2);
  ok(C.bothOk(o2) === true, 'البوابة مقفولة على نقلة من غير عهدة');
  let e = null; try { C.clientAck({ op: OP2, user: CLIENT }); } catch (x) { e = x; }
  ok(e && e.status === 400, 'إقرار على نقلة بلا عهدة عدّى أو رمى ' + (e && e.status));
});

(async () => {
  const sent = [];
  const ctx = { req: { method: 'GET', url: '/api/ops/' + OP + '/custody', headers: {}, socket: {} }, res: {}, p: ['ops', OP, 'custody'], method: 'GET',
    u: { username: 'staff', role: 'admin' }, send: (res, code, body) => sent.push({ code, body }),
    readBody: async () => ({}), bad: (m) => Object.assign(new Error(m), { status: 400 }),
    forbid: (m) => Object.assign(new Error(m), { status: 403 }), nf: (m) => Object.assign(new Error(m), { status: 404 }) };
  let handled = false;
  try { handled = (await C.route(ctx)) === true; } catch (e) { handled = false; }
  const body = sent.length ? sent[sent.length - 1].body : null;
  if (handled && body && body.client_ok === true && body.driver_ok === true) { console.log('✓ راوت الحالة GET /api/ops/<code>/custody بيرجّع الطرفين'); pass++; }
  else { console.log('✗ راوت الحالة GET /api/ops/<code>/custody بيرجّع الطرفين — ' + JSON.stringify(body).slice(0, 120)); fail++; }

  console.log('\nCOUNTER ok=' + pass + ' bad=' + fail);
  console.log(fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح');
  process.exit(fail ? 1 : 0);
})();
