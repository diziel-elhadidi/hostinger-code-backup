'use strict';
// ============================================================================
// test/OFFER-ACCEPT-E2E.test.js — ٢ يناير ٢٠٢٧ · بند OFFER-ACCEPT-E2E-FIXTURE (أمر main 8:38 AM)
//   الفجوة: لحظة قبول العرض — اللي الفلوس بتتحرك فيها — مالهاش تيست E2E على السلسلة الحقيقية.
//   التيست ده بيمشي المسار كامل بالـHTTP الحقيقي (in-process) على نفس السيرفر:
//     عميل (API) ← عرض (سيلز) ← اعتماد (أدمن) ← تسعير (سيلز) ← موافقة سعر (أدمن)
//     ← «تم الاتفاق» (عمليات) ← الكود بيرجع للموظف ← **العميل نفسه يأكّد بالكود من بورتاله**
//   وبيثبت الشرط اللي وقع فعلًا (OFFER-ACCEPT-CODE-SILENT): الرد لازم يحمل الكود وحالة الإرسال.
//   أحمر على الكود القديم (مفيش agreement_code في الرد ⇒ العميل مش قادر يأكّد)، أخضر بعد الإصلاح.
//
//   node test/OFFER-ACCEPT-E2E.test.js
// ============================================================================
const H = require('./_evharness').boot('offeraccepte2e');
const D = H.D;
const now = D.now();
const DAY = 86400000;
const dayFromNow = (n) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);

let pass = 0, bad = 0;
const ok = (c, n, x) => {
  if (c) { pass++; console.log('✓ ok OFFER-ACCEPT-E2E: ' + n); }
  else { bad++; console.log('✗ x OFFER-ACCEPT-E2E: ' + n + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 260) : '')); }
};
const S = (r) => (r && r.status) + ' ' + String((r && (r.body || r.json)) || '').slice(0, 200).replace(/\n/g, ' ');
const sess = (role, extra) => H.sess(H.user('e2e_' + role + '_' + Math.random().toString(36).slice(2, 6), role, extra || {}));
const ADMIN = sess('admin'), EXEC = sess('executive'), SALES = sess('sales', { employee: 'EMP-E2E' }), OPS = sess('operations');

setTimeout(() => { console.log('✗ x OFFER-ACCEPT-E2E: HARD TIMEOUT'); process.exit(3); }, 120000);

