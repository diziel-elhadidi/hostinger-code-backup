'use strict';
// ============================================================================
// SALES-CONFIRM-LINK — رابط تأكيد العميل على عرض السعر المرقّم.
//   مصدر القرار: قرار محمد ١٧ ديسمبر (مكتوب في رأس salesconfirmlink.js: «لينك جوه عرض السعر
//   المرقّم، بيسجّل وقت التأكيد ورقم موبايل العميل، وبيشتغل مع تاجر مالوش حساب عندنا») +
//   بند القايمة SALES-CONFIRM-LINK (٢٨ ديسمبر ٢٠٢٦ — «الكود موجود ومفيش فحص بيشغّله»).
//   المقيس: التوكن · إعادة الاستخدام · الإلغاء · رفض رقم غلط · رفض بلا موافقة · التأكيد بيسجل
//   البيانات والسعر بالقناة الصح · الاستخدام التاني ٤٠٩ · عرض بلا إجمالي ٤٠٩.
//   node test/sales-confirm-link.test.js
// ============================================================================
const H = require('./_evharness').boot('salesconfirmlink');
const _ok0 = H.ok.bind(H); H.ok = (c, l, x) => _ok0(c, 'SALES-CONFIRM-LINK: ' + l, x);
const SCL = require('../salesconfirmlink');

const state = {}; const calls = [];
const gate = {
  stateOf: (id) => ({ dataConfirmed: !!(state[id] && state[id].d), priceConfirmed: !!(state[id] && state[id].p), priceConfirmedAt: null, dataConfirmedAt: null }),
  confirmData: (o) => { calls.push(['data', o]); state[o.orderId] = Object.assign({}, state[o.orderId], { d: true }); },
  confirmPrice: (o) => { calls.push(['price', o]); state[o.orderId] = Object.assign({}, state[o.orderId], { p: true }); },
};
const quotes = {
  'Q-1': { number: 'Q-1', clientName: 'عميل الرابط', total: 5000, currency: 'EGP', lines: [{ d: 'نقلة', v: 5000 }] },
  'Q-BAD': { number: 'Q-BAD', clientName: 'بلا إجمالي', total: null, currency: 'EGP' },
};
let seq = 0;
const link = SCL.createQuoteConfirmLink({
  db: H.D.db, gate, getQuote: (c) => quotes[c] || null,
  now: () => '2026-12-28T19:00:00.000Z', random: () => 'TOK-' + (++seq),
});

const post = async (token, body) => { let got = null; const ctx = { p: ['public', 'quote-confirm', token], method: 'POST', req: { headers: {} }, res: {}, readBody: async () => body, send: (r, st, b) => { got = { status: st, body: b }; } }; const handled = await link.route(ctx); return Object.assign({ handled: handled === true }, got || { status: 0 }); };
const get = (token, html) => { let got = null; const ctx = { p: html ? ['q', token] : ['public', 'quote-confirm', token], method: 'GET', req: { headers: html ? { accept: 'text/html' } : {} }, res: { writeHead: () => {}, end: () => {} }, send: (r, st, b) => { got = { status: st, body: b }; } }; link.route(ctx); return got; };

(async () => {
  // ١) إصدار التوكن + إعادة الاستخدام
  const a = link.issueLink('Q-1', 'sales1');
  H.ok(!!a.token && a.reused === false, 'إصدار رابط للعرض بيرجّع توكن جديد', a);
  const a2 = link.issueLink('Q-1', 'sales1');
  H.ok(a2.token === a.token && a2.reused === true, 'طلب تاني لنفس العرض بيرجّع نفس التوكن مش توكن جديد', a2);

  // ٢) الملخّص قبل التأكيد
  const s1 = get(a.token);
  H.ok(s1.status === 200 && s1.body.quote === 'Q-1' && s1.body.total === 5000 && s1.body.confirmed === false, 'ملخّص الرابط بيرجّع رقم العرض والإجمالي وحالة غير مؤكد', s1);
  H.ok(get('TOK-NOPE').status === 404, 'توكن مش موجود ⇒ ٤٠٤');

  // ٣) رفض المدخلات الناقصة
  H.ok((await post(a.token, { phone: '123', accept: true })).status === 400, 'رقم موبايل قصير ⇒ ٤٠٠');
  H.ok((await post(a.token, { phone: '01000000000' })).status === 400, 'بلا موافقة صريحة ⇒ ٤٠٠');
  H.ok(calls.length === 0, 'المحاولات المرفوضة ما سجّلتش أي تأكيد في البوابة', calls.length);

  // ٤) التأكيد الصح
  const okr = await post(a.token, { phone: '0100 000 0000', accept: true });
  H.ok(okr.status === 200, 'تأكيد صحيح ⇒ ٢٠٠', okr);
  H.ok(calls.length === 2 && calls[0][0] === 'data' && calls[1][0] === 'price', 'التأكيد بيسجّل البيانات والسعر الاتنين', calls.map((c) => c[0]));
  H.ok(calls.every((c) => c[1].channel === 'quote-link'), 'القناة متسجلة quote-link', calls[0] && calls[0][1].channel);
  H.ok(calls[0][1].actor && calls[0][1].actor.phone === '01000000000' && calls[0][1].actor.type === 'customer', 'الفاعل عميل برقمه (الأرقام بس)', calls[0] && calls[0][1].actor);
  const s2 = get(a.token);
  H.ok(s2.body.used === true && s2.body.confirmed === true, 'بعد التأكيد الرابط بيبان مستخدم ومؤكد', s2.body);

  // ٥) الاستخدام التاني مرفوض
  const again = await post(a.token, { phone: '01000000000', accept: true });
  H.ok(again.status === 409, 'نفس الرابط ما يتستخدمش مرتين ⇒ ٤٠٩', again);

  // ٦) عرض بلا إجمالي
  const b = link.issueLink('Q-BAD', 'sales1');
  const badr = await post(b.token, { phone: '01000000000', accept: true });
  H.ok(badr.status === 409, 'عرض مالوش إجمالي محدد ⇒ ٤٠٩ مش تأكيد أعمى', badr);

  // ٧) الإلغاء
  const c = link.issueLink('Q-1', 'sales1');
  H.ok(link.revoke(c.token) === true, 'إلغاء الرابط بيرجّع true');
  H.ok(get(c.token).status === 404, 'الرابط الملغي ⇒ ٤٠٤');
  H.ok((await post(c.token, { phone: '01000000000', accept: true })).status === 404, 'التأكيد برابط ملغي ⇒ ٤٠٤');

  const f = H.T.fail.length;
  console.log('\n' + (f ? 'FAILED — ' : 'OK — ') + '✓' + H.T.pass + ' ✗' + f);
  process.exit(f ? 1 : 0);
})().catch((e) => { console.log('ERR ' + (e && e.stack || e)); process.exit(1); });
