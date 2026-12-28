'use strict';
// ============================================================================
// test/uj-pay-terms-accept-at-order.test.js — PAY-TERMS-ACCEPT-AT-ORDER
//
// قرار محمد ٢٨ ديسمبر ٢٠٢٦ (رسالة 282561682 عبر main): «نطلب موافقة العميل على شروط الدفع لحظة الطلب.
// مين يعتمد نص الشروط؟ محمد والمحامي — متحطش نص من عندك، استخدم اللي موجود في القوالب.»
//
// التيست بيقيس على سيرفر حقيقي:
//   ١) GET /api/portal/pay-terms بيرجّع سطر الخطة اللي التطبيق بيعرضه (من الإعدادات، مش نص مخترع)
//   ٢) الطلب بدون موافقة → ٤٠٣ + النص المطلوب موافقته (need_pay_terms_accept)
//   ٣) الطلب بالموافقة → ٢٠٠ + سطر موافقة مسجّل على الطلب نفسه بالنص والإصدار
//   ٤) مفتاح التشغيل pay_terms_accept_mode=off بيوقف البوابة (قرار المالك) — والافتراضي enforce
//   ٥) سطر الخطة بيتغير مع تغيّر الخطة (آجل ٣٠ يوم ≠ عربون ١٠٪)
//
//   node test/uj-pay-terms-accept-at-order.test.js
// ============================================================================
const H = require('./_evharness').boot('paytermsacc');
const D = H.D;
const PTA = require('../paytermsaccept');

const DELIVER_BY = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
const BODY = {
  from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضاعة جافة', tons: 4, trucks_needed: 1, deliver_by: DELIVER_BY,
  calc: 'بالنقلة (مبلغ مقطوع)', unit: 'طن', ins_type: 'insured', cargo_value: 100000,
  from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18,
  unload_papers: 'أوراق ورقية', pickup_mode: 'فورًا', trip_type: 'نقل محلي', truck_type: 'جامبو',
};

