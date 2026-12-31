'use strict';
// test/bol-agent-party-in-snapshot.test.js — BOL-AGENT-PARTY (٢٩ ديسمبر ٢٠٢٦)
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
// ٢٩ ديسمبر ٢٠٢٦ (BOL-AGENT-MISSING): السطر اتوسّع — الاسم بيتقرا من agents وبعدين parties.
// ٢٩ ديسمبر ٢٠٢٦ (BOL-AGENT-MISSING): المرجع بقى مرجع الوكيل، والكود بييجي من العربية أو العرض أو طرف العميل.
// 2026-12-31 (DEF-383 b5e2721f6): التوقع القديم كان «ref = كود الوكيل». DEF-383 فصل الحقلين:
//   code = كود الوكيل · name = اسمه · ref = مرجع العملية من النقلة (client_ref ثم كود النقلة).
//   التوقع اتحدّث على السلوك الجديد — مش اتحذف — ومعه فحص إن كود الوكيل فضل موجود ومنفصل.
ok(/agent: \{ code: \(agentP && agentP\.code\) \|\| _agentCode \|\| null,[\s\S]{0,500}?ref: \(String\(trip\.client_ref/.test(SRC), 'BOL-AGENT-PARTY: الوكيل باسمه وكوده، ومرجع العملية من النقلة (DEF-383)');
ok(/\u0645\u0631\u062c\u0639 \u0627\u0644\u0639\u0645\u0644\u064a\u0629/.test(SRC) || /مرجع العملية/.test(SRC), 'BOL-AGENT-PARTY: خانة المرجع مكتوب عليها «مرجع العملية» مش «مرجع الوكيل»');
const pi = SRC.indexOf('parties: {');
const pe = SRC.indexOf('},', SRC.indexOf('operator: {', pi));
const block = pi > -1 ? SRC.slice(pi, pe) : '';
ok(block.indexOf('shipper:') > -1 && block.indexOf('receiver:') > -1 && block.indexOf('agent:') > -1 && block.indexOf('broker:') > -1 && block.indexOf('operator:') > -1, 'BOL-AGENT-PARTY: الوكيل طرف رابع جوه parties (مع الشاحن والمستلم والوسيط والمشغّل)');
ok(/BOL-AGENT-PARTY/.test(SRC), 'BOL-AGENT-PARTY: البند موسوم في الكود');
console.log('\nbol-agent-party-in-snapshot: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
