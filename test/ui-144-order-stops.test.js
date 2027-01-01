'use strict';
// test/ui-144-order-stops.test.js — UI-144 (جزء نقاط متعددة): نقاط تحميل/تسليم إضافية على الطلب.
//   الفحص: (١) منطق القايمة (إضافة/شيل/حد ١٢/تحقّق/تحويل) — سلوك الدالة نفسها.
//           (٢) السيرفر بياخد النقاط فعلًا ويرفض اللي بره الحدود.
//           (٣) الربط في فورم الطلب.
const fs = require('node:fs');
const path = require('node:path');
const N = require('./_named')('UI-144');
const S = require('../public/order-stops.js');

let r = S.add([], { type: 'load', place: 'مخزن المعادي', lat: 30.04, lng: 31.23 });
N.ok(r.ok && r.list.length === 1 && r.list[0].place === 'مخزن المعادي', 'إضافة نقطة تحميل بمكان', r.list);
N.ok(r.list[0].lat === 30.04 && r.list[0].lng === 31.23, 'الإحداثيات بتتحفظ لما تكون موجودة', r.list[0]);
N.ok(S.add(r.list, { type: 'unload', place: '' }).ok === false, 'نقطة من غير مكان بتترفض');
N.ok(S.add([], { type: 'unload', place: 'مصنع أسيوط' }).list[0].type === 'unload', 'نوع التسليم بيتحفظ');
const two = S.add(r.list, { type: 'unload', place: 'مصنع أسيوط' }).list;
N.ok(two.length === 2 && r.list.length === 1, 'الإضافة بترجّع قايمة جديدة من غير ما تلمس القديمة');
const rem = S.remove(two, 0);
N.ok(rem.ok && rem.list.length === 1 && rem.list[0].place === 'مصنع أسيوط', 'شيل نقطة بيشيلها هي بس', rem.list);
N.ok(S.remove(two, 9).ok === false, 'شيل نقطة مش موجودة بيرفض');
let many = [];
for (let i = 0; i < S.MAX; i++) many = S.add(many, { place: 'نقطة ' + (i + 1) }).list;
N.ok(many.length === 12, 'الحد الأقصى ١٢ نقطة', many.length);
N.ok(S.add(many, { place: 'نقطة ١٣' }).ok === false, 'النقطة الـ١٣ بتترفض في الواجهة قبل السيرفر');
N.ok(S.validate(many).ok === true && S.validate(many.concat([{ place: '' }])).ok === false, 'التحقّق بيمسك النقطة الفاضية');
N.ok(S.validate(many.concat([{ place: 'x' }])).errors.length === 1, 'أكتر من ١٢ = خطأ تحقّق', S.validate(many.concat([{ place: 'x' }])).errors);
N.ok(S.toPayload([]) === null, 'مفيش نقاط = مفيش حقل في الجسم (مش مصفوفة فاضية)');
const payload = S.toPayload([{ type: 'load', place: 'مخزن', lat: '30.1', lng: '31.2' }, { type: 'unload', place: 'مصنع' }]);
N.ok(typeof payload === 'string' && JSON.parse(payload).length === 2, 'التحويل بيرجّع JSON ب نقطتين', payload);
N.ok(JSON.parse(payload)[0].lat === 30.1, 'الإحداثيات بتتحوّل أرقام مش نص', JSON.parse(payload)[0]);

// ---- الربط في الفورم ----
const A = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
N.ok(/let extraStops = /.test(A) && /window\.dzOrderStops\.toPayload\(extraStops\)/.test(A), 'الفورم بيمسك النقاط ويحوّلها للجسم');
N.ok(/b\.stops = _sp/.test(A), 'النقاط بتروح في جسم الطلب للسيرفر');
N.ok(/نقاط متعددة \(اختياري\)/.test(A) && /OS\.add\(extraStops/.test(A) && /window\.dzOrderStops/.test(A), 'قسم النقاط المتعددة مركّب في خطوة المكان');
const iMod = HTML.indexOf('/order-stops.js'), iApp = HTML.indexOf('/app.js');
N.ok(iMod > -1 && iApp > iMod, 'order-stops.js محمّل قبل app.js', { iMod, iApp });

// ---- السيرفر ----
const H = require('./_evharness').boot('ui144-stops');
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const base = { price_accepted: true, from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, truck_type: 'تريلا', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18, cargo: 'حديد', ins_type: 'uninsured', cargo_value: 400000, deliver_by: day(10), calc: 'بالوزن (طن)', unit: 'طن', unload_papers: 'توقيع إلكتروني مجاني' };
(async () => {
  H.ins('parties', { code: 'CL-ST', name: 'عميل نقاط', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 1000000, client_class: 'شركة' });
  for (const kind of ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي']) H.ins('attachments', { entity: 'parties', ref_code: 'CL-ST', kind, name: 'a.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: H.D.now(), created_by: 'test', status: 'معتمد' });
  H.D.bump && H.D.bump();
  const ck = H.sess(H.user('st_client', 'portal', { party: 'CL-ST', perms: JSON.stringify({ owner: true }) }));
  await H.call('GET', '/api/portal/requests', { cookie: ck });
  const post = async (body) => { let x = await H.call('POST', '/api/portal/requests', { cookie: ck, body }); if (!x.status) x = await H.call('POST', '/api/portal/requests', { cookie: ck, body }); return x; };
  const withStops = await post(Object.assign({}, base, { stops: JSON.stringify([{ type: 'load', place: 'مخزن المعادي' }, { type: 'unload', place: 'مصنع أسيوط' }]) }));
  N.ok(withStops.status === 200 && /^ORD-/.test(String(withStops.json && withStops.json.code)), 'طلب بنقطتين إضافيتين بيتقبل', withStops.status + ' ' + withStops.body.slice(0, 160));
  const tooMany = await post(Object.assign({}, base, { stops: JSON.stringify(Array.from({ length: 13 }, (_, i) => ({ place: 'نقطة ' + i }))) }));
  N.ok(tooMany.status === 400 && /12|١٢/.test(String(tooMany.body)), '١٣ نقطة بيترفضوا من السيرفر', tooMany.status + ' ' + tooMany.body.slice(0, 160));
  const badJson = await post(Object.assign({}, base, { stops: 'كلام مش JSON' }));
  N.ok(badJson.status === 400, 'نقاط مش JSON بيترفضوا برسالة', badJson.status + ' ' + badJson.body.slice(0, 160));
  N.done();
})();