(async () => {
  let clientCode = null, offerCode = null, agreeRes = null, code = null, clientSess = null;
  try {
    H.ins('employees', { code: 'EMP-E2E', name: 'سيلز قبول العرض', role: 'سيلز', status: 'نشط', created_at: now });

    // ── ١) عميل حقيقي بالـAPI + مستنداته + اعتماده (زي ما المكتب بيعمل)
    const pc = await H.call('POST', '/api/parties', {
      cookie: ADMIN, body: {
        name: 'عميل قبول العرض', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة',
        phone: '01000007777', national_id: '29001010009977', owner_id: 'EMP-E2E', sales_emp: 'EMP-E2E',
        tax_no: '700-777-777', address: 'القاهرة — شارع اختبار القبول ١', contact: 'مسؤول العميل', commercial_reg: 'CR-7700',
      },
    });
    clientCode = (pc.json && pc.json.code) || null;
    ok(pc.status === 200 && !!clientCode, '١) العميل اتكريت من الـAPI', S(pc));
    try { D.bump(); } catch (e) { }
    if (clientCode) {
      for (const kind of ['بطاقة الرقم القومي', 'السجل التجاري', 'البطاقة الضريبية']) {
        const aid = H.ins('attachments', { entity: 'parties', ref_code: clientCode, kind, name: 'doc.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: 'معتمد', created_at: now });
        H.ins('docscore_approvals', { entity: 'parties', ref_code: clientCode, kind, attachment_id: aid, state: 'معتمد', by_user: 'acc_e2e', at: now });
      }
      const ap = await H.call('POST', '/api/approvals/parties/' + clientCode + '/approve', { cookie: EXEC, body: {} });
      try { D.bump(); } catch (e) { }
      const row = D.db.prepare('SELECT approval FROM parties WHERE code=?').get(clientCode);
      ok(ap.status === 200 && row && row.approval === 'معتمد', '٢) اعتماد العميل من حساب تاني (منع الاعتماد الذاتي)', S(ap) + ' / approval=' + (row && row.approval));
      // حساب بورتال للعميل — هو اللي هيأكّد الكود في الآخر
      const cuid = H.user('e2e_client_' + Math.random().toString(36).slice(2, 6), 'portal', { party: clientCode });
      clientSess = H.sess(cuid);
    }

    // ── ٣) العرض من السيلز
    if (clientCode) {
      const body = {
        client: clientCode, from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, date: dayFromNow(-2), deliver_by: dayFromNow(5),
        status: 'جديد', trip_type: 'نقل محلي', truck_type: 'تريلا', weigh_tol: 0.003, unit: 'طن', qty_plan: 20,
        pay_method: 'كاش', pay_terms: 'كاش', cargo_type: 'بضائع عامة', receiver_name: 'مستلم تجريبي',
        receiver_phone: '01000000999', receiver_note: 'يسلم في المخزن',
      };
      const c = await H.call('POST', '/api/offers', { cookie: SALES, body });
      offerCode = (c.json && (c.json.code || (c.json.row && c.json.row.code))) || null;
      try { D.bump(); } catch (e) { }
      ok(c.status === 200 && !!offerCode, '٣) العرض اتكريت (سيلز)', S(c));
    }

    // ── ٤) اعتماد ← تسعير ← موافقة سعر
    if (offerCode) {
      const ap = await H.call('POST', '/api/approvals/offers/' + offerCode + '/approve', { cookie: ADMIN, body: {} });
      try { D.bump(); } catch (e) { }
      ok(ap.status === 200, '٤) اعتماد العرض (أدمن)', S(ap));

      const pr = await H.call('POST', '/api/orderflow/price/' + offerCode, { cookie: SALES, body: { price: 18500, reason: 'تسعير قبول العرض' } });
      try { D.bump(); } catch (e) { }
      ok(pr.status === 200, '٥) التسعير (سيلز)', S(pr));

      const pa = await H.call('POST', '/api/offers/' + offerCode + '/price-approve', { cookie: ADMIN, body: { note: 'موافقة سعر قبول العرض' } });
      try { D.bump(); } catch (e) { }
      ok(pa.status === 200, '٦) موافقة السعر (أدمن)', S(pa));
    }

    // ── ٧) لحظة القبول نفسها: «تم الاتفاق» من دور العمليات
    if (offerCode) {
      const opsTry = await H.call('PUT', '/api/offers/' + offerCode, { cookie: OPS, body: { status: 'تم الاتفاق' } });
      agreeRes = opsTry;
      if (opsTry.status !== 200) {
        // بوابة العمليات على الكيان = عيب منفصل وله تيسته (OPS-CANNOT-CONFIRM-OFFER، فرع instinct/ops-confirm-offer-0102).
        // بنسجّله هنا كملاحظة مش كنجاح، وبنكمّل السلسلة بالأدمن لحد ما نقف عند عيب تاني.
        console.log('NOTE OFFER-ACCEPT-E2E: دور العمليات مردّ ٤٠٣ على «تم الاتفاق» — عيب مسجّل في OPS-CANNOT-CONFIRM-OFFER · ' + S(opsTry));
        agreeRes = await H.call('PUT', '/api/offers/' + offerCode, { cookie: ADMIN, body: { status: 'تم الاتفاق' } });
      }
      try { D.bump(); } catch (e) { }
      ok(agreeRes.status === 200, '٧) «تم الاتفاق» بيمشي لحد الآخر (ops=' + opsTry.status + ')', S(agreeRes));

      const j = agreeRes.json || {};
      code = j.agreement_code ? String(j.agreement_code) : null;
      ok(!!code && /^\d{6}$/.test(code), '٨) الرد بيرجّع كود الموافقة للموظف (مفيش رجوع صامت)', j.agreement_code);
      ok(j.agreement_code_expires_min === 10, '٩) الرد بيقول مدة الصلاحية (١٠ دقايق)', j.agreement_code_expires_min);
      ok(j.agreement_code_sent === false && j.agreement_code_reason === 'mail_not_configured',
        '١٠) حالة الإرسال والسبب بيرجعوا في نفس الرد (البريد مش متظبط)', { sent: j.agreement_code_sent, reason: j.agreement_code_reason });

      // ── ٨) العميل نفسه يأكّد بالكود من بورتاله — ده اللي الفلوس بتتحرك بيه
      if (code && clientSess) {
        const wrong = await H.call('POST', '/api/portal/requests/' + offerCode + '/agreement-code', { cookie: clientSess, body: { code: '000001' } });
        ok(wrong.status === 409, '١١) كود غلط بيترفض (٤٠٩) — مفيش تأكيد عشوائي', S(wrong));

        const conf = await H.call('POST', '/api/portal/requests/' + offerCode + '/agreement-code', { cookie: clientSess, body: { code } });
        try { D.bump(); } catch (e) { }
        ok(conf.status === 200 && conf.json && conf.json.ok === true, '١٢) العميل أكّد الاتفاق بنفس الكود اللي الموظف شافه', S(conf));
        const cRow = D.db.prepare('SELECT * FROM agreement_confirmations WHERE offer=?').get(offerCode);
        ok(!!cRow && !!cRow.confirmed_at, '١٣) التأكيد اتسجل في سجل التأكيدات (مين ومتى)', cRow);

        const again = await H.call('POST', '/api/portal/requests/' + offerCode + '/agreement-code', { cookie: clientSess, body: { code } });
        ok(again.status === 409, '١٤) الكود استخدام مرة واحدة — التاني بيترفض', S(again));
      } else { bad++; console.log('✗ x OFFER-ACCEPT-E2E: ١١-١٤ الكود أو جلسة العميل مش موجودين — التأكيد مش متغطي'); }

      // ── ٩) أثر التدقيق بيقول إن الكود ما اتبعتش وليه
      // محاولة الإرسال شغالة في الخلفية (fire-and-forget) — بنستنى الشرط مش وقت ثابت
      let aud = null;
      for (let i = 0; i < 30 && !aud; i++) {
        try { aud = D.db.prepare("SELECT * FROM audit WHERE action='agreement_code_not_sent' AND code=?").get(String(offerCode)); } catch (e) { }
        if (!aud) await new Promise((r) => setTimeout(r, 100));
      }
      ok(!!aud && /mail_not_configured/.test(String(aud && aud.detail)), '١٥) التدقيق سجّل إن الكود ما اتبعتش مع السبب', aud);

      // ── ١٠) العرض نفسه بقى أمر شغل بحالة صحيحة
      const row = D.db.prepare('SELECT status FROM offers WHERE code=?').get(offerCode);
      ok(row && String(row.status || '').trim() === 'تم الاتفاق', '١٦) حالة العرض على السيرفر «تم الاتفاق»', row && row.status);
    }
  } catch (e) {
    bad++; console.log('✗ x OFFER-ACCEPT-E2E: استثناء — ' + (e && e.message));
  }
  console.log('COUNTER ok=' + pass + ' bad=' + bad);
  try { H.done && H.done(); } catch (e) { }
  process.exit(bad || !pass ? 1 : 0);
})();
