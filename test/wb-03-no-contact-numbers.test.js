'use strict';
// WB-03 — ممنوع تسريب أرقام تواصل في الصفحات العامة
// القاعدة: التواصل محادثة داخل النظام، مش أرقام مكشوفة للزائر.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } };

const PHONE = /(?:\+?20[\s-]?)?1[0125]\d{8}/g;
const ALLOW = new Set(['1012345678', '1000000000', '1234567890', '10000000000']);
const norm = (x) => String(x).replace(/\D/g, '').slice(-10);
const strip = (t) => t
  .replace(/placeholder\s*=\s*"[^"]*"/g, '')
  .replace(/placeholder\s*=\s*'[^']*'/g, '')
  .replace(/<!--[\s\S]*?-->/g, '');

const pages = fs.readdirSync(path.join(ROOT, 'public')).filter((f) => f.endsWith('.html'));
const hits = [];
for (const f of pages) {
  const t = strip(fs.readFileSync(path.join(ROOT, 'public', f), 'utf8'));
  const m = (t.match(PHONE) || []).filter((x) => !ALLOW.has(norm(x)));
  if (m.length) hits.push(f + ' → ' + [...new Set(m)].slice(0, 3).join(', '));
}
ok(hits.length === 0, 'مفيش أرقام موبايل مكشوفة في ' + pages.length + ' صفحة عامة', hits.join(' | '));

const seoPath = path.join(ROOT, 'seo.js');
const seo = fs.existsSync(seoPath) ? fs.readFileSync(seoPath, 'utf8') : '';
const seoPhones = (seo.match(PHONE) || []).filter((x) => !ALLOW.has(norm(x)));
ok(seoPhones.length === 0, 'مولّد SEO مابيحقنش أرقام تواصل ثابتة', seoPhones.slice(0, 3).join(', '));

console.log(`WB-03 — ${pass} ✓ / ${fail} ✗`);
process.exit(fail ? 1 : 0);
