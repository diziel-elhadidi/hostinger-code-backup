'use strict';
// test/uj-quote-order-before-approval.test.cjs — ٢٩ ديسمبر ٢٠٢٦ (قرار محمد ٣:١٢ م)
// «عروض الموردين قبل اعتماد الإدارة». الترتيب الجديد:
//   تسعير ← عروض موردين ← اعتماد الإدارة ← عرض للعميل ← موافقة العميل ← نقلة ← بوليصة ← فاتورة.
// اللي الاختبار بيثبته:
//   ١) candidates وطلب/نشر عروض الموردين بيفتحوا والطلب لسه «بانتظار موافقة الإدارة» (قبل كده كانوا ٤٠٠).
//   ٢) العميل لسه مايشوفش العروض قبل الاعتماد — forClient بيرجع null، وبعد الاعتماد بيرجع.
//   ٣) الفتح ما بيكتبش ولا بيغيّر أي رقم: سعر الطلب وحالته واعتماده زي ما هما.
//   ٤) البوابات التانية زي ما هي: طلب مقفول/ملغي لسه بيترفض.
const H = require('./_ujops');
const { D } = H.boot('quoteorder');
const { server } = require('../server');
const { Readable } = require('node:stream');
const Q = require('../quotes');
const OP = require('../optask');
const TREF = OP.ensureEdit('اختبار ترتيب عروض الموردين', 'test:OF-QA');
try { require('../schemafix').ensure(D.db); } catch (e) { /* السيرفر بينادي نفس الحاجة عند الإقلاع (server.js) — الدرل هنا مش بيعمل listen */ }

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const plus = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
const ins = (t, o) => {
  const have = new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
  const k = Object.keys(o).filter((x) => have.has(x));
  return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x]));
};

ins('parties', { code: 'CD-QA', name: 'عميل ترتيب العروض', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
ins('parties', { code: 'SP-QA', name: 'مورد ترتيب العروض', type: 'مورد', supplier_class: 'عام', transport_license: 'TL-QA', transport_license_exp: plus(300), status: 'نشط', approval: 'معتمد' });
ins('trucks', { code: 'TR-QA', head_plate: 'ط ق أ', type: 'تريلا', body_type: 'ستائر', tons: 30, supplier: 'SP-QA', status: 'متاحة', approval: 'معتمد', head_exp: plus(300), insurance_exp: plus(300) });
// الطلب لسه بانتظار موافقة الإدارة — ده قلب البند
ins('offers', { code: 'OF-QA', client: 'CD-QA', date: plus(1), from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', tons: 20, trucks_needed: 1, status: 'قيد التسعير', approval: 'بانتظار الموافقة', currency: 'جنيه', s_currency: 'جنيه' });
const uid = Number(ins('users', { username: 'qaorder', name: 'تشغيل ترتيب العروض', role: 'operations', salt: 's', hash: 'h', active: 1, must_change: 0 }).lastInsertRowid);
const tok = 'tok-qaorder';
ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString() });
D.bump();

const call = (url, body) => new Promise((resolve) => {
  const payload = body ? Buffer.from(JSON.stringify(body)) : Buffer.alloc(0);
  const req = Readable.from([payload]);
  req.method = body ? 'POST' : 'GET'; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'x-task-ref': TREF, 'content-type': 'application/json', 'content-length': String(payload.length) };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = {
    statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {},
    writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; },
    end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); },
    on: () => {}, once: () => {}, emit: () => {},
  };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return {}; } };
const offerRow = () => D.db.prepare('SELECT * FROM offers WHERE code=?').get('OF-QA') || {};
const snap = () => { const o = offerRow(); return { price: o.price ?? null, status: o.status, approval: o.approval, market: o.market ?? null }; };

(async () => {
  const before = snap();
  ok(before.approval === 'بانتظار الموافقة', 'الطلب مبدئيًا بانتظار موافقة الإدارة', before);

  // ١) المرشحون بيفتحوا قبل الاعتماد
  let r = await call('/api/quotes/candidates?offer=OF-QA');
  let j = J(r);
  ok(r.status === 200, 'GET /api/quotes/candidates بيرجع ٢٠٠ قبل الاعتماد (كان ٤٠٠)', { status: r.status, body: r.body.slice(0, 160) });
  ok((j.suppliers || []).some((s) => s.code === 'SP-QA'), 'المورد المعتمد ظاهر في المرشحين قبل الاعتماد', (j.suppliers || []).map((s) => s.code));

  // ١ب) طلب عروض من مورد محدد قبل الاعتماد
  r = await call('/api/quotes', { offer: 'OF-QA', suppliers: ['SP-QA'], hours: 6 });
  j = J(r);
  ok(r.status === 200 && (j.created || []).length === 1, 'POST /api/quotes بيسجّل طلب عرض من مورد قبل الاعتماد', { status: r.status, body: r.body.slice(0, 200) });
  const qrow = D.db.prepare("SELECT * FROM supplier_quotes WHERE offer='OF-QA' AND supplier='SP-QA' ORDER BY id DESC").get() || {};
  ok(qrow.code && qrow.status === 'بانتظار الرد', 'طلب العرض اتسجل بحالة «بانتظار الرد»', qrow.status);

  // ١ج) النشر لكل الموردين قبل الاعتماد
  r = await call('/api/quotes/publish', { offer: 'OF-QA' });
  j = J(r);
  ok(r.status === 200, 'POST /api/quotes/publish بينشر للموردين قبل الاعتماد', { status: r.status, body: r.body.slice(0, 160) });

  // ٣) مفيش أي رقم اتغيّر
  const after = snap();
  ok(after.price === before.price, 'سعر الطلب ما اتغيّرش من فتح العروض', { before: before.price, after: after.price });
  ok(after.approval === 'بانتظار الموافقة', 'اعتماد الطلب لسه بانتظار الإدارة (الفتح ما بيعتمدش)', after.approval);
  ok(after.status === before.status, 'حالة الطلب ما اتغيّرتش', { before: before.status, after: after.status });

  // ٢) العميل لسه مايشوفش قبل الاعتماد
  const fRow = offerRow();
  const c = { maps: { par: new Map([['SP-QA', { name: 'مورد ترتيب العروض' }]]), off: new Map([['OF-QA', fRow]]) } };
  ok(Q.forClient(c, fRow, Date.now()) === null, 'العميل مايشوفش العروض قبل الاعتماد (forClient = null)', Q.forClient(c, fRow, Date.now()));
  D.db.prepare("UPDATE offers SET approval='معتمد' WHERE code='OF-QA'").run(); D.bump();
  const fOk = offerRow();
  const cOk = { maps: { par: new Map([['SP-QA', { name: 'مورد ترتيب العروض' }]]), off: new Map([['OF-QA', fOk]]) } };
  ok(Q.forClient(cOk, fOk, Date.now()) !== null, 'بعد الاعتماد العميل بيشوف العروض تاني', null);

  // ٤) البوابات التانية زي ما هي: طلب ملغي مايقبلش عروض
  D.db.prepare("UPDATE offers SET status='ملغي' WHERE code='OF-QA'").run(); D.bump();
  r = await call('/api/quotes/candidates?offer=OF-QA');
  ok(r.status === 400, 'طلب ملغي لسه بيرفض العروض (البوابة التانية شغالة)', { status: r.status, body: r.body.slice(0, 120) });

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
