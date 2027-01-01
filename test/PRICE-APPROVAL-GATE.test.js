'use strict';
// PRICE-APPROVAL-GATE-NOT-WIRED — بوابة اعتماد السعر متوصلة فعلًا (تحقق كان بالقراءة، دلوقتي بتيست)
//   العرض مايتنقلش لـ«تم الاتفاق» من غير اعتماد سعر مدير الحساب.
//   node test/PRICE-APPROVAL-GATE.test.js
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('pricegate');
const D = H.D;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
(async () => {
  const u = H.user('pg-admin', 'admin');
  const ck = H.sess(u);
  H.ins('offers', { code: 'OF-PG1', client: 'C1', price: 10000, unit: 'طن', calc: 'بالوزن (طن)', tons: 20, date: '2027-01-01', status: 'مسودة' });
  D.bump();
  // ١) الانتقال لـ«تم الاتفاق» من غير اعتماد سعر ⇒ مرفوض
  const r1 = await H.call('PUT', '/api/offers/OF-PG1', { cookie: ck, body: { status: 'تم الاتفاق' } });
  ok(r1.status >= 400, '١) «تم الاتفاق» من غير اعتماد سعر مرفوض', r1.status);
  const row1 = D.db.prepare('SELECT status FROM offers WHERE code=?').get('OF-PG1') || {};
  ok(row1.status !== 'تم الاتفاق', '٢) الحالة ماتغيّرتش في القاعدة', row1);
  // ٣) البوابة متوصلة من أكتر من مسار (مصدر)
  const srv = require('node:fs').readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const dbjs = require('node:fs').readFileSync(path.join(ROOT, 'db.js'), 'utf8');
  const qs = require('node:fs').readFileSync(path.join(ROOT, 'quotes.js'), 'utf8');
  ok(/priceapprove/.test(dbjs) && /priceapprove/.test(srv) && /priceapprove/.test(qs), '٣) البوابة متوصلة في db.js وserver.js وquotes.js', null);
  const PA = require(path.join(ROOT, 'priceapprove.js'));
  ok(typeof PA.requireApproved === 'function', '٤) requireApproved موجودة ومصدّرة', typeof PA.requireApproved);
  console.log('RESULT PRICE-APPROVAL-GATE pass=' + pass + ' fail=' + fail);
  try { H.done(null, { pass: pass, fail: fail }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
