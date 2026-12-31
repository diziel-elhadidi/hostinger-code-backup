'use strict';
// test/DEF-383-bol-agent-ref.test.js — بند BOL-AGENT-MISSING (مرجع العملية)
// العيب: «مرجع العملية» المطبوع على نسخة الوكيل من البوليصة كان بيتعبّى بكود الوكيل نفسه
// (agentP.code) بدل مرجع النقلة — فالبوليصة بتطبع كود طرف بدل رقم العملية.
// الفحص هنا على مصدر بناء البوليصة (bol.js buildSnapshot) — الفيكستشر الكامل (نقلة + وكيل على
// قاعدة فيها أعمدة meta) بيتبني في بند منفصل لأن meta.js بيمنع كتابة أعمدة غير معرّفة.
// التشغيل: node test/DEF-383-bol-agent-ref.test.js
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };
const SRC = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
const line = (SRC.split('\n').find((l) => /agent:\s*\{ code:/.test(l)) || '');

ok('DEF-383: لقينا سطر بناء طرف الوكيل في البوليصة', !!line, line.slice(0, 120));
ok('DEF-383: مرجع العملية مابقاش كود الوكيل', !/ref:\s*\(agentP && \(agentP\.code \|\| agentP\.name\)\)/.test(SRC), line.slice(0, 200));
ok('DEF-383: مرجع العملية بقى من كود النقلة (trip.code)', /ref:\s*\(String\(trip\.code/.test(line), line.slice(0, 200));
ok('DEF-383: كود الوكيل لسه في agent.code', /code:\s*\(agentP && agentP\.code\)/.test(line), line.slice(0, 160));
ok('DEF-383: اسم الوكيل لسه من agentP.name', /name:\s*\(agentP && \(agentP\.name/.test(line), line.slice(0, 160));

// بناء البوليصة بيتنادى فعلًا بالسطر ده (مش سطر ميت)
ok('DEF-383: buildSnapshot مصدَّرة ومستخدمة', /buildSnapshot/.test(SRC) && /module\.exports[\s\S]*buildSnapshot/.test(SRC));

console.log('\nDEF-383: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
