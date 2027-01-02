'use strict';
// ============================================================================
// FLEET-DOC-GATE-PASSABLE — «بوابة الـ٧٠٪ على الأسطول الحقيقي: تتعدّى ولا قفلة؟»
// ----------------------------------------------------------------------------
// البنود: REAL-FLEET-CANNOT-PASS-DOC-GATE (١٠٦٦) · FLEET-DOCS-MISSING (١٠٥٩)
// الشكوى: ٦٣/٦٣ عربية عندهم ٥٥٪ والحد ٧٠٪ ⇒ كل نقلة على أسطول حقيقي مرفوضة.
//
// السؤال اللي التيست بيجاوبه: هل المكتب يقدر يوصل العربية من ٥٥٪ لـ٧٠٪ بمسارات
// المنتج الحقيقية (رفع مرفق + اعتماد)، ولا البوابة مقفولة على الكود؟
//   ١) عربية عليها التأمين والرخصة كحقول مستوردة ⇒ ٥٥٪ بالظبط (٣٠ + ٢٥) والناقص
//      هو «إثبات الملكية أو التوكيل» (١٥) و«صور العربية» (١٠) — البندين الوحيدين
//      اللي مالهمش بديل حقل، فلازم مرفق.
//   ٢) محاولة إسنادها لنقلة ⇒ ٤٠٠ «أقل من الحد ٧٠٪» (البوابة شغالة فعلًا).
//   ٣) المكتب يرفع «توكيل» من POST /api/attachments (بسبب مكتوب) ⇒ ٢٠٠.
//   ٤) المكتب يعتمده من POST /api/docscore/approve ⇒ النسبة ٧٠٪.
//   ٥) نفس الإسناد تاني ⇒ ٢٠٠ (البوابة اتفتحت بالمسارات الحقيقية، مفيش استثناء).
//   ٦) صورة العربية كمان ⇒ ٨٠٪.
// node test/FLEET-DOC-GATE-PASSABLE.test.js
// ============================================================================
const H = require('./_evharness').boot('fleet-docgate-passable');
const D = H.D;

let pass = 0, fail = 0;
const fmt = (v) => { try { return (v && typeof v === 'object') ? JSON.stringify(v) : String(v); } catch (e) { return '[?]'; } };
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + fmt(x).slice(0, 300) : '')); } };
const PDF = Buffer.from('%PDF-1.4\n% dg test\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n').toString('base64');
const today = new Date().toISOString().slice(0, 10);

const truckFields = (code) => ({ code, head_plate: code, ops_emp: 'EMP-DG', type: 'جامبو', status: 'متاحة', approval: 'معتمد', insurance_exp: '2028-12-31', head_exp: '2028-12-31', gross_kg: 40000, empty_kg: 12000, axle_config: '٣ محاور', is_test: 0 });

