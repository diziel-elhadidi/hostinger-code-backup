'use strict';
// ============================================================================
// P40 · VENDOR-QUOTE-REJECT-WITHDRAW + VENDOR-QUOTE-EXPIRY
// التيست بينادي منطق quotes.js الحقيقي (portalReply / applyReply / clientDecide / lapseDue / expired)
// على قاعدة تدريب — مفيش نسخة من المنطق هنا.
//   node test/VENDOR-QUOTE-WITHDRAW-EXPIRY.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('quotewd');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const K = require(path.join(ROOT, 'compute'));
const Q = require(path.join(ROOT, 'quotes'));
const ST = Q.ST;
const bad = (m) => Object.assign(new Error(m), { status: 400 });
const forbid = (m) => Object.assign(new Error(m), { status: 403 });
const nf = (m) => Object.assign(new Error(m), { status: 404 });
const now = () => D.now();
const past = (h) => new Date(Date.now() - h * 3600000).toISOString();
const future = (h) => new Date(Date.now() + h * 3600000).toISOString();

// ===== زرع: عميل + موردين + طلب =====
const CL = D.insert('parties', { name: 'عميل عروض', type: 'عميل مباشر', status: 'نشط' }, 'test');
const SP1 = D.insert('parties', { name: 'مورد أول', type: 'مورد', status: 'نشط', approval: 'معتمد' }, 'test');
const SP2 = D.insert('parties', { name: 'مورد تاني', type: 'مورد', status: 'نشط', approval: 'معتمد' }, 'test');
const OFF = 'OFF-Q1';
D.db.prepare(`INSERT INTO offers(code,client,from_place,to_place,status,market,approval,date,tons,cargo,trucks_needed,created_at,updated_at)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(OFF, CL, 'القاهرة', 'الإسكندرية', 'جديد', 'نعم', 'معتمد', '2026-12-30', 30, 'حديد', 1, now(), now());

const mkQuote = (code, supplier, patch) => D.db.prepare(`INSERT INTO supplier_quotes(code,offer,supplier,status,price,basis,trucks,deadline,valid_until,cancel_until,updated_at,requested_at)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(code, OFF, supplier, (patch && patch.status) || ST.wait, (patch && patch.price) != null ? patch.price : null, 'للنقلة', 1, (patch && patch.deadline) || future(24), (patch && patch.valid_until) || null, (patch && patch.cancel_until) || null, now(), now());

const supplierCtx = (partyCode) => ({ u: { id: 9, username: 'sp1', name: 'مورد أول', role: 'portal' }, bad, forbid, nf });
const supplierX = (partyCode) => ({ perms: { quote: true }, p: { code: partyCode }, c: K.computeAll() });

(async () => {
  try {
    const _c0 = K.computeAll();
    // ===== ١) اعتذار المورد (reject) بسبب =====
    mkQuote('Q-REJ1', SP1);
    let r = Q.portalReply(supplierCtx(SP1), supplierX(SP1), 'Q-REJ1', { decline: true, note: 'مش فاضي الأسبوع ده' });
    ok(r && r.status === ST.declined, '١) المورد يعتذر عن الطلب ⇒ الحالة «اعتذر»', JSON.stringify(r));
    const q1 = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='Q-REJ1'").get();
    ok(q1.status === ST.declined && /مش فاضي/.test(String(q1.note || '')), '٢) سبب الاعتذار متسجل على العرض', q1.note);

    // ===== ٢) الاعتذار قابل للرجوع (OPEN) — لكن العرض المبتوت لأ =====
    let threw = null;
    const r2 = Q.applyReply(q1, { price: 5000 }, K.computeAll(), 'staff1', 'أخرى', bad);
    ok(r2 && r2.ok === true && D.db.prepare("SELECT status FROM supplier_quotes WHERE code='Q-REJ1'").get().status === ST.replied, '٣) المورد اللي اعتذر يقدر يبعت سعر بعدها (الاعتذار مش نهائي)', JSON.stringify(r2));
    mkQuote('Q-LOST1', SP2, { status: ST.lost, price: 4000 });
    const qLost = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='Q-LOST1'").get();
    threw = null;
    try { Q.applyReply(qLost, { price: 5000 }, K.computeAll(), 'staff1', 'أخرى', bad); } catch (e) { threw = e.message; }
    ok(!!threw && /تم البت/.test(threw), '٤) عرض مبتوت (غير مختار) مايقبلش تعديل سعر', String(threw));

    // ===== ٣) عرض فات ميعاد الرد: مفيش سعر جديد =====
    mkQuote('Q-LATE', SP1, { deadline: past(3) });
    threw = null;
    try { Q.portalReply(supplierCtx(SP1), supplierX(SP1), 'Q-LATE', { price: 4000 }); } catch (e) { threw = e.message; }
    ok(!!threw && /فات ميعاد الرد/.test(threw), '٥) عرض فات ميعاده ⇒ مفيش سعر جديد', String(threw));

    // ===== ٤) سحب عرض مقبول: بسبب إلزامي + داخل المهلة =====
    mkQuote('Q-WD', SP1, { status: ST.accepted, price: 4000, cancel_until: future(1) });
    threw = null;
    try { Q.portalReply(supplierCtx(SP1), supplierX(SP1), 'Q-WD', { cancel: true }); } catch (e) { threw = e.message; }
    ok(!!threw && /اكتب سبب الإلغاء/.test(threw), '٥) سحب بلا سبب ⇒ مرفوض', String(threw));
    r = Q.portalReply(supplierCtx(SP1), supplierX(SP1), 'Q-WD', { cancel: true, note: 'العربية تعطلت' });
    const qw = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='Q-WD'").get();
    ok(qw.status === ST.withdrawn && /العربية تعطلت/.test(String(qw.withdraw_note || '')), '٦) السحب بسبب ⇒ الحالة «انسحب المورد» والسبب متسجل', JSON.stringify({ s: qw.status, n: qw.withdraw_note }));

    // ===== ٥) السحب بعد انتهاء المهلة: مرفوض =====
    mkQuote('Q-WD2', SP2, { status: ST.accepted, price: 4200, cancel_until: past(1) });
    threw = null;
    try { Q.portalReply(supplierCtx(SP2), supplierX(SP2), 'Q-WD2', { cancel: true, note: 'متأخر' }); } catch (e) { threw = e.message; }
    ok(!!threw && /مهلة الإلغاء/.test(threw), '٧) سحب بعد انتهاء المهلة ⇒ مرفوض', String(threw));

    // ===== ٦) رفض المكتب/العميل لعرض =====
    mkQuote('Q-REJ2', SP2, { status: ST.replied, price: 4500 });
    const clientX = { perms: { offers: true }, p: { code: CL }, c: K.computeAll() };
    r = Q.clientDecide({ u: { id: 7, username: 'cl1', name: 'عميل' }, bad, forbid, nf }, clientX, OFF, 'Q-REJ2', { note: 'غالي' });
    const q2 = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='Q-REJ2'").get();
    ok(q2.status === ST.lost && /غالي/.test(String(q2.decision_note || '')), '٨) رفض المكتب لعرض ⇒ «غير مختار» بسببه', JSON.stringify({ s: q2.status, n: q2.decision_note }));

    // ===== ٧) انتهاء صلاحية العرض =====
    mkQuote('Q-EXP', SP2, { status: ST.replied, price: 4600, valid_until: past(48) });
    const qe = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='Q-EXP'").get();
    ok(Q.lapseDue && typeof Q.lapseDue === 'function', '٩) جوب انتهاء ميعاد التأكيد موجود', '');
    // العرض المنتهي: السحب/التعديل بيتقفل
    threw = null;
    try { Q.applyReply(qe, { price: 4700 }, K.computeAll(), 'staff1', 'أخرى', bad); } catch (e) { threw = e.message; }
    ok(!!threw, '١٠) عرض اتبت فيه (منتهي الصلاحية) مايتعدلش', String(threw));

    // ===== ٨) ميعاد تأكيد المورد بينتهي =====
    mkQuote('Q-LAPSE', SP2, { status: ST.accepted, price: 4800, cancel_until: past(2) });
    const lap = Q.lapseDue('job');
    const ql = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='Q-LAPSE'").get();
    ok(ql.status === ST.lapse, '١١) عرض مقبول من غير تأكيد بعد المهلة ⇒ «انتهى ميعاد التأكيد»', JSON.stringify({ s: ql.status, lapsed: lap && lap.lapsed }));
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.message)); }
  console.log('RESULT VENDOR-QUOTE-WITHDRAW-EXPIRY pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
