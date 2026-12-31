'use strict';
// ============================================================================
// test/DEF-098-growth-money-scope.test.cjs — DEF-098 (٣١ ديسمبر ٢٠٢٦)
//   البند: «إعدادات النمو: التبويب بيرمي خطأ money is not defined ومش بيفتح».
//   الدليل: تحليل نطاق حقيقي على public/adv.js — كل نداء money(...) لازم يكون
//   جواه بلوك فيه تعريف const money قبل النداء (نفس قاعدة الجافاسكريبت).
//   التحليل ده بيمسك العيب الأصلي: التعريف كان في بلوك تاني فالمتصفح رمى ReferenceError.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + x : '')); } };

const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'adv.js'), 'utf8');
const stack = [{ start: 0, defs: [] }];
const uses = [];
let i = 0, line = 1;
const isDef = (k) => src.startsWith('const money', k) || src.startsWith('let money', k) || src.startsWith('var money', k);
while (i < src.length) {
  const ch = src[i];
  if (ch === '\n') line++;
  // تجاهل النصوص والتعليقات
  if (ch === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
  if (ch === '/' && src[i + 1] === '*') { i += 2; while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') line++; i++; } i += 2; continue; }
  if (ch === '"' || ch === "'" || ch === '`') { const q = ch; i++; while (i < src.length && src[i] !== q) { if (src[i] === '\\') i++; if (src[i] === '\n') line++; i++; } i++; continue; }
  if (ch === '{') { stack.push({ start: i, defs: [] }); i++; continue; }
  if (ch === '}') { stack.pop(); i++; continue; }
  if (isDef(i)) {
    const re = /^(const|let|var)\s+money\s*=/;
    const m = src.slice(i).match(re);
    if (m) { stack[stack.length - 1].defs.push(i); i += m[0].length; continue; }
  }
  if (src.startsWith('money(', i) && !/[\w$.]/.test(src[i - 1] || '')) uses.push({ pos: i, line, depth: stack.length, frames: stack.slice() });
  i++;
}
ok(uses.length >= 3, '١) adv.js فيه نداءات money() فعلاً', uses.length);
const bad = uses.filter((u) => !u.frames.some((fr) => fr.defs.some((d) => d < u.pos)));
ok(bad.length === 0, '٢) كل نداء money() له تعريف const money في نفس النطاق وقبله (مفيش money is not defined)', bad.map((b) => 'سطر ' + b.line).join(', ') || '—');
const defs = (src.match(/(const|let|var)\s+money\s*=/g) || []).length;
ok(defs >= 2, '٣) التعريف محلي في أكتر من بلوك (تصليح العيب نفسه موجود)', defs);
ok(/money is not defined/.test(src), '٤) السبب الجذري موثّق في الكود (تعليق العيب)', 'comment');

console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
