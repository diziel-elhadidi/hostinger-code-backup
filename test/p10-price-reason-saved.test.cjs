'use strict';
// P10 · PRICE-REASON-NOT-SAVED — «سبب تعديل السعر مطلوب في الواجهة وبيتكتب null في الداتابيز»
// القياس: عرض حقيقي في الدريل + PUT على السعر من الـAPI الحقيقي:
//   ١) تغيير السعر بدون سبب ⇒ ٤٠٠ (السبب إجباري على السيرفر مش في الواجهة بس)
//   ٢) تغيير السعر بسبب ⇒ ٢٠٠ والسبب بيتحفظ في سجل التفاوض (offer_prices) مش null
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p10reason');
  try { s.D.db.prepare("INSERT INTO owner_accounts(username) VALUES('melhadidi')").run(); } catch (e) { }
  const now = new Date().toISOString();
  s.D.db.prepare("INSERT INTO parties(code,name,type,phone,created_at,updated_at) VALUES('CL-PR','عميل سبب السعر','عميل','01000000222',?,?)").run(now, now);
  s.D.db.prepare("INSERT INTO offers(code,date,client,from_place,to_place,cargo,tons,unit,calc,qty_plan,price,status,pay_terms,pay_method,created_at,updated_at) VALUES('OF-PR','2026-12-31','CL-PR','القاهرة','الإسكندرية','جاف',20,'طن','بالوزن',20,5000,'جديد','immediate','كاش',?,?)").run(now, now);

  try { s.D.setSetting('credit_gate_mode', 'off'); } catch (e) { }
  const put = async (body) => { const r = await fetch(s.base + '/api/offers/OF-PR', { method: 'PUT', headers: { cookie: s.cookie, 'content-type': 'application/json', 'x-requested-with': 'app' }, body: JSON.stringify(body) }); return { st: r.status, t: (await r.text()).slice(0, 200) }; };

  const noReason = await put({ price: 5100 });
  ok(noReason.st === 400 && /سبب/.test(noReason.t), 'تغيير السعر بدون سبب مرفوض على السيرفر', 'status=' + noReason.st + ' ' + noReason.t.slice(0, 90));

  const withReason = await put({ price: 5100, price_reason: 'خصم منافسة على نفس المسار' });
  ok(withReason.st === 200, 'التغيير بسبب اتحفظ', 'status=' + withReason.st + ' ' + withReason.t.slice(0, 90));

  const rows = s.D.db.prepare("SELECT price, reason, side FROM offer_prices WHERE offer='OF-PR' ORDER BY id").all();
  ok(rows.length >= 1, 'فيه صف في سجل التفاوض', 'rows=' + rows.length);
  const last = rows[rows.length - 1] || {};
  ok(+last.price === 5100, 'السعر الجديد اتسجل في السجل', JSON.stringify(last.price));
  ok(!!last.reason && /منافسة/.test(String(last.reason)), 'السبب محفوظ نص حقيقي مش null', JSON.stringify(last.reason));

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p10-price-reason — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
