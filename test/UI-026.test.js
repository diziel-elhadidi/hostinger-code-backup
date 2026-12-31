'use strict';
// UI-026 — بند: «السيرفر باعت CSP فيها script-src 'self' من غير unsafe-inline، فالسكربتات المكتوبة
// جوه index.html مش بتشتغل خالص». المطلوب: مفيش سكربت inline محجوب بالـCSP — يا إما CSP بتسمح،
// يا إما السكربتات اتنقلت لملفات خارجية.
const fs = require('node:fs'), path = require('node:path');
const N = require('./_named')('UI-026');
const H = require('./_evharness').boot('u026');
const ROOT = path.join(__dirname, '..');
(async () => {
  const r = await H.call('GET', '/', {});
  const h = r.headers || {};
  const csp = String(h['content-security-policy'] || h['Content-Security-Policy'] || '');
  const html = fs.existsSync(path.join(ROOT, 'public', 'index.html')) ? fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8') : '';
  const inline = (html.match(/<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/gi) || []).filter((s) => s.replace(/<[^>]+>/g, '').trim().length > 0);
  const scriptSrc = (csp.split(';').map((x) => x.trim()).find((x) => /^script-src\b/i.test(x)) || '');
  const allowsInline = !scriptSrc || /unsafe-inline/.test(scriptSrc);   // غياب script-src = مسموح؛ وجوده من غير unsafe-inline = محجوب
  N.ok(csp.length > 0, 'السيرفر بيبعت CSP على الصفحة الرئيسية', 'csp=' + (csp || '(none)').slice(0, 80));
  N.ok(inline.length === 0 || allowsInline, 'مفيش سكربت inline محجوب بالـCSP (السكربتات بتشتغل)', 'inline=' + inline.length + ' allowsInline=' + allowsInline + ' csp=' + csp.slice(0, 120));
  N.done();
})();
