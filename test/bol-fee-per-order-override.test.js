'use strict';
// ============================================================================
// test/bol-fee-per-order-override.test.js — BOL-FEE-PER-ORDER-OVERRIDE (بند ٢٦٤٩ · عيب جانبي ٢٩ ديسمبر ٢٠٢٦)
//   العيب: تعديل رسم البوليصة على نقلة بقيمة صفر كان بيتقبل ويتحفظ (fee 0 · source trip)
//   رغم إن نص الكود نفسه: «صفر أو فاضي = الإعداد العام (مش مجانًا)» — يعني بوليصة مجانية بالغلط.
//   المطلوب:
//     (١) صفر = رجوع للإعداد العام (مسح التجاوز)، مش مجانًا
//     (٢) المجانًا الحقيقي مسار صريح: سعر ٠ + سبب + اعتماد الإدارة
//     (٣) أي صف قديم بصفر غير معتمد بيتقرا كإعداد عام (حماية من البيانات الموجودة)
//     (٤) مسار الـAPI (POST /api/operations/:code/bol-fee) بيعمل نفس الكلام
//   node test/bol-fee-per-order-override.test.js
// ============================================================================
const H = require('./_evharness').boot('bolfeeovr');
const D = H.D;

(async () => {
  const uid = H.user('adm-bf', 'admin');
  const cookie = H.sess(uid);
  const uid2 = H.user('ops-bf', 'operations');
  const cookie2 = H.sess(uid2);
  H.ins('operations', { code: 'OP-BF', client: null, status: 'جاري التنفيذ', start_date: '2026-12-22' });
  D.bump();
  const BF = require('../bolfee');
  D.setSetting('paper_bol_fee', 250);

  // ---------- ١) صفر = رجوع للإعداد العام ----------
  BF.setOverride('OP-BF', 700, 'العميل طلب بوليصة ورقية إضافية', { username: 'adm-bf', role: 'admin' });
  H.ok('١) تجاوز بقيمة ٧٠٠ بيتحفظ', BF.feeFor('OP-BF').fee === 700 && BF.feeFor('OP-BF').source === 'trip', JSON.stringify(BF.feeFor('OP-BF')));
  const z = BF.setOverride('OP-BF', 0, 'العميل مش عايز بوليصة ورقية', { username: 'adm-bf', role: 'admin' });
  H.ok('١) صفر بيرجع للإعداد العام مش مجانًا', z && z.source === 'settings' && z.fee === 250, JSON.stringify(z));
  const f1 = BF.feeFor('OP-BF');
  H.ok('١) الرسم الفعلي بقى ٢٥٠ (مش صفر)', f1.fee === 250 && f1.source === 'settings', JSON.stringify(f1));
  H.ok('١) التجاوز اتشال من الجدول', BF.overrideOf('OP-BF') === null, JSON.stringify(BF.overrideOf('OP-BF')));
  H.ok('١) الرجوع متسجل في التدقيق بسبب', (() => { try { return D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='op_bol_fee_zero_fallback' AND code='OP-BF'").get().n >= 1; } catch (e) { return false; } })());

  // ---------- ٢) المجانًا الحقيقي: مسار صريح باعتماد الإدارة ----------
  let forb = null;
  try { BF.setOverride('OP-BF', 0, 'بوليصة مجانية لعميل استراتيجي', { username: 'ops-bf', role: 'operations' }, { free: true }); } catch (e) { forb = e; }
  H.ok('٢) مجانًا من غير اعتماد الإدارة مرفوض', !!forb && forb.status === 403, forb && (forb.status + ' ' + forb.message));
  const fr = BF.setOverride('OP-BF', 0, 'بوليصة مجانية لعميل استراتيجي', { username: 'adm-bf', role: 'admin' }, { free: true });
  H.ok('٢) مجانًا باعتماد الإدارة بيتحفظ بصفر', fr && fr.fee === 0, JSON.stringify(fr));
  const f2 = BF.feeFor('OP-BF');
  H.ok('٢) الرسم الفعلي صفر ومصدره النقلة (مجانًا معتمد)', f2.fee === 0 && f2.source === 'trip', JSON.stringify(f2));
  H.ok('٢) السبب متعلّم إنه مجانًا معتمد', /^\[مجانًا معتمد\]/.test(String((f2.override || {}).reason || '')), JSON.stringify(f2.override));

  // ---------- ٣) صف قديم بصفر غير معتمد = إعداد عام ----------
  D.db.prepare("INSERT INTO op_bol_fee(operation,fee,reason,set_by,set_at) VALUES('OP-BF-OLD',0,'صف قديم',?,?) ON CONFLICT(operation) DO UPDATE SET fee=0, reason='صف قديم'").run('old', D.now());
  const f3 = BF.feeFor('OP-BF-OLD');
  H.ok('٣) صفر قديم غير معتمد بيتقرا إعداد عام', f3.fee === 250 && f3.source === 'settings', JSON.stringify(f3));

  // ---------- ٤) مسار الـAPI ----------
  const r1 = await H.call('POST', '/api/operations/OP-BF/bol-fee', { cookie, body: { fee: 0, reason: 'رجوع للإعداد' } });
  H.ok('٤) الـAPI بيرجع fallback_to_settings للصفر', r1.status === 200 && r1.json && r1.json.fallback_to_settings === true, r1.status + ' · ' + String(r1.body).slice(0, 160));
  const r2 = await H.call('POST', '/api/operations/OP-BF/bol-fee', { cookie, body: { fee: 300, reason: 'بوليصة إضافية' } });
  H.ok('٤) الـAPI بيحفظ تجاوز موجب', r2.status === 200 && r2.json && r2.json.paper_bol_fee_override === 300, r2.status + ' · ' + String(r2.body).slice(0, 160));
  const r3 = await H.call('POST', '/api/operations/OP-BF/bol-fee', { cookie: cookie2, body: { fee: 100, reason: 'محاولة تشغيل' } });
  H.ok('٤) التشغيل مش مسموح له يعدّل رسم البوليصة', r3.status === 403, r3.status);

  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.message)); process.exit(1); });
