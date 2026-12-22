'use strict';
// test/portal-ispriced-unit.test.js — وحدة isPriced في portal.js («الطلب اتسعّر»).
// isPriced مش مُصدَّرة من portal.js، فبنستخرج نص الدالة من الملف نفسه ونشغّلها معزولة
// بعقدين مزيّفين (D · require) — اختبار وحدة، من غير سيرفر ومن غير قاعدة بيانات.
// السبب: سطر منسوخ كان جوه الدالة بيرمي ReferenceError: p is not defined لأي طلب غير متسعّر،
// فكان أي تعديل أو تأكيد بيانات من العميل بيرجع 500.
const path = require('node:path');
const fs = require('node:fs');
let pass = 0, fail = 0;
function ok(c, label, extra) { if (c) { pass++; console.log('ok ' + label); } else { fail++; console.log('x  ' + label + (extra ? ' — ' + extra : '')); } }

const SRC = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
function load(quoteCount) {
  const start = SRC.indexOf('function isPriced(f) {');
  if (start < 0) throw new Error('isPriced مش موجودة في portal.js');
  const lines = SRC.slice(start).split('\n');
  let depth = 0; const body = [];
  for (const ln of lines) {
    body.push(ln);
    for (const ch of ln) { if (ch === '{') depth++; else if (ch === '}') depth--; }
    if (depth === 0 && body.length > 1) break;
  }
  const D = { db: { prepare: () => ({ get: () => ({ c: quoteCount }) }) } };
  return new Function('D', 'require', body.join('\n') + '\nreturn isPriced;')(D, () => ({ serve: () => false }));
}
function call(fn, f) { try { return { v: fn(f) }; } catch (e) { return { err: e.constructor.name + ': ' + e.message }; } }

const fn0 = load(0);
let r;

r = call(fn0, { code: 'X', price: 0, counter_price: 0, pricing_state: 'none', status: 'جديد' });
ok(!r.err && r.v === false, 'طلب غير متسعّر → false من غير ما ترمي', r.err || String(r.v));

r = call(fn0, { code: 'X', price: 1500, status: 'جديد' });
ok(!r.err && r.v === true, 'فيه سعر → true', r.err || String(r.v));

r = call(fn0, { code: 'X', counter_price: 900, status: 'جديد' });
ok(!r.err && r.v === true, 'فيه سعر مقابل → true', r.err || String(r.v));

r = call(fn0, { code: 'X', pricing_state: 'accepted', status: 'جديد' });
ok(!r.err && r.v === true, 'pricing_state=accepted → true', r.err || String(r.v));

r = call(fn0, { code: 'X', pricing_state: 'counter', status: 'جديد' });
ok(!r.err && r.v === true, 'pricing_state=counter → true', r.err || String(r.v));

r = call(fn0, { code: 'X', status: 'تم الاتفاق' });
ok(!r.err && r.v === true, 'الحالة «تم الاتفاق» → true', r.err || String(r.v));

r = call(load(1), { code: 'X', price: 0, counter_price: 0, pricing_state: 'none', status: 'جديد' });
ok(!r.err && r.v === true, 'فيه عرض سعر للمورد → true', r.err || String(r.v));

r = call(fn0, { code: 'X', price: null, counter_price: null, pricing_state: null, status: null });
ok(!r.err && r.v === false, 'حقول فاضية → false من غير ما ترمي', r.err || String(r.v));

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
