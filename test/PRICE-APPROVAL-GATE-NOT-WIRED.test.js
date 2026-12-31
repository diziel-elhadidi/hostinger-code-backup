'use strict';
// ============================================================================
// test/PRICE-APPROVAL-GATE-NOT-WIRED.test.js
// العيب: بوابة موافقة السعر كانت موجودة في الكود بس **مش موصولة** بمسار البث/الاعتماد،
//   فطلب بسعر غير معتمد كان بيعدّي.
// الفحص سلوكي: بننادي `priceapprove.requireApproved` نفسه على عرض حقيقي، وبنغيّر السعر
//   بعد الموافقة عشان نتأكد إن الموافقة القديمة مابقتش تغطي سعر جديد.
//   node test/PRICE-APPROVAL-GATE-NOT-WIRED.test.js
// ============================================================================
const { boot } = require('./_evharness');
const H = boot('priceapprove');
const ok = H.ok;
const PA = require('../priceapprove');
const D = H.D;

const clientCode = H.D.insert('parties', { code: 'CL-PA-1', name: 'عميل سعر', type: 'عميل مباشر', status: 'نشط', is_test: 0 }, 'test');
const offerCode = H.D.insert('offers', { code: 'OF-PA-1', client: clientCode, price: 10000, status: 'مسودة', is_test: 0 }, 'test');
const offer = () => D.db.prepare('SELECT * FROM offers WHERE code=?').get('OF-PA-1');

// (١) قبل أي موافقة: الحالة «مفيش موافقة» والبوابة بتمنع
const st0 = PA.stateOf(offer());
ok(st0 && st0.approved === false && st0.reason === 'no_approval', 'قبل الموافقة: approved=false والسبب no_approval', JSON.stringify(st0));
let threw = null; try { PA.requireApproved(offer()); } catch (e) { threw = e; }
ok(!!threw, 'البوابة بتمنع عرض من غير موافقة سعر (بترمي خطأ)', threw && threw.message);

// (٢) بعد الموافقة: بتعدّي
const mgr = { username: 'qa-pa-mgr', name: 'مدير حساب', role: 'sales_mgr' };
PA.approve('OF-PA-1', mgr, 'سعر متفق عليه مع العميل');
const st1 = PA.stateOf(offer());
ok(st1 && st1.approved === true, 'بعد الموافقة: approved=true', JSON.stringify({ approved: st1 && st1.approved, price: st1 && st1.price }));
let pass1 = true; try { PA.requireApproved(offer()); } catch (e) { pass1 = false; }
ok(pass1 === true, 'البوابة بتعدّي العرض المعتمد');

// (٣) تغيير السعر بعد الموافقة ⇒ الموافقة القديمة مابقتش تغطي
D.db.prepare('UPDATE offers SET price=? WHERE code=?').run(12000, 'OF-PA-1');
const st2 = PA.stateOf(offer());
ok(st2 && st2.approved === false && st2.reason === 'price_changed', 'بعد تغيير السعر: approved=false والسبب price_changed', JSON.stringify({ approved: st2 && st2.approved, reason: st2 && st2.reason }));
let threw2 = null; try { PA.requireApproved(offer()); } catch (e) { threw2 = e; }
ok(!!threw2, 'سعر اتغيّر بعد الموافقة ⇒ البوابة بتمنع تاني', threw2 && String(threw2.message).slice(0, 80));

// (٤) موافقة جديدة على السعر الجديد ⇒ تعدّي، والتدقيق فيه سطر الموافقة
PA.approve('OF-PA-1', mgr, 'السعر الجديد');
let pass2 = true; try { PA.requireApproved(offer()); } catch (e) { pass2 = false; }
ok(pass2 === true, 'موافقة على السعر الجديد ⇒ العرض بيعدّي');
const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='offer_price_approve' AND code='OF-PA-1'").get().c;
ok(Number(aud) >= 2, 'كل موافقة سعر مسجّلة في التدقيق', aud);

// (٥) عرض مفيهوش سعر خالص ⇒ الموافقة مرفوضة (مفيش حاجة تتوافق عليها)
H.D.insert('offers', { code: 'OF-PA-NOPRICE', client: clientCode, status: 'مسودة', is_test: 0 }, 'test');
let threw3 = null; try { PA.approve('OF-PA-NOPRICE', mgr, 'بلا سعر'); } catch (e) { threw3 = e; }
ok(!!threw3, 'عرض بلا سعر مايتوافقش عليه (خطأ واضح)', threw3 && String(threw3.message).slice(0, 60));

H.done();
