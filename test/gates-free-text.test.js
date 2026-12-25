'use strict';
// GATES-KEYED-ON-FREE-TEXT — بوابات أمنية/فلوس بتتقارن بنص عربي حر.
// الشيت سجّل ٢٢ صف (٣ ملفات): custodyack.js · paygate.js · portal.js.
// اللي اتعمل: مصدر واحد `statuses.js` بياخد النص بالحرف من قوايم meta.js (القيمة المخزنة ما اتغيّرتش حرف)،
// والمواضع اللي اتحوّلت في custodyack.js و paygate.js (٥ مواضع). الباقي في portal.js مفتوح ومسجّل تحت.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const S = require('../statuses');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

// ١) مصدر واحد: كل قيمة بتطابق قايمة meta.js بالحرف — صفر تغيير في القيمة المخزنة
ok(Array.isArray(S.MISMATCH) && S.MISMATCH.length === 0, 'GATES-KEYED-ON-FREE-TEXT: كل الثوابت موجودة في قوايم meta.js (صفر فرق)', S.MISMATCH);
const M = require('../meta');
ok(M.FIXED.op_status.includes(S.ST.OP_CANCELED), 'GATES-KEYED-ON-FREE-TEXT: «ملغاة» هي نفس القيمة في meta.FIXED.op_status');
ok(M.FIXED.op_status.includes(S.ST.OP_DELIVERED), 'GATES-KEYED-ON-FREE-TEXT: «تم التسليم» من نفس القايمة');
ok(M.FIXED.op_status.includes(S.ST.OP_FIN_CLOSED), 'GATES-KEYED-ON-FREE-TEXT: «مقفلة مالياً» من نفس القايمة');
ok(M.FIXED.yes_no.includes(S.ST.YES), 'GATES-KEYED-ON-FREE-TEXT: «نعم» من meta.FIXED.yes_no');
ok(M.FIXED.ledger_types.includes(S.ST.LEDGER_CLIENT_COLLECT), 'GATES-KEYED-ON-FREE-TEXT: «تحصيل من عميل» من meta.FIXED.ledger_types');

// ٢) المواضع اللي اتحوّلت: مفيش نص حر فاضل، والثابت بيستخدم
for (const [f, raws, used] of [
  ['paygate.js', ["=== 'ملغاة'", "!== 'ملغاة'", "<>'نعم'", "='معتمد'"], ['ST.OP_CANCELED', 'ST.YES', 'ST.APPROVED', 'ST.LEDGER_CLIENT_COLLECT']],
  ['custodyack.js', ["=== 'نعم'"], ['ST.YES']],
]) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  for (const r of raws) ok(!src.includes(r), 'GATES-KEYED-ON-FREE-TEXT: ' + f + ' مبقى فيه مقارنة نص حر «' + r + '»');
  for (const u of used) ok(src.includes(u), 'GATES-KEYED-ON-FREE-TEXT: ' + f + ' بيستخدم ' + u);
}

// ٢ب) portal.js — مجموعة إلغاء النقلة (٧ مقارنات) اتحوّلت على STG.OP_CANCELED
{
  const src = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
  ok(!/o\.status\s*[!=]==\s*'ملغاة'/.test(src), 'GATES-KEYED-ON-FREE-TEXT: portal.js — مقارنات o.status مع «ملغاة» اتشالت');
  ok(!/String\(st\)\s*===\s*'ملغاة'/.test(src), 'GATES-KEYED-ON-FREE-TEXT: portal.js — String(st) === «ملغاة» اتشالت');
  ok((src.match(/STG\.OP_CANCELED/g) || []).length >= 7, 'GATES-KEYED-ON-FREE-TEXT: portal.js بيستخدم STG.OP_CANCELED في المجموعة', (src.match(/STG\.OP_CANCELED/g) || []).length);
}

// ٢ج) portal.js — مجموعة الطلبات والاعتماد والحالة (٩ مواضع)
{
  const src = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
  ok(!/r\.status\s*[!=]==\s*'مسودة'/.test(src) && !/draftRow\.status\s*[!=]==\s*'مسودة'/.test(src), 'GATES-KEYED-ON-FREE-TEXT: portal.js — مقارنات «مسودة» اتشالت');
  ok(!/\.approval \|\| ''\) === 'معتمد'/.test(src), 'GATES-KEYED-ON-FREE-TEXT: portal.js — مقارنات approval === «معتمد» اتشالت');
  ok(!/\.status === 'غير نشط'/.test(src), 'GATES-KEYED-ON-FREE-TEXT: portal.js — مقارنات «غير نشط» اتشالت');
  ok((src.match(/STG\./g) || []).length >= 16, 'GATES-KEYED-ON-FREE-TEXT: portal.js بيستخدم ثوابت statuses في ١٦ موضع على الأقل', (src.match(/STG\./g) || []).length);
}

// ٣) portal.js خلص: صفر مقارنة نص حر على حالات النقلة/الطلب/القرار
{
  const src = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
  const RAW = /(===|!==)\s*'(ملغاة|معتمد|مسودة|مرفوض|ملغي|موافق|مستني توكيل|غير نشط)'/g;
  const left = (src.match(RAW) || []);
  ok(left.length === 0, 'GATES-KEYED-ON-FREE-TEXT: portal.js — صفر مقارنة نص حر على الحالات', left.slice(0, 5));
  ok((src.match(/STG\./g) || []).length >= 25, 'GATES-KEYED-ON-FREE-TEXT: portal.js بيستخدم ثوابت statuses في ٢٥ موضع على الأقل', (src.match(/STG\./g) || []).length);
}

// ٤) poa_state وقرار العميل: بقوا قوايم في meta.js والثوابت بتاخد منهم (مش نص حر بلا مصدر)
{
  ok(Array.isArray(M.FIXED.poa_state) && M.FIXED.poa_state.includes(S.ST.POA_WAIT), 'GATES-KEYED-ON-FREE-TEXT: poa_state بقى قايمة في meta.js والقيمة زي ما هي');
  ok(Array.isArray(M.FIXED.client_decision) && M.FIXED.client_decision.includes(S.ST.CLIENT_APPROVED), 'GATES-KEYED-ON-FREE-TEXT: قرار العميل بقى قايمة في meta.js والقيمة زي ما هي');
  ok(M.FIXED.client_decision.includes(S.ST.CLIENT_PENDING) && M.FIXED.client_decision.includes(S.ST.CLIENT_REJECTED), 'GATES-KEYED-ON-FREE-TEXT: كل قرارات العميل في القايمة');
}

console.log('\ngates-free-text: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
