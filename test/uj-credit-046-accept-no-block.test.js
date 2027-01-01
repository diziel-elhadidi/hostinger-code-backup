'use strict';
// ============================================================================
// UJ-CREDIT-046-ACCEPT — بوابة حد الائتمان على قبول العرض
//   قرار محمد ٢٥ ديسمبر ٢٠٢٦ (٨:٢٩م): البوابة **شغالة** على قبول العرض، وده **بيلغي أمر ٠٤٦** في النقطة دي
//   (٠٤٦ — ٢٢ ديسمبر — كان «مفيش ائتمان عملاء… قبول العرض مايتقفلش بسبب أقساط»).
//   القواعد: الحد صفر + آجل ⇒ ممنوع (٤٠٢) · الحد صفر + كاش ⇒ بيعدي · فوق الحد ⇒ ممنوع · داخل الحد ⇒ بيعدي.
//   الفيكستشر: CL-NB حده ١٠٠٠ وعليه أقساط ٥٠٠٠ · CL-OK حده ٥٠٠٠٠ · CL-ZERO حده صفر.
//   node test/uj-credit-046-accept-no-block.test.js
// ============================================================================
const H = require('./_evharness').boot('cr046acc');

(async () => {
  const today = new Date().toISOString().slice(0, 10);
  const later = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
  const base = { type: 'عميل مباشر', kind: 'client', status: 'نشط', approval: 'معتمد', credit_days: 30 };

  H.ins('parties', Object.assign({ code: 'CL-NB', name: 'عميل أقساط', credit_limit: 1000, pay_terms: 'آجل ٣٠ يوم', phone: '01000000077', email: 'nb@x.co' }, base));
  H.ins('parties', Object.assign({ code: 'CL-OK', name: 'عميل داخل الحد', credit_limit: 50000, pay_terms: 'آجل ٣٠ يوم', phone: '01000000078', email: 'ok@x.co' }, base));
  H.ins('parties', Object.assign({ code: 'CL-ZERO', name: 'عميل بلا حد', credit_limit: 0, pay_terms: 'آجل ٣٠ يوم', phone: '01000000079', email: 'zero@x.co' }, base));

  // أقساط غير مسددة فوق حد الائتمان لـCL-NB
  const DP = require('../debtplans');
  try { DP.ensure(); } catch (e) {}
  H.ins('debt_plans', { code: 'DP-NB', party: 'CL-NB', status: 'نشط', total: 5000, count: 1, created_at: new Date().toISOString() });
  H.ins('debt_installments', { plan: 'DP-NB', seq: 1, due_date: later, amount: 5000, paid_amount: 0, status: 'مستحق' });

  H.ins('places', { code: 'PL-CAI', name: 'القاهرة', gov: 'القاهرة', lat: 30.0444, lng: 31.2357, active: 1 });
  H.ins('places', { code: 'PL-ASY', name: 'أسيوط', gov: 'أسيوط', lat: 27.1809, lng: 31.1837, active: 1 });
  H.ins('drivers', { code: 'DR-NB', name: 'سواق اختبار', status: 'نشط', phone: '01000000088', license_exp: '2027-12-31', license_no: 'LIC-NB', national_id: '29001011234567' });
  for (const k of ['صورة الوجه', 'السجل التجاري', 'رخصة القيادة', 'الرقم القومي']) { try { H.ins('attachments', { entity: 'drivers', ref_code: 'DR-NB', kind: k, review: 'معتمد', filename: k + '.jpg', created_at: new Date().toISOString() }); } catch (e) {} }
  H.ins('trucks', { code: 'TR-NB', plate: 'NB-1', status: 'نشط' });
  try { H.D.setSetting('docs_gate_enforce', false); H.D.setSetting('licgate_allow', true); H.D.bump(); } catch (e) {}
  try { const ds = JSON.parse(JSON.stringify((H.D.getSettings() || {}).docscore || {})); ds.gates = { trucks: { min: 0 }, drivers: { min: 0 } }; ds.project = { min: 0 }; H.D.setSetting('docscore', ds); H.D.bump(); } catch (e) {}

  const mkOffer = (code, client, terms) => H.ins('offers', { code: code, client: client, status: 'جديد', approval: 'معتمد', client_ok: 'موافق', client_ok_at: new Date().toISOString(), price_confirm: 'نعم', price_confirmed_at: new Date().toISOString(), date: today, from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', price: 10000, trucks_needed: 1, currency: 'EGP', pay_terms: terms, deliver_by: later, weigh_tol: 0.003, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', qty_plan: 1 });
  mkOffer('OF-NB', 'CL-NB', 'آجل ٣٠ يوم');
  mkOffer('OF-CASH', 'CL-NB', 'كاش');
  mkOffer('OF-OK', 'CL-OK', 'آجل ٣٠ يوم');
  mkOffer('OF-ZERO', 'CL-ZERO', 'آجل ٣٠ يوم');

  // قرار محمد ١٦ ديسمبر ٢٠٢٦: السعر لازم اعتماد مدير الحساب قبل البث للملاك (priceapprove).
  //   الفيكستشر كان بيحط حقل قديم (price_confirm) والبوابة بتقرا offer_price_approvals — فكانت بترفض ٤٠٠.
  const _accMgr = H.user('qa-acc-mgr', 'admin', { email_verified: 1 });
  for (const _c of ['OF-NB', 'OF-CASH', 'OF-OK', 'OF-ZERO']) require('../priceapprove').approve(_c, _accMgr);



  const uOps = H.user('qa-nb-ops', 'admin', { email_verified: 1 });
  const ck = H.sess(uOps);
  const accept = async (code) => {
    const c0 = await H.call('POST', '/api/offers/' + code + '/accept', { cookie: ck, body: { action: 'claim' } });
    if (c0.status !== 200) return { status: c0.status, msg: 'claim: ' + String((c0.json && c0.json.error) || c0.body || '').slice(0, 160) };
    const r = await H.call('POST', '/api/offers/' + code + '/accept', { cookie: ck, body: { action: 'accept' } });
    return { status: r.status, msg: String((r.json && r.json.error) || r.body || '').slice(0, 200), json: r.json };
  };

  // ١) فوق الحد + آجل ⇒ ٤٠٢
  const a = await accept('OF-NB');
  H.ok(a.status === 402, '١) عميل فوق حده + آجل ⇒ ٤٠٢', a.status + ' ' + a.msg);
  H.ok(/ائتمان|حد/.test(a.msg), '١) الرسالة بتقول السبب (حد الائتمان)', a.msg);

  // ٢) نفس العميل + كاش ⇒ بيعدي
  const b = await accept('OF-CASH');
  H.ok(b.status === 200, '٢) نفس العميل + كاش ⇒ ٢٠٠ (الكاش مش ائتمان)', b.status + ' ' + b.msg);

  // ٣) داخل الحد + آجل ⇒ بيعدي
  const c = await accept('OF-OK');
  H.ok(c.status === 200, '٣) عميل داخل حده + آجل ⇒ ٢٠٠', c.status + ' ' + c.msg);

  // ٤) حد صفر + آجل ⇒ ٤٠٢
  const d = await accept('OF-ZERO');
  H.ok(d.status === 402, '٤) حد صفر + آجل ⇒ ٤٠٢', d.status + ' ' + d.msg);
  H.ok(/صفر/.test(d.msg), '٤) الرسالة بتقول إن الحد صفر', d.msg);

  // ٥) سطر تدقيق للمنع
  // deny() بيكتب في جدول audit (D.audit) مش action_log
  const acts = H.db.prepare("SELECT action FROM audit WHERE action IN ('offers_accept_credit_blocked','offers_accept_credit_override','offers_accept_credit_over')").all().map((r) => r.action);
  H.ok(acts.indexOf('offers_accept_credit_blocked') >= 0, '٥) المنع متسجّل في التدقيق (offers_accept_credit_blocked)', acts);
  H.ok(acts.indexOf('offers_accept_credit_override') < 0, '٥) مفيش «قبول بسبب مكتوب» بعد القرار الجديد', acts);

  // ٦) البوابة نفسها: check() بتقيّم مش بترجّع مسموح من أول سطر
  const CG = require('../credit-gate');
  const nb = CG.check('OF-NB');
  H.ok(nb && nb.blocked === true && nb.limit === 1000 && nb.after > 1000, '٦) check(' + 'OF-NB) بتحسب الالتزام وتمنع', JSON.stringify({ blocked: nb.blocked, limit: nb.limit, after: nb.after }));

  H.done();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
