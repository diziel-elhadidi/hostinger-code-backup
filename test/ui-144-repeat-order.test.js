'use strict';
// test/ui-144-repeat-order.test.js — UI-144 (جزء تكرار الطلب): «تكرار الطلب» في بوابة الويب.
//   الفحص: (١) التحويل من طلب قديم لمسودة الفورم — سلوك الدالة نفسها على رد حقيقي الشكل.
//           (٢) إن الفورم فعلاً بيتفتح بالمسودة (ربط app.js) والملف محمّل قبل app.js.
//           (٣) على السيرفر: نفس البيانات مرتين = طلبين بكودين مختلفين (التكرار مش بيعدّل القديم).
const fs = require('node:fs');
const path = require('node:path');
const N = require('./_named')('UI-144');
const R = require('../public/repeat-order.js');

const REQ = {
  code: 'ORD-000123', from_place: 'القاهرة', from_place_name: 'القاهرة', from_lat: 30.04, from_lng: 31.23, from_desc: 'مخزن المعادي',
  to_place: 'أسيوط', to_place_name: 'أسيوط', to_lat: 27.18, to_lng: 31.18, to_desc: 'مصنع أسيوط',
  tons: 20, trucks_needed: 2, max_load: 25, truck_type: 'تريلا', trip_type: 'محلي', cargo: 'حديد', cargo_codes: ['IRON', 'STEEL'],
  pickup_mode: 'حجز مسبق', pickup_at: '2027-01-05T08:30', special_terms: 'ممنوع تحميل ليلي',
};

const d = R.draftFromRequest(REQ);
N.ok(!!d, 'التحويل بيرجّع مسودة لطلب له كود');
N.ok(d && d.code === null && d.status === null && d.step === 1, 'المسودة مسودة جديدة (مفيش كود الطلب القديم ولا حالته)', d && { code: d.code, status: d.status, step: d.step });
N.ok(d && d.repeat_of === 'ORD-000123', 'المسودة شايلة مرجع الطلب الأصلي', d && d.repeat_of);
N.ok(d && d.pts.from && d.pts.from.lat === 30.04 && d.pts.from.lng === 31.23 && d.pts.from.name === 'القاهرة', 'نقطة التحميل اتنقلت بالإحداثيات والاسم', d && d.pts.from);
N.ok(d && d.pts.to && d.pts.to.lat === 27.18 && d.pts.to.lng === 31.18, 'نقطة التسليم اتنقلت بالإحداثيات', d && d.pts.to);
N.ok(d && d.w.from_place === 'القاهرة' && d.w.to_place === 'أسيوط', 'خانات المكان اتعبّت بالاسم', d && d.w);
N.ok(d && d.w.truck_type === 'تريلا' && d.w.trip_type === 'محلي', 'نوع العربية ونوع النقلة اتنقلوا', d && d.w);
N.ok(d && d.tons === '20' && d.trucks === '2' && d.maxLoad === '25', 'الحمولة وعدد العربيات وأقصى حمولة اتنقلوا', d && { tons: d.tons, trucks: d.trucks, maxLoad: d.maxLoad });
N.ok(d && d.cargo.length === 2 && d.cargo[0] === 'IRON', 'أنواع البضاعة المحفوظة اتنقلت', d && d.cargo);
N.ok(d && d.mode === 'حجز مسبق' && d.pdate === '2027-01-05' && d.ptime === '08:30', 'الميعاد اتقسم تاريخ/وقت', d && { mode: d.mode, pdate: d.pdate, ptime: d.ptime });
N.ok(d && d.special === 'ممنوع تحميل ليلي', 'الشروط الخاصة اتنقلت', d && d.special);
N.ok(R.draftFromRequest({}) === null && R.draftFromRequest(null) === null, 'طلب من غير كود = مفيش مسودة (مش بيبني مسودة فاضية)');
const noPts = R.draftFromRequest({ code: 'ORD-9', tons: 5 });
N.ok(noPts && noPts.pts.from === null && noPts.pts.to === null, 'طلب من غير إحداثيات = نقط فاضية مش إحداثيات غلط', noPts && noPts.pts);
const badPick = R.draftFromRequest({ code: 'ORD-8', pickup_at: 'مش تاريخ' });
N.ok(badPick && badPick.pdate === '' && badPick.ptime === '', 'ميعاد مش مفهوم = فاضي مش نص غريب', badPick && { pdate: badPick.pdate, ptime: badPick.ptime });

// ---- الربط في بوابة الويب ----
const A = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
N.ok(/function repeatRequest\(x\)/.test(A), 'دالة تكرار الطلب موجودة في بوابة الويب');
N.ok(/PORTAL\.reqDraft = d;/.test(A) && /requestForm\(\);/.test(A), 'التكرار بيحط المسودة ويفتح فورم الطلب');
N.ok((A.match(/onclick: \(\) => repeatRequest\(x\)/g) || []).length === 2, 'الزرار موجود على قايمة «طلباتي» في القسمين (نقلة واحدة والمتعدد)', (A.match(/onclick: \(\) => repeatRequest\(x\)/g) || []).length);
const iScript = HTML.indexOf('/repeat-order.js');
const iApp = HTML.indexOf('/app.js');
N.ok(iScript > -1 && iApp > iScript, 'repeat-order.js محمّل قبل app.js في الصفحة', { iScript, iApp });

// ---- السيرفر: التكرار = طلب جديد بكود جديد، مش تعديل على القديم ----
const H = require('./_evharness').boot('ui144-repeat');
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const body = { price_accepted: true,
  from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, truck_type: 'تريلا', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18,
  cargo: 'حديد', ins_type: 'uninsured', cargo_value: 400000, deliver_by: day(10), calc: 'بالوزن (طن)', unit: 'طن', unload_papers: 'توقيع إلكتروني مجاني',
};
(async () => {
  H.ins('parties', { code: 'CL-RP', name: 'عميل تكرار', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 1000000, client_class: 'شركة' });
  for (const kind of ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي']) H.ins('attachments', { entity: 'parties', ref_code: 'CL-RP', kind, name: 'a.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: H.D.now(), created_by: 'test', status: 'معتمد' });
  H.D.bump && H.D.bump();
  const ck = H.sess(H.user('rp_client', 'portal', { party: 'CL-RP', perms: JSON.stringify({ owner: true }) }));
  await H.call('GET', '/api/portal/requests', { cookie: ck });   // تسخين: أول نداء بعد الإقلاع بيرجع بلا رد أحيانًا
  const post = async () => { let r = await H.call('POST', '/api/portal/requests', { cookie: ck, body }); if (!r.status) r = await H.call('POST', '/api/portal/requests', { cookie: ck, body }); return r; };
  const first = await post();
  const second = await post();
  const c1 = first.json && first.json.code, c2 = second.json && second.json.code;
  N.ok(first.status === 200 && /^ORD-/.test(String(c1)), 'الطلب الأول اتعمل بكود', first.status + ' ' + first.body.slice(0, 120));
  N.ok(second.status === 200 && /^ORD-/.test(String(c2)), 'الطلب المكرر اتعمل بكود', second.status + ' ' + second.body.slice(0, 120));
  N.ok(!!c1 && !!c2 && c1 !== c2, 'التكرار بيعمل طلب جديد بكود مختلف (مش بيعدّل القديم)', { c1, c2 });
  N.done();
})();
