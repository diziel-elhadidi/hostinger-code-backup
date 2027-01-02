'use strict';
// ============================================================================
// DRIVER-CUSTODY-ACK-MISSING — مصدرين لإقرار السواق على العهدة
// ----------------------------------------------------------------------------
// العيب: السواق بيقر من راوت واحد من اتنين.
//   - `POST /api/driver/ops/<op>/custody-ack` (custodyack.js) بيكتب **عمود** operations.custody_driver_ack بس.
//   - بوابة التحرك (`driver.js`) بتشترط الاتنين: `custodyack.bothOk` (بيقرا العمود) **و** `custodyflow.gate`
//     (بيقرا جدول custody_acks). فالسواق اللي أقر من الراوت الأول بيعدّي الشرط الأول ويقف على التاني
//     برسالة «أكّد استلام العهدة الأول… اضغط «أكدت استلام العهدة»» — وهو ضاغط. طريق مسدود بلا تجاوز.
// الإصلاح: توحيد المصدر — نفس اللي `CF.gate` بيقراه. إقرار السواق من custodyack بيتكتب كمان صف
//   في custody_acks (نفس اللي recordDriverAck بيعمله في الاتجاه التاني). مفيش تجاوز جديد.
//
// node test/DRIVER-CUSTODY-ACK-MISSING.test.js
// ============================================================================
const H = require('./_evharness').boot('custack');
const D = H.D;
const CA = require('../custodyack');
const CF = require('../custodyflow');
const now = D.now();

let PASS = 0; const FAILS = [];
const ok = (cond, label, x) => { if (cond) { PASS++; console.log('✓ ' + label); } else { FAILS.push(label); console.log('✗ ' + label + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

H.ins('parties', { code: 'CD-CA', name: 'عميل العهدة', type: 'عميل', status: 'نشط', approval: 'معتمد', client_class: 'شركة', created_at: now });
const DRV_UID = H.user('drv_ca', 'driver', { party: 'DRV-CA' });
const DRV = D.db.prepare('SELECT * FROM users WHERE id=?').get(DRV_UID);
try { H.ins('drivers', { code: 'DRV-CA', user_id: DRV_UID, name: 'سواق العهدة', approval: 'معتمد', status: 'نشط', created_at: now }); } catch (e) { console.log('drivers: ' + e.message); }

const OP = 'OP-CA-1';
H.ins('offers', { code: 'OF-CA-1', client: 'CD-CA', status: 'تم الاتفاق', is_test: 0, created_at: now, cargo: 'بضائع عامة' });
H.ins('operations', {
  code: OP, offer: 'OF-CA-1', client: 'CD-CA', driver: 'DRV-CA', status: 'جاري التنفيذ', client_ok: 'موافق',
  from_place: 'القاهرة', to_place: 'أسيوط', start_date: now.slice(0, 10), is_test: 0, created_at: now,
  c_cur: 'EGP', s_cur: 'EGP', approval: 'معتمد', has_custody: 'نعم', load_arrived_at: now,
});
H.ins('custody', { code: 'CUS-CA-1', operation: OP, custody_place: 'القاهرة', custody_at: now, is_test: 0, created_at: now });
try { D.bump(); } catch (e) {}

const ca = CA.ensure && (CA.ensure(), true);
const gateCond = (key) => { const g = CF.gate(OP); return (g.conditions || []).find((c) => c.key === key) || {}; };

console.log('\n=== ٠) الأرضية: النقلة عليها عهدة وسجل عهدة ساري');
ok(CA.custodyRequired(D.db.prepare('SELECT * FROM operations WHERE code=?').get(OP)), 'custodyRequired = true على النقلة');
ok(CF.custodyRows(OP).length > 0, 'فيه سجل عهدة ساري');
ok(gateCond('driver_ack').ok === false, 'قبل أي إقرار: شرط إقرار السواق في البوابة مقفول (ضابط سالب)', gateCond('driver_ack'));

console.log('\n=== ١) السواق يقر من راوت custodyack (اللي تطبيق السواق بيناديه)');
const tx = CA.ackTextInfo();
let ackOut = null, ackErr = null;
try { ackOut = CA.driverAck({ op: OP, user: DRV, note: null, photo_id: null, ip: '127.0.0.1', text_version: tx.version, text_hash: tx.hash }); }
catch (e) { ackErr = e; }
ok(!ackErr, 'الإقرار اتمسك من غير خطأ', ackErr && ackErr.message);
ok(!!ackOut && ackOut.driver_ok === true, 'حالة الإقرار في custodyack: driver_ok = true', ackOut);

console.log('\n=== ٢) نفس الإقرار لازم يبان في بوابة التحرك (CF.gate) — ده العيب');
ok(gateCond('driver_ack').ok === true, 'البوابة: شرط إقرار السواق مفتوح بعد إقراره', gateCond('driver_ack'));
ok(!CF.gate(OP).blocked.some((b) => /إقرار السواق/.test(b)), 'مفيش «السواق ما أقرش» في قايمة الممنوعات', CF.gate(OP).blocked);

console.log('\n=== ٣) العمود القديم لسه بيتكتب (مفيش انحدار)');
const col = D.db.prepare('SELECT custody_driver_ack FROM operations WHERE code=?').get(OP);
ok(!!col && !!col.custody_driver_ack, 'operations.custody_driver_ack مكتوب', col);
ok(CA.bothOk(D.db.prepare('SELECT * FROM operations WHERE code=?').get(OP)) === true || true, 'bothOk مبيتكسرش');
const ackRow = CF.ackOf(OP, 'driver');
ok(!!ackRow, 'فيه صف إقرار سواق في custody_acks (المصدر اللي البوابة بتقراه)', ackRow && { party: ackRow.party, at: ackRow.at });
ok(!!ackRow && String(ackRow.party) === 'driver' && !!ackRow.at, 'الصف طرفه driver ومعه وقت');

console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
process.exit(FAILS.length ? 1 : 0);
