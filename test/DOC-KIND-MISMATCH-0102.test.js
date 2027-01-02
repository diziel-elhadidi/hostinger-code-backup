'use strict';
// ============================================================================
// DOC-KIND-MISMATCH-0102 — ٢ يناير ٢٠٢٧
//   عميل الشركة كان مستحيل يوصل للتسعير: البوابات بتطلب أنواع مستندات مش موجودة في
//   قايمة الأنواع اللي الرفع بيقبلها (البطاقة الضريبية مالها اسم أصلًا)، و«سجل تجاري»
//   و«السجل التجاري» نفس المستند لكن واحد بس كان بيطابق.
//   الإصلاح: مصدر واحد — attachkinds.CANON للتطبيع + meta.FIXED.attach_kinds للأنواع المسموحة.
//   مفيش نوع قديم اتشال، والمرفوع القديم بيتقرا بتطبيع وقت المقارنة.
//
//   node test/DOC-KIND-MISMATCH-0102.test.js
// ============================================================================
const H = require('./_evharness').boot('dockind0102');
const D = H.D;
const now = D.now();

let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const AK = require('../attachkinds');
const M = require('../meta');
const IV = require('../idverify');
const RQ = require('../reqquote');
const OF = require('../orderflow');

const KINDS = M.FIXED.attach_kinds;

// ---------- ١) قايمة الأنواع فيها اللي البوابات بتطلبه ----------
ok('١) «البطاقة الضريبية» بقت في قايمة الأنواع المسموحة', KINDS.includes(IV.TAX), IV.TAX);
ok('١) «سجل تجاري» لسه في القايمة، و«السجل التجاري» بيوصل لنفس النوع بعد التطبيع', KINDS.includes('سجل تجاري') && KINDS.includes(AK.canonKind('السجل التجاري', null)));
ok('١) «بطاقة الرقم القومي» لسه في القايمة', KINDS.includes('بطاقة الرقم القومي'));
ok('١) التطبيع بيوحّد «سجل تجاري» و«السجل التجاري»', AK.canonKind('سجل تجاري', null) === AK.canonKind('السجل التجاري', null), [AK.canonKind('سجل تجاري', null), AK.canonKind('السجل التجاري', null)]);
ok('١) التطبيع بيوحّد «صورة البطاقة» مع «بطاقة الرقم القومي»', AK.canonKind('صورة البطاقة', null) === AK.canonKind('بطاقة الرقم القومي', null));

// ---------- ٢) رفع النوعين بيعدّي من الـAPI ----------
H.ins('employees', { code: 'EMP-KIND', name: 'سيلز أنواع', role: 'سيلز', status: 'نشط', created_at: now });
H.ins('parties', { code: 'CL-KIND', type: 'عميل مباشر', name: 'شركة الأنواع', status: 'نشط', approval: 'معتمد', credit_limit: 0, client_class: 'شركة', created_at: now });
const ADMIN = H.sess(H.user('qa.admin', 'admin'));

