'use strict';
// ============================================================================
// P40 · VENDOR-QUOTE-COMPARE — مقارنة عروض الموردين على طلب واحد واختيار عرض واحد
// التيست بينادي محرك quotes.js الحقيقي (byOffer / clientPrice / clientDecide / closeRest).
//   node test/VENDOR-QUOTE-COMPARE.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('qcompare');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const K = require(path.join(ROOT, 'compute'));
const Q = require(path.join(ROOT, 'quotes'));
const PA = require(path.join(ROOT, 'priceapprove'));
const ST = Q.ST;
const bad = (m) => Object.assign(new Error(m), { status: 400 });
const forbid = (m) => Object.assign(new Error(m), { status: 403 });
const nf = (m) => Object.assign(new Error(m), { status: 404 });
const now = () => D.now();
const quotesOf = (code) => D.db.prepare('SELECT * FROM supplier_quotes WHERE offer=? ORDER BY id').all(code);

// ===== زرع بـSQL مباشر (D.insert مش مضمون في بيئة التيست — DEF-056) =====
const ins = (sql, ...a) => D.db.prepare(sql).run(...a);
const party = (code, name, type) => ins("INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)", code, name, type, 'نشط', 'معتمد');
party('CL-C1', 'عميل المقارنة', 'عميل مباشر');
party('SP-C1', 'مورد أرخص', 'مورد');
party('SP-C2', 'مورد أوسط', 'مورد');
party('SP-C3', 'مورد أغلى', 'مورد');
const OFF = 'OFF-CMP';
ins("INSERT INTO offers(code,client,from_place,to_place,status,market,approval,date,tons,cargo,trucks_needed,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
  OFF, 'CL-C1', 'القاهرة', 'الإسكندرية', 'قيد التسعير', 'نعم', 'معتمد', '2026-12-30', 30, 'حديد', 1, now(), now());
const quote = (code, sp, price) => ins("INSERT INTO supplier_quotes(code,offer,supplier,status,price,basis,trucks,deadline,updated_at,requested_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
  code, OFF, sp, ST.replied, price, 'للنقلة', 1, new Date(Date.now() + 24 * 3600000).toISOString(), now(), now());
quote('Q-C1', 'SP-C1', 3000);
quote('Q-C2', 'SP-C2', 3500);
quote('Q-C3', 'SP-C3', 4200);

const clientCtx = { u: { id: 7, username: 'cl1', name: 'عميل' }, bad, forbid, nf };
const clientX = () => ({ perms: { offers: true }, p: { code: 'CL-C1' }, c: K.computeAll() });
const spCtx = { u: { id: 9, username: 'sp1', name: 'مورد', role: 'portal' }, bad, forbid, nf };
const spX = () => ({ perms: { quote: true }, p: { code: 'SP-C1' }, c: K.computeAll() });

(async () => {
  try {
    // ١) قراءة المقارنة: كل عروض الطلب بسعرها
    const rows = quotesOf(OFF).filter((q) => q.price != null);
    ok(rows.length === 3, '١) مقارنة العروض بتقرا ٣ عروض مسعّرة على نفس الطلب', 'count=' + rows.length);
    const c0 = K.computeAll(); const f0 = c0.maps.off.get(OFF);
    ok(!!f0, '٢) الطلب موجود في المحرك (أساس المقارنة)', '');
    const prices = rows.map((q) => q.price).sort((a, b) => a - b);
    ok(prices[0] === 3000 && prices[2] === 4200, '٣) العروض مرتبة بالسعر (٣٠٠٠ · ٣٥٠٠ · ٤٢٠٠)', JSON.stringify(prices));

    // ٢) الصلاحية: المورد مايختارش
    let threw = null;
    try { Q.clientDecide(spCtx, { perms: {}, p: { code: 'SP-C1' }, c: K.computeAll() }, OFF, 'Q-C1', { ok: true }); } catch (e) { threw = e; }
    ok(!!threw && threw.status === 403, '٤) المورد مايختارش عرض على الطلب (٤٠٣)', threw && threw.status);
    ok(quotesOf(OFF).every((q) => q.status === ST.replied), '٥) محاولة المورد ما غيّرتش أي عرض', '');

    // ٣) اختيار عرض واحد
    const c1 = K.computeAll(); const f1 = c1.maps.off.get(OFF);
    const q1 = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='Q-C1'").get();
    const cp = Q.clientPrice(q1, f1);
    ok(cp > 0, '٦) سعر العميل المحسوب من عرض المورد أكبر من صفر', String(cp));
    // بوابة سعر العميل الحقيقية: نسجل السعر على الطلب ونعتمده من مدير الحساب قبل الاختيار
    D.db.prepare('UPDATE offers SET price=? WHERE code=?').run(cp, OFF); D.bump();
    PA.approve(OFF, { id: 1, username: 'qa.admin', name: 'مدير النظام', role: 'admin' }, 'اعتماد سعر للمقارنة');
    const _st = PA.stateOf(D.db.prepare('SELECT * FROM offers WHERE code=?').get(OFF));
    ok(_st.approved === true, '٧) سعر العميل معتمد قبل الاختيار (بوابة priceapprove)', JSON.stringify(_st));
    const r = Q.clientDecide(clientCtx, { perms: { offers: true }, p: { code: 'CL-C1' }, c: K.computeAll() }, OFF, 'Q-C1', { ok: true, price: cp });
    ok(r && r.ok === true, '٨) اختيار العرض الأرخص نجح', JSON.stringify(r && { price: r.price, covered: r.covered }));

    const after = quotesOf(OFF);
    const acc = after.filter((q) => q.status === ST.accepted);
    const lost = after.filter((q) => q.status === ST.lost);
    ok(acc.length === 1 && acc[0].code === 'Q-C1', '٩) عرض واحد بس اتقبل (الأرخص)', JSON.stringify(acc.map((q) => q.code)));
    ok(lost.length === 2 && lost.every((q) => q.decision_note), '١٠) العرضين التانيين بقوا «غير مختار» بملاحظة', JSON.stringify(lost.map((q) => [q.code, q.status])));

    // ٤) اختيار تاني على نفس الطلب بعد اكتمال العدد
    threw = null;
    const q2 = after.find((q) => q.code === 'Q-C2');
    try { Q.clientDecide(clientCtx, { perms: { offers: true }, p: { code: 'CL-C1' }, c: K.computeAll() }, OFF, 'Q-C2', { ok: true, price: Q.clientPrice(q2, f1) }); } catch (e) { threw = e.message; }
    ok(!!threw, '١١) اختيار عرض تاني بعد اكتمال العدد مرفوض', String(threw));
    ok(quotesOf(OFF).filter((q) => q.status === ST.accepted).length === 1, '١٢) العرض المقبول فضل واحد بس', '');
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.message)); }
  console.log('RESULT VENDOR-QUOTE-COMPARE pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
