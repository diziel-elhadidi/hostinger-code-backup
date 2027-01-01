'use strict';
// ============================================================================
// DOCS-MISSING (2026-12-28) — `portal/home` بيقول نواقص المستندات من غير نداء لكل رحلة
//
// الأمر (main): `docs_missing` على كل شحنة + `account_docs_missing` على الرد نفسه،
// عشان تطبيق العميل يبني بند «مستندات ناقصة» من نداء واحد.
//
// الفحص سلوكي: بينادي GET /api/portal/home الحقيقي ويقرا الحقول من الرد،
// وبعدها يكمّل المستندات ويتأكد إن النواقص بتقل/تختفي — يعني الحقل مش ثابت.
//   node test/portal-home-docs-missing.test.js
// ============================================================================
const H = require('./_evharness').boot('home-docs');
const D = require('../db');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

(async () => {
  const DS = require('../docscore');
  const need = DS.PARTY_FIELDS.company.map((f) => f.k);

  // عميل ناقص المستندات (شركة) + نقلة بعربية من غير مستندات
  H.ins('parties', { code: 'CL-DM', name: 'عميل مستندات', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
  H.ins('trucks', { code: 'TRK-DM', head_plate: 'أ ب ج 123', type: 'نقل', status: 'نشط', approval: 'معتمد' });   // عربية موجودة من غير أي مستند
  H.ins('offers', { code: 'F-DM', client: 'CL-DM', status: 'مقبول', approval: 'معتمد' });
  H.ins('operations', { code: 'OP-DM1', offer: 'F-DM', status: 'قيد التنفيذ', truck: 'TRK-DM', approval: 'معتمد' });
  H.ins('operations', { code: 'OP-DM2', offer: 'F-DM', status: 'قيد التنفيذ', truck: 'TRK-DM', approval: 'معتمد' });   // نفس العربية: لازم يتكاش
  H.D.bump();   // الصفوف اتكتبت بعد بناء الـcompute — من غير ده mineOps مش هيشوف النقلات

  const ck = H.sess(H.user('dm_client', 'portal', { party: 'CL-DM', perms: JSON.stringify({ owner: true }) }));
  const r1 = await H.call('GET', '/api/portal/home', { cookie: ck });
  ok(r1.status === 200, 'الرئيسية بترد ٢٠٠', r1.status + ' ' + r1.body.slice(0, 140));
  const j1 = r1.json || {};

  // ---- ١) الرد نفسه فيه نواقص الحساب ----
  ok(Array.isArray(j1.account_docs_missing), 'account_docs_missing موجود على الرد وهو قائمة', typeof j1.account_docs_missing);
  ok(Array.isArray(j1.account_docs_missing_ar) && j1.account_docs_missing_ar.length === j1.account_docs_missing.length, 'وفيه النسخة العربية بنفس الطول');
  ok(j1.account_docs_missing.length === need.length, 'عميل فاضي = كل الحقول مطلوبة (' + need.length + ')', JSON.stringify(j1.account_docs_missing));
  ok(j1.account_docs_missing.every((k) => need.includes(k)), 'الأكواد من PARTY_FIELDS نفسها', JSON.stringify(j1.account_docs_missing));
  ok(j1.account_docs_pct === 0, 'النسبة صفر لحساب من غير أي مستند', String(j1.account_docs_pct));

  // ---- ٢) كل شحنة معاها نواقصها ----
  const sh = j1.shipments || [];
  ok(sh.length === 2, 'الشحنتين ظاهرين', String(sh.length));
  const s0 = sh.find((x) => x.code === 'OP-DM1') || {};
  ok(Array.isArray(s0.docs_missing), 'الشحنة فيها docs_missing وهو قائمة', typeof s0.docs_missing);
  ok(s0.docs_missing.length > 0, 'عربية من غير مستندات = نواقص موجودة', JSON.stringify(s0.docs_missing));
  ok(s0.docs_ready === false, 'docs_ready = false (مش جاهزة)', String(s0.docs_ready));
  ok(Array.isArray(s0.docs_missing_ar) && s0.docs_missing_ar.length === s0.docs_missing.length, 'ونسختها العربية بنفس الطول');
  const s1 = sh.find((x) => x.code === 'OP-DM2') || {};
  ok(JSON.stringify(s1.docs_missing) === JSON.stringify(s0.docs_missing), 'نفس العربية على نقلتين = نفس النواقص (حساب واحد)', JSON.stringify(s1.docs_missing));

  // ---- ٣) لما العميل يكمّل بياناته، النواقص بتقل (الحقل حيّ مش ثابت) ----
  const patch = { commercial_reg: 'CR-1', tax_card: 'TC-1', address: 'القاهرة', phone_verified: 1, signed_contract: 1 };
  for (const [k, v] of Object.entries(patch)) { try { D.db.prepare('UPDATE parties SET ' + k + '=? WHERE code=?').run(v, 'CL-DM'); } catch (e) { } }
  const r2 = await H.call('GET', '/api/portal/home', { cookie: ck });
  const j2 = r2.json || {};
  ok(Array.isArray(j2.account_docs_missing) && j2.account_docs_missing.length < j1.account_docs_missing.length, 'بعد استكمال البيانات: النواقص قلت', JSON.stringify(j2.account_docs_missing));
  ok(typeof j2.account_docs_pct === 'number' && j2.account_docs_pct > j1.account_docs_pct, 'والنسبة زادت', String(j2.account_docs_pct));

  // ---- ٤) الشحنة اللي ملهاش عربية لسه: null مش صفر كاذب ----
  H.ins('operations', { code: 'OP-DM3', offer: 'F-DM', status: 'قيد التنفيذ', approval: 'معتمد' });
  H.D.bump();
  const r3 = await H.call('GET', '/api/portal/home', { cookie: ck });
  const s3 = ((r3.json || {}).shipments || []).find((x) => x.code === 'OP-DM3') || {};
  ok(s3.docs_ready === null && Array.isArray(s3.docs_missing) && s3.docs_missing.length === 0, 'نقلة من غير عربية: docs_ready = null ونواقص فاضية', JSON.stringify({ ready: s3.docs_ready, miss: s3.docs_missing }));

  console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
  H.done();
  process.exit(fails ? 1 : 0);
})();
