'use strict';
// test/UI-276.test.js — بند UI-276: صور من غير alt وبادجات قابلة للضغط على شكل span.
// قبل: في شاشة الميزات (pageFeatures) وخطط التطوير: ٤ صور من غير alt، مصغرتين بيتفتحوا بالضغط
// بس (مش بالكيبورد)، وبادج «نوع الإثبات» span عليه onclick (مش زرار).
// بعد: كل صورة ليها alt، المصغرتين role=button + tabindex + aria-label + Enter/Space،
// والبادج بقى <button> حقيقي.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const S = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// 1) مفيش h('img') من غير alt في الملف كله
const imgLines = S.split('\n').filter(l => /h\('img'/.test(l));
const noAlt = imgLines.filter(l => !/alt:/.test(l));
ok(noAlt.length === 0, 'UI-276: كل صورة ليها alt', noAlt.map(l => l.trim().slice(0, 70)).join(' | '));
ok(imgLines.length >= 4, 'UI-276: عدد الصور المفحوصة', String(imgLines.length));

// 2) الصور القابلة للفتح بالضغط بقت قابلة للكيبورد
const clickable = imgLines.filter(x => /h\('img'/.test(x) && /onclick: \(\) => openProof\(p\)/.test(x));
ok(clickable.length >= 2, 'UI-276: صور قابلة للفتح', String(clickable.length));
clickable.forEach((x, n) => {
  ok(/role: 'button'/.test(x), 'UI-276: صورة ' + (n + 1) + ' role=button');
  ok(/tabindex: '0'/.test(x), 'UI-276: صورة ' + (n + 1) + ' tabindex=0');
  ok(/aria-label/.test(x), 'UI-276: صورة ' + (n + 1) + ' aria-label');
  ok(/onkeydown:/.test(x) && /Enter/.test(x) && /' '/.test(x), 'UI-276: صورة ' + (n + 1) + ' بتتفتح بـ Enter والمسافة');
});

// 3) بادج نوع الإثبات بقى زرار
ok(!/h\('span', \{[^}]*onclick/.test(S), 'UI-276: مفيش span عليه onclick (بادج قابل للضغط)');
const badgeBtn = S.indexOf("class: 'badge', 'aria-label': 'افتح الإثبات: '");
ok(badgeBtn > 0, 'UI-276: بادج نوع الإثبات زرار وليه aria-label');
ok(/h\('button', \{ type: 'button', class: 'badge'/.test(S), 'UI-276: البادج <button> حقيقي');

console.log((fail ? 'FAIL' : 'OK') + ' UI-276 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
