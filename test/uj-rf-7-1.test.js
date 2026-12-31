'use strict';
// test/uj-rf-7-1.test.js — بند UJ-RF-7.1: حدود المحاولات ومنع التخمين على كود الإحالة.
// قبل: attach() كانت بتجرّب أي كود بلا أي عدّاد — أي حد يخمّن أكواد على التسجيل.
// بعد: ٨ محاولات فاشلة كحد أقصى لكل (IP + رقم) في ١٥ دقيقة، والنجاح بيصفّر العدّاد.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const S = fs.readFileSync(path.join(__dirname, '..', 'referral.js'), 'utf8');
const i = S.indexOf('function attach');
const j = S.indexOf('// ---------- شرط المكافأة', i);
const f = S.slice(i, j > i ? j : i + 3000);
ok(i > 0 && j > i, 'UJ-RF-7.1: attach() موجودة');
ok(/const RT = require\('\.\/rate'\)/.test(f), 'UJ-RF-7.1: بيستخدم مُحدِّد المعدل المشترك (rate.js)');
ok(/if \(RT\.failed\(_rk, 8\)\) throw bad\('محاولات كتير على كود الإحالة/.test(f), 'UJ-RF-7.1: الحد ٨ محاولات ورسالة واضحة');
ok(/const _win = 15 \* 60 \* 1000/.test(f), 'UJ-RF-7.1: النافذة ١٥ دقيقة');
ok(/if \(c\.length < 4\) \{ RT\.hit\(_rk, _win\); throw bad\(GENERIC\); \}/.test(f), 'UJ-RF-7.1: الكود القصير بيتحسب محاولة');
ok(/catch \(e\) \{ RT\.hit\(_rk, _win\); throw e; \}/.test(f), 'UJ-RF-7.1: الكود الغلط بيتحسب محاولة');
ok((f.match(/RT\.clear\(_rk\)/g) || []).length >= 2, 'UJ-RF-7.1: النجاح بيصفّر العدّاد', String((f.match(/RT\.clear\(_rk\)/g) || []).length));
ok(/module\.exports = \{ hit, bump, failed, clear \}/.test(fs.readFileSync(path.join(__dirname, '..', 'rate.js'), 'utf8')), 'UJ-RF-7.1: الدوال المستخدمة موجودة في rate.js');
console.log((fail ? 'FAIL' : 'OK') + ' uj-rf-7-1 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
