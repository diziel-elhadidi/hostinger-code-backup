'use strict';
// ============================================================================
// اتساق جملة العرض «بسعر واضح» — قرار main ١٨ ديسمبر
//   node test/claims-consistency.test.js
// الفكرة: جملة عرض موجودة في مكان ومسحوبة من مكان تاني أسوأ من إنها تتشال من
// كل مكان. الاختبار ده بيفشل لو الجملة بقت نص-نص: موجودة في مكان وناقصة في مكان.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const ROOT = path.join(__dirname, '..');
const CLAIM = 'بسعر واضح';

const SEO = fs.readFileSync(path.join(ROOT, 'seo.js'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const GROWTH = fs.readFileSync(path.join(ROOT, 'growth.js'), 'utf8');

// 2026-12-23: الاستخراج القديم كان بيدوّر على سطر يبدأ بـ`raw.replace(/<title>` — وده شكل
// الكود قبل 74ceb19 (UJ-SEO-10) اللي خلى السطر يبدأ بـ`raw.replace(/<link rel="canonical"`
// وبعدها `.replace(/<title>`. يعني التيست كان بيقيس شكل كود قديم مش العنوان نفسه.
// بنستخرج سطر العنوان الحقيقي، وكل الفحوصات اللي بعده زي ما هي.
const titleLine = (SEO.split('\n').find((l) => l.indexOf('<title>') >= 0 && l.indexOf('نقل بري') >= 0) || '');
const footerLine = (APP.match(/lx-fabout[^\n]*/) || [''])[0];
const growthLine = (GROWTH.split('\n').find((l) => l.indexOf('بسعر') >= 0) || '');

ok(!!titleLine, 'لقيت سطر عنوان الموقع في seo.js');
ok(/نقل بري ونقل ثقيل للبضائع في مصر/.test(titleLine), 'عنوان الموقع فيه وصف النشاط');
ok(titleLine.indexOf(CLAIM) > 0, 'عنوان الموقع فيه «بسعر واضح» (قرار main: رجّعها)', titleLine.slice(0, 120));
ok(/وتتبع مباشر/.test(titleLine), 'عنوان الموقع لسه فيه «وتتبع مباشر»');

const places = { 'عنوان الموقع (seo.js)': titleLine, 'فوتر الموقع (app.js)': footerLine, 'نصوص المبيعات (growth.js)': growthLine };
for (const [k, v] of Object.entries(places)) ok(!!v, 'لقيت موضع: ' + k);
const has = Object.entries(places).filter(([, v]) => v.indexOf(CLAIM) >= 0).map(([k]) => k);
ok(has.length === 0 || has.length === Object.keys(places).length,
  'الادعاء موجود في كل المواضع أو في ولا واحد — مش نص-نص',
  'موجود في: ' + (has.join(' · ') || 'لا يوجد') + ' من ' + Object.keys(places).length);

console.log(fails ? '\nFAILED claims — ' + fails + '/' + checks : '\nOK claims — ' + checks + '/' + checks + ' فحص: «بسعر واضح» رجعت في عنوان الموقع، والادعاء متسق في المواضع التلاتة');
process.exit(fails ? 1 : 0);
