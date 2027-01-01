'use strict';
// ============================================================================
// ORDER-FLOW-PRICING-QUEUE — طابور التسعير (٢٩ ديسمبر ٢٠٢٦)
//   الطلب مايتسعّرش قبل ما وثائق عميله تعدّي من طابور الوثائق — والبوابة على نقطة
//   كتابة السعر نفسها (PUT /api/offers/:code)، مش على الشاشة.
//   تجاوز الأدمن بسبب مكتوب بيتسجل في التدقيق.
//   node test/orderflow-pricing-queue.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('ofpriceq');
const D = H.D, ins = H.ins, ok = H.ok;
const OF = require(path.join(__dirname, '..', 'orderflow'));

const now = D.now();
const OPS = { username: 'o1', name: 'أوبريشن', role: 'operations' };

// طلب PUT حقيقي بجسم قابل للقراءة + هيدر سبب التعديل (بوابة الفلوس بتقرا الهيدر من سياق الطلب)
const { Readable } = require('node:stream');
const put = (url, cookie, body) => new Promise((resolve) => {
  const payload = Buffer.from(JSON.stringify(body || {}));
  const req = Readable.from([payload]); req.method = 'PUT'; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', 'x-edit-reason': 'تسعير من طابور التسعير', cookie: cookie, 'content-type': 'application/json', 'content-length': String(payload.length) };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = { statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {}, writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; }, end: (c) => { if (c) chunks.push(Buffer.from(c)); const txt = Buffer.concat(chunks).toString('utf8'); let j = null; try { j = JSON.parse(txt); } catch (e) { } resolve({ status: status || res.statusCode, body: txt, json: j }); }, on: () => {}, once: () => {}, emit: () => {} };
  try { H.server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message, json: null }); }
  setTimeout(() => resolve({ status: 0, body: 'TIMEOUT', json: null }), 6000);
});


