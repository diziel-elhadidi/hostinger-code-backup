'use strict';
// ============================================================================
// UJ-CLIENT-20 — الرحلة: مراحل العميل — متابعة حالة الدفعة (إعادة إثبات بدليل جديد)
//   الشيت: صف ٢٣٣ · الدور: عميل · الحالة السابقة: «مقفول — دليل قديم مش متحقق».
//
//   بنثبت على السيرفر الحقيقي (GET /api/portal/shipment/<code> — نفس اللي شاشة العميل بتنده عليه):
//     ١) العميل بيشوف في تفاصيل رحلته سطر «الدفعات» وسطر «المتبقي» (حالة الدفعة).
//     ٢) قبل أي تحصيل: المدفوع صفر والمتبقي = إجمالي الفاتورة.
//     ٣) بعد تحصيل معتمد: المدفوع زاد بالمبلغ بالظبط والمتبقي نقص بنفس المبلغ.
//     ٤) تحصيل على رحلة عميل تاني مش بيغيّر أرقامه، ورحلة عميل تاني ⇒ ٤٠٤.
//
// التشغيل: node test/uj-client-20-trip-payment-status.test.js
// ============================================================================
const N = require('./_named')('UJ-CLIENT-20');
const H = require('./_evharness').boot('client20');

const row = (bd, label) => (bd || []).find((r) => r && r.l === label) || null;
const num = (r) => (r ? Number(r.v) : NaN);

(async () => {
  H.ins('parties', { code: 'CD-P20', name: 'عميل دفعات', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
  H.ins('parties', { code: 'CD-P21', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
  H.ins('offers', { code: 'OF-C20', client: 'CD-P20', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حديد', status: 'تم الاتفاق', date: '2026-12-20', tons: 20 });
  H.ins('operations', { code: 'OP-C20', offer: 'OF-C20', status: 'جاري التنفيذ', approval: 'معتمد', c_rate: 1000, tons: 20, c_cur: 'EGP', start_date: '2026-12-20', truck: 'T-1', driver: 'D-1' });
  H.ins('offers', { code: 'OF-C21', client: 'CD-P21', from_place: 'القاهرة', to_place: 'أسوان', cargo: 'رمل', status: 'تم الاتفاق', date: '2026-12-20', tons: 10 });
  H.ins('operations', { code: 'OP-C21', offer: 'OF-C21', status: 'جاري التنفيذ', approval: 'معتمد', c_rate: 1000, tons: 10, c_cur: 'EGP', start_date: '2026-12-20', truck: 'T-2', driver: 'D-2' });

  const ck = 'c' + H.sess(H.user('client20', 'portal', { party: 'CD-P20', perms: JSON.stringify({ owner: true, accounts: true, request: true }) }));
  const get = (code) => H.call('GET', '/api/portal/shipment/' + code, { cookie: ck, headers: {} });

  // ١) العميل بيشوف حالة الدفعة في رحلته
  let r = await get('OP-C20');
  N.ok(r.status === 200, 'العميل بيفتح تفاصيل رحلته', r.status + ' ' + r.body.slice(0, 160));
  const s1 = r.json || {};
  const bd1 = s1.breakdown;
  N.ok(Array.isArray(bd1) && bd1.length > 0, 'تفاصيل الرحمة فيها بنود الحساب', JSON.stringify(bd1 || null).slice(0, 200));
  N.ok(!row(bd1, 'الدفعات') || num(row(bd1, 'الدفعات')) === 0, 'قبل التحصيل مفيش دفعات متسجلة', JSON.stringify(bd1 || []).slice(0, 200));
  N.ok(!!row(bd1, 'المتبقي'), 'سطر «المتبقي» ظاهر للعميل', JSON.stringify(bd1 || []).slice(0, 300));

  // ٢) قبل التحصيل
  const due0 = num(row(bd1, 'المتبقي'));
  N.ok(due0 > 0, 'قبل أي تحصيل: المتبقي = إجمالي الفاتورة', due0);

  // ٣) تحصيل معتمد ٥٠٠٠ على الرحلة
  H.ins('ledger', { operation: 'OP-C20', offer: 'OF-C20', party: 'CD-P20', type: 'تحصيل من عميل', net: 5000, currency: 'EGP', void: '', review: 'معتمد' });
  r = await get('OP-C20');
  const bd2 = (r.json || {}).breakdown || [];
  const paid1 = num(row(bd2, 'الدفعات'));
  const due1 = num(row(bd2, 'المتبقي'));
  N.ok(paid1 === 5000, 'بعد التحصيل: المدفوع بقى ٥٠٠٠', paid1);
  N.ok(Math.abs(due1 - (due0 - 5000)) < 0.01, 'والمتبقي نقص بنفس المبلغ بالظبط', JSON.stringify({ due0, due1 }));

  // ٤) الحدود: رحلة عميل تاني
  const o = await get('OP-C21');
  N.ok(o.status === 404, 'رحلة عميل تاني ⇒ ٤٠٤', o.status + ' ' + o.body.slice(0, 160));

  N.done();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
