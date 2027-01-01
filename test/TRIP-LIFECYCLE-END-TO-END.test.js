'use strict';
// ============================================================================
// TRIP-LIFECYCLE-END-TO-END — ١ يناير ٢٠٢٧
//   السبب: السموك كله GET، ومفيش فحص واحد بيثبت إن دورة حياة النقلة بتتحرك.
//   الفحص بيمشي على **نفس المسار اللي الشاشة بتنادي عليه**: PUT /api/operations/<code>
//   بجسم { status: 'تم التحميل' } (public/app.js:11597) — وبعدها بيقرا op_stage_events.
//
//   قرار main ١ يناير ٢٠٢٧: `load_pay_gate_mode = block` هو السلوك الصح، فالـ409 مش فشل —
//   الفحص بيتأكد إن كل بوابة **بترفض برسالتها الصح**، وفيه مسار نجاح واحد لنقلة **مدفوعة ومعتمدة**.
//
//   البوابات على مسار «تم التحميل»: مستندات العربية · قبول السواق/المالك · تحصيل مرحلة الوصول.
//   و«العربية مشغولة» على مسار إنشاء/تعديل النقلة.
// ============================================================================
const DIR = require('./_drill').mk('triplife-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('triplife');
const S = require('../stages');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };
const body = (r) => String((r && (r.body || (r.json && JSON.stringify(r.json)))) || '');
const brief = (r) => (r ? r.status + ' ' + body(r).replace(/\s+/g, ' ').slice(0, 220) : 'no-response');

