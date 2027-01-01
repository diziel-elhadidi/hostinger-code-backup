'use strict';
// OWNER-APPROVE-ASSIGN-500 (٣٠/١٢/٢٠٢٦): POST /api/portal/ops/<code>/assign بجلسة المالك كان بيرجع ٥٠٠
//   ReferenceError: send is not defined — لأن _assignOp كانت بتنادي send() وهي مش في نطاقها (المرجع EADWWEZY8).
//   الدالة بترجّع القيمة، والراوت هو اللي بيبعت.
const fs = require('node:fs'), path = require('node:path');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };
try {
  const src = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
  const body = (() => { const i = src.indexOf('function _assignOp'); const j = src.indexOf('\n}', i); return src.slice(i, j); })();
  ok(body.length > 100, '١) الدالة _assignOp موجودة');
  ok(!/send\(res/.test(body), '٢) مفيش send(res) جوه _assignOp (مصدر الـ500)');
  ok(/return \{ ok: true, unchanged: true/.test(body), '٣) فرع «مفيش تغيير» بيرجّع القيمة بدل ما يبعت');
  ok(/const rr = assignOp\(/.test(src) && /return send\(res, 200, rr\)/.test(src), '٤) الراوت هو اللي بيبعت الرد');
} catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
console.log('\nالنتيجة: نجح ' + n + ' · فشل ' + bad);
if (bad) process.exitCode = 1;
