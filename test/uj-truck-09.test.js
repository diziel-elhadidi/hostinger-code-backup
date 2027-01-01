'use strict';
// test/uj-truck-09.test.js — ٢٨ ديسمبر ٢٠٢٦ · UJ-TRUCK-09 «موافقة المالك»
// القرار: `opsaccept.js` (٢١ ديسمبر ٢٠٢٦ — UJ-SEC-PARTYROLES): العربية طرف تالت مابتبدأش رحلة قبل
// موافقة مالكها/مورّدها على السعر، والموافقة مربوطة بالعربية نفسها (مش أي حد عنده دور مالك)،
// والرفض بيلغي النقلة بسبب مكتوب. الفحص سلوكي على `stateOf`/`decideOwner`/`startBlock`.
const { boot, harness, seed, code } = require('./_ujops');
const { D } = boot('uj-truck-09');
const H = harness();
const s = seed(D);
const OA = require('../opsaccept');
const CA = require('../clientapprove');
const K = require('../compute');
const opOf = (c) => K.computeAll().maps.ops.get(c);
const WAIT = 'بانتظار موافقة المورد على السعر';

const mkTrip = (extra) => code(D.insert('operations', Object.assign({
  offer: s.offer, truck: s.truck, driver: s.driver, status: 'جاري التنفيذ', start_date: '2026-12-20',
  has_custody: 'لا', client_ok: CA.APPROVED, client_ok_at: D.now(), client_ok_by: 'client1',
}, extra), 'test'));

(async () => {
  const own1 = { id: 20, username: 'own1', name: 'مالك العربية', role: 'portal', party: 'OW-1' };
  const ops1 = { id: 11, username: 'ops1', name: 'تشغيل', role: 'operations' };

  // العربية لازم تكون طرف تالت فعلاً (مالك/مورد عليها) — الفيكستشر العام بيسيبها عربية شركة
  D.db.prepare("UPDATE trucks SET owner1='OW-1', supplier='SP-1' WHERE code=?").run(s.truck);
  D.bump();

  // ١) عربية طرف تالت + سعر بانتظار الموافقة ⇒ النقلة واقفة على المالك
  const a = mkTrip({ price_mode: WAIT });
  K.computeAll();
  H.ok('عربية طرف تالت: النقلة بانتظار موافقة المالك', OA.stateOf(opOf(a)) === 'pending_owner', OA.stateOf(opOf(a)));
  H.ok('السواق ممنوع يبدأ قبل موافقة المالك', /موافقة المورد/.test(String(OA.startBlock(opOf(a)) || '')), OA.startBlock(opOf(a)));

  // ٢) الموافقة: بتفتح الطريق للسواق وبتتسجل باسم المالك
  let ap = null, apErr = null;
  try { ap = OA.decideOwner(own1, 'OW-1', a, true, null); } catch (e) { apErr = e.message; }
  const rowA = D.getRow('operations', a);
  H.ok('موافقة المالك اتقبلت', !apErr && String(rowA.owner_ok) === 'نعم', apErr || JSON.stringify({ owner_ok: rowA.owner_ok }));
  H.ok('الموافقة متسجلة باسم المالك ووقته', !!rowA.owner_ok_at && String(rowA.owner_ok_by || '').includes('مالك'), JSON.stringify({ at: rowA.owner_ok_at, by: rowA.owner_ok_by }));
  H.ok('بعد الموافقة النقلة بقت بانتظار قبول السواق', OA.stateOf(opOf(a)) === 'pending_driver', OA.stateOf(opOf(a)));
  let twice = null; try { OA.decideOwner(own1, 'OW-1', a, true, null); } catch (e) { twice = e.message; }
  H.ok('مفيش موافقة تانية بعد ما عدّت', /عدّت مرحلة/.test(String(twice || '')), twice);

  // ٣) الرفض: بسبب مكتوب إجباري + النقلة بتتلغي
  const b = mkTrip({ price_mode: WAIT });
  K.computeAll();
  let noWhy = null; try { OA.decideOwner(own1, 'OW-1', b, false, ''); } catch (e) { noWhy = e.message; }
  H.ok('رفض من غير سبب مرفوض', /سبب الرفض/.test(String(noWhy || '')), noWhy);
  let rej = null, rejErr = null;
  try { rej = OA.decideOwner(own1, 'OW-1', b, false, 'السعر مش مناسب'); } catch (e) { rejErr = e.message; }
  const rowB = D.getRow('operations', b);
  // ١ يناير ٢٠٢٧ (قرار main بعد سؤال محمد): الرفض **مابيلغيش** النقلة — بترجع «قيد التفاوض»
//   عشان التشغيل يدوّر على عربية تانية على نفس النقلة. المطلوب: السبب متسجل + cancel_reason + إشعار العميل بإننا بندوّر.
H.ok('الرفض بسبب بيرجّع النقلة للتفاوض ويسجل السبب', !rejErr && String(rowB.owner_ok) === 'لا' && String(rowB.status) === 'قيد التفاوض' && /رفض المالك/.test(String(rowB.cancel_reason || '')) && /السعر مش مناسب/.test(String(rowB.owner_ok_note || '')), rejErr || JSON.stringify({ owner_ok: rowB.owner_ok, status: rowB.status, cancel_reason: rowB.cancel_reason, note: rowB.owner_ok_note }));
  H.ok('حالة النقلة بعد الرفض = مرفوضة من المالك', OA.stateOf(opOf(b)) === 'rejected_owner', OA.stateOf(opOf(b)));

  // ٤) موافقة من حد مش مالك العربية مرفوضة (الاعتماد مربوط بالعربية)
  const c = mkTrip({ price_mode: WAIT });
  K.computeAll();
  // ٢١ ديسمبر ٢٠٢٦ (UJ-SEC-PARTYROLES): الاعتماد على عربيات الطرف نفسه بس — طرف تاني مش بيقدر
  const otherParty = { id: 30, username: 'sp9', name: 'طرف تاني', role: 'portal', party: 'SP-9' };
  let foreign = null; try { OA.decideOwner(otherParty, 'SP-9', c, true, null); } catch (e) { foreign = e.message; }
  H.ok('طرف تاني مايعتمدش على عربية مش بتاعته', /ليست على حسابك|403/.test(String(foreign || '')), foreign);

  // ٥) عربية الشركة (مفيش مالك مختلف) مابتستناش موافقة
  const ownTruck = D.insert('operations', { offer: s.offer, truck: '', driver: s.driver, status: 'جاري التنفيذ', start_date: '2026-12-20' }, 'test');
  const d = code(ownTruck); K.computeAll();
  H.ok('عربية من غير طرف تالت مابتستناش موافقة مالك', OA.stateOf(opOf(d)) !== 'pending_owner', OA.stateOf(opOf(d)));

  H.done();
})();
