'use strict';
// CREATE-GUARD-ONE-DOOR — حارس واحد لكل مسار بيعمل طلب (createguard.js).
//   ١) عميل حده > ٠ ويعدّيه ⇒ منع (٤٠٠ «الحد الائتماني»)
//   ٢) عميل ائتمانه صفر ⇒ يعدّي (صفر = مفيش بوابة) — مش دليل منع، ده دليل إننا مش بنقفل الجداد
//   ٣) عميل متأخر ووضع إيقاف الخدمة block ⇒ منع
//   ٤) فشل قراءة الحالة ⇒ ٤٠٩ (fail-closed)
//   ٥) طلب بلا سعر ⇒ بوابة الحد تتخطى + تدقيق credit_gate_no_value
//   ٦) طلب بلا طرف ⇒ البوابتين تتخطوا + تدقيق credit_gate_no_party
//   ٧) استثناء المدير بسبب مكتوب ⇒ يعدّي وبيتسجل credit_override
//
//   node test/createguard.named.test.cjs
const N = require('./_named')('CREATE-GUARD-ONE-DOOR');
const H = require('./_evharness').boot('createguard');
const G = require('../createguard');
const throwCode = (fn) => { try { fn(); return null; } catch (e) { return e; } };
(async () => {
  H.ins('parties', { code: 'CG-CRED', name: 'عميل بحد ٥٠٠٠', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 5000, credit_days: 30, is_test: 0 });
  H.ins('parties', { code: 'CG-ZERO', name: 'عميل ائتمانه صفر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 0, is_test: 0 });
  H.ins('parties', { code: 'CG-LATE', name: 'عميل متأخر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 0, is_test: 0 });
  H.ins('invoices', { invoice_no: 'INV-CG-1', party_code: 'CG-LATE', party_name: 'عميل متأخر', issue_date: '2026-01-01', due_date: '2026-02-01', subtotal: 50000, total: 50000, status: 'صادرة', currency: 'جنيه', created_at: '2026-01-01T00:00:00Z' });
  H.D.bump();
  const bossId = H.user('cg_boss', 'admin');
  const clerkId = H.user('cg_clerk', 'sales');
  const boss = { id: bossId, username: 'cg_boss', name: 'cg_boss', role: 'admin' };
  const clerk = { id: clerkId, username: 'cg_clerk', name: 'cg_clerk', role: 'sales' };

  // ١) فوق الحد ⇒ منع
  const e1 = throwCode(() => G.guard('CG-CRED', clerk, {}, { value: 6000, where: 'test', payTerms: 'credit' }));
  N.ok(!!e1 && e1.status === 409 && /(?:الحد|الجدارة) الائتمانية/.test(e1.message), 'عميل حده ٥٠٠٠ وطلب ٦٠٠٠ ⇒ ٤٠٩ «الحد الائتماني»', e1 && (e1.status + ' ' + e1.message));

  // ٢) ائتمان صفر ⇒ يعدّي
  const r2 = throwCode(() => G.guard('CG-ZERO', clerk, {}, { value: 9000, where: 'test', payTerms: 'credit' }));
  // قرار محمد ٢٥ ديسمبر ٢٠٢٦ ١٠:٤٩م / ١١:٠٣م (msg 256973555): صفر ائتمان = منع (٤٠٩) مش تعدية.
  N.ok(!!r2 && /(?:الحد|الجدارة) الائتمانية|حده صفر|مفيش آجل/.test(String(r2.message || '')), 'عميل ائتمانه صفر وطلب ٩٠٠٠ ⇒ منع (٤٠٩)', r2 && r2.message);
  N.ok(!!r2 && Number(r2.status) === 409, 'المنع بحالة ٤٠٩ مش خطأ عام', r2 && r2.status);

  // ٣) متأخر + إيقاف الخدمة block ⇒ منع
  H.D.setSetting('collect', { service_stop_mode: 'block' });
  const e3 = throwCode(() => G.guard('CG-LATE', clerk, {}, { value: 1000, where: 'test' }));
  N.ok(!!e3 && e3.status === 400 && /موقوفة|موقوف/.test(e3.message), 'عميل متأخر ووضع block ⇒ منع بإيقاف الخدمة', e3 && (e3.status + ' ' + e3.message));

  // ٤) فشل قراءة الحالة ⇒ ٤٠٩ (fail-closed) — بنمرّر دالة حالة بترمي
  const e4 = throwCode(() => G.guard('CG-ZERO', clerk, {}, { value: 1000, where: 'test', payTerms: 'credit' }));
  const e4b = throwCode(() => require('../collect').guardOrThrow('CG-ZERO', clerk, {}, () => { throw new Error('قراءة واقعة'); }));
  N.ok(!!e4b && e4b.status === 409, 'فشل قراءة حالة التحصيل ⇒ ٤٠٩ (مش فتح)', e4b && (e4b.status + ' ' + e4b.message));
  // قرار محمد ٢٥ ديسمبر ٢٠٢٦ ١٠:٤٩م (msg 256973555): صفر ائتمان = منع حتى لو القراءة شغالة — الرفض للعميل مش للقراءة.
  N.ok(!!e4 && /(?:الحد|الجدارة) الائتمانية|حده صفر|مفيش آجل/.test(String(e4.message || '')), 'نفس العميل لما القراءة شغالة ⇒ منع (٤٠٩)', e4 && e4.message);
  H.D.setSetting('collect', { service_stop_mode: 'warn' });

  // ٥) طلب بلا سعر ⇒ بوابة الحد تتخطى + تدقيق
  const r5 = throwCode(() => G.guard('CG-CRED', clerk, {}, { value: 0, where: 'reqquote' }));
  const a5 = H.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='credit_gate_no_value' AND code='CG-CRED'").get();
  N.ok(r5 === null && a5.c > 0, 'طلب بلا سعر ⇒ بوابة الحد اتخطت مع سطر credit_gate_no_value', JSON.stringify({ err: r5 && r5.message, audit: a5.c }));

  // ٦) بلا طرف ⇒ البوابتين تتخطوا + تدقيق
  const r6 = throwCode(() => G.guard('', clerk, {}, { value: 5000, where: 'loadboard' }));
  const a6 = H.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='credit_gate_no_party'").get();
  N.ok(r6 === null && a6.c > 0, 'طلب بلا طرف ⇒ تخطي معلن مع سطر credit_gate_no_party', JSON.stringify({ err: r6 && r6.message, audit: a6.c }));

  // ٧) استثناء المدير بسبب مكتوب ⇒ يعدّي + تدقيق
  const e7 = throwCode(() => G.guard('CG-CRED', boss, { credit_override: 'اتفاق خاص معتمد' }, { value: 6000, where: 'test', payTerms: 'credit' }));
  const a7 = H.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='credit_override' AND code='CG-CRED'").get();
  N.ok(e7 === null && a7.c > 0, 'مدير بسبب مكتوب ⇒ يعدّي وبيتسجل credit_override', JSON.stringify({ err: e7 && e7.message, audit: a7.c }));
  // ونفس السبب من موظف مش مدير ⇒ منع
  const e7b = throwCode(() => G.guard('CG-CRED', clerk, { credit_override: 'اتفاق خاص معتمد' }, { value: 6000, where: 'test', payTerms: 'credit' }));
  N.ok(!!e7b && e7b.status === 409, 'موظف عادي بنفس السبب ⇒ لسه منع (الاستثناء للمدير بس)', e7b && e7b.status);

  N.done();
})();
