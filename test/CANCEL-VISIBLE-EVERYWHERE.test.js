'use strict';
// ============================================================================
// test/CANCEL-VISIBLE-EVERYWHERE.test.js — ١ يناير ٢٠٢٧
//   الفحص ضغط «Cancel request (متبقي 5:19)» على طلب حقيقي:
//     • الكارت في «طلباتي» قال «العميل ألغى خلال فترة السماح» — والحالة لسه New
//     • صفحة الطلب فضلت «بانتظار موافقة الشركة» — مفيش ذكر للإلغاء
//     • الرسالة: «العميل ألغى خلال فترة السماح: العميل ألغى خلال فترة السماح» (مكررة)
//   الحارس: بعد الإلغاء، الحالة في الـAPI · الكارت في القايمة · صفحة الطلب — التلاتة متسقين،
//   والرسالة مش مكررة. بيتشغّل على السيرفر الحقيقي وقاعدة حقيقية.
//   التشغيل: node test/CANCEL-VISIBLE-EVERYWHERE.test.js
// ============================================================================
const H = require('./_evharness').boot('cancelvis');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع «' + w + '» · طلع «' + g + '»');

const CODE = 'ORD-CN-1';
H.ins('parties', { code: 'CL-CN1', name: 'عميل إلغاء', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
const uid = H.user('cn.client', 'portal', { party: 'CL-CN1', perms: JSON.stringify({ request: true, accounts: true, owner: true }) });
const ck = H.sess(uid);
H.ins('offers', { code: CODE, date: '2027-01-01', client: 'CL-CN1', status: 'جديد', approval: 'بانتظار الموافقة', from_place: 'القاهرة', to_place: 'أسوان', tons: 20, source: 'تطبيق', created_at: new Date().toISOString() });

const read = async (p) => { const g = await H.call('GET', p, { cookie: ck }); let r = {}; try { r = JSON.parse(String(g.body)); } catch (e) { } return { status: g.status, r }; };

(async () => {
  const before = await read('/api/portal/requests/' + CODE);
  ok(before.r && (before.r.can_cancel === true || before.r.cancel_left), '٠) الطلب قابل للإلغاء قبل الضغط', JSON.stringify(before.r && { s: before.r.status, c: before.r.can_cancel, l: before.r.cancel_left }));

  // العميل بيضغط «إلغاء الطلب» — من غير سبب (الحالة اللي طلعت الرسالة المكررة)
  const c1 = await H.call('POST', '/api/portal/requests/' + CODE + '/cancel', { cookie: ck, body: {} });
  eq(c1.status, 200, '١) الإلغاء ⇒ ٢٠٠', c1.body);

  const after = await read('/api/portal/requests/' + CODE);
  const st = String((after.r && after.r.status) || '');
  ok(/ملغي|ملغى|ملغاة|cancel/i.test(st), '٢) الـAPI بيرجّع حالة إلغاء حقيقية (مش New)', st);
  ok(after.r && after.r.cancelled === true, '٣) صفحة الطلب عارفة إنه ملغي', JSON.stringify(after.r && { cancelled: after.r.cancelled, state: after.r.state }));
  ok(!/بانتظار موافقة/.test(String((after.r && after.r.state) || '')), '٤) صفحة الطلب مابقيتش «بانتظار موافقة الشركة»', String(after.r && after.r.state));
  ok(!after.r.can_cancel, '٥) زرار الإلغاء اختفى بعد الإلغاء');

  const reason = String((after.r && after.r.cancel_reason) || '');
  const dup = 'العميل ألغى خلال فترة السماح';
  ok(reason.indexOf(dup) === reason.lastIndexOf(dup), '٦) الرسالة مش مكررة (البادئة مرة واحدة)', reason);
  ok(reason.length > 0, '٦) الرسالة موجودة', reason);

  // الكارت في «طلباتي»
  const home = await read('/api/portal/home');
  const list = (home.r && (home.r.requests || home.r.offers || [])) || [];
  const card = (list || []).find((x) => String(x.code) === CODE) || {};
  ok(!!card.code, '٧) الطلب ظاهر في القايمة', JSON.stringify(list).slice(0, 200));
  ok(!!(after.r && after.r.cancelled_at), '١٠) وقت الإلغاء بيوصل للعميل', String(after.r && after.r.cancelled_at));
  ok(card.cancelled === true, '٨) كارت القايمة ملغي كمان', JSON.stringify({ s: card.status, c: card.cancelled, st: card.state }));
  eq(String(card.status || ''), st, '٩) نفس الحالة في القايمة وصفحة الطلب');

  console.log((fails ? 'FAIL' : 'OK') + ' cancel-visible-everywhere — ' + (checks - fails) + '/' + checks);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء — ' + (e && e.stack || e)); process.exit(1); });
