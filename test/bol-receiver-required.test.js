'use strict';
// test/bol-receiver-required.test.js — BOL-RECEIVER-REQ (٢٩ ديسمبر ٢٠٢٦)
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
ok(/parties\.receiver\.name/.test(SRC), 'BOL-RECEIVER-REQ: اسم المستلم مطلوب في فحص الإصدار');
ok(/parties\.receiver\.phone/.test(SRC), 'BOL-RECEIVER-REQ: تليفون المستلم مطلوب في فحص الإصدار');
const a = SRC.indexOf('{ const _rc = (snapshot && snapshot.parties && snapshot.parties.receiver) || {};');
let b = -1;
if (a > -1) { let depth = 0; for (let i = a; i < SRC.length; i++) { const ch = SRC[i]; if (ch === '{') depth++; else if (ch === '}') { depth--; if (depth === 0) { b = i + 1; break; } } } }
const src = a > -1 && b > a ? SRC.slice(a, b) : '';
ok(!!src, 'BOL-RECEIVER-REQ: لقيت الفحص');
let run = null;
try { run = new Function('snapshot', '_badRoute', src + '\nreturn _badRoute;'); } catch (e) { }
ok(typeof run === 'function', 'BOL-RECEIVER-REQ: الفحص اتبنى');
if (typeof run === 'function') {
  const bad1 = run({ parties: { receiver: {} } }, []);
  ok(bad1.indexOf('parties.receiver.name') > -1 && bad1.indexOf('parties.receiver.phone') > -1, 'BOL-RECEIVER-REQ: اسم/تليفون فاضيين = الاتنين ناقصين', bad1);
  const bad2 = run({ parties: { receiver: { name: 'محمد', phone: '01000000000' } } }, []);
  ok(bad2.length === 0, 'BOL-RECEIVER-REQ: الاتنين موجودين = مفيش نقص', bad2);
  const bad3 = run({ parties: { receiver: { name: 'محمد', phone: '  ' } } }, []);
  ok(bad3.indexOf('parties.receiver.phone') > -1 && bad3.indexOf('parties.receiver.name') < 0, 'BOL-RECEIVER-REQ: تليفون مسافات = ناقص', bad3);
}
console.log('\nbol-receiver-required: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
