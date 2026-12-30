'use strict';
// test/pay-methods-from-server.test.js — PAY-METHODS-FROM-SERVER
//   فورم الطلب كان بيستخدم قايمة وسائل دفع مكتوبة في الكود (٤ قيم) بدل قايمة السيرفر،
//   فأي وسيلة تتضاف من الإعدادات مكانت بتوصل للعميل. ولما السيرفر مابعتش القايمة، الفشل يبان.
//   node test/pay-methods-from-server.test.js
const fs = require('node:fs'); const path = require('node:path'); const vm = require('node:vm');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// ---- ١) السلوك: PAY_METHODS بتقرا من السيرفر ----
const line = (APP.match(/const PAY_METHODS = \(\) => \{[^\n]*\n/) || [''])[0];
ok(line.length > 0, 'لقيت PAY_METHODS في public/app.js');
const run = (PORTAL) => {
  const target = {}; const G = { PORTAL, console, Array, Object, String };
  G.globalThis = target;
  const h = { has: () => true, get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k in G ? G[k] : undefined)), set: (t, k, v) => { t[k] = v; return true; } };
  vm.runInContext(line + '\n; globalThis.__pm = PAY_METHODS;', vm.createContext(new Proxy(target, h)));
  return target.__pm();
};
const srv = ['كاش', 'تحويل بنكي', 'إنستاباي', 'محفظة إيزي كاش', 'شيك', 'محفظة بنكية'];
const got = run({ home: { lists: { payment_methods: srv } } });
ok(Array.isArray(got) && got.length === 6, 'بترجّع الست قيم اللي السيرفر بعتها', got);
ok(got.includes('محفظة بنكية'), 'وسيلة دفع مضافة من الإعدادات ظاهرة', got);
ok(run({ home: {} }).length === 0, 'لو السيرفر مابعتش القايمة → قايمة فاضية (مش قايمة مخترعة)');
ok(run({}).length === 0, 'ولو PORTAL فاضي → فاضية من غير كراش');

// ---- ٢) التوصيل في الفورم ----
ok(/const pmOpts = PAY_METHODS\(\);/.test(APP), 'الفورم بياخد القايمة من PAY_METHODS()');
ok(!/REQ_PAY_METHODS/.test(APP), 'القايمة المكتوبة في الكود اتشالت خالص');
ok(!/pmOpts = \['/.test(APP), 'مفيش قايمة مصفوفة بديلة');
// الفشل يبان
const warnLine = (APP.match(/const pmWarn = pmOpts\.length \? null : h\([^\n]*\n/) || [''])[0];
ok(warnLine.length > 0, 'فيه تحذير لما القايمة تيجي فاضية');
ok(/class: 'err'/.test(warnLine) && /مش واصلة من السيرفر/.test(warnLine), 'التحذير ظاهر للمستخدم بنص واضح', warnLine.slice(0, 90));
// ٣٠/١٢: الملف فيه أكتر من فورم فيها pay_method (فورم التشغيل الداخلي كمان).
//   الخانة المقصودة هي فورم طلب العميل: fld('pay_method', 'طريقة الدفع', ...) — مش أول مطابقة في الملف.
const iField = APP.indexOf("fld('pay_method', 'طريقة الدفع'");
const fieldSrc = APP.slice(iField, iField + 160);
ok(/pmWarn/.test(fieldSrc), 'التحذير بيتعرض جوّه خانة طريقة الدفع نفسها', fieldSrc);
ok(APP.indexOf('const pmWarn') < iField, 'التحذير معرّف قبل مكان رسمه');

// ---- ٣) السيرفر بيبعت القايمة للعميل ----
const PORTALJS = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
ok(/payment_methods: payMethodsFor\(u\)/.test(PORTALJS), 'السيرفر بيبعت payment_methods للعميل');

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail === 0 ? 0 : 1);