(async () => {
  H.ins('parties', { code: 'CL-P1', name: 'عميل شروط الدفع', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000902', credit_limit: 0, client_class: 'فرد' });
  H.ins('attachments', { entity: 'parties', ref_code: 'CL-P1', kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  const uid = H.user('cl-p1', 'portal', { party: 'CL-P1' });
  const ck = H.sess(uid);
  // بوابة الشروط العامة مقفولة عشان نعزل بند شروط الدفع
  const tacc = await H.call('POST', '/api/terms/accept', { cookie: ck, body: { accept: true } });
  H.ok('تمهيد: الموافقة على الشروط العامة', tacc.status === 200, tacc.status);

  // ١) سطر الخطة اللي بيتعرض للعميل
  const pt = await H.call('GET', '/api/portal/pay-terms', { cookie: ck });
  const pj = pt.json || {};
  H.ok('١) GET portal/pay-terms = ٢٠٠', pt.status === 200, pt.status + ' · ' + String(pt.body).slice(0, 160));
  H.ok('١) الرد فيه سطر الخطة', String(pj.pay_terms_text || '').length > 5, pj.pay_terms_text);
  H.ok('١) الرد فيه إصدار سطر الشروط', String(pj.pay_terms_version || '') === PTA.VERSION, pj.pay_terms_version);
  H.ok('١) الرد فيه رابط الشروط', String(pj.terms_url || '') === '/terms', pj.terms_url);
  H.ok('١) الوضع الافتراضي enforce', String(pj.mode || '') === 'enforce', pj.mode);
  H.ok('١) سطر «آجل ٣٠ يوم» بيتغير عن سطر العربون',
    /آجل/.test(PTA.planText({ pay_terms: 'credit', credit_days: 30 })) && /30/.test(PTA.planText({ pay_terms: 'credit', credit_days: 30 })) && !/آجل/.test(PTA.planText({ pay_terms: 'advance', advance_pct: 10 })),
    PTA.planText({ pay_terms: 'credit', credit_days: 30 }) + ' || ' + PTA.planText({ pay_terms: 'advance', advance_pct: 10 }));

  // ٢) بدون موافقة ⇒ ٤٠٣
  const r1 = await H.call('POST', '/api/portal/requests', { cookie: ck, body: BODY });
  const j1 = r1.json || {};
  H.ok('٢) طلب بدون موافقة على شروط الدفع = ٤٠٣', r1.status === 403, r1.status + ' · ' + String(r1.body).slice(0, 220));
  H.ok('٢) الرد بكود PAY_TERMS_NOT_ACCEPTED', String(j1.code || '') === 'PAY_TERMS_NOT_ACCEPTED', j1.code);
  H.ok('٢) الرد فيه النص المطلوب موافقته', String(j1.pay_terms_text || '').length > 5, j1.pay_terms_text);
  H.ok('٢) الرد بيقول للتطبيق إنه محتاج موافقة', j1.need_pay_terms_accept === true, JSON.stringify(j1).slice(0, 160));
  H.ok('٢) مفيش طلب اتكتب', (D.db.prepare("SELECT COUNT(*) c FROM offers WHERE client='CL-P1'").get() || {}).c === 0, 'offer written');

  // ٣) بالموافقة ⇒ ٢٠٠ + سطر الموافقة
  const r2 = await H.call('POST', '/api/portal/requests', { cookie: ck, body: Object.assign({}, BODY, { pay_terms_accept: true }) });
  const j2 = r2.json || {};
  const code = j2.code || null;
  H.ok('٣) طلب بموافقة صريحة = ٢٠٠', r2.status === 200 && !!code, r2.status + ' · ' + String(r2.body).slice(0, 220));
  const acc = code ? (PTA.acceptedFor(code) || {}) : {};
  H.ok('٣) سطر الموافقة متسجل على الطلب', !!code && !!acc.id, JSON.stringify(acc).slice(0, 200));
  H.ok('٣) الموافقة فيها نص الخطة اللي اتعرض', !!acc.plan_text && String(acc.plan_text).length > 5, JSON.stringify(acc.plan_text));
  H.ok('٣) الموافقة فيها إصدار السطر', String(acc.version || '') === PTA.VERSION, acc.version);
  H.ok('٣) الموافقة مربوطة بالمستخدم والعميل', Number(acc.user_id) === Number(uid) && String(acc.client || '') === 'CL-P1', JSON.stringify({ u: acc.user_id, c: acc.client }));
  const ofr = code ? (D.db.prepare('SELECT pay_terms, advance_pct FROM offers WHERE code=?').get(code) || {}) : {};
  H.ok('٣) الطلب ماشي على خطة النظام (advance) والنص بيوصفها', String(ofr.pay_terms || '') === 'advance' && /مقدم|عربون/.test(String(acc.plan_text || '')), JSON.stringify({ ofr, plan: acc.plan_text }));

  // ٤) مفتاح الإيقاف
  D.setSetting('pay_terms_accept_mode', 'off');
  D.bump();   // إبطال كاش الإعدادات فورًا (من غير انتظار) — عشان الفحص مايبقاش معتمد على توقيت
  await new Promise((r) => setTimeout(r, 200));
  const r3 = await H.call('POST', '/api/portal/requests', { cookie: ck, body: Object.assign({}, BODY, { to_place: 'طنطا', tons: 3, notes: 'بدون موافقة والبوابة مطفية' }) });
  H.ok('٤) البوابة مطفية (off) ⇒ الطلب بيعدي بدون موافقة', r3.status === 200, r3.status + ' · ' + String(r3.body).slice(0, 200));
  D.setSetting('pay_terms_accept_mode', 'enforce');
  D.bump();
  await new Promise((r) => setTimeout(r, 200));
  H.ok('٤) رجع enforce ⇒ الحارس شغال تاني', String(PTA.mode()) === 'enforce', PTA.mode());

  process.exit(H.done('uj-pay-terms-accept-at-order'));
})().catch((e) => { console.log('SETUP_FAIL ' + (e && e.stack || e)); process.exit(1); });
