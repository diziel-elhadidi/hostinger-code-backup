'use strict';
// ============================================================================
// FX-RULES — سعر الصرف (قرار محمد ٢٩ ديسمبر ٢٠٢٦ عبر main)
//
//   - المصدر: البنك المركزي المصري، **الحسابات** هي اللي تدخّله يوميًا.
//   - السعر بيتحفظ **بتاريخه**، وأي حساب بياخد سعر تاريخ العملية (مش أحدث سعر دلوقتي).
//   - التقارير بالجنيه إجباريًا: عملتين مختلفتين ⇒ تحويل للجنيه.
//   - مفيش سعر ⇒ null مش صفر (قاعدة مركز العملات: ممنوع جمع عملتين بسعر ١).
//
// التشغيل: node test/fx-rules.test.js
// ============================================================================
const H = require('./_wallet');
H.setup('fx-rules');
const D = require('../db');
const PO = require('../portal');
const FX = require('../fxcenter');
const RULES = require('../walletrules');
const K = require('../compute');
const { ok, done, caller, people } = H;

(async () => {
  const U = people(D, [
    ['acc', null, 'accountant', 'fx-acc'],
    ['ops', null, 'operations', 'fx-ops'],
    ['admin', null, 'admin', 'fx-admin'],
  ]);
  const call = caller(PO);
  // مركز العملات بيركب على server.js مباشرة (مش على بوابة الأطراف) — بننادي راوته بنفس توقيعه.
  const fxCall = async (body, u) => {
    const res = { status: null, payload: null };
    const send = (r, code, payload) => { res.status = code; res.payload = payload; };
    const raw = JSON.stringify(body || {});
    const req = { url: '/api/fin/currency/rate', method: 'POST', headers: { 'content-length': String(raw.length) }, socket: {} };
    const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
    const forbid = (m) => { const e = new Error(m); e.status = 403; throw e; };
    try {
      await FX.route({ req, res, p: ['fin', 'currency', 'rate'], method: 'POST', u, send, readBody: async () => JSON.parse(raw), bad, forbid, nf: bad });
      return { status: res.status, payload: res.payload, error: null };
    } catch (e) { return { status: e.status || 500, payload: null, error: e.message }; }
  };

  console.log('== ١) القاعدة ==');
  ok('المصدر البنك المركزي', RULES.fxSource() === 'البنك المركزي المصري', RULES.fxSource());
  ok('الحسابات من أدوار الإدخال', RULES.fxEntryRoles().includes('accountant'), JSON.stringify(RULES.fxEntryRoles()));
  ok('التقارير بالجنيه', RULES.reportCurrency() === 'EGP', RULES.reportCurrency());

  console.log('== ٢) إدخال السعر ==');
  const denied = await fxCall({ currency: 'USD', rate_date: '2026-12-19', rate_to_egp: 50 }, U.ops);
  ok('التشغيل مايدخّلش سعر ⇒ ٤٠٣', denied.status === 403, JSON.stringify(denied.error));
  const r1 = await fxCall({ currency: 'USD', rate_date: '2026-12-19', rate_to_egp: 50 }, U.acc);
  ok('الحسابات بتدخّل السعر', r1.status === 200 && r1.payload.rate_to_egp === 50, JSON.stringify(r1.payload || r1.error));
  ok('والمصدر بيتحفظ مع السعر', r1.payload.source === 'البنك المركزي المصري', JSON.stringify(r1.payload && r1.payload.source));
  const r2 = await fxCall({ currency: 'USD', rate_date: '2026-12-25', rate_to_egp: 55 }, U.acc);
  ok('سعر تاني بتاريخ تاني', r2.status === 200, JSON.stringify(r2.error));
  const row = D.db.prepare("SELECT source FROM fx_rates WHERE currency='USD' AND rate_date='2026-12-19'").get();
  ok('العمود source متسجل في الجدول', row && row.source === 'البنك المركزي المصري', JSON.stringify(row));

  console.log('== ٣) السعر بتاريخ العملية مش النهاردة ==');
  ok('عملية ٢٠/١٢ بتاخد سعر ١٩/١٢ (٥٠)', RULES.rateFor('USD', '2026-12-20').rate === 50, JSON.stringify(RULES.rateFor('USD', '2026-12-20')));
  ok('عملية ٢٦/١٢ بتاخد سعر ٢٥/١٢ (٥٥)', RULES.rateFor('USD', '2026-12-26').rate === 55, JSON.stringify(RULES.rateFor('USD', '2026-12-26')));
  ok('عملية قبل أول سعر ⇒ مفيش سعر', RULES.rateFor('USD', '2026-12-01') === null);
  ok('الجنيه سعره ١', RULES.toEGP(100, 'جنيه', '2026-12-20') === 100);
  ok('تحويل ١٠٠ دولار بتاريخ ٢٠/١٢ = ٥٠٠٠', RULES.toEGP(100, 'USD', '2026-12-20') === 5000, RULES.toEGP(100, 'USD', '2026-12-20'));
  ok('عملة بلا سعر ⇒ null مش صفر', RULES.toEGP(100, 'EUR', '2026-12-20') === null);

  console.log('== ٤) ربحية النقلة بعملتين ==');
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('PT-FX-C', 'عميل دولاري', 'عميل مباشر', 'نشط', t);
  D.db.prepare('INSERT INTO offers(code,client,from_place,to_place) VALUES(?,?,?,?)').run('OF-FX-1', 'PT-FX-C', 'القاهرة', 'أسوان');
  D.db.prepare('INSERT INTO operations(code,offer,truck,delivery_date,start_date,qty_plan,c_rate,c_cur,s_rate,s_cur,status,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
    .run('OP-FX-1', 'OF-FX-1', 'T-FX', '2026-12-22', '2026-12-20', 1, 1000, 'USD', 20000, 'جنيه', 'تم التسليم', 0);
  // النقلة التانية بعملة مالهاش سعر — بتتحسب في نفس الدورة (computeAll متكاش)
  D.db.prepare('INSERT INTO operations(code,offer,truck,delivery_date,start_date,qty_plan,c_rate,c_cur,s_rate,s_cur,status,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
    .run('OP-FX-2', 'OF-FX-1', 'T-FX', '2026-12-22', '2026-12-01', 1, 1000, 'EUR', 20000, 'جنيه', 'تم التسليم', 0);
  let R = K.computeAll();
  let row2 = (R.R.operations || []).find((x) => x.code === 'OP-FX-1');
  ok('النقلة موجودة في الحساب', !!row2, 'missing');
  ok('الربح بالجنيه = ١٠٠٠×٥٠ − ٢٠٠٠٠ = ٣٠٠٠٠', row2 && row2.margin_egp === 30000, JSON.stringify(row2 && { m: row2.margin, e: row2.margin_egp, st: row2.fx_state }));
  ok('وحالة الصرف «محوّل للجنيه»', row2 && row2.fx_state === 'محوّل للجنيه', JSON.stringify(row2 && row2.fx_state));
  ok('والسعر المستخدم تاريخ ٢٠/١٢', row2 && row2.fx_rate_date === '2026-12-20', JSON.stringify(row2 && row2.fx_rate_date));

  console.log('== ٥) مفيش سعر ⇒ null مش صفر ==');
  const row3 = (R.R.operations || []).find((x) => x.code === 'OP-FX-2');
  ok('الربح null', row3 && row3.margin === null && row3.margin_egp === null, JSON.stringify(row3 && { m: row3.margin, e: row3.margin_egp }));
  ok('والسبب «مفيش سعر صرف»', row3 && row3.fx_state === 'مفيش سعر صرف', JSON.stringify(row3 && row3.fx_state));

  done('FX-RULES');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
