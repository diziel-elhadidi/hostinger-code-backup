'use strict';
// UI-204: لغة/اتجاه الصفحة من اختيار الزائر بس — مفيش وميض اتجاه ولا زرار «ع» على صفحة عربية.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
// ٣١ ديسمبر ٢٠٢٦: منطق اللغة/الاتجاه انتقل لملف inline منفصل (public/_inline/index-lang.js)؛
//   الفحص كان بيقرا index.html لوحده فكان بيقول «الميزة اتشالت» وهي موجودة. بنقرا الاتنين.
const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8')
  + '\n' + fs.readFileSync(path.join(__dirname, '..', 'public', '_inline', 'index-lang.js'), 'utf8');
const pick = (html.match(/function pick\(\)\{[^}]*\}/) || [''])[0];
console.log('UI-204 — اتجاه ولغة ثابتين');
t(!/navigator\.language/.test(pick), 'مفيش استنتاج لغة من الموبايل');
t(/if\(p\.lang==='en'\)return 'en'/.test(pick), 'الاختيار المحفوظ (إنجليزي) بيتحترم');
t(/return 'ar'/.test(pick), 'الافتراضي عربي — نفس اللي app.js بيعرضه');
t(/dir=\(l==='ar'\?'rtl':'ltr'\)/.test(html), 'الاتجاه بيتبع اللغة المختارة');
t(/dzSetLang/.test(html), 'زرار تغيير اللغة لسه شغال (مفيش ميزة اتشالت)');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
