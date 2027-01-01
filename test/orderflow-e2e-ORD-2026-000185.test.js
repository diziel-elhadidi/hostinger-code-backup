'use strict';
// ============================================================================
// ORDER-FLOW-E2E — المسار كامل من إرسال الطلب لحد التسعير (٢٩ ديسمبر ٢٠٢٦)
//   المرجع: ORD-2026-000185 (الطلب اللي محمد حدده).
//   إرسال (مراجعة) ← اعتماد + توزيع مبيعات ← طابور وثائق ← اعتماد الوثائق ←
//   طابور تسعير ← سعر. كل خطوة على الـAPI الحقيقي، والانتقالات مسجلة.
//   node test/orderflow-e2e-ORD-2026-000185.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('ofe2e');
const D = H.D, ins = H.ins, ok = H.ok;
const OF = require(path.join(__dirname, '..', 'orderflow'));
const CODE = 'ORD-2026-000185';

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

const now = D.now();

(async () => {
  ins('parties', { code: 'CL-QA', type: 'عميل مباشر', name: 'شركة النيل للتجارة والتوزيع', status: 'نشط', approval: 'معتمد', client_class: 'شركة', sales_emp: 'EMP-S1', credit_limit: 500000, created_at: now });
  ins('employees', { code: 'EMP-S1', name: 'سيلز أول', role: 'سيلز', status: 'نشط', created_at: now });
  ins('offers', {
    code: CODE, date: '2026-12-29', client: 'CL-QA', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', approval: 'بانتظار الموافقة',
    tons: 20, trucks_needed: 1, unit: 'طن', pay_terms: 'كاش', pay_method: 'cash', source: 'تطبيق', created_by: 'qa.client', created_at: now, is_test: 0,
  });
  const SALES = H.sess(H.user('sales.e2e', 'sales', { employee: 'EMP-S1' }));
  const OPS = H.sess(H.user('ops.e2e', 'operations', {}));
  const MGR = H.sess(H.user('mgr.e2e', 'executive', {}));

  // ١) إرسال الطلب ⇒ طابور المراجعة
  let r = await H.call('GET', '/api/orderflow/queues', { cookie: MGR });
  let qs = (r.json && r.json.queues) || [];
  let review = qs.find((x) => x.key === 'review') || { rows: [] };
  ok(r.status === 200, '(١) طوابير المسار بترد على الـAPI', r.status + ' ' + String(r.body || '').slice(0, 120));
  ok(review.rows.some((x) => x.code === CODE), '(١) الطلب المرسل في طابور المراجعة', JSON.stringify(review.rows.map((x) => x.code)));
  ok(OF.stageOf(CODE).stage === 'review', '(١) مرحلة الطلب: مراجعة', OF.stageOf(CODE).stage);

  // ٢) اعتماد الطلب ⇒ توزيع تلقائي على موظف سيلز العميل
  r = await H.call('POST', '/api/approvals/offers/' + CODE + '/approve', { cookie: MGR, body: {} });
  ok(r.status === 200, '(٢) اعتماد الطلب من الإدارة', r.status + ' ' + String(r.body || '').slice(0, 160));
  const rowAfter = D.db.prepare('SELECT approval, sales_emp FROM offers WHERE code=?').get(CODE);
  ok(rowAfter.approval === 'معتمد', '(٢) الطلب بقى معتمد', rowAfter.approval);
  ok(rowAfter.sales_emp === 'EMP-S1', '(٢) الطلب اتوزّع على موظف سيلز العميل', rowAfter.sales_emp);
  ok(OF.stageOf(CODE).stage === 'docs', '(٢) الطلب دخل طابور مراجعة الوثائق', OF.stageOf(CODE).stage);

  // ٣) طابور الوثائق عند التشغيل: ناقص ⇒ مفيش تسعير
  r = await H.call('GET', '/api/orderflow/queues', { cookie: OPS });
  qs = (r.json && r.json.queues) || [];
  const docsQ = qs.find((x) => x.key === 'docs') || { rows: [] };
  ok(docsQ.rows.some((x) => x.code === CODE), '(٣) الطلب في طابور الوثائق عند التشغيل', JSON.stringify(docsQ.rows.map((x) => x.code)));
  ok(!qs.some((x) => x.key === 'pricing' || x.key === 'sales'), '(٣) التشغيل مش شايف طوابير المبيعات', qs.map((x) => x.key).join(','));

  r = await H.call('PUT', '/api/offers/' + CODE, { cookie: SALES, body: { price: 4500 } });
  ok(r.status === 409 || r.status === 400, '(٣) التسعير مرفوض قبل ما الوثائق تعدّي', r.status + ' ' + String(r.body || '').slice(0, 160));
  ok(/وثائق/.test(String(r.body || '')), '(٣) الرفض بيقول وثائق العميل', String(r.body || '').slice(0, 200));

  // ٤) العميل رفع ورقته ⇒ التشغيل يعتمدها من طابور الوثائق
  ins('attachments', { entity: 'parties', ref_code: 'CL-QA', kind: 'السجل التجاري', name: 'cr.pdf', mime: 'application/pdf', size: 100, stored: 'a', created_at: now });
  ins('attachments', { entity: 'parties', ref_code: 'CL-QA', kind: 'البطاقة الضريبية', name: 'tax.pdf', mime: 'application/pdf', size: 100, stored: 'b', created_at: now });
  ok(OF.docsInfo(CODE).state === 'مستني', '(٤) الوثائق مرفوعة ومستنية المراجعة', OF.docsInfo(CODE).state);
  r = await H.call('POST', '/api/orderflow/docs-review/' + CODE, { cookie: OPS, body: { decision: 'approve' } });
  ok(r.status === 200 && r.json && r.json.state === 'معتمد', '(٤) التشغيل اعتمد الوثائق من الطابور', r.status + ' ' + String(r.body || '').slice(0, 160));
  const info = OF.docsInfo(CODE);
  ok(!!info.reviewed_by && !!info.reviewed_at, '(٤) مين راجع وامتى مسجلين', info.reviewed_by + ' / ' + info.reviewed_at);

  // ٥) طابور التسعير عند المبيعات
  r = await H.call('GET', '/api/orderflow/queues', { cookie: SALES });
  qs = (r.json && r.json.queues) || [];
  const priceQ = qs.find((x) => x.key === 'pricing') || { rows: [] };
  ok(priceQ.rows.some((x) => x.code === CODE), '(٥) الطلب انتقل لطابور التسعير', JSON.stringify(priceQ.rows.map((x) => x.code)));
  ok(!qs.some((x) => x.key === 'docs'), '(٥) المبيعات مش شايفة طابور الوثائق', qs.map((x) => x.key).join(','));

  // ٦) التسعير
  r = await H.call('POST', '/api/orderflow/price/' + CODE, { cookie: SALES, body: { price: 4500, reason: 'تسعير الطلب من طابور التسعير بعد اعتماد الوثائق' } });
  ok(r.status === 200, '(٦) التسعير عدّى بعد الوثائق', r.status + ' ' + String(r.body || '').slice(0, 200));
  const priced = D.db.prepare('SELECT price, status FROM offers WHERE code=?').get(CODE);
  ok(Number(priced.price) === 4500, '(٦) السعر اتكتب على الطلب', JSON.stringify(priced));
  ok(OF.stageOf(CODE).stage === 'priced', '(٦) مرحلة الطلب: مسعّر', OF.stageOf(CODE).stage);

  // ٧) سجل الانتقالات
  const kinds = D.db.prepare('SELECT kind FROM offer_flow_events WHERE offer=? ORDER BY id').all(CODE).map((x) => x.kind);
  ok(kinds.indexOf('assign') >= 0 && kinds.indexOf('docs_pass') >= 0, '(٧) سجل المسار فيه التوزيع واعتماد الوثائق', kinds.join(','));

  H.done();
})();
