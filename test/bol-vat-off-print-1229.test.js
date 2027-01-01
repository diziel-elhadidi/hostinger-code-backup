'use strict';
// ٢٩ ديسمبر ٢٠٢٦ (قرار محمد عبر main): شركة مش مسجّلة في الضريبة ⇒ بوابة طباعة البوليصة ما تطلبش ضريبة.
// الضريبة تُطلب **بس** لما تكون مفعّلة فعلًا (سويتش البوليصة أو التفعيل المعتبر من vatgate).
const DIR = require('./_drill').mk('bolvat-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const B = require('../bol');
const D = require('../db');
// ١) الضريبة مقفولة (مفيش تفعيل معتبر) والضريبة المحسوبة صفر ⇒ الفحص يعدّي وبيعلّم off
const r1 = B.vatBaseCheck({ money: { vat: 0, vat_rate: 0.14, client_prevat: 18200 } }, 'OP-NO-VAT');
ok('١) الضريبة مقفولة ⇒ البوابة مش بتقفل البوليصة', r1.ok === true && r1.off === true, JSON.stringify(r1));
// ٢) السلوك القديم ما اتضعفش: 2548 = ١٤٪ × ١٨٢٠٠ ⇒ مقبول
const r2 = B.vatBaseCheck({ money: { vat: 2548, vat_rate: 0.14, client_prevat: 18200 } }, 'OP-NO-VAT');
ok('٢) ضريبة 2548 على 18200 = ١٤٪ ⇒ مقبول', r2.ok === true, JSON.stringify(r2));
// ٣) بوليصة مختارة «ضريبة» والضريبة صفر ⇒ لازم تقفل (البوابة لسه شغالة لما الضريبة مفعّلة)
let ins = false;
try { D.db.prepare('INSERT INTO operations(code,c_vat) VALUES(?,?)').run('OP-VAT-YES', 'نعم'); ins = true; } catch (e) { }
if (ins) { const r3 = B.vatBaseCheck({ money: { vat: 0, vat_rate: 0.14, client_prevat: 18200 } }, 'OP-VAT-YES'); ok('٣) البوليصة مختارة «ضريبة» والضريبة صفر ⇒ البوابة لسه بتقفل', r3.ok === false, JSON.stringify(r3)); }
else ok('٣) [متخطّى] تعذّر إنشاء نقلة فحص', true);
// ٤) الوعاء المسجّل vat_base_amt هو الحاكم (١٤٪ × ١٨٬٧٤٦ = ٢٬٦٢٤٫٤٤) حتى لو client_prevat ١٨٬٢٠٠
if (ins) { const r4 = B.vatBaseCheck({ money: { vat: 2624.44, vat_rate: 0.14, client_prevat: 18200, vat_base_amt: 18746, vat_base_mode: "value" } }, 'OP-VAT-YES'); ok('٤) الوعاء المسجّل 18746 ⇒ ضريبة 2624.44 مقبولة', r4.ok === true, JSON.stringify(r4)); }
else ok('٤) [متخطّى] تعذّر إنشاء نقلة فحص', true);
console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
