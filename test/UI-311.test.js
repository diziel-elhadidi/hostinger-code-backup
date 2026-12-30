'use strict';
// test/UI-311.test.js — بند UI-311: نص جاي من السيرفر بيتحط في innerHTML من غير escape في صفحة الدعوة.
// قبل: public/join.html كان بيحط x.j.company وx.j.campaign ورسائل الخطأ وx.j.email في innerHTML زي ما هي،
// فأي اسم شركة/حملة/رسالة فيها HTML كان بيتنفّذ في متصفح اللي فتح لينك الدعوة.
// بعد: دالة esc() واحدة بتعمل escape لـ & < > " ' وكل القيم دي بتعدي عليها.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const P = path.join(__dirname, '..', 'public', 'join.html');
const S = fs.readFileSync(P, 'utf8');

// 1) الدالة موجودة وبتشتغل فعلاً (بنشغّل نفس السطر من الملف، مش نسخة)
const decl = S.split('\n').find(l => /function esc\(v\)/.test(l));
ok(!!decl, 'UI-311: دالة esc() موجودة في join.html');
let esc = null;
if (decl) { try { esc = new Function(decl.trim() + '; return esc;')(); } catch (e) { ok(false, 'UI-311: esc() بتتقري', e.message); } }
if (esc) {
  ok(esc('<img src=x onerror=alert(1)>') === '&lt;img src=x onerror=alert(1)&gt;', 'UI-311: وسم HTML بيتحوّل نص', esc('<b>'));
  ok(esc('a & b') === 'a &amp; b', 'UI-311: العلامة & بتتحوّل');
  ok(esc('"quoted"') === '&quot;quoted&quot;', 'UI-311: علامة التنصيص المزدوجة');
  ok(esc("it's") === 'it&#39;s', 'UI-311: علامة التنصيص المفردة');
  ok(esc(null) === '' && esc(undefined) === '', 'UI-311: null/undefined بيرجعوا فاضي');
}

// 2) كل قيمة من السيرفر داخلة innerHTML لازم تكون جوّه esc(
const lines = S.split('\n');
const risky = /x\.j\.|y\.j\.|z\.j\.|kindAr/;
let checked = 0;
lines.forEach((ln, i) => {
  if (!/innerHTML\s*=/.test(ln)) return;
  if (!risky.test(ln)) return;
  checked++;
  const bad = ['x.j.company', 'x.j.campaign', 'x.j.error', 'x.j.email', 'y.j.error', 'z.j.error', 'kindAr']
    .filter(t => ln.includes(t) && !new RegExp('esc\\(\\s*' + t.replace(/\./g, '\\.')).test(ln));
  ok(bad.length === 0, 'UI-311: سطر ' + (i + 1) + ' كل القيم متعمولها escape', bad.join(', '));
});
ok(checked >= 5, 'UI-311: عدد السطور اللي بتعرض بيانات سيرفر', String(checked));

// 3) مفيش innerHTML بياخد خطأ سيرفر من غير esc في الملف كله
const rawErr = lines.filter(ln => /innerHTML\s*=/.test(ln) && /\.error\b/.test(ln) && !/esc\(/.test(ln));
ok(rawErr.length === 0, 'UI-311: مفيش رسالة خطأ داخلة innerHTML من غير esc', rawErr.map(l => l.trim().slice(0, 60)).join(' | '));

console.log((fail ? 'FAIL' : 'OK') + ' UI-311 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
