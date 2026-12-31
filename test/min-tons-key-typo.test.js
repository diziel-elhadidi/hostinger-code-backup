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
// ٣١/١٢/٢٠٢٦: الإصلاح لازم يغطي الإعدادات المحفوظة القديمة كمان — مفتاح «ترلة» المحفوظ قبل الإصلاح
// لازم يفضل يطابق نوع «تريلا» بدل ما الحد الأدنى يضيع على كل قاعدة فيها الإعداد القديم.
const M = require('../meta');
ok(M.truckMinTons('تريلا', { truck_type_min_tons: { 'ترلة': 30 } }) === 30, '٤) إعداد قديم محفوظ بمفتاح «ترلة» لسه بيدي ٣٠ طن', String(M.truckMinTons('تريلا', { truck_type_min_tons: { 'ترلة': 30 } })));
ok(M.truckMinTons('تريلا', null) === 30, '٥) الافتراضي الجديد «تريلا» بيدي ٣٠ طن', String(M.truckMinTons('تريلا', null)));
ok(M.truckMinTons('جامبو', null) === 0, '٦) «جامبو» لسه صفر — مفيش حد أدنى', String(M.truckMinTons('جامبو', null)));
if (fail) { console.log('FAIL ' + fail); process.exit(1); }
console.log('PASS ' + (fail ? 'FAILED' : '6/6'));
