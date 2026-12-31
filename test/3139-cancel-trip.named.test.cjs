'use strict';
// test/3139-cancel-trip.named.test.cjs — بند 3139: إلغاء النقلة
//   اللي بيتأكد (سلوك على السيرفر الحقيقي، مش فحص نص):
//   ١) الإلغاء بيمشي على نفس مسار الحفظ PUT /api/operations/<code> — مفيش مسار موازي
//   ٢) مدير من غير سبب ⇒ ٤٠٠ بسبب مكتوب مطلوب (cancel_reason)
//   ٣) موظف أوبريشن (role operations) ⇒ ٤٠٣ «إلغاء الرحلة للإدارة فقط»
//   ٤) مدير + سبب + نقلة نضيفة ⇒ ٢٠٠ والحالة بقت «ملغاة»
//   ٥) مدير + سبب + نقلة عليها دفعة ⇒ ٤٠٠ (opcancel.check بيمنع)
const H = require('./_evharness').boot('3139');
const D = require('../db');

(async () => {
  const admin = H.user('adm3139', 'admin');
  const ops = H.user('ops3139', 'operations');
  const cA = H.sess(admin), cO = H.sess(ops);
  const put = (cookie, code, body) => H.call('PUT', '/api/operations/' + encodeURIComponent(code), { cookie, body });

  // _clinked = مجموع قيود ledger بنوع «تحصيل من عميل» (meta.PAY_C) اللي party = عميل النقلة وعملتها = عملة النقلة
  const CLIENT = 'CD-3139';
  const mk = (code, extra) => H.ins('operations', Object.assign({
    code, status: 'في الطريق', start_date: '2026-12-30', client: CLIENT, client_name: 'عميل 3139', c_cur: 'EGP',
    from_place: 'القاهرة', to_place: 'الإسكندرية', created_by: 'adm3139',
  }, extra || {}));

  // ١) الحالة الابتدائية محفوظة (يعني التيست بيتكلم مع السيرفر فعلًا)
  mk('OP-3139-A'); mk('OP-3139-B'); mk('OP-3139-C');
  const r0 = await H.call('GET', '/api/operations/OP-3139-A', { cookie: cA });
  H.ok('3139 · النقلة موجودة والحالة «في الطريق» قبل أي إلغاء', r0.status === 200 && String((r0.json || {}).status || '') === 'في الطريق', 'status ' + r0.status + ' · ' + JSON.stringify(r0.json || {}).slice(0, 120));

  // ٢) مدير من غير سبب
  const r1 = await put(cA, 'OP-3139-A', { status: 'ملغاة' });
  H.ok('3139 · مدير من غير سبب ⇒ ٤٠٠ ورسالة بتطلب cancel_reason', r1.status === 400 && /cancel_reason/.test(String((r1.json || {}).error || '')), 'status ' + r1.status + ' · ' + String((r1.json || {}).error || '').slice(0, 140));

  // ٣) موظف أوبريشن بسبب
  const r2 = await put(cO, 'OP-3139-B', { status: 'ملغاة', cancel_reason: 'العميل لغى' });
  H.ok('3139 · موظف أوبريشن ⇒ ٤٠٣ (الإلغاء للإدارة فقط)', r2.status === 403, 'status ' + r2.status + ' · ' + String((r2.json || {}).error || '').slice(0, 120));

  // ٤) مدير + سبب + نقلة نضيفة
  const r3 = await put(cA, 'OP-3139-C', { status: 'ملغاة', cancel_reason: 'العميل لغى الطلب قبل التحميل' });
  H.ok('3139 · مدير + سبب ⇒ ٢٠٠', r3.status === 200, 'status ' + r3.status + ' · ' + String((r3.json || {}).error || '').slice(0, 140));
  const r4 = await H.call('GET', '/api/operations/OP-3139-C', { cookie: cA });
  H.ok('3139 · بعد الإلغاء الحالة «ملغاة» والسبب متسجل', String((r4.json || {}).status || '') === 'ملغاة' && /العميل لغى/.test(String((r4.json || {}).cancel_reason || '')), 'status ' + String((r4.json || {}).status || '') + ' · reason ' + String((r4.json || {}).cancel_reason || ''));

  // ٥) على النقلة دفعة حقيقية (من مسار المنتج) ⇒ ممنوع الإلغاء (opcancel.check)
  //    الدفعة بتتسجل بـPOST /api/ledger زي الشاشة، وبتتعتمد بـreview='معتمد' (مسار الاعتماد الحقيقي بيطلب FIN_TOTP، فبنتخطاه في الفيكستشر بس)
  H.ins('parties', { code: 'CD-3139', name: 'عميل 3139', type: 'عميل', status: 'نشط', approval: 'معتمد', phone: '01000003139' });
  H.ins('offers', { code: 'OF-3139', client: CLIENT, status: 'مؤكد', date: '2026-12-20', from_place: 'القاهرة', to_place: 'الإسكندرية' });
  const paid = H.ins('operations', { code: 'OP-3139-D', status: 'تم التحميل', offer: 'OF-3139', start_date: '2026-12-20', approval: 'معتمد', c_cur: 'EGP', tons: 20, c_rate: 500, created_by: 'adm3139' });
  const pay = await H.call('POST', '/api/ledger', { cookie: cA, body: { date: '2026-12-30', type: 'تحصيل من عميل', party: CLIENT, currency: 'EGP', net: 500, method: 'نقدي', operation: 'OP-3139-D', notes: 'دفعة اختبار 3139' } });
  const payCode = (pay.json || {}).code;
  try { D.db.prepare("UPDATE ledger SET review='معتمد' WHERE code=?").run(payCode); } catch (e) { console.log('approve seed:', e.message); }
  const g5 = await H.call('GET', '/api/operations/OP-3139-D', { cookie: cA });
  const camt = Number((g5.json || {}).camt) || 0;
  H.ok('3139 · الدفعة اترصدت على النقلة (camt > 0) — يعني الفحص بيتكلم عن دفعة حقيقية', camt > 0, 'camt=' + camt + ' · ledger=' + payCode);
  const r5 = await put(cA, 'OP-3139-D', { status: 'ملغاة', cancel_reason: 'العميل لغى' });
  H.ok('3139 · نقلة عليها دفعة ⇒ مرفوض ٤٠٠ برسالة الدفعات', r5.status === 400 && /دفعات/.test(String((r5.json || {}).error || '')), 'status ' + r5.status + ' · ' + String((r5.json || {}).error || '').slice(0, 140));
  const g6 = await H.call('GET', '/api/operations/OP-3139-D', { cookie: cA });
  H.ok('3139 · النقلة اللي عليها دفعة فضلت «تم التحميل» (ماتلغتش)', String((g6.json || {}).status || '') === 'تم التحميل', 'status ' + String((g6.json || {}).status || '') + ' · trip ' + paid);

  H.done();
})();
