'use strict';
// UI-186: نسخة واحدة من النص القانوني — /terms و/privacy بيتبعتوا للملفات الرسمية بدل نسخة مختصرة مختلفة.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const terms = app.slice(app.indexOf('async function siteTermsPage()'), app.indexOf('async function sitePrivacyPage()'));
const priv = app.slice(app.indexOf('async function sitePrivacyPage()'), app.indexOf('async function sitePrivacyPage()') + 700);
console.log('UI-186 — نص قانوني واحد');
t(/location\.replace\('\/terms\.html'\)/.test(terms), '/terms بيتبعت للنص الكامل /terms.html');
t(/location\.replace\('\/privacy\.html'\)/.test(priv), '/privacy بيتبعت للنص الكامل /privacy.html');
t(/if \(location\.pathname !== '\/terms\.html'\)/.test(terms), 'التحويل بيحصل قبل ما تترسم النسخة المختصرة');
t(terms.indexOf("location.replace('/terms.html')") < terms.indexOf('mount('), 'التحويل قبل أي رسم للصفحة');
t(priv.indexOf("location.replace('/privacy.html')") < priv.indexOf('mount('), 'نفس الشيء للخصوصية');
t(!/معلنة بالشرائح/.test(terms.slice(0, terms.indexOf('mount('))), 'مفيش نص مختصر بيتعرض قبل التحويل');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