(async () => {
  ins('parties', { code: 'CL-P', type: 'عميل مباشر', name: 'شركة تسعير', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 500000, created_at: now });
  ins('employees', { code: 'EMP-S1', name: 'سيلز', role: 'سيلز', status: 'نشط', created_at: now });
  ins('offers', { code: 'ORD-2026-000185', date: '2026-12-29', client: 'CL-P', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', approval: 'معتمد', sales_emp: 'EMP-S1', sales_assigned_at: now, tons: 20, trucks_needed: 1, unit: 'طن', pay_terms: 'كاش', pay_method: 'cash', created_at: now, created_by: 'client', is_test: 0 });
  ins('attachments', { entity: 'parties', ref_code: 'CL-P', kind: 'السجل التجاري', name: 'cr.pdf', mime: 'application/pdf', size: 100, stored: 'x', created_at: now });
  ins('attachments', { entity: 'parties', ref_code: 'CL-P', kind: 'البطاقة الضريبية', name: 'tax.pdf', mime: 'application/pdf', size: 100, stored: 'y', created_at: now });

  const SALES_UID = H.user('sales1', 'sales', { employee: 'EMP-S1' });
  const SALES_COOKIE = H.sess(SALES_UID);
  const ADMIN_UID = H.user('adm1', 'admin', {});
  const ADMIN_COOKIE = H.sess(ADMIN_UID);

  ok(OF.stageOf('ORD-2026-000185').stage === 'docs', 'الطلب في طابور الوثائق قبل التسعير', OF.stageOf('ORD-2026-000185').stage);
  ok(OF.queueRows('pricing', { role: 'sales' }).map((x) => x.code).indexOf('ORD-2026-000185') < 0, 'الطلب مش في طابور التسعير ووثائقه لسه مستنية');

  let err = null;
  try { OF.priceOffer('ORD-2026-000185', { price: 5000, u: { username: 's1', role: 'sales', employee: 'EMP-S1' } }); } catch (e) { err = e; }
  ok(!!err && err.status === 409 && err.code === 'DOCS_NOT_PASSED', 'تسعير طلب وثائقه لسه مستنية مرفوض', err && (err.status + ' ' + err.code));

  const http = await H.call('PUT', '/api/offers/ORD-2026-000185', { cookie: SALES_COOKIE, body: { price: 5000 } });
  ok(http.status === 409 || http.status === 400, 'البوابة شغالة على مسار التعديل نفسه (PUT) مش على الشاشة', http.status + ' ' + String(http.body || '').slice(0, 160));
  ok(/وثائق/.test(String(http.body || '')), 'رسالة الرفض بتقول السبب: وثائق العميل', String(http.body || '').slice(0, 200));
  ok(Number((D.db.prepare("SELECT price FROM offers WHERE code='ORD-2026-000185'").get() || {}).price || 0) === 0, 'السعر ماتكتبش على الطلب بعد الرفض');

  // الوثائق تعدّي ⇒ التسعير يفتح
  OF.reviewDocs('ORD-2026-000185', { decision: 'approve', u: OPS });
  ok(OF.queueRows('pricing', { role: 'sales' }).map((x) => x.code).indexOf('ORD-2026-000185') >= 0, 'بعد اعتماد الوثائق الطلب ظهر في طابور التسعير');
  const priced = await H.call('POST', '/api/orderflow/price/ORD-2026-000185', { cookie: SALES_COOKIE, body: { price: 5000, reason: 'تسعير من طابور التسعير بعد اعتماد الوثائق' } });
  ok(priced.status === 200, 'التسعير اتسجل بعد ما الوثائق عدّت', priced.status + ' ' + String(priced.body || '').slice(0, 160));
  ok(String((D.db.prepare("SELECT status FROM offers WHERE code='ORD-2026-000185'").get() || {}).status || '') === 'قيد التسعير', 'حالة الطلب بقت «قيد التسعير»');
  ok(OF.queueRows('pricing', { role: 'sales' }).map((x) => x.code).indexOf('ORD-2026-000185') < 0, 'الطلب المسعّر خرج من طابور التسعير');
  ok(OF.stageOf('ORD-2026-000185').stage === 'priced', 'مرحلة الطلب بقت «مسعّر»', OF.stageOf('ORD-2026-000185').stage);

  // تجاوز الأدمن بسبب مكتوب
  ins('offers', { code: 'ORD-2026-000188', date: '2026-12-29', client: 'CL-P', from_place: 'قنا', to_place: 'سوهاج', status: 'جديد', approval: 'معتمد', sales_emp: 'EMP-S1', tons: 8, trucks_needed: 1, unit: 'طن', pay_terms: 'كاش', pay_method: 'cash', created_at: now, created_by: 'client', is_test: 0 });
  D.db.prepare("UPDATE attachments SET review='' WHERE ref_code='CL-P'").run(); D.bump();
  const ovr = await H.call('PUT', '/api/offers/ORD-2026-000188', { cookie: ADMIN_COOKIE, headers: { 'x-edit-reason': 'تسعير عاجل بموافقة المالك' }, body: { price: 1200, docs_override_reason: 'تسعير عاجل بموافقة المالك' } });
  // التجاوز عدّى بوابة الوثائق (الخطأ اللي رجع بعدها بوابة مالية تانية: سبب تعديل مبلغ بعد الإصدار)
  ok(!/وثائق/.test(String(ovr.body || '')), 'الأدمن عدّى بوابة الوثائق بسبب مكتوب', ovr.status + ' ' + String(ovr.body || '').slice(0, 160));
  const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='offer_price_docs_override' AND code='ORD-2026-000188'").get();
  ok(aud && aud.c === 1, 'التجاوز مسجّل في التدقيق', JSON.stringify(aud));
  const noReason = await H.call('PUT', '/api/offers/ORD-2026-000188', { cookie: ADMIN_COOKIE, body: { price: 1300 } });
  ok(/وثائق/.test(String(noReason.body || '')), 'الأدمن من غير سبب مكتوب بيترفض ببوابة الوثائق', noReason.status + ' ' + String(noReason.body || '').slice(0, 160));

  const qOps = OF.queues(OPS).map((x) => x.key);
  ok(qOps.indexOf('pricing') < 0, 'التشغيل مش شايف طابور التسعير', qOps.join(','));

  H.done();
})();
