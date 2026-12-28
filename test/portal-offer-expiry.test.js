'use strict';
// ============================================================================
// OFFER-EXPIRY (2026-12-28) — صلاحية العرض في ردود بوابة العميل
//
// سؤال وكيل التطبيقات: في تاريخ انتهاء للعرض (offer expiry) في portal/home
// و portal/shipment/:code؟ الجدول مكنش فيه عمود صلاحية، فالحقل بقى **محسوب**:
// تاريخ العرض + نافذة من الإعدادات (offer_valid_hours، افتراضي ٤٨ ساعة).
// التيست بينادي المسارات الحقيقية ويغيّر الإعداد ليتأكد إن الحقل محسوب مش ثابت.
//   node test/portal-offer-expiry.test.js
// ============================================================================
const H = require('./_evharness').boot('offer-expiry');
const D = require('../db');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

(async () => {
  H.ins('parties', { code: 'CL-OE', name: 'عميل صلاحية', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
  H.ins('trucks', { code: 'TRK-OE', head_plate: 'ص ع د 9', type: 'نقل', status: 'نشط', approval: 'معتمد' });
  const today = H.D.now().slice(0, 10);
  H.ins('offers', { code: 'F-OE', client: 'CL-OE', status: 'جديد', approval: 'معتمد', date: today, created_at: today + 'T00:00:00Z' });
  H.ins('operations', { code: 'OP-OE1', offer: 'F-OE', status: 'قيد التنفيذ', truck: 'TRK-OE', approval: 'معتمد' });
  H.D.bump();

  const ck = H.sess(H.user('oe_client', 'portal', { party: 'CL-OE', perms: JSON.stringify({ owner: true }) }));
  const r1 = await H.call('GET', '/api/portal/home', { cookie: ck });
  ok(r1.status === 200, 'الرئيسية ٢٠٠', r1.status + ' ' + r1.body.slice(0, 120));
  const j1 = r1.json || {};

  // ---- ١) الشحنة فيها الصلاحية ----
  const sh = (j1.shipments || []).find((x) => x.code === 'OP-OE1') || {};
  ok(!!sh.code, 'الشحنة ظاهرة', JSON.stringify(Object.keys(sh).slice(0, 6)));
  ok(!!sh.offer_expires_at && /^\d{4}-\d{2}-\d{2}T/.test(String(sh.offer_expires_at)), 'الشحنة فيها offer_expires_at', String(sh.offer_expires_at));
  ok(typeof sh.offer_expires_in_h === 'number', 'وفيها offer_expires_in_h رقم', String(sh.offer_expires_in_h));
  ok(sh.offer_expires_in_h > 0 && sh.offer_expires_in_h <= 48, 'الباقي في نافذة الـ٤٨ ساعة', String(sh.offer_expires_in_h));
  ok(sh.offer_valid_hours === 48, 'النافذة الافتراضية ٤٨ ساعة', String(sh.offer_valid_hours));

  // ---- ٢) شاشة النقلة كمان ----
  const r2 = await H.call('GET', '/api/portal/shipment/OP-OE1', { cookie: ck });
  ok(r2.status === 200, 'شاشة النقلة ٢٠٠', r2.status + ' ' + r2.body.slice(0, 120));
  ok(!!(r2.json || {}).offer_expires_at, 'شاشة النقلة فيها offer_expires_at', JSON.stringify((r2.json || {}).offer_expires_at));

  // ---- ٣) الإعداد بيغيّر الحساب (الحقل محسوب مش مخزّن) ----
  D.setSetting('offer_valid_hours', 1);
  const r3 = await H.call('GET', '/api/portal/home', { cookie: ck });
  const sh3 = ((r3.json || {}).shipments || []).find((x) => x.code === 'OP-OE1') || {};
  ok(sh3.offer_valid_hours === 1, 'بعد ما الإعداد بقى ساعة: النافذة اتغيرت', String(sh3.offer_valid_hours));
  ok(sh3.offer_expires_in_h !== sh.offer_expires_in_h, 'والباقي بالساعات اتغير معاها', String(sh3.offer_expires_in_h));
  ok(sh3.offer_expires_in_h <= 24, 'الباقي بقى في حدود الساعة (عرض مستعجل)', String(sh3.offer_expires_in_h));

  console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
  H.done();
  process.exit(fails ? 1 : 0);
})();