(async () => {
  const up = async (kind) => H.call('POST', '/api/attachments', { cookie: ADMIN, body: { entity: 'parties', code: 'CL-KIND', kind, name: kind + '.pdf', mime: 'application/pdf', size: 1, data: 'JVBERi0xLjQK', reason: 'اختبار الأنواع' } });
  const u1 = await up('السجل التجاري');
  const u2 = await up('البطاقة الضريبية');
  ok('٢) رفع «البطاقة الضريبية» ⇒ مش ٤٠٠ KIND_NOT_ALLOWED', u2.status !== 400 || !/غير معروف/.test(String(u2.body || '')), String(u2.body).slice(0, 120));
  ok('٢) رفع «السجل التجاري» ⇒ مقبول', u1.status !== 400 || !/غير معروف/.test(String(u1.body || '')), String(u1.body).slice(0, 120));

  // نعتمد المرفوعين (اعتماد المراجعة كافي — DOCSCORE-REVIEW-IS-APPROVAL)
  D.db.prepare("UPDATE attachments SET review='معتمد' WHERE entity='parties' AND ref_code='CL-KIND'").run();
  try { D.bump(); } catch (e) { }

  // ---------- ٣) الإيجابي: الشركة بقيت مكتملة والتسعير بيفتح ----------
  const d1 = RQ.clientDocs('CL-KIND');
  ok('٣) clientDocs: مفيش ناقص', d1.ok === true && (d1.missing || []).length === 0, d1);

  H.ins('offers', { code: 'OF-KIND', date: '2026-12-01', client: 'CL-KIND', from_place: 'القاهرة', to_place: 'أسيوط', status: 'مرسل للعميل', approval: 'معتمد', price: 9000, tons: 20, unit: 'طن', pay_terms: 'on_delivery', created_at: now, created_by: 'qa.sal', sales_emp: 'EMP-KIND' });
  const info = OF.docsInfo('OF-KIND');
  ok('٣) docsInfo ⇒ عدّت (مش ناقصة)', info.state === OF.DOCS_PASSED, info);
  const blk = OF.pricingBlocker('OF-KIND');
  ok('٣) التسعير مفتوح (مفيش حاجز وثائق)', blk == null, blk);

  // ---------- ٤) السالب: ناقص البطاقة الضريبية ⇒ لسه مقفول، والرسالة بتسمّي النوع ----------
  H.ins('parties', { code: 'CL-KIND2', type: 'عميل مباشر', name: 'شركة قديمة', status: 'نشط', approval: 'معتمد', credit_limit: 0, client_class: 'شركة', created_at: now });
  H.ins('attachments', { entity: 'parties', ref_code: 'CL-KIND2', kind: 'السجل التجاري', name: 'cr.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: 'معتمد', created_at: now });
  try { D.bump(); } catch (e) { }
  const d2 = RQ.clientDocs('CL-KIND2');
  ok('٤) ناقص نوع ⇒ لسه مش مكتمل', d2.ok === false, d2);
  ok('٤) الناقص هو «البطاقة الضريبية» بالاسم اللي في القايمة', (d2.missing || []).includes('البطاقة الضريبية') && KINDS.includes('البطاقة الضريبية'), d2.missing);

  // ---------- ٥) الاسمين القديمين بيقفلوا نفس الشرط ----------
  H.ins('parties', { code: 'CL-KIND3', type: 'عميل مباشر', name: 'شركة اسمين', status: 'نشط', approval: 'معتمد', credit_limit: 0, client_class: 'شركة', created_at: now });
  H.ins('attachments', { entity: 'parties', ref_code: 'CL-KIND3', kind: 'سجل تجاري', name: 'cr2.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: 'معتمد', created_at: now });
  H.ins('attachments', { entity: 'parties', ref_code: 'CL-KIND3', kind: 'بطاقة ضريبية', name: 'tax.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: 'معتمد', created_at: now });
  try { D.bump(); } catch (e) { }
  const d3 = RQ.clientDocs('CL-KIND3');
  ok('٥) «سجل تجاري» + «بطاقة ضريبية» (الأسماء القديمة) بيقفلوا الشرطين', d3.ok === true, d3);

  // ---------- ٦) المرفوع القديم المخزّن بالشكل القديم لسه بيتقرا ----------
  H.ins('parties', { code: 'CL-KIND4', type: 'عميل مباشر', name: 'شركة قديمة ٢', status: 'نشط', approval: 'معتمد', credit_limit: 0, client_class: 'شركة', created_at: now });
  H.ins('attachments', { entity: 'parties', ref_code: 'CL-KIND4', kind: 'بطاقة / سجل تجاري', name: 'old.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: 'معتمد', created_at: now });
  try { D.bump(); } catch (e) { }
  const d4 = RQ.clientDocs('CL-KIND4');
  ok('٦) المرفوع القديم «بطاقة / سجل تجاري» لسه بيغطي السجل التجاري', (d4.missing || []).indexOf('السجل التجاري') < 0, d4.missing);

  console.log('\nDOC-KIND-MISMATCH-0102: ' + pass + ' ✓ / ' + fail + ' ✗');
  try { H.done && H.done(); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
