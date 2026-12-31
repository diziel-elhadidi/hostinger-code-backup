'use strict';
// P04 · OFFER-NO-PAY-TERMS — عرض من غير شروط دفع.
// القياس: عرض بيتسجل من الـAPI من غير شروط دفع، ونشوف هل النظام بيرفض/بيحذّر ولا بيقبله بصمت،
// وكمان هل شروط الدفع بتتنقل للعرض لو اتبعتت.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p04terms');
  const now = new Date().toISOString();
  s.D.db.prepare("INSERT INTO parties(code,name,type,phone,credit_limit,credit_days,created_at,updated_at) VALUES('CL-TM','عميل الشروط','عميل مباشر','01000001616',500000,30,?,?)").run(now, now);

  const post = async (b) => { const r = await fetch(s.base + '/api/offers', { method: 'POST', headers: { cookie: s.cookie, 'content-type': 'application/json', 'x-requested-with': 'app' }, body: JSON.stringify(b) }); return { st: r.status, t: (await r.text()).slice(0, 200) }; };
  const base = { client: 'CL-TM', from_place: 'القاهرة', to_place: 'أسوان', cargo: 'جاف', tons: 20, unit: 'طن', calc: 'بالوزن (طن)', qty_plan: 20, price: 5000, date: '2026-12-31', deliver_by: '2026-12-31', weigh_tol: 0.003 };

  const noTerms = await post(Object.assign({}, base));
  console.log('  (بدون شروط دفع: ' + noTerms.st + ' ' + noTerms.t.slice(0, 140) + ')');
  ok(noTerms.st === 200 || noTerms.st === 201 || noTerms.st === 400, 'الطلب رد برد مفهوم (مش 500)', 'status=' + noTerms.st);
  ok(noTerms.st !== 500, 'مفيش 500 على عرض من غير شروط دفع', 'status=' + noTerms.st);

  const withTerms = await post(Object.assign({}, base, { pay_terms: 'دفع عند التحميل', pay_method: 'تحويل بنكي' }));
  console.log('  (بشروط دفع: ' + withTerms.st + ' ' + withTerms.t.slice(0, 140) + ')');
  // العيب: العرض بدون شروط دفع بيتسجل بصمت (pay_terms = null)
  const rows = s.D.db.prepare("SELECT code, pay_terms FROM offers ORDER BY id").all();
  const noT = rows.find(r => r.pay_terms == null);
  const yesT = rows.find(r => String(r.pay_terms || '').includes('دفع عند التحميل'));
  console.log('  (العروض: ' + JSON.stringify(rows.map(r => ({ c: r.code, t: r.pay_terms }))) + ')');
  ok(!!yesT, 'شروط الدفع بتتحفظ لما تتبعت', JSON.stringify(yesT || null));
  ok(!noT, 'العرض من غير شروط دفع بيترفض (المطلوب في البند)', noT ? 'اتسجل بدون شروط: ' + noT.code : 'مفيش');

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-payterms — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
