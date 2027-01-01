'use strict';
// test/min-tons-key-typo.test.js — MIN-TONS-KEY-TYPO
// الافتراضي في شاشة الأسطول كان {"ترلة": 30} — المفتاح مكتوب «ترلة» مش «تريلا»،
// فالقيمة الافتراضية (٣٠ طن) عمرها ما كانت بتنطبق على المقطورات.
const fs = require('fs');
const path = require('path');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(!/'\u062a\u0631\u0644\u0629'\s*:\s*30/.test(src), '١) مفيش مفتاح «ترلة» في الافتراضي');
ok(/'تريلا'\s*:\s*30/.test(src), '٢) الافتراضي بقى «تريلا»: 30');
const tt = fs.readFileSync(path.join(__dirname, '..', 'trucktype.js'), 'utf8');
ok(/تريلا/.test(tt), '٣) «تريلا» هي القيمة المعتمدة في trucktype.js');
if (fail) { console.log('FAIL ' + fail); process.exit(1); }
console.log('PASS 3/3');
