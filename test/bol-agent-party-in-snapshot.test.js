'use strict';
// test/bol-agent-party-in-snapshot.test.js — BOL-AGENT-PARTY (٢٩ ديسمبر ٢٠٢٦)
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
// ٢٩ ديسمبر ٢٠٢٦ (BOL-AGENT-MISSING): السطر اتوسّع — الاسم بيتقرا من agents وبعدين parties.
// ٢٩ ديسمبر ٢٠٢٦ (BOL-AGENT-MISSING): المرجع بقى مرجع الوكيل، والكود بييجي من العربية أو العرض أو طرف العميل.
ok(/agent: \{ code: [^\n]{0,300}?ref: \(agentP && \(agentP\.code \|\| agentP\.name\)\) \|\| null/.test(SRC), 'BOL-AGENT-PARTY: الوكيل في parties باسمه ومرجعه');
const pi = SRC.indexOf('parties: {');
const pe = SRC.indexOf('},', SRC.indexOf('operator: {', pi));
const block = pi > -1 ? SRC.slice(pi, pe) : '';
ok(block.indexOf('shipper:') > -1 && block.indexOf('receiver:') > -1 && block.indexOf('agent:') > -1 && block.indexOf('broker:') > -1 && block.indexOf('operator:') > -1, 'BOL-AGENT-PARTY: الوكيل طرف رابع جوه parties (مع الشاحن والمستلم والوسيط والمشغّل)');
ok(/BOL-AGENT-PARTY/.test(SRC), 'BOL-AGENT-PARTY: البند موسوم في الكود');
console.log('\nbol-agent-party-in-snapshot: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
