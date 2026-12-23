'use strict';
// WB-02 — صفحات الموقع العامة مافيهاش روابط تليفون (tel:)
// القاعدة: التواصل محادثة داخل النظام — مفيش رقم تليفون قابل للضغط على صفحات الموقع.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } };

const pages = fs.readdirSync(path.join(ROOT, 'public')).filter((f) => f.endsWith('.html'));
const hits = [];
for (const f of pages) {
  const t = fs.readFileSync(path.join(ROOT, 'public', f), 'utf8');
  const m = t.match(/tel:[^"'\s>)]+/g);
  if (m) hits.push(f + ' → ' + [...new Set(m)].slice(0, 3).join(', '));
}
ok(hits.length === 0, 'مفيش tel: في ' + pages.length + ' صفحة HTML عامة', hits.join(' | '));

const seoPath = path.join(ROOT, 'seo.js');
const seo = fs.existsSync(seoPath) ? fs.readFileSync(seoPath, 'utf8') : '';
const seoHits = (seo.match(/tel:/g) || []).length;
ok(seoHits === 0, 'مولّد صفحات SEO مابيطلعش tel:', seoHits + ' موضع في seo.js');

console.log(`WB-02 — ${pass} ✓ / ${fail} ✗`);
process.exit(fail ? 1 : 0);