(async () => {
  // assignmentgates بيضيف gates_passed/gates_seq بالـALTER مش في schema.sql — لازم قبل الإدخال
  // وإلا العمود مش موجود والكتابة عليه بتتجاهل في صمت.
  require('../assignmentgates').ensure();
  // ---------- فيكستشر ----------
  H.ins('parties', { code: 'CL-L1', name: 'عميل دورة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('parties', { code: 'SP-L1', name: 'مالك دورة', type: 'مورد', status: 'نشط', approval: 'معتمد' });
  const docTruck = (code, plate) => {
    H.ins('trucks', { code, head_plate: plate, type: 'جامبو', status: 'متاحة', supplier: 'SP-L1', tons: 25 });
    // بوابة التوثيق بتقفل fail-closed: عربية من غير ورق = 0٪ = رفض أي تحديث.
    for (const k of ['التأمين', 'رخصة عربية', 'إثبات ملكية', 'صورة العربية — أمامي']) {
      H.ins('attachments', { entity: 'trucks', ref_code: code, kind: k, name: k + '.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: 'معتمد' });
    }
  };
  docTruck('TRK-L1', 'ل م ن 1001');
  docTruck('TRK-L3', 'ل م ن 1003');
  docTruck('TRK-L4', 'ل م ن 1004');
  docTruck('TRK-L5', 'ل م ن 1005');
  docTruck('TRK-L6', 'ل م ن 1006');
  docTruck('TRK-L7', 'ل م ن 1007');
  H.ins('trucks', { code: 'TRK-L2', head_plate: 'ل م ن 1002', type: 'جامبو', status: 'متاحة', supplier: 'SP-L1', tons: 25 }); // من غير ورق

  const op = (code, extra) => Object.assign({
    code, client: 'CL-L1', supplier: 'SP-L1', c_rate: 20000, s_rate: 15000, price: 20000,
    status: 'جاري التنفيذ', start_date: '2027-01-01', driver_ok: 'نعم', owner_ok: 'نعم', is_test: 0,
  }, extra || {});
  // ترتيب بوابات الإسناد (assignmentgates.js): عميل ← مالك ← تسوية. الفيكستشر بيسجل العميل والمالك
  // في gates_passed — نفس العمود اللي المسار الحقيقي بيكتبه، من غير ما نلف على شاشات الموافقة.
  const GATES = JSON.stringify({ client: { at: '2027-01-01T09:00:00Z', by: 'CL-L1' }, owner: { at: '2027-01-01T09:05:00Z', by: 'SP-L1' } });
  H.ins('operations', op('OP-L1', { truck: 'TRK-L1', client_ok: 'موافق', gates_passed: GATES }));   // مسار النجاح الكامل (مدفوعة + البوابات)
  H.ins('operations', op('OP-L7', { truck: 'TRK-L7' }));                 // مدفوعة بس من غير موافقة العميل على العربية
  H.ins('operations', op('OP-L2', { truck: 'TRK-L6', c_rate: 0, s_rate: 0, price: 0, tons: 0, calc: '' })); // من غير سعر خالص
  H.ins('operations', op('OP-L3', { truck: 'TRK-L4', driver_ok: 'لا' }));     // السواق رافض
  H.ins('operations', op('OP-L4', { truck: 'TRK-L2' }));                 // عربية من غير ورق
  H.ins('operations', op('OP-L5', { truck: 'TRK-L5' }));                 // مسجّلة ومش مدفوعة
  H.D.bump();

  const uid = H.user('lifeadmin', 'admin', {});
  const ck = H.sess(uid);
  const put = (code, extra) => H.call('PUT', '/api/operations/' + code, { cookie: ck, body: Object.assign({ status: 'تم التحميل' }, extra || {}) });
  const stagesOf = (code) => H.D.db.prepare('SELECT stage FROM op_stage_events WHERE op=? ORDER BY id').all(code).map((x) => x.stage);

  // ---------- ١) ضابط سالب: مستندات العربية ----------
  const r1 = await put('OP-L4');
  ok(r1.status >= 400, '١) [مستندات] عربية من غير ورق ⇒ «تم التحميل» مرفوض', brief(r1));
  ok(r1.status === 409 || r1.status === 400, '١ب) [مستندات] الرفض بكود حالة صريح (مش 500)', brief(r1));
  ok(/docs|مستند|ورق|توثيق|DOC/i.test(body(r1)), '١ج) [مستندات] الرفض بيتكلم عن المستندات', body(r1).slice(0, 160));
  ok(stagesOf('OP-L4').indexOf(8) < 0, '١د) [مستندات] مفيش مرحلة ٨ اتسجلت', JSON.stringify(stagesOf('OP-L4')));

  // ---------- ٢) ضابط سالب: قبول السواق/المالك ----------
  const r2 = await put('OP-L3');
  ok(r2.status >= 400, '٢) [قبول] سواق رافض ⇒ «تم التحميل» مرفوض', brief(r2));
  ok(/قبول|موافقة|pending|driver_ok|accept|رفض/i.test(body(r2)), '٢ب) [قبول] الرفض بيتكلم عن القبول/الرفض', body(r2).slice(0, 160));
  ok(stagesOf('OP-L3').indexOf(8) < 0, '٢ج) [قبول] مفيش مرحلة ٨ اتسجلت', JSON.stringify(stagesOf('OP-L3')));

  // ---------- ٣) ضابط سالب: بوابة الدفع (block) ----------
  const r3 = await put('OP-L5');
  ok(r3.status === 409, '٣) [دفع] نقلة مسجّلة ومش مدفوعة ⇒ ٤٠٩', brief(r3));
  ok(/PAY_GATE|مفيش تحميل قبل الدفع/.test(body(r3)), '٣ب) [دفع] الرفض برسالة بوابة الدفع الصح', body(r3).slice(0, 200));
  ok(stagesOf('OP-L5').indexOf(8) < 0, '٣ج) [دفع] مفيش مرحلة ٨ اتسجلت', JSON.stringify(stagesOf('OP-L5')));
  const audPay = H.D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='load_pay_gate_reject' AND code='OP-L5'").get();
  ok(audPay && audPay.c >= 1, '٣د) [دفع] الرفض متسجل في التدقيق (load_pay_gate_reject)', audPay && audPay.c);

  // ---------- ٤) ضابط سالب: العربية مشغولة ----------
  const r4 = await H.call('POST', '/api/operations', { cookie: ck, body: { client: 'CL-L1', supplier: 'SP-L1', truck: 'TRK-L1', c_rate: 20000, start_date: '2027-01-01' } });
  ok(r4.status >= 400, '٤) [عربية مشغولة] نقلة تانية على نفس العربية ⇒ مرفوضة', brief(r4));
  ok(/TRIP_TRUCK_BUSY|مشغولة/.test(body(r4)), '٤ب) [عربية مشغولة] الرفض بيسمّي السبب', body(r4).slice(0, 200));

  // ---------- ٥) ضابط سالب: نقلة من غير سعر عميل (NO_PRICE) ----------
  // ملاحظة: stages.clientPriceOk بيرجع لسعر مشتق من s_rate لو c_rate فاضي، فالحاجز الحقيقي
  // على «مفيش سعر» هو بوابة الدفع (paygate NO_PRICE). بنفحص المسار اللي الشاشة بتمشي فيه.
  const r5 = await put('OP-L2');
  ok(r5.status === 400, '٥) [سعر] نقلة من غير سعر عميل ⇒ ٤٠٠ من حاجز stages.clientPriceOk (server.js:1152)', brief(r5));
  ok(/من غير سعر عميل|سجّل سعر العميل/.test(body(r5)), '٥ب) [سعر] الرفض بيسمّي السبب: مفيش سعر عميل محسوب', body(r5).slice(0, 200));
  ok(stagesOf('OP-L2').indexOf(8) < 0, '٥ج) [سعر] مفيش مرحلة ٨ اتسجلت', JSON.stringify(stagesOf('OP-L2')));

  // ---------- ٦) مسار النجاح: نقلة مدفوعة ومعتمدة ----------
  const PG = require('../paygate');
  const K = require('../compute');
  H.D.bump();
  const comp = K.computeAll();
  const need = PG.required(comp, 'OP-L1');
  ok(need > 0, '٦) [نجاح] البوابة بتحسب مستحق مرحلة الوصول من سعر العميل', need);
  H.ins('bol_payments', { operation: 'OP-L1', amount: need, cur: 'EGP', paid_at: '2027-01-01 10:00:00', status: 'مدفوعة', payer: 'CL-L1', created_by: 'lifeadmin', created_at: '2027-01-01 10:00:00' });
  ok(H.D.db.prepare('SELECT COUNT(*) c FROM bol_payments WHERE operation=?').get('OP-L1').c === 1, '٦أ) [نجاح] التحصيل اتسجل في bol_payments', 'bol_payments');
  H.D.bump();
  const chk = PG.check('OP-L1', K.computeAll());
  ok(chk && chk.ok === true, '٦ب) [نجاح] بعد تسجيل التحصيل المعتمد البوابة بتفتح', JSON.stringify({ required: chk.required, collected: chk.collected, reason: chk.reason }));

  // «لا تحميل بدون صورة» (server.js:1154، قرار محمد ١٣ ديسمبر ٢٠٢٦): صورة الشحنة أثناء التحميل.
  H.ins('attachments', { entity: 'operations', ref_code: 'OP-L1', kind: 'صور التحميل', name: 'load.jpg', mime: 'image/jpeg', size: 1, stored: 'fixture', review: 'معتمد' });

  // ---------- ٧) ترتيب البوابات: الحالة بتتحفظ والمرحلة بتتقفل لما موافقة العميل ناقصة ----------
  const need7 = PG.required(K.computeAll(), 'OP-L7');
  H.ins('bol_payments', { operation: 'OP-L7', amount: need7, cur: 'EGP', paid_at: '2027-01-01 10:05:00', status: 'مدفوعة', payer: 'CL-L1', created_by: 'lifeadmin', created_at: '2027-01-01 10:05:00' });
  H.ins('attachments', { entity: 'operations', ref_code: 'OP-L7', kind: 'صور التحميل', name: 'load7.jpg', mime: 'image/jpeg', size: 1, stored: 'fixture', review: 'معتمد' });
  H.D.bump();
  const r7 = await put('OP-L7');
  ok(r7.status === 200, '٧) [ترتيب] PUT بيرجع ٢٠٠ (الحالة بتتسجل)', brief(r7));
  ok(stagesOf('OP-L7').indexOf(8) < 0, '٧ب) [ترتيب] مرحلة ٨ **مش** مسجلة قبل موافقة العميل على العربية', JSON.stringify(stagesOf('OP-L7')));
  const blk = H.D.db.prepare("SELECT detail FROM audit WHERE action='stage_event_blocked' AND code='OP-L7' ORDER BY id DESC LIMIT 1").get();
  ok(!!blk && /8/.test(String(blk.detail || '')), '٧ج) [ترتيب] الرفض متسجل في التدقيق (stage_event_blocked · stage 8)', blk && String(blk.detail).slice(0, 120));

  const r6 = await put('OP-L1');
  ok(r6.status === 200, '٦ج) [نجاح] PUT «تم التحميل» بيرجع ٢٠٠ على نقلة مدفوعة ومعتمدة', brief(r6));
  const ev = stagesOf('OP-L1');
  ok(ev.indexOf(8) >= 0, '٦د) [نجاح] مرحلة «تم التحميل» (٨) اتسجلت في op_stage_events', JSON.stringify(ev));
  const st = H.D.db.prepare('SELECT status FROM operations WHERE code=?').get('OP-L1');
  ok(String((st && st.status) || '') === 'تم التحميل', '٦هـ) [نجاح] الحالة اتخزنت على العملية', st && st.status);

  try { H.done(); } catch (e) {}
  console.log('\n' + n + ' ✓ / ' + bad + ' ✗');
  process.exit(bad ? 1 : 0);
})();
