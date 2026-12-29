'use strict';
// ============================================================================
// ORDER-FLOW-DOCS-QUEUE — طابور مراجعة الوثائق (٢٩ ديسمبر ٢٠٢٦)
//   حالات الطابور: ناقص · مستني · مرفوض · معتمد — والاعتماد مسجّل بمين وامتى.
//   مفيش اعتماد لمستند مش مرفوع، والرفض بياخد سبب. الوثائق اللي عدّت بتنقل الطلب
//   لطابور التسعير.
//   node test/orderflow-docs-queue.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('ofdocs');
const D = H.D, ins = H.ins, ok = H.ok;
const OF = require(path.join(__dirname, '..', 'orderflow'));

const now = D.now();
const OPS = { username: 'o1', name: 'أوبريشن', role: 'operations' };

(async () => {
  ins('parties', { code: 'CL-D', type: 'عميل مباشر', name: 'شركة مستندات', status: 'نشط', approval: 'معتمد', client_class: 'شركة', created_at: now });
  ins('employees', { code: 'EMP-S1', name: 'سيلز', role: 'سيلز', status: 'نشط', created_at: now });
  ins('offers', { code: 'ORD-2026-000185', date: '2026-12-29', client: 'CL-D', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', approval: 'معتمد', sales_emp: 'EMP-S1', sales_assigned_at: now, tons: 20, trucks_needed: 1, created_at: now, is_test: 0 });

  const s0 = OF.stageOf('ORD-2026-000185');
  ok(s0.stage === 'docs', 'طلب مسند مبيعات ووثائقه ناقصة ⇒ في طابور الوثائق', s0.stage);
  ok(s0.docs.state === 'ناقص', 'حالة الوثائق «ناقص» قبل أي رفع', s0.docs.state);
  ok((s0.docs.missing || []).length === 2, 'الناقص: السجل التجاري والبطاقة الضريبية', JSON.stringify(s0.docs.missing));

  let err = null;
  try { OF.reviewDocs('ORD-2026-000185', { decision: 'approve', u: OPS }); } catch (e) { err = e; }
  ok(!!err && err.status === 409, 'مفيش اعتماد وثائق لمستند مش مرفوع', err && (err.status + ' ' + err.message));

  ins('attachments', { entity: 'parties', ref_code: 'CL-D', kind: 'السجل التجاري', name: 'cr.pdf', mime: 'application/pdf', size: 100, stored: 'x', created_at: now, created_by: 'client' });
  ok(OF.docsInfo('ORD-2026-000185').state === 'ناقص', 'لسه ناقص: البطاقة الضريبية مرفوعة؟ لا', OF.docsInfo('ORD-2026-000185').state);

  ins('attachments', { entity: 'parties', ref_code: 'CL-D', kind: 'البطاقة الضريبية', name: 'tax.pdf', mime: 'application/pdf', size: 100, stored: 'y', created_at: now, created_by: 'client' });
  ok(OF.docsInfo('ORD-2026-000185').state === 'مستني', 'الاتنين مرفوعين ومستنيين مراجعة ⇒ «مستني»', OF.docsInfo('ORD-2026-000185').state);

  const q = OF.queueRows('docs', OPS).map((x) => x.code);
  ok(q.indexOf('ORD-2026-000185') >= 0, 'الطلب ظاهر في طابور مراجعة الوثائق');

  const pass = OF.reviewDocs('ORD-2026-000185', { decision: 'approve', u: OPS });
  ok(pass.state === 'معتمد', 'الاعتماد خلّى حالة الوثائق «معتمد»', JSON.stringify(pass));
  const info = OF.docsInfo('ORD-2026-000185');
  ok(!!info.reviewed_by && !!info.reviewed_at, 'مين راجع وامتى مسجلين', info.reviewed_by + ' ' + info.reviewed_at);
  ok(OF.stageOf('ORD-2026-000185').stage === 'pricing', 'بعد اعتماد الوثائق الطلب انتقل لطابور التسعير', OF.stageOf('ORD-2026-000185').stage);
  ok(OF.queueRows('docs', OPS).map((x) => x.code).indexOf('ORD-2026-000185') < 0, 'الطلب خرج من طابور الوثائق');

  // الرفض بسبب
  ins('parties', { code: 'CL-E', type: 'عميل مباشر', name: 'شركة رفض', status: 'نشط', approval: 'معتمد', client_class: 'شركة', created_at: now });
  ins('offers', { code: 'ORD-2026-000187', date: '2026-12-29', client: 'CL-E', from_place: 'طنطا', to_place: 'المنصورة', status: 'جديد', approval: 'معتمد', sales_emp: 'EMP-S1', tons: 5, trucks_needed: 1, created_at: now, is_test: 0 });
  ins('attachments', { entity: 'parties', ref_code: 'CL-E', kind: 'السجل التجاري', name: 'cr.pdf', mime: 'application/pdf', size: 100, stored: 'x', created_at: now });
  ins('attachments', { entity: 'parties', ref_code: 'CL-E', kind: 'البطاقة الضريبية', name: 'tax.pdf', mime: 'application/pdf', size: 100, stored: 'y', created_at: now });
  let err2 = null;
  try { OF.reviewDocs('ORD-2026-000187', { decision: 'reject', reason: 'قص', u: OPS }); } catch (e) { err2 = e; }
  ok(!!err2 && err2.status === 400, 'الرفض من غير سبب كافٍ مرفوض', err2 && err2.message);
  const rej = OF.reviewDocs('ORD-2026-000187', { decision: 'reject', reason: 'السجل التجاري منتهي — ارفع نسخة سارية', u: OPS });
  ok(rej.state === 'مرفوض', 'حالة الوثائق بقت «مرفوض»', JSON.stringify(rej));
  ok(OF.docsInfo('ORD-2026-000187').rejected_note && OF.docsInfo('ORD-2026-000187').rejected_note.indexOf('منتهي') >= 0, 'سبب الرفض ظاهر على الطلب', OF.docsInfo('ORD-2026-000187').rejected_note);
  ok(OF.stageOf('ORD-2026-000187').stage === 'docs', 'الطلب المرفوض وثائقه فضل في طابور الوثائق', OF.stageOf('ORD-2026-000187').stage);

  let err3 = null;
  try { OF.reviewDocs('ORD-2026-000187', { decision: 'approve', u: { username: 's1', role: 'sales' } }); } catch (e) { err3 = e; }
  ok(!!err3 && err3.status === 403, 'مراجعة الوثائق مش من صلاحية المبيعات', err3 && (err3.status + ' ' + err3.message));

  H.done();
})();
