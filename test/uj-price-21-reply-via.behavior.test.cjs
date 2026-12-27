'use strict';
// UJ-PRICE-21 — تسجيل الرد الهاتفي اتشال من عروض الموردين (سلوك، من مسار الراوت نفسه)
//
// العيب: الرد بالنيابة اللي من غير via كان بيتسجل «مكالمة»، و«مكالمة» كانت في قايمة VIA
// فبتظهر في الشاشة. الإصلاح fa88447a: الافتراضي بقى «أخرى» و«مكالمة» اتشالت من VIA.
// التيست بيمرّ على quotes.route (اللي الشاشة بتنادي عليه) ويقرا العمود المحفوظ.
//   node test/uj-price-21-reply-via.behavior.test.cjs
const H = require('./_ujops');
const { D } = H.boot('price21via');
const Q = require('../quotes');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };

const s = H.seed(D);
D.db.prepare("UPDATE offers SET market='نعم', approval='معتمد', currency='جنيه', s_currency='جنيه', trucks_needed=2, tons=30 WHERE code=?").run(s.offer);
const u = { username: 'exe21', role: 'executive' };

async function reply(via, code) {
  D.db.prepare("INSERT INTO supplier_quotes(code,offer,supplier,status,requested_at,deadline) VALUES(?,?,?,'بانتظار الرد',?,?)").run(code, s.offer, s.supplier, D.now(), '2027-06-30');
  const ctx = {
    req: {}, res: {}, url: new URL('http://x/api/quotes/' + code + '/reply'),
    p: ['quotes', code, 'reply'], method: 'POST', u,
    send: (res, status, body) => { ctx._r = { status, body }; return true; },
    readBody: async () => ({ price: 1000, basis: 'للنقلة', trucks: 2, via }),
    bad: (m) => { const e = new Error(m); e.status = 400; return e; },
    forbid: (m) => { const e = new Error(m || 'forbidden'); e.status = 403; return e; },
    nf: (m) => { const e = new Error(m || 'not found'); e.status = 404; return e; },
  };
  await Q.route(ctx);
  return { r: ctx._r, row: D.db.prepare('SELECT * FROM supplier_quotes WHERE code=?').get(code) };
}

(async () => {
  // ١) رد من غير via معروف (المكالمة القديمة) → «أخرى» مش «مكالمة»
  const a = await reply('مكالمة', 'SQ-M1');
  ok(!!a.row && a.row.status === 'تم الرد', 'UJ-PRICE-21: الرد بالنيابة بيتسجل «تم الرد»', a.row && a.row.status);
  ok(!!a.row && a.row.via === 'أخرى', 'UJ-PRICE-21: via «مكالمة» بتتسجل «أخرى»', a.row && a.row.via);

  // ٢) via معروف (واتساب) بيفضل زي ما هو
  const b = await reply('واتساب', 'SQ-M2');
  ok(!!b.row && b.row.via === 'واتساب', 'UJ-PRICE-21: via «واتساب» بتفضل زي ما هي', b.row && b.row.via);

  // ٣) «مكالمة» مش خيار في القايمة اللي الشاشة بتبنيها (GET على نفس المسار)
  const ctx2 = {
    req: {}, res: {}, url: new URL('http://x/api/quotes?offer=' + encodeURIComponent(s.offer)),
    p: ['quotes'], method: 'GET', u,
    send: (res, status, body) => { ctx2._r = { status, body }; return true; },
    readBody: async () => ({}),
    bad: (m) => { const e = new Error(m); e.status = 400; return e; },
    forbid: (m) => { const e = new Error(m || 'forbidden'); e.status = 403; return e; },
    nf: (m) => { const e = new Error(m || 'not found'); e.status = 404; return e; },
  };
  await Q.route(ctx2);
  const vias = (ctx2._r && ctx2._r.body && ctx2._r.body.via) || [];
  ok(Array.isArray(vias) && !vias.includes('مكالمة'), 'UJ-PRICE-21: «مكالمة» مش في قايمة via اللي الشاشة بتعرضها', vias);

  console.log('\n' + (fail ? '✗' : '✓') + ' UJ-PRICE-21: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
