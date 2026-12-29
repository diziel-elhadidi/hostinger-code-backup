'use strict';
// test/bol-no-client-money-for-operator.test.js — BOL-NO-CLIENT-MONEY-OP (٢٩ ديسمبر ٢٠٢٦)
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const a = SRC.indexOf('const bolPublic = (b, forClient) => {');
const b = SRC.indexOf('};', a) + 2;
const src = a > -1 ? SRC.slice(a, b) : '';
ok(!!src, 'BOL-NO-CLIENT-MONEY-OP: لقيت bolPublic');
let fn = null; try { fn = new Function(src + '\nreturn bolPublic;')(); } catch (e) { }
ok(typeof fn === 'function', 'BOL-NO-CLIENT-MONEY-OP: الدالة اتبنت');
const mk = () => ({ snapshot: { money: { client_prevat: 18200, client_total: 20000, supplier_total: 15000, margin: 500, nawlon: 1, admin3: 2, C: 3 } } });
if (typeof fn === 'function') {
  const op = fn(mk(), false).snapshot.money;
  ok(op.client_prevat === undefined, 'BOL-NO-CLIENT-MONEY-OP: الجهة المشغّلة مش بتشوف client_prevat', op.client_prevat);
  ok(op.client_total === undefined, 'BOL-NO-CLIENT-MONEY-OP: الجهة المشغّلة مش بتشوف client_total', op.client_total);
  ok(op.supplier_total === undefined && op.margin === undefined, 'BOL-NO-CLIENT-MONEY-OP: هامش/إجمالي المورد برضه متشالين');
  const cl = fn(mk(), true).snapshot.money;
  ok(cl.client_prevat === 18200 && cl.client_total === 20000, 'BOL-NO-CLIENT-MONEY-OP: العميل لسه بيشوف سعره', cl);
  ok(cl.supplier_total === undefined && cl.margin === undefined, 'BOL-NO-CLIENT-MONEY-OP: العميل مش بيشوف هامش ولا إجمالي المورد');
}
ok(/bolPublic\(bolOwned\(x, bolNo\), true\)/.test(SRC), 'BOL-NO-CLIENT-MONEY-OP: مسار العميل بيبعت forClient=true');
ok(/bolPublic\(require\('\.\/bol'\)\.getByNo\(code\), false\)/.test(SRC), 'BOL-NO-CLIENT-MONEY-OP: مسار غير العميل بيبعت false');
console.log('\nbol-no-client-money-for-operator: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
