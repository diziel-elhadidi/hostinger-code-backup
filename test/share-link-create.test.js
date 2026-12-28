'use strict';
// test/share-link-create.test.js — SHARE-LINK-OPROW: إنشاء لينك مشاركة التتبع كان معطّل.
//   السبب: opRow بتقرا from_place/to_place من operations وهي على offers، فالاستعلام بيرمي والنتيجة null.
//   الفحص سلوكي: لينك بيتعمل من حساب عميل، بيتقرا، بيتلغي — والرقم اللي بيتكشف في اللينك هو رقم DZ العام مش كود النقلة.
const N = require('./_named')('SHARE-LINK');
const H = require('./_evharness').boot('share-link-create');
const SL = require('../sharelink');
const PB = require('../pubtrack');

(async () => {
  H.ins('parties', { code: 'CL-SL', name: 'عميل لينك', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
  H.ins('offers', { code: 'OFF-SL', client: 'CL-SL', status: 'تم الاتفاق', approval: 'معتمد', from_place: 'القاهرة', to_place: 'أسيوط' });
  H.ins('operations', { code: 'OP-SL-1', offer: 'OFF-SL', status: 'جاري التنفيذ', approval: 'معتمد', start_date: H.D.now().slice(0, 10) });
  H.D.bump && H.D.bump();
  const ck = H.sess(H.user('sl_client', 'portal', { party: 'CL-SL', perms: JSON.stringify({ owner: true }) }));
  await H.call('GET', '/api/share/manage?operation=OP-SL-1', { cookie: ck });   // تسخين

  const st0 = await H.call('GET', '/api/share/manage?operation=OP-SL-1', { cookie: ck });
  N.ok(st0.status === 200 && st0.json && st0.json.active === false, 'قبل الإنشاء: مفيش لينك ساري', st0.status + ' ' + st0.body.slice(0, 120));

  let mk = await H.call('POST', '/api/share/manage', { cookie: ck, body: { operation: 'OP-SL-1' } });
  if (!mk.status) mk = await H.call('POST', '/api/share/manage', { cookie: ck, body: { operation: 'OP-SL-1' } });
  N.ok(mk.status === 200 && !!(mk.json && mk.json.token), 'الإنشاء بقى شغال: بيرد توكن', mk.status + ' ' + mk.body.slice(0, 200));
  N.ok(mk.json && /^\/s\//.test(String(mk.json.url || '')), 'اللينك على شكل /s/<token>', mk.json && mk.json.url);

  const st1 = await H.call('GET', '/api/share/manage?operation=OP-SL-1', { cookie: ck });
  N.ok(st1.json && st1.json.active === true && String(st1.json.token) === String(mk.json && mk.json.token), 'بعد الإنشاء: الحالة سارية بنفس التوكن', st1.body.slice(0, 160));

  const again = await H.call('POST', '/api/share/manage', { cookie: ck, body: { operation: 'OP-SL-1' } });
  N.ok(again.json && again.json.existing === true && String(again.json.token) === String(mk.json && mk.json.token), 'طلب تاني بيرجّع نفس اللينك (مفيش تكرار)', again.body.slice(0, 160));

  // اللي بيتكشف في اللينك: رقم DZ العام + الأماكن من العرض
  const p = SL.payload('OP-SL-1');
  N.ok(!!p, 'الرد العام بيتبني (كان null قبل الإصلاح)');
  N.ok(p && PB.isPublicNo(p.code), 'الرقم اللي بيتكشف رقم DZ عام مش كود النقلة', p && { code: p.code, op: 'OP-SL-1' });
  N.ok(p && String(p.code) !== 'OP-SL-1', 'كود النقلة الداخلي مش ظاهر في اللينك');
  N.ok(p && p.from_place === 'القاهرة' && p.to_place === 'أسيوط', 'الأماكن بقت بتيجي من العرض', p && { from: p.from_place, to: p.to_place });
  N.ok(p && p.status === 'جاري التنفيذ', 'الحالة زي ما هي', p && p.status);
  N.ok(p && !('driver' in p) && !('price' in p) && !('client' in p), 'مفيش أسماء ولا أسعار في الرد العام', p && Object.keys(p));

  const del = await H.call('DELETE', '/api/share/manage', { cookie: ck, body: { operation: 'OP-SL-1' } });
  N.ok(del.status === 200, 'الإلغاء بيرد 200', del.status + ' ' + del.body.slice(0, 120));
  const st2 = await H.call('GET', '/api/share/manage?operation=OP-SL-1', { cookie: ck });
  N.ok(st2.json && st2.json.active === false, 'بعد الإلغاء: مفيش لينك ساري', st2.body.slice(0, 120));

  const foreign = await H.call('POST', '/api/share/manage', { cookie: ck, body: { operation: 'OP-NOT-MINE' } });
  N.ok(foreign.status === 404 || foreign.status === 400, 'نقلة مش موجودة/مش بتاعته مرفوضة', foreign.status + ' ' + foreign.body.slice(0, 120));
  // ---- الربط في بوابة العميل ----
  const fs = require('node:fs'), path = require('node:path');
  const A = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  N.ok(/onclick: \(\) => shareLinkDialog\(\{ code: s\.code \}\)/.test(A), 'زرار لينك المشاركة مركّب على شاشة الرحلة في بوابة العميل');
  N.ok(/shareLinkDialog\(row\)/.test(A) && /api\('share\/manage\?operation=/.test(A), 'الزرار بيستخدم نفس مسار share/manage (مش مسار جديد)');
  N.ok(/api\('share\/manage', \{ method: 'POST', body: \{ operation: row\.code \} \}\)/.test(A), 'الإنشاء من الواجهة بيبعت رقم النقلة زي ما هو');
  N.done();
})();
