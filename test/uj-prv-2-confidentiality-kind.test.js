'use strict';
// UJ-PRV-2 — إقرار السرية كنوع نص خامس في legal.js:7 + سجل قبول بنسخته.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } };
const src = fs.readFileSync(path.join(ROOT, 'legal.js'), 'utf8');
const m = src.match(/const KINDS = \{([\s\S]*?)\};/);
const kinds = m ? [...m[1].matchAll(/([a-z_]+)\s*:\s*'([^']+)'/g)].map((x) => x[1]) : [];
ok(kinds.length >= 5, 'خمس أنواع نصوص على الأقل في KINDS', kinds.join(','));
ok(kinds.some((k) => /confidential|secret|سرية/i.test(k)) || /سرية/.test(m ? m[1] : ''), 'نوع «إقرار السرية» موجود في KINDS', kinds.join(','));
ok(/legal_accept/.test(src), 'سجل القبول legal_accept موجود');
ok(/version|doc_id/i.test(src), 'سجل القبول بيسجل نسخة النص');
console.log((fail ? 'FAIL' : 'PASS') + ' uj-prv-2 ' + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
