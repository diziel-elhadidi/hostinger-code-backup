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
  // ٣١ ديسمبر ٢٠٢٦: شروط السداد ووسيلتها بقوا إجباريين على العرض (بند 2241) — البند المقيس هنا مش الإجبار.
  const base = { pay_terms: 'immediate', pay_method: 'كاش', client: 'CL-CG', from_place: 'أ', to_place: 'ب', currency: 'EGP', s_currency: 'EGP', tons: 30, trucks_needed: 1, deliver_by: '2027-01-10', weigh_tol: 0.003, start_date: '2026-12-22' };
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
  H.ok('١) اتخزن كود النوع (GENERAL) مش نص', cargoOf(c1) === 'GENERAL', String(cargoOf(c1)));
  const a1 = audits('offer_cargo_normalized');
  H.ok('١) التوحيد اتسجل بكود الطلب', a1.length >= 1 && a1[0].code === c1, JSON.stringify(a1[0]));

  // ٢) النص الرسمي نفسه مايتغيّرش ومايتسجلش توحيد زيادة
  const before = audits('offer_cargo_normalized').length;
  const r2 = await post('بضائع عامة');
  const c2 = codeOf(r2);
  H.ok('٢) النص الرسمي بيتخزن كوده', cargoOf(c2) === 'GENERAL', String(cargoOf(c2)));
  H.ok('٢) مفيش سطر توحيد زيادة', audits('offer_cargo_normalized').length === before, String(audits('offer_cargo_normalized').length - before));

  // ٣) نص حر مش معياري: بيعدّي زي ما هو + cargo_unmatched مسجّل
  const r3 = await post('كراكيب متنوعة ٣٧');
  const c3 = codeOf(r3);
  H.ok('٣) النص الحر بيعدّي (مش بيترفض)', (r3.status === 200 || r3.status === 201) && cargoOf(c3) === 'كراكيب متنوعة ٣٧', r3.status + ' · ' + String(cargoOf(c3)));
  const a3 = audits('cargo_unmatched');
  H.ok('٣) cargo_unmatched اتسجل بكود الطلب', a3.length >= 1 && a3[0].code === c3, JSON.stringify(a3[0]));
  H.ok('٣) التدقيق فيه النص نفسه', !!a3[0] && /كراكيب/.test(String(a3[0].detail)), a3[0] && a3[0].detail);

  // ٤) القراية بتحوّل القديم: صف مخزّن نص «بضاعة عامة» (زي الـ١٦٠ صف القديمة) ⇒ كود معياري + نص السلامة
  D.db.prepare("INSERT OR REPLACE INTO cargo_types (code,name_ar,name_en,active,sort,safety_rules) VALUES ('GENERAL','بضائع عامة','General cargo',1,1,'تأمين إجباري + ربط الحمولة على المحاور')").run();
  D.db.prepare("UPDATE offers SET cargo=? WHERE code=?").run('بضاعة عامة', c1);   // محاكاة صف قديم — نص حر في الداتا
  const BOL = require('../bol');
  const snap = BOL.buildSnapshot({ code: 'OP-CG-1', offer: c1, truck: 'TR-1', driver: 'DR-1' });
  H.ok('٤) القراية طلّعت الكود المعياري', snap.cargo.code === 'GENERAL', String(snap.cargo.code));
  H.ok('٤) اللافتة العربية للعرض', snap.cargo.desc === GENERAL.ar, String(snap.cargo.desc));
  H.ok('٤) نص السلامة وصل من cargo_types', /تأمين إجباري/.test(String(snap.cargo.safety)), String(snap.cargo.safety));
  const html = BOL.printHtml({ bol_no: 'BOL-CG-1', verify_code: 'X1', version: 1, issued_at: new Date().toISOString(), status: 'valid', op_code: 'OP-CG-1', snapshot: JSON.stringify(snap) }, 'client');
  H.ok('٤) اللافتة مطبوعة (مش الكود)', html.indexOf(GENERAL.ar) >= 0 && html.indexOf('GENERAL') < 0, 'label=' + (html.indexOf(GENERAL.ar) >= 0) + ' code=' + (html.indexOf('GENERAL') >= 0));
  H.ok('٤) نص السلامة مطبوع', /تأمين إجباري/.test(html));
  H.ok('٤) الداتا القديمة ما اتلمستش (لسه نص)', cargoOf(c1) === 'بضاعة عامة', String(cargoOf(c1)));
  // ٥) التحويل idempotent: نفس القيمة مرتين = نفس الكود (القراية مش بتتغيّر بتكرارها)
  const r1a = CT.resolve('بضاعة عامة'), r1b = CT.resolve(r1a.code), r1c = CT.resolve('بضاعة عامة');
  H.ok('٥) التحويل idempotent (نفس الكود مرتين)', r1a.code === r1c.code && r1a.code === 'GENERAL', r1a.code + ' / ' + r1c.code);
  H.ok('٥) الكود نفسه بيرجع نفس الكود', r1b.code === r1a.code, r1b.code + ' vs ' + r1a.code);
  H.ok('٥) سطر التدقيق فيه النص الخام + الكود', (function () { const a = audits('offer_cargo_normalized')[0]; if (!a) return false; const d = JSON.parse(a.detail || '{}'); return !!d.got && !!d.stored; })(), JSON.stringify(audits('offer_cargo_normalized')[0] || null));

  process.exit(H.done('cargo-free-text'));
})().catch((e) => { console.log('SETUP_FAIL ' + (e && e.stack || e)); process.exit(1); });
