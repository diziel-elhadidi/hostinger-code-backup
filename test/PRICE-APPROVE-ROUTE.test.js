'use strict';
// ============================================================================
// test/PRICE-APPROVE-ROUTE.test.js — PRICE-APPROVE-NO-ROUTE (صف ٣١٠٥)
//   «الموافقة على السعر بلا مسار — مفيش طريق شرعي يوصل للاعتماد».
//   المسار مكتوب في priceapprove.js واتوصّل بالديسپاتش ٢٩ ديسمبر. الفحص بيثبت إنه موجود فعلًا:
//   GET بيرجّع الحالة (مش ٤٠٤) · POST بيعتمد ويحفظ مين وامتى · المستخدم غير المصرّح بياخد ٤٠٣ مش ٤٠٤.
//   node test/PRICE-APPROVE-ROUTE.test.js
// ============================================================================
process.env.FORCE_TEST_FILTER = '0';
const H = require('./_evharness').boot('pa-route');
const D = require('../db');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

(async () => {
  const today = H.D.now().slice(0, 10);
  H.ins('parties', { code: 'CL-PA', name: 'عميل الاعتماد', type: 'عميل مباشر', kind: 'client', status: 'نشط', approval: 'معتمد', pay_terms: 'نقدي', credit_days: 0, phone: '01000000961' });
  H.ins('offers', { code: 'OF-PA1', client: 'CL-PA', status: 'جديد', approval: 'معتمد', date: today, price: 9000, currency: 'EGP', pay_terms: 'نقدي', from_place: 'القاهرة', to_place: 'أسيوط', trucks_needed: 1, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', qty_plan: 1 });
  H.D.bump();
  delete process.env.DIZIEL_TEST_FAST_LOGIN; delete process.env.DIZIEL_TEST_STEPUP;

  const uMgr = H.user('pa_mgr', 'acc_mgr', { email_verified: 1, totp_enabled: 1 });
  try { H.ins('fin_permits', { username: uMgr.username || 'pa_mgr', capability: 'all', active: 1, granted_by: 'adm', granted_at: today, reason: 'تيست' }); } catch (e) { }
  const uOps = H.user('pa_ops', 'operations', { email_verified: 1 });
  const ckM = H.sess(uMgr), ckO = H.sess(uOps);

  const g0 = await H.call('GET', '/api/offers/OF-PA1/price-approve', { cookie: ckM });
  ok(g0.status === 200, '١) GET حالة الاعتماد ⇒ ٢٠٠ (المسار موجود مش ٤٠٤)', g0.status + ' ' + String(g0.body).slice(0, 160));
  ok(g0.json && g0.json.state && g0.json.state.approved === false, '١) وقبل الاعتماد الحالة approved=false', JSON.stringify(g0.json && g0.json.state));

  const p0 = await H.call('POST', '/api/offers/OF-PA1/price-approve', { cookie: ckM, body: { account_password: 'pw-pa_mgr', note: 'اعتماد تيست' } });
  ok(p0.status === 200, '٢) POST اعتماد السعر ⇒ ٢٠٠', p0.status + ' ' + String(p0.body).slice(0, 200));
  ok(p0.json && p0.json.state && p0.json.state.approved === true, '٢) والحالة بقت approved=true', JSON.stringify(p0.json && p0.json.state));
  ok(String((p0.json && p0.json.state && p0.json.state.by) || '') !== '', '٢) ومين اعتمد متسجل', JSON.stringify(p0.json && p0.json.state && p0.json.state.by));

  const g1 = await H.call('GET', '/api/offers/OF-PA1/price-approve', { cookie: ckM });
  ok(g1.status === 200 && g1.json && g1.json.state && g1.json.state.approved === true, '٣) GET بعد الاعتماد بيوري الحالة الجديدة', g1.status + ' ' + String(g1.body).slice(0, 160));

  const forb = await H.call('POST', '/api/offers/OF-PA1/price-approve', { cookie: ckO, body: { note: 'محاولة' } });
  ok(forb.status === 403, '٤) دور مش من صلاحيته ⇒ ٤٠٣ (مش ٤٠٤ ولا اعتماد)', forb.status + ' ' + String(forb.body).slice(0, 160));

  const nf = await H.call('GET', '/api/offers/NO-SUCH/price-approve', { cookie: ckM });
  ok(nf.status === 404, '٥) عرض مش موجود ⇒ ٤٠٤', nf.status);

  H.done(null, { pass: checks - fails, fail: fails });
})().catch((e) => { console.log('✗ استثناء — ' + (e && e.stack || e)); H.done(null, { pass: checks - fails, fail: fails + 1 }); });
