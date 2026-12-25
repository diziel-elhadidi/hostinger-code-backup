'use strict';
// test/portal-price-fields-writable.test.js — PORTAL-PRICE-FIELDS-WRITABLE
const fs = require('fs');
const path = require('path');
const FG = require('../fieldgate');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const src = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
const m = src.match(/const PORTAL_FIELDS_CREATE = new Set\(\[([\s\S]*?)\]\);/);
const list = new Set(((m && m[1].match(/'[^']+'/g)) || []).map((x) => x.slice(1, -1)));
const allow = [...list, 'client', 'status', 'project', 'open_contract'];
const def = { create: ['admin', 'executive', 'sales', 'seed'], editDefault: ['admin', 'executive', 'sales'], update: ['admin', 'executive', 'sales'] };
const client = { role: 'client', username: 'portal' };
const MONEY = ['unit_price', 'custody_hint', 'unload_papers_cost', 'credit_days', 'advance_pct', 'settle_amount', 'custody_amount', 'pay_terms'];
for (const k of MONEY) {
  ok(!list.has(k), '١) ' + k + ' اتشال من قايمة البوابة');
  ok(FG.canWriteField({ k }, client, def, null, { allowFields: allow }) === false, '٢) السيرفر بيرفض ' + k + ' من العميل');
}
ok(list.has('cargo_value'), '٣) cargo_value فضل (قيمة معلنة للتأمين)');
ok(FG.canWriteField({ k: 'cargo_value' }, client, def, null, { allowFields: allow }) === true, '٤) cargo_value بيعدّي للعميل');
ok(list.has('counter_price'), '٥) counter_price فضل في القايمة');
ok(/delete b\.counter_price/.test(src), '٦) counter_price مابيتحفظش على الطلب');
ok(/سعر مقترح من العميل/.test(src), '٧) السعر المقترح بيتسجل كطلب مراجعة في الملاحظات');
ok(/delete b\.pricing_state/.test(src), '٨) pricing_state=counter مابيتحفظش (كان بيخلي isPriced تعدّه متسعّر)');
ok(/function isPriced/.test(src) && /Number\(f\.price \|\| 0\) > 0/.test(src), '٩) تعريف اتسعّر لسعر الشركة ما اتغيّرش');
if (fail) { console.log('FAIL ' + fail); process.exit(1); }
console.log('PASS 18/18');
