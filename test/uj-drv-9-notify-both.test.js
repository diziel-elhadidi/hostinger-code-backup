'use strict';
// ============================================================================
// UJ-DRV-9 · السواق يطلب يركب عربية — إشعار الطرفين
//   القرار (قبول/رفض) أو الإلغاء لازم يوصل للطرف التاني، مش يتسجل في الداتا بس.
//   السواق بيتعمله إشعار، والمالك/الوكيل بيتعمله إشعار، واللي عمل الحركة نفسه مايتشعرش.
//   node test/uj-drv-9-notify-both.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujdrv9');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  } };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {} } }; } catch (e) {}

const D = require('../db');
const R = require('../drvreq');
const AA = require('../appapi');
AA.ensureTables();

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const bad = (m) => Object.assign(new Error(m), { status: 400 });
const nf = (m) => Object.assign(new Error(m), { status: 404 });

// بيانات: سواق + مالك + عربية + مستخدمين للطرفين
const DR = 'DR-N9';
D.db.prepare("INSERT INTO drivers(code,name,phone,status,license_no,license_exp) VALUES(?,?,?,?,?,?)").run(DR, 'سواق إشعار', '01000000901', 'نشط', 'LN9', '2030-01-01');
const OWN = D.insert('parties', { name: 'مالك إشعار', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', phone: '01000000902', is_test: 0 }, 'test');
const TR = D.insert('trucks', { head_plate: 'س ن ق 9009', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد', owner1: OWN, is_test: 0 }, 'test');

function user(name, role, party) {
  return Number(D.db.prepare('INSERT INTO users(username,role,active,party) VALUES(?,?,1,?)')
    .run(name, role, party || null).lastInsertRowid);
}
let uDriver = null, uOwner = null;
try { uDriver = user('drv9_driver', 'driver', DR); } catch (e) { uDriver = null; }
try { uOwner = user('drv9_owner', 'owner', OWN); } catch (e) { uOwner = null; }

const notes = (tag) => { try { return D.db.prepare('SELECT * FROM notifications WHERE tag LIKE ? ORDER BY id').all(tag + '%'); } catch (e) { return []; } };

let reqId = null;

t('٠) فيه مستخدم للسواق ومستخدم للمالك (شرط التيست نفسه)', () => {
  ok(uDriver && uOwner, 'المستخدمين ماتعملوش: ' + JSON.stringify({ uDriver, uOwner }));
});

t('١) إنشاء الطلب', () => {
  const r = R.create({ driver: DR, party: OWN, truck: TR, by: DR, bad });
  ok(r.ok && r.id, 'الطلب ماتعملش');
  reqId = r.id;
});

t('٢) المالك يقبل ⇒ السواق بيوصله إشعار', () => {
  R.decide({ id: reqId, action: 'accept', by: OWN, bad, nf });
  const n = notes('drvreq-' + reqId + '-accept');
  ok(n.length >= 1, 'مفيش إشعار قبول مسجل');
  ok(n.some((x) => Number(x.user_id) === Number(uDriver)), 'السواق ماجاش له إشعار: ' + JSON.stringify(n.map((x) => x.user_id)));
});

t('٣) اللي عمل الحركة (المالك) مايتشعرش بحركته هو', () => {
  const n = notes('drvreq-' + reqId + '-accept');
  ok(!n.some((x) => Number(x.user_id) === Number(uOwner)), 'المالك وصله إشعار عن قراره هو');
});

t('٤) الإشعار بيشاور على الطلب (ref) وبيفتح شاشة الطلبات', () => {
  const n = notes('drvreq-' + reqId + '-accept')[0];
  ok(n && String(n.ref_code) === String(reqId), 'ref_code: ' + (n && n.ref_code));
  ok(n && String(n.ref_type) === 'driver_request', 'ref_type: ' + (n && n.ref_type));
  ok(n && String(n.url || '').includes('/driver/'), 'url: ' + (n && n.url));
  ok(n && String(n.title || '').length > 3 && String(n.body || '').length > 10, 'نص الإشعار ناقص');
});

t('٥) السواق يلغي طلب جديد ⇒ المالك بيوصله إشعار', () => {
  const r2 = R.create({ driver: DR, party: OWN, truck: TR, by: DR, bad });
  R.cancel({ id: r2.id, by: DR, bad, nf });
  const n = notes('drvreq-' + r2.id + '-cancel');
  ok(n.length >= 1, 'مفيش إشعار إلغاء');
  ok(n.some((x) => Number(x.user_id) === Number(uOwner)), 'المالك ماجاش له إشعار إلغاء');
  ok(!n.some((x) => Number(x.user_id) === Number(uDriver)), 'السواق وصله إشعار عن إلغائه هو');
});

t('٦) الرفض كمان بيوصل للسواق', () => {
  const r3 = R.create({ driver: DR, party: OWN, truck: TR, by: DR, bad });
  R.decide({ id: r3.id, action: 'reject', by: OWN, reason: 'العربية محجوزة', bad, nf });
  const n = notes('drvreq-' + r3.id + '-reject');
  ok(n.some((x) => Number(x.user_id) === Number(uDriver)), 'السواق ماجاش له إشعار رفض');
});

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
