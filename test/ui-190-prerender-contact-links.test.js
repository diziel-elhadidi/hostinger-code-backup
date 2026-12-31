'use strict';
// ============================================================================
// test/ui-190-prerender-contact-links.test.js — UI-190 (٣١ ديسمبر ٢٠٢٦)
// صفحات prerender المنشورة على دومين التطبيق كانت بتعرض «واتساب» وهي بتفتح mailto:
// (٣٠ رابط × نسختين). الفحص ده بيمنع رجوعها: أي نصّه واتساب لازم يفتح wa.me برقم الشركة.
// node test/ui-190-prerender-contact-links.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const WA_NUM = '201000192313';
const DIRS = ['public/site-preview/prerender', 'public/site-preview-v1/prerender'];
let pass = 0, fail = 0;
const ok = (c, label, extra) => { if (c) { pass++; console.log('✓ ' + label); } else { fail++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } };

let pages = 0, waLinks = 0;
const badWa = [], badNum = [], noNoindex = [];
for (const d of DIRS) {
  const dir = path.join(ROOT, d);
  if (!fs.existsSync(dir)) continue;
  for (const name of fs.readdirSync(dir)) {
    if (!/\.html$/.test(name)) continue;
    pages++;
    const src = fs.readFileSync(path.join(dir, name), 'utf8');
    const re = /<a\b[^>]*?href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g;
    let m;
    while ((m = re.exec(src))) {
      const href = m[1], inner = m[2];
      if (!/واتساب|WhatsApp|whatsapp/i.test(inner)) continue;
      if (/^(mailto:|tel:)/i.test(href)) badWa.push(d + '/' + name + ' → ' + href.slice(0, 40));
      if (/wa\.me/i.test(href)) { waLinks++; if (href.indexOf(WA_NUM) === -1) badNum.push(d + '/' + name + ' → ' + href); }
    }
    if (!/<meta[^>]+name=["']robots["'][^>]*noindex/i.test(src)) noNoindex.push(d + '/' + name);
  }
}

ok(pages > 0, 'في صفحات prerender مقروءة', String(pages));
ok(badWa.length === 0, 'مفيش زرار «واتساب» بيفتح mailto:/tel:', badWa.slice(0, 3).join(' | '));
ok(waLinks > 0, 'في لينكات واتساب حقيقية على الصفحات', String(waLinks));
ok(badNum.length === 0, 'كل لينكات واتساب على رقم الشركة ' + WA_NUM, badNum.slice(0, 3).join(' | '));
ok(noNoindex.length === 0, 'كل صفحة prerender عليها noindex (مش نسخة مكررة مفهرسة)', noNoindex.slice(0, 3).join(' | '));

console.log('النتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
