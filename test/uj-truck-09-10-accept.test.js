'use strict';
// ============================================================================
// UJ-TRUCK-09 (موافقة المالك) + UJ-TRUCK-10 (قبول السائق) — opsaccept.js
//   قرار محمد ٧ ديسمبر: الرحلة تتفتح «بانتظار موافقة المالك» → المالك يوافق →
//   «بانتظار قبول السواق» → السواق يقبل → «مقبولة». عربية الشركة بتتخطى الخطوتين.
//   node test/uj-truck-09-10-accept.test.js
// ============================================================================
const H = require('./_evharness').boot('truck0910');
const D = H.D, ins = H.ins, now = D.now();
const OA = require('../opsaccept');

const WAIT_PRICE = 'بانتظار موافقة المورد على السعر';

ins('parties', { code: 'SUP-A', type: 'مورد', name: 'مورد العربية', status: 'نشط', approval: 'معتمد', created_at: now, is_test: 0 });
ins('parties', { code: 'SUP-B', type: 'مورد', name: 'مورد تاني', status: 'نشط', approval: 'معتمد', created_at: now, is_test: 0 });
ins('parties', { code: 'CL-TR', type: 'عميل مباشر', name: 'عميل', status: 'نشط', approval: 'معتمد', created_at: now, is_test: 0 });
ins('drivers', { code: 'DR-TR', name: 'سواق', status: 'نشط', approval: 'معتمد', created_at: now, is_test: 0 });
ins('trucks', { code: 'TR-SUP', supplier: 'SUP-A', head_plate: 'ABC-123', status: 'نشط', approval: 'معتمد', created_at: now, is_test: 0 });
ins('trucks', { code: 'TR-OWN', head_plate: 'XYZ-999', status: 'نشط', approval: 'معتمد', created_at: now, is_test: 0 });   // عربية الشركة
ins('offers', { code: 'OF-TR', date: '2026-12-18', client: 'CL-TR', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', price: 1000, tons: 10, approval: 'معتمد', created_at: now, is_test: 0 });
ins('operations', { code: 'OP-TR1', offer: 'OF-TR', client: 'CL-TR', driver: 'DR-TR', truck: 'TR-SUP', status: 'تم الإسناد', start_date: '2026-12-20', tons: 10, c_rate: 1000, calc: 'بالنقلة (مبلغ مقطوع)', price_mode: WAIT_PRICE, created_at: now, approval: 'معتمد', is_test: 0 });
ins('operations', { code: 'OP-TR2', offer: 'OF-TR', client: 'CL-TR', driver: 'DR-TR', truck: 'TR-SUP', status: 'تم الإسناد', start_date: '2026-12-20', tons: 10, c_rate: 1000, calc: 'بالنقلة (مبلغ مقطوع)', price_mode: WAIT_PRICE, created_at: now, approval: 'معتمد', is_test: 0 });
ins('operations', { code: 'OP-TR3', offer: 'OF-TR', client: 'CL-TR', driver: 'DR-TR', truck: 'TR-OWN', status: 'تم الإسناد', start_date: '2026-12-20', tons: 10, c_rate: 1000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0 });
try { D.bump(); } catch (e) { }

const row = (c) => D.db.prepare('SELECT * FROM operations WHERE code=?').get(c);
const uSup = { username: 'sup-a', name: 'مالك العربية', role: 'portal', party: 'SUP-A' };
const uOther = { username: 'sup-b', name: 'مورد تاني', role: 'portal', party: 'SUP-B' };
const uDrv = { username: 'dr-t', name: 'سواق', role: 'driver', party: 'DR-TR' };

(async () => {
  // ١) عربية مورد + سعر بانتظار الموافقة = مستنية المالك
  H.ok(OA.stateOf(row('OP-TR1')) === 'pending_owner', 'UJ-TRUCK-09: الرحلة على عربية مورد بتبدأ «بانتظار موافقة المالك»', OA.stateOf(row('OP-TR1')));
  H.ok(/موافقة المورد|موافقة المالك/.test(String(OA.startBlock(row('OP-TR1')) || '')), 'UJ-TRUCK-09: السواق ما يقدرش يبدأ أي مرحلة قبل موافقة المالك', String(OA.startBlock(row('OP-TR1'))));

  // ٢) مورد تاني ما يقدرش يوافق على عربية مش بتاعته
  let err = null; try { OA.decideOwner(uOther, 'SUP-B', 'OP-TR1', true, null); } catch (e) { err = e; }
  H.ok(err && (err.status === 403 || err.status === 400), 'UJ-TRUCK-09: مورد مش صاحب العربية ما يقدرش يوافق', err && (err.status + ' ' + err.message));

  // ٣) المالك يوافق → بانتظار السواق
  const ow = OA.decideOwner(uSup, 'SUP-A', 'OP-TR1', true, null);
  H.ok(ow && ow.state === 'pending_driver', 'UJ-TRUCK-09: موافقة المالك بتنقلها «بانتظار قبول السواق»', JSON.stringify(ow));
  H.ok(OA.stateOf(row('OP-TR1')) === 'pending_driver', 'UJ-TRUCK-09: الحالة متسجلة على النقلة نفسها', OA.stateOf(row('OP-TR1')));

  // ٤) قبل قبول السواق: مفيش بداية
  H.ok(!!OA.startBlock(row('OP-TR1')), 'UJ-TRUCK-10: قبل قبول السواق مفيش بداية مراحل', String(OA.startBlock(row('OP-TR1'))));

  // ٥) السواق يقبل → مقبولة والبداية مسموحة
  const dr = OA.decideDriver(uDrv, 'DR-TR', 'OP-TR1', true, null);
  H.ok(dr && dr.state === 'accepted', 'UJ-TRUCK-10: قبول السواق بيخلي الرحلة «مقبولة»', JSON.stringify(dr));
  H.ok(OA.startBlock(row('OP-TR1')) === null, 'UJ-TRUCK-10: بعد القبول السواق يقدر يبدأ', String(OA.startBlock(row('OP-TR1'))));

  // ٦) رفض السواق بسبب
  OA.decideOwner(uSup, 'SUP-A', 'OP-TR2', true, null);
  err = null; try { OA.decideDriver(uDrv, 'DR-TR', 'OP-TR2', false, ''); } catch (e) { err = e; }
  H.ok(err && /سبب الرفض/.test(err.message), 'UJ-TRUCK-10: رفض من غير سبب مرفوض', err && err.message);
  const rej = OA.decideDriver(uDrv, 'DR-TR', 'OP-TR2', false, 'العربية مش جاهزة');
  H.ok(rej && rej.state === 'rejected_driver', 'UJ-TRUCK-10: رفض السواق بيتسجل', JSON.stringify(rej));
  H.ok(/رفضت/.test(String(OA.startBlock(row('OP-TR2')) || '')), 'UJ-TRUCK-10: بعد الرفض السواق ممنوع يبدأ', String(OA.startBlock(row('OP-TR2'))));

  // ٧) عربية الشركة: الخطوتين بتتخطوا
  H.ok(OA.stateOf(row('OP-TR3')) === 'accepted', 'UJ-TRUCK-09: عربية الشركة (مفيش مالك مختلف) بتتخطى موافقة المالك وقبول السواق', OA.stateOf(row('OP-TR3')));
  H.ok(OA.startBlock(row('OP-TR3')) === null, 'UJ-TRUCK-10: وعربية الشركة بتبدأ على طول', String(OA.startBlock(row('OP-TR3'))));

  H.done('موافقة المالك وقبول السواق — ترتيب الخطوتين · الرفض بسبب · عربية الشركة بتتخطى');
})().catch((e) => { console.error(e); process.exit(1); });
