'use strict';
// ============================================================================
// test/REQ-DECLARED-REQ-38-BEHAVIOR.test.js — ١ يناير ٢٠٢٧
// إثبات السلوك الفعلي لبند REQ-DECLARED-REQ-38: «القيمة المعلنة للبضاعة» (cargo_value)
//   على طلب النقل — إيه اللي بيحصل بالحرف لو الحقل فاضي؟
//   الشيت بيقول: الحقل عليه نجمة وتحته «لازم تحدده قبل ما الطلب يروح للتسعير» — بس مش في
//   قايمة اللي بيمنع Next ⇒ سلوك متضارب. التيست ده بيقيس الواقع على مسار المنتج:
//   (١) السيرفر بيقبل طلب من غير القيمة؟ (٢) بيقبلها مع «غير مؤمن»؟ (٣) الرسالة إيه بالحرف؟
//   (٤) الطلب اللي بيتعمل، القيمة بتوصل للنقلة (declared_value) ولا لأ؟
// التيست **بيوصّف** السلوك الحالي مش بيطالب بتغيير — أي إصلاح يقلبه لازم يعدّله بقرار.
//   node test/REQ-DECLARED-REQ-38-BEHAVIOR.test.js
// ============================================================================
const H = require('./_evharness').boot('req38');
const D = H.D;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };
const BASE = { price_accepted: true, truck_type: 'جامبو', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'بضائع عامة', tons: 3, from_lat: 30.04, from_lng: 31.23, to_lat: 31.2, to_lng: 29.91, unload_papers: 'تسليم واتساب', deliver_by: '2027-01-15' };

(async () => {
  H.ins('parties', { code: 'R38-CO', name: 'عميل ٣٨', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 5000000 });
  for (const kind of ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي']) H.ins('attachments', { entity: 'parties', ref_code: 'R38-CO', kind, name: 'a.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: D.now(), created_by: 'qa38', review: 'معتمد', review_at: D.now(), status: 'معتمد' });
  H.ins('places', { code: 'PL-R38A', name: 'القاهرة' }); H.ins('places', { code: 'PL-R38B', name: 'الإسكندرية' });
  const ck = H.sess(H.user('r38_client', 'portal', { party: 'R38-CO', perms: JSON.stringify({ owner: true }) }));
  const post = (body) => H.call('POST', '/api/portal/requests', { cookie: ck, body: Object.assign({}, BASE, body) });

  // ١) غير مؤمن + مفيش قيمة ⇒ السيرفر بيقبل؟
  const a = await post({ calc: 'بالوزن (طن)', unit: 'طن', ins_type: 'uninsured' });
  const aj = a.json || {};
  ok(a.status === 400, '١) «غير مؤمن» من غير قيمة معلنة ⇒ الطلب بيترفض ٤٠٠', { s: a.status, b: String(a.body).slice(0, 160) });
  ok(/القيمة المعلنة للبضاعة/.test(String(aj.error || a.body || '')), '١) الرسالة بتقول القيمة المعلنة إجبارية (بالعربي، على السيرفر)', { e: aj.error });
  ok(!/قبل ما الطلب يروح للتسعير/.test(String(aj.error || '')), '١) الرسالة مش بتقول «قبل التسعير» — بتقول إجبارية على كل طلب', { e: aj.error });

  // ٢) مؤمن + مفيش قيمة ⇒ نفس الرفض
  const b = await post({ calc: 'بالوزن (طن)', unit: 'طن', ins_type: 'insured' });
  ok(b.status === 400, '٢) «مؤمن» من غير قيمة ⇒ ٤٠٠', { s: b.status, b: String(b.body).slice(0, 160) });

  // ٣) مفيش تأمين خالص ⇒ رفض على التأمين (قبل القيمة)
  const c = await post({ calc: 'بالوزن (طن)', unit: 'طن', cargo_value: 50000 });
  ok(c.status === 400 && /التأمين/.test(String((c.json || {}).error || '')), '٣) من غير تأمين ⇒ ٤٠٠ على التأمين', { s: c.status, e: (c.json || {}).error });

  // ٤) غير مؤمن + قيمة ⇒ الطلب بيتعمل، والقيمة بتتخزن على العرض
  const d = await post({ calc: 'بالوزن (طن)', unit: 'طن', ins_type: 'uninsured', cargo_value: 50000 });
  const dj = d.json || {};
  ok(d.status === 200 && dj.code, '٤) «غير مؤمن» + قيمة ⇒ الطلب بيتعمل', { s: d.status, b: String(d.body).slice(0, 160) });
  const off = dj.code ? D.db.prepare('SELECT code, cargo_value, ins_type FROM offers WHERE code=?').get(dj.code) : null;
  ok(off && Number(off.cargo_value) === 50000, '٤) القيمة اتخزنت على العرض', off);

  // ٦) صفر/سالب مش قيمة
  const e = await post({ calc: 'بالوزن (طن)', unit: 'طن', ins_type: 'uninsured', cargo_value: 0 });
  ok(e.status === 400, '٦) القيمة صفر ⇒ مرفوضة (مش قيمة معلنة)', { s: e.status });

  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
