'use strict';
// ============================================================================
// test/cargo-free-text.test.js — CARGO-FREE-TEXT
//   العيب: cargo نص حر — «بضاعة عامة» و«بضائع عامة» نوعين مختلفين بحرف واحد،
//   والفرق ده بيدخل التصنيف والتسعير.
//   الحل (قرار main ٢٥ ديسمبر): بدائل صريحة مربوطة بأكواد + مطابقة تامة بعد التطبيع،
//   ومفيش fuzzy. اللي مش متطابق بيعدّي كنص حر ويتسجل cargo_unmatched — من غير تخمين نوع.
//   node test/cargo-free-text.test.js
// ============================================================================
const H = require('./_evharness').boot('cargofree');
const D = H.D;
const CT = require('../cargotypes');

(async () => {
  const uid = H.user('adm-cargo', 'admin');
  const cookie = H.sess(uid);
  H.ins('parties', { code: 'CL-CG', name: 'عميل البضاعة', type: 'عميل مباشر', tax_class: 'شركة' });
  const base = { client: 'CL-CG', from_place: 'أ', to_place: 'ب', currency: 'EGP', s_currency: 'EGP', tons: 30, trucks_needed: 1, deliver_by: '2027-01-10', weigh_tol: 0.003, start_date: '2026-12-22' };
  const codeOf = (r) => (r.json && (r.json.code || (r.json.row && r.json.row.code) || (r.json.offer && r.json.offer.code))) || null;
  const cargoOf = (code) => { try { return (D.db.prepare('SELECT cargo FROM offers WHERE code=?').get(String(code)) || {}).cargo; } catch (e) { return null; } };
  const audits = (action) => { try { return D.db.prepare('SELECT code, detail FROM audit WHERE action=? ORDER BY at DESC').all(action); } catch (e) { return []; } };
  const post = (cargo) => H.call('POST', '/api/offers', { cookie, body: Object.assign({}, base, { cargo, calc: 'بالوزن (طن)', unit: 'طن' }) });

  // ٠) وحدة التطبيع نفسها
  const GENERAL = CT.canonOf('بضائع عامة');
  H.ok('٠) النوع الرسمي معروف', !!GENERAL && GENERAL.code === 'GENERAL', JSON.stringify(GENERAL));
  H.ok('٠) «بضاعة عامة» بترجع نفس الكود', (CT.canonOf('بضاعة عامة') || {}).code === 'GENERAL', JSON.stringify(CT.canonOf('بضاعة عامة')));
  H.ok('٠) «بضاعه عامه» (ة/ه) بترجع نفس الكود', (CT.canonOf('بضاعه عامه') || {}).code === 'GENERAL', JSON.stringify(CT.canonOf('بضاعه عامه')));
  H.ok('٠) مسافات زيادة مش بتفرق', (CT.canonOf('  بضائع   عامة ') || {}).code === 'GENERAL');
  H.ok('٠) نوع قريب مايتلخبطش: مجمدة ≠ جافة', (CT.canonOf('مواد غذائية مجمدة') || {}).code === 'FROZEN' && (CT.canonOf('مواد غذائية جافة') || {}).code === 'DRYFOOD');
  H.ok('٠) نص عشوائي = مفيش تطابق', CT.canonOf('كراكيب متنوعة ٣٧') === null);

  // ١) الكتابة المعروفة بتتخزن بالنص الرسمي
  const r1 = await post('بضاعة عامة');
  const c1 = codeOf(r1);
  H.ok('١) الطلب اتعمل', (r1.status === 200 || r1.status === 201) && !!c1, r1.status + ' · ' + String(r1.body).slice(0, 160));
  H.ok('١) اتخزن «بضائع عامة» مش «بضاعة عامة»', cargoOf(c1) === GENERAL.ar, String(cargoOf(c1)));
  const a1 = audits('offer_cargo_normalized');
  H.ok('١) التوحيد اتسجل بكود الطلب', a1.length >= 1 && a1[0].code === c1, JSON.stringify(a1[0]));

  // ٢) النص الرسمي نفسه مايتغيّرش ومايتسجلش توحيد زيادة
  const before = audits('offer_cargo_normalized').length;
  const r2 = await post('بضائع عامة');
  const c2 = codeOf(r2);
  H.ok('٢) النص الرسمي بيتخزن زي ما هو', cargoOf(c2) === GENERAL.ar, String(cargoOf(c2)));
  H.ok('٢) مفيش سطر توحيد زيادة', audits('offer_cargo_normalized').length === before, String(audits('offer_cargo_normalized').length - before));

  // ٣) نص حر مش معياري: بيعدّي زي ما هو + cargo_unmatched مسجّل
  const r3 = await post('كراكيب متنوعة ٣٧');
  const c3 = codeOf(r3);
  H.ok('٣) النص الحر بيعدّي (مش بيترفض)', (r3.status === 200 || r3.status === 201) && cargoOf(c3) === 'كراكيب متنوعة ٣٧', r3.status + ' · ' + String(cargoOf(c3)));
  const a3 = audits('cargo_unmatched');
  H.ok('٣) cargo_unmatched اتسجل بكود الطلب', a3.length >= 1 && a3[0].code === c3, JSON.stringify(a3[0]));
  H.ok('٣) التدقيق فيه النص نفسه', !!a3[0] && /كراكيب/.test(String(a3[0].detail)), a3[0] && a3[0].detail);

  process.exit(H.done('cargo-free-text'));
})().catch((e) => { console.log('SETUP_FAIL ' + (e && e.stack || e)); process.exit(1); });
