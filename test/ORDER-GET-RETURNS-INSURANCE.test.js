'use strict';
// ORDER-GET-RETURNS-INSURANCE — التأمين لازم يرجع في رد الطلب للعميل (١ يناير ٢٠٢٧، أمر main)
//   العيب المقيس: offers.ins_type='insured' محفوظ، و GET /api/portal/requests/:code بيرجع ٢٠٠
//   ومفيش فيه أي مفتاح تأمين ⇒ الشاشة بتقول «التأمين: مش متحدد» مهما كان في القاعدة.
//   الإصلاح: الحقلين اتضافوا في باني رد الطلب (portal.js، باني الرد اللي بيبدأ بـ offerExpiry(f,_S)).
//   الفحص بيفشل بالإدخال: شيل الحقلين من الباني ⇒ التأكيدين بيقعوا.
// node test/ORDER-GET-RETURNS-INSURANCE.test.js
const H = require('./_evharness').boot('ordins');
const D = H.D;

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } };
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };

const BASE = { truck_type: 'جامبو', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'بضائع عامة', tons: 3, from_lat: 30.04, from_lng: 31.23, to_lat: 31.2, to_lng: 29.91, unload_papers: 'تسليم واتساب', deliver_by: '2027-01-15', calc: 'بالوزن (طن)', unit: 'طن' };

(async () => {
try {
  H.ins('parties', { code: 'ORDINS-CO', name: 'عميل رد التأمين', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 5000000 });
  for (const kind of ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي']) H.ins('attachments', { entity: 'parties', ref_code: 'ORDINS-CO', kind, name: 'a.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: D.now(), created_by: 'qa', review: 'معتمد', review_at: D.now(), status: 'معتمد' });
  const ck = H.sess(H.user('ordins_client', 'portal', { party: 'ORDINS-CO', perms: JSON.stringify({ owner: true }) }));

  // الفيكستشر بيحط الطلب في القاعدة مباشرة (مش POST) — عشان بوابات الإنشاء (موافقة السعر/الائتمان/الشروط)
  // بتختلف بين الفروع ومش موضوع الفحص. اللي بنقيسه هنا: **رد الـGET** فيه التأمين وقيمة البضاعة.
  const mk = async (ins, cv, code) => {
    H.ins('offers', { code, client: 'ORDINS-CO', date: '2027-01-01', client_price: 10000, currency: 'EGP', c_cur: 'EGP', status: 'مقبول', tons: 3, calc: 'بالوزن (طن)', unit: 'طن', cargo: 'بضائع عامة', ins_type: ins, cargo_value: cv });
    return code;
  };
  const get = async (code) => J(await H.call('GET', '/api/portal/requests/' + encodeURIComponent(code), { cookie: ck })) || {};

  // ---------- ١) مؤمّن + قيمة بضاعة: لازم يرجعوا في الرد ----------
  const c1 = await mk('insured', 250000, 'ORD-INS-1');
  ok(!!c1, '١) الطلب اتعمل', c1);
  const v1 = await get(c1);
  ok(v1.insurance_type === 'insured', '٢) الرد فيه insurance_type = insured (مش غايب ومش null)', JSON.stringify(v1.insurance_type));
  ok(Number(v1.cargo_value) === 250000, '٣) الرد فيه cargo_value = 250000', JSON.stringify(v1.cargo_value));

  // ---------- ٢) غير مؤمّن: القيمة بترجع زي ما هي، مش بتتحول لمؤمّن ----------
  const c2 = await mk('uninsured', 40000, 'ORD-INS-2');
  const v2 = await get(c2);
  ok(v2.insurance_type === 'uninsured', '٤) طلب uninsured بيرجع uninsured', JSON.stringify(v2.insurance_type));
  ok(Number(v2.cargo_value) === 40000, '٥) قيمة البضاعة مختلفة بترجع صح (مش قيمة ثابتة)', JSON.stringify(v2.cargo_value));

  // ---------- ٣) الرد بيتغير مع الطلب، مش قيمة مقروءة من مكان تاني ----------
  ok(v1.insurance_type !== v2.insurance_type && Number(v1.cargo_value) !== Number(v2.cargo_value), '٦) الطلبين مختلفين في الرد ⇒ الحقلين من الطلب نفسه', v1.insurance_type + '/' + v2.insurance_type);
} catch (e) { fail++; console.log('✗ استثناء: ' + e.message); }
console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
H.done();
process.exit(fail ? 1 : 0);
})();
