'use strict';
// UI-179: تحت 900px فيه قائمة ☰ بتوصّل اللينكات والدخول — مش CSS بيخفي ومفيش بديل.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const seo = fs.readFileSync(path.join(__dirname, '..', 'seo.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'seo.css'), 'utf8');
console.log('UI-179 — قائمة الموبايل');
t(/function menuHtml\(\)/.test(seo), 'فيه دالة بتبني قائمة الموبايل');
t(/menuHtml\(\)\}/.test(seo), 'القائمة محقونة في هيدر الموقع');
t(/<summary aria-label="القائمة"/.test(seo), 'زرار ☰ معلَّم لقارئ الشاشة');
t(/\/staff\//.test(seo.slice(seo.indexOf('function menuHtml'), seo.indexOf('function menuHtml') + 900)), 'فيه زرار دخول في القائمة');
t(/\/calculator/.test(seo.slice(seo.indexOf('function menuHtml'), seo.indexOf('function menuHtml') + 900)), 'فيه «احسب السعر» في القائمة');
t(/\.sx-menu\{display:none/.test(css), 'القائمة مخفية على الديسكتوب');
t(/max-width:899px[\s\S]{0,400}?\.sx-menu\{display:block\}/.test(css), 'بتظهر تحت 900px');
t(/\.sx-nav\{display:none\}/.test(css) && /\.sx-top \.sx-btn\{display:none\}/.test(css), 'السلوك القديم للإخفاء لسه موجود (بس بقى له بديل)');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
