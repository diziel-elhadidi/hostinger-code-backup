'use strict';
// ============================================================================
// COLLECT-BLOCKREASON-MISSING — بوابة إيقاف الطلبات الجديدة عند تجاوز حد الائتمان.
//   قبل كده server.js كان بينادي collect.blockReason وهي مش موجودة، والـtry/catch
//   حواليه كان بيرجّع blocked:false بصمت — يعني البوابة عمرها ما اشتغلت.
//   (١) blockReason موجودة وبترجّع أرقامها (الحد والالتزام بعده).
//   (٢) عميل **مش آجل** تعدّى حده: credit_gate_mode=block ⇒ ٤٠٠ «موقوف عن الطلبات الجديدة» + سبب مكتوب.
//   (٣) نفس العميل بسبب مكتوب (٥+) من مسؤول مالي ⇒ بيعدي.
//   (٤) credit_gate_mode=off: البوابة مقفولة (السلوك الافتراضي — صفر ائتمان = مش منع).
//   ٢٨ ديسمبر ٢٠٢٦ (قرار محمد ٢٥ ديسمبر، عبر main ٦:٢٩م): العميل **الآجل بأيام متفق عليها**
//   معلومة بس — مش تحذير ومش وقف. الفحوص اللي كانت بتطلب منع الحالة دي اتصلحت على القرار،
//   والفحوص اللي بتقيس المنع اتنقلت لعميل مش آجل (عشان الحارس يفضل مختبَر).
//   node test/collect-blockreason-missing.test.js
// ============================================================================
const H = require('./_evharness').boot('blockreason');
const _ok0 = H.ok.bind(H); H.ok = (c, l, x) => _ok0(c, 'COLLECT-BLOCKREASON-MISSING: ' + l, x);
const D = H.D, ins = H.ins, now = D.now();
const C = require('../collect');
ins('parties', { code: 'CL-CB', type: 'عميل مباشر', name: 'عميل الحد', status: 'نشط', approval: 'معتمد', credit_limit: 1000, credit_days: 30, created_at: now, is_test: 0 });
ins('offers', { code: 'OF-CB0', date: '2026-12-01', client: 'CL-CB', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', price: 5000, tons: 20, pay_terms: 'آجل', approval: 'معتمد', created_at: now, is_test: 0 });
ins('operations', { code: 'OP-CB0', offer: 'OF-CB0', status: 'تحت التشغيل', start_date: '2026-12-02', truck: 'TR-CB', tons: 20, c_rate: 5000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'pending', is_test: 0 });
const boss = H.user('u-boss-cb', 'admin', {});
const ck = H.sess(boss);
const BODY = { client: 'CL-CB', from_place: 'القاهرة', to_place: 'أسوان', price: 2000, tons: 20, trucks_needed: 1, unit: 'طن', pay_terms: 'آجل', deliver_by: '2027-01-15', weigh_tol: 0.003, body_type: 'ستاندرد', status: 'جديد' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const setMode = async (m) => { D.setSetting('credit_gate_mode', m, 'test'); try { D.bump(); } catch (e) { } await wait(1100); };   // كاش الإعدادات ثانية واحدة

(async () => {
  await setMode('block');
  // (١) عميل آجل ٣٠ يوم + حد ١٠٠٠ ⇒ قرار محمد ٢٥ ديسمبر (عبر main ٦:٢٩م): معلومة بس، مش تحذير ومش وقف.
  const cb = C.blockReason('CL-CB', 2000, { payTerms: 'آجل' });
  H.ok(cb.blocked === false && cb.kind === 'info', 'COLLECT-BLOCKREASON-MISSING: العميل الآجل المتفق عليه = معلومة مش منع (قرار محمد ٢٥ ديسمبر)', JSON.stringify(cb));
  H.ok(cb.limit === 1000 && cb.after > 1000, 'COLLECT-BLOCKREASON-MISSING: المعلومة فيها الحد والالتزام بعده', JSON.stringify({ limit: cb.limit, after: cb.after }));
  const rInfo = await H.call('POST', '/api/offers', { cookie: ck, body: BODY });
  H.ok(rInfo.status === 200, 'COLLECT-BLOCKREASON-MISSING: طلب الآجل المتفق عليه بيعدي (معلومة مش وقف)', rInfo.status + ' ' + rInfo.body.slice(0, 200));

  // (٢) المنع الحقيقي: عميل **مش آجل** (credit_days = 0) بحد ١٠٠٠ — الحارس لازم يحرس
  ins('parties', { code: 'CL-NB', type: 'عميل مباشر', name: 'عميل غير آجل', status: 'نشط', approval: 'معتمد', credit_limit: 1000, credit_days: 0, created_at: now, is_test: 0 });
  ins('offers', { code: 'OF-NB0', date: '2026-12-01', client: 'CL-NB', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', approval: 'معتمد', price: 5000, tons: 20, pay_terms: 'آجل', is_test: 0 });
  ins('operations', { code: 'OP-NB0', offer: 'OF-NB0', status: 'تحت التشغيل', start_date: '2026-12-02', tons: 20, c_rate: 5000, calc: 'بالنقلة', c_cur: 'جنيه', is_test: 0 });
  D.bump(); await wait(1100);
  const nb = C.blockReason('CL-NB', 2000, { payTerms: 'آجل' });
  H.ok(nb.blocked === true && String(nb.why || '').length > 5, 'COLLECT-BLOCKREASON-MISSING: العميل غير الآجل بيتمنع بسبب مكتوب', JSON.stringify(nb));
  H.ok(/\d/.test(String(nb.why || '')), 'COLLECT-BLOCKREASON-MISSING: السبب فيه الأرقام', String(nb.why || '').slice(0, 140));
  const r1 = await H.call('POST', '/api/offers', { cookie: ck, body: Object.assign({}, BODY, { client: 'CL-NB' }) });
  // COLLECT-BLOCKREASON-ORDER (٣١ ديسمبر ٢٠٢٦): المسار فيه بوابتين ائتمان — بوابة الجدارة الائتمانية في راوت
  // العروض بتسبق collect.blockReason، فبترد برسالتها هي («على حد ائتمان …»). الفحص بيقيس **المنع بسبب مكتوب**
  // مش صياغة رسالة بوابة معينة؛ وصياغة بوابة collect نفسها مقيسة فوق مباشرة من C.blockReason.
  H.ok(r1.status === 400 && /الحد الائتماني|حد ائتمان|الجدارة الائتمانية|موقوف/.test(r1.body), 'COLLECT-BLOCKREASON-MISSING: طلب جديد فوق الحد بيترفض بالسبب', r1.status + ' ' + r1.body.slice(0, 200));
  const shortReason = await H.call('POST', '/api/offers', { cookie: ck, body: Object.assign({}, BODY, { client: 'CL-NB', credit_override: 'خ' }) });
  H.ok(shortReason.status === 400, 'COLLECT-BLOCKREASON-MISSING: سبب قصير (أقل من ٥ حروف) مش استثناء — لسه مرفوض', shortReason.status + ' ' + shortReason.body.slice(0, 200));
  const r2 = await H.call('POST', '/api/offers', { cookie: ck, body: Object.assign({}, BODY, { client: 'CL-NB', credit_override: 'استثناء إداري معتمد من المالك' }) });
  H.ok(r2.status === 200, 'COLLECT-BLOCKREASON-MISSING: مسؤول مالي بسبب مكتوب (٥+) بيعدّي', r2.status + ' ' + r2.body.slice(0, 220));

  await setMode('off');
  const r3 = await H.call('POST', '/api/offers', { cookie: ck, body: BODY });
  H.ok(r3.status === 200, 'COLLECT-BLOCKREASON-MISSING: credit_gate_mode=off — البوابة مقفولة والطلب بيعدي', r3.status + ' ' + r3.body.slice(0, 220));
  H.done('بوابة حد الائتمان: موجودة، بتمنع بالرقم، والاستثناء بسبب مسجل');
})().catch((e) => { console.error(e); process.exit(1); });
