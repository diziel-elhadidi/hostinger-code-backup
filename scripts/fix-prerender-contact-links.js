'use strict';
// ============================================================================
// scripts/fix-prerender-contact-links.js — UI-190 (٣١ ديسمبر ٢٠٢٦)
// صفحات prerender المنشورة كانت فيها لينكات نصّها «واتساب» وhref بتاعها mailto:
// (٣٠ رابط في ٩ ملفات × نسختين). المصدر الصح هو إعداد الشركة contact_whatsapp_url
// (meta.js:216 = https://wa.me/201000192313)، واللينكات دي نسخ مولّدة قديمة.
// السكربت بيصحّح النسخ المولّدة نفسها، وtest/ui-190-prerender-contact-links.test.js
// بيمنع رجوعها. التشغيل: node scripts/fix-prerender-contact-links.js [--write]
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const WA = 'https://wa.me/201000192313';
const DIRS = ['public/site-preview/prerender', 'public/site-preview-v1/prerender'];
const WRITE = process.argv.includes('--write');

const isWaText = (t) => /واتساب|WhatsApp|whatsapp/i.test(t);
let fixed = 0, files = 0;

for (const d of DIRS) {
  const dir = path.join(ROOT, d);
  if (!fs.existsSync(dir)) continue;
  for (const name of fs.readdirSync(dir)) {
    if (!/\.html$/.test(name)) continue;
    const p = path.join(dir, name);
    const src = fs.readFileSync(p, 'utf8');
    let n = 0;
    const out = src.replace(/<a\b([^>]*?)href="(mailto:[^"]*|tel:[^"]*)"([^>]*)>([\s\S]*?)<\/a>/g, (m, pre, href, post, inner) => {
      if (!isWaText(inner)) return m;
      n++;
      return '<a' + pre + 'href="' + WA + '"' + post + '>' + inner + '</a>';
    });
    if (n) { fixed += n; files++; if (WRITE) fs.writeFileSync(p, out); }
  }
}
console.log((WRITE ? 'fixed ' : 'would fix ') + fixed + ' links in ' + files + ' files');