(async () => {
  // موظف التشغيل مربوط بملف موظف والعربيات مسؤولها هو (scope.js opsSet) — النطاق بيحكم ربط العربية،
  // ومن غيره الربط بيرجّع «الكود غير موجود» على عربية موجودة. ده سلوك النطاق مش بوابة التوثيق.
  H.ins('employees', { code: 'EMP-DG', name: 'موظف تشغيل', status: 'نشط', role: 'operations' });
  const opsId = H.user('ops_dg', 'operations', { employee: 'EMP-DG' });
  const ops = H.sess(opsId);

  H.ins('parties', { code: 'P-DG', name: 'عميل البوابة', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', credit_limit: 1000000, is_test: 0 });
  // is_test=1: في بيئة التيست فلتر العرض بيخفي غير التيست، ومرجع «الشاحنة» في حفظ النقلة بيقرا من نفس القايمة
  // TR-OK: عليها الورق الناقص معتمد ⇒ ٨٠٪ — بتتحط على النقلة الأول عشان «أول إسناد» ما يتحسبش على TR-DG
  H.ins('trucks', truckFields('TR-OK'));
  for (const k of ['توكيل', 'صورة العربية — أمامي']) H.ins('attachments', { entity: 'trucks', ref_code: 'TR-OK', kind: k, name: 'a.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: D.now(), created_by: 'qa_dg', review: 'معتمد', status: 'معتمد' });
  // TR-DG: الحقول المستوردة بس — نفس شكل الأسطول الحقيقي
  H.ins('trucks', truckFields('TR-DG'));
  H.ins('operations', { code: 'OP-DG', client: 'P-DG', truck: 'TR-OK', status: 'جاري التنفيذ', approval: 'معتمد', client_ok: 'موافق', start_date: today, created_at: new Date().toISOString(), client_price: 10000, is_test: 0 });
  try { D.bump(); } catch (e) {}

  // ---------- ١) النسبة والناقص ----------
  let r = await H.call('GET', '/api/docscore/trucks/TR-DG', { cookie: ops });
  let j = r.json || {};
  ok(r.status === 200, '١) نسبة التوثيق بتتقرا من الـAPI', r.status);
  ok(j.score === 55, '١-ب) العربية بحقول التأمين والرخصة = ٥٥٪ (٣٠ + ٢٥) — مش ١٠٠', j.score);
  const miss = (j.missing || []).map((x) => String(x)).join(' | ');
  ok(/ملكية|توكيل/.test(miss) && /صور/.test(miss), '١-ج) الناقص بالظبط: إثبات الملكية/التوكيل + صور العربية', miss || JSON.stringify(j.missing));

  // ---------- ٢) البوابة بتمنع الإسناد فعلًا (الضابط السالب) ----------
  r = await H.call('PUT', '/api/operations/OP-DG', { cookie: ops, body: { truck: 'TR-DG', change_reason: 'عطل في العربية — استبدال' } });
  ok(r.status === 400 && /أقل من الحد 70/.test(String((r.json && r.json.error) || '')), '٢) إسناد عربية ٥٥٪ ⇒ ٤٠٠ «أقل من الحد ٧٠٪» (البوابة شغالة)', { status: r.status, error: r.json && r.json.error });

  // ---------- ٣) المكتب يرفع التوكيل (المسار الحقيقي) ----------
  r = await H.call('POST', '/api/attachments', { cookie: ops, body: { entity: 'trucks', code: 'TR-DG', kind: 'توكيل', name: 'wakala.pdf', data: PDF, reason: 'رفع بدل المالك — التوكيل وصل ورقياً للمكتب' } });
  const attId = r.json && r.json.id;
  ok(r.status === 200 && !!attId, '٣) المكتب رفع «توكيل» على العربية ⇒ ٢٠٠ (مش ٤٠٣)', { status: r.status, body: String(r.body).slice(0, 160) });

  // ---------- ٤) اعتماد المكتب للمرفق ----------
  r = await H.call('POST', '/api/docscore/approve', { cookie: ops, body: { entity: 'trucks', code: 'TR-DG', kind: 'توكيل', attachment_id: attId } });
  ok(r.status === 200, '٤) اعتماد التوكيل من المكتب ⇒ ٢٠٠', { status: r.status, body: String(r.body).slice(0, 200) });
  const sc = (x) => (x && typeof x.score === 'object' ? x.score.score : (x && x.score));
  ok(sc(r.json) === 70, '٤-ب) النسبة بقت ٧٠٪ = الحد بالظبط', { raw: JSON.stringify(r.json).slice(0, 200) });

  // ---------- ٥) نفس الإسناد بقى يعدّي ----------
  r = await H.call('PUT', '/api/operations/OP-DG', { cookie: ops, body: { truck: 'TR-DG', change_reason: 'عطل في العربية — استبدال' } });
  ok(r.status === 200, '٥) الإسناد عدّى بعد الرفع والاعتماد ⇒ ٢٠٠ (البوابة بتتفتح بمسار المنتج)', { status: r.status, error: r.json && r.json.error, body: String(r.body).slice(0, 200) });

  // ---------- ٦) الصورة كمان ----------
  r = await H.call('POST', '/api/attachments', { cookie: ops, body: { entity: 'trucks', code: 'TR-DG', kind: 'صورة العربية — أمامي', name: 'front.jpg', data: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQ==', reason: 'صورة أمامية للعربية' } });
  const phId = r.json && r.json.id;
  ok(r.status === 200 && !!phId, '٦) رفع صورة العربية ⇒ ٢٠٠ (نوع مش كاميرا-فقط)', { status: r.status, body: String(r.body).slice(0, 160) });
  r = await H.call('POST', '/api/docscore/approve', { cookie: ops, body: { entity: 'trucks', code: 'TR-DG', kind: 'صورة العربية — أمامي', attachment_id: phId } });
  ok(r.status === 200 && sc(r.json) === 80, '٦-ب) بعد الصورة ⇒ ٨٠٪ (فوق الحد)', { raw: JSON.stringify(r.json).slice(0, 200) });

  // ---------- ٧) الحارس مش اتلخبط: مرفق مش معتمد مابيفتحش البوابة ----------
  H.ins('trucks', truckFields('TR-WAIT'));
  H.ins('attachments', { entity: 'trucks', ref_code: 'TR-WAIT', kind: 'توكيل', name: 'w.pdf', mime: 'application/pdf', size: 10, stored: 'y', created_at: D.now(), created_by: 'qa_dg', review: 'مستني مراجعة', status: 'مستني مراجعة' });
  try { D.bump(); } catch (e) {}
  r = await H.call('GET', '/api/docscore/trucks/TR-WAIT', { cookie: ops });
  ok(r.json && r.json.score === 55, '٧) توكيل مرفوع بلا اعتماد مابيرفعش النسبة (٥٥٪ زي ما هي)', r.json && r.json.score);

  H.done(null, { pass, fail });
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e).toString().slice(0, 500)); process.exit(1); });
