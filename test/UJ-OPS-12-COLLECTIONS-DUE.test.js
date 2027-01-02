'use strict';
// ============================================================================
// UJ-OPS-12 — التحصيلات: المستحق = الفاتورة لما النقلة مفوترة
// ----------------------------------------------------------------------------
// العيب: collect.js كان بياخد المستحق بالترتيب c_amt → client_price → invTotal → qty×rate،
//   وclient_price (compute.js:574) **قبل الضريبة**، والفاتورة total بتشملها (c_inv, compute.js:569).
//   فنقلة صافيها ١٠٠٠ وضريبتها ١٤٠ كانت تظهر «مستحق ١٠٠٠ / متبقي ١٠٠٠» والحقيقة ١١٤٠.
// الإصلاح (قرار main): الفاتورة الأول لو النقلة مفوترة. غير المفوترة: نفس الترتيب القديم بالحرف.
//   الدفتر والمبالغ المحسوبة ما اتلمسوش — الرقم اللي القايمة بتعرضه بس.
//
// node test/UJ-OPS-12-COLLECTIONS-DUE.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const C = require('../collect');

let PASS = 0; const FAILS = [];
const ok = (c, l, x) => { if (c) { PASS++; console.log('✓ ' + l); } else { FAILS.push(l); console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

console.log('\n=== ١) النقلة المفوترة: الفاتورة هي المستحق');
ok(C.dueOf({ c_amt: 1000 }, 1140) === 1140, 'صافي ١٠٠٠ + ضريبة ١٤٠ ⇒ مستحق ١١٤٠', C.dueOf({ c_amt: 1000 }, 1140));
ok(C.dueOf({ c_amt: 1000, client_price: 1000 }, 1140) === 1140, 'client_price موجود برضه ⇒ الفاتورة تكسب', C.dueOf({ c_amt: 1000, client_price: 1000 }, 1140));

console.log('\n=== ٢) ضابط سالب: غير المفوترة زي ما هي بالحرف');
ok(C.dueOf({ c_amt: 1000 }, 0) === 1000, 'مش مفوترة + c_amt ⇒ c_amt', C.dueOf({ c_amt: 1000 }, 0));
ok(C.dueOf({ c_amt: null, client_price: 900 }, 0) === 900, 'مش مفوترة + client_price ⇒ client_price', C.dueOf({ client_price: 900 }, 0));
ok(C.dueOf({ qty_plan: 10, c_rate: 50 }, 0) === 500, 'مش مفوترة + كمية × نولون ⇒ ٥٠٠', C.dueOf({ qty_plan: 10, c_rate: 50 }, 0));
ok(C.dueOf({}, 0) === 0, 'مفيش أي مصدر ⇒ صفر');

console.log('\n=== ٣) الفاتورة الملغاة/المسودة مش مستحق');
const src = fs.readFileSync(path.join(__dirname, '..', 'collect.js'), 'utf8');
ok(/FROM invoices WHERE COALESCE\(status,''\) NOT IN \('ملغاة','مسودة'\)/.test(src), 'استعلام الفواتير بيستثني «ملغاة» و«مسودة» قبل ما يدخل المستحق');
ok(/const due = dueOf\(o, invTotal\)/.test(src), 'قايمة التحصيلات بتستخدم dueOf (مش ترتيب تاني)');

console.log('\n=== ٤) المبالغ المحسوبة والدفتر ما اتلمسوش');
ok(!/UPDATE\s+(operations|ledger|invoices)/i.test(src), 'collect.js مابيكتبش على عمليات/دفتر/فواتير');
ok(/type='تحصيل من عميل'/.test(src), 'المتحصّل لسه من الدفتر (تحصيل من عميل) زي ما هو');

console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
process.exit(FAILS.length ? 1 : 0);
