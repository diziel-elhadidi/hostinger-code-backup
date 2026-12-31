'use strict';
// ============================================================================
// صفحة ٤٠٤ الحقيقية + تثبيت مسارات /prices و/faq (أمر main ١٨ ديسمبر)
//   node test/404-softfix.test.js
// اللي بيحميه:
//   ١) أي مسار مش موجود بيرد 404 حقيقية بصفحة عربية — مش صفحة تانية ومش نص إنجليزي.
//   ٢) /prices و/faq بيروحوا لصفحاتهم الصح، مش لصفحة العرض/التواصل.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const ROOT = path.join(__dirname, '..');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const NF = path.join(ROOT, 'public', '404.html');

// ---------- صفحة ٤٠٤ ----------
ok(fs.existsSync(NF), 'public/404.html موجود');
const nf = fs.existsSync(NF) ? fs.readFileSync(NF, 'utf8') : '';
ok(nf.indexOf('الصفحة مش موجودة — ديزل') > 0, 'عنوان الصفحة عربي ومفهوم');
ok(/name="robots" content="noindex/.test(nf), 'الصفحة noindex (ما تتسجلش في البحث)');
ok(/dir="rtl"/.test(nf) && /lang="ar"/.test(nf), 'الصفحة عربية RTL');
ok(nf.indexOf('مش موجود عندنا') > 0, 'فيها شرح واضح إن الرابط مش موجود');
// NO-QUOTE-WITHOUT-ACCOUNT (٢٩ ديسمبر): /quote بيحوّل على التسجيل، فالمخرج بقى رابط التسجيل مباشرة
for (const l of ['href="/"', 'href="/index.html#signup"', 'href="/track"', 'href="/faq"']) ok(nf.indexOf(l) > 0, 'فيها مخرج للمستخدم: ' + l);
ok(!/201000192313/.test(nf) && /mailto:diziel\.eg@gmail\.com/.test(nf), 'فيها طريقة تبليغ عن لينك غلط (إيميل) — ومفيش رقم شخصي');
ok(nf.indexOf('site-pages.css') > 0, 'بتستخدم ستايل صفحات الموقع نفسه');

// ---------- السيرفر: 404 حقيقية ----------
ok(/path\.join\(PUB, '404\.html'\)/.test(SRV), 'السيرفر بيقرا صفحة ٤٠٤');
const nfBlock = (SRV.match(/if \(!full\.startsWith\(PUB\)[^\n]*\n(?:[^\n]*\n){0,6}/) || [''])[0];
ok(/writeHead\(404/.test(nfBlock), 'بيرد حالة 404 مش 200');
ok(/X-Robots-Tag': 'noindex/.test(nfBlock), 'بيرد الصفحة بهيدر noindex');
ok(/text\\\/html/i.test(nfBlock) || /text\/html/i.test(nfBlock), 'الصفحة للطلبات اللي بتستقبل HTML بس (ملفات ناقصة تفضل نص قصير)');
ok(nfBlock.indexOf('index.html') < 0, 'مسار مش موجود مايرجعش صفحة الهبوط (مفيش soft-404)');

// ---------- خرطة المسارات: كل مسار لملفه ----------
const map = {};
for (const m of SRV.matchAll(/pth === '([^']+)' \? '([^']+)'/g)) map[m[1]] = m[2];
// 2026-12-31: الصفحات السبعة بقت من seo.js (مصدر واحد) — مفيش ملفات ليها، فمفيش خرائط ليها هنا.
const MAP = { '/how-we-work': '/how-we-work.html' };
for (const [route, file] of Object.entries(MAP)) {
  ok(map[route] === file, 'المسار ' + route + ' بيروح لـ' + file, 'الفعلي: ' + map[route]);
  ok(fs.existsSync(path.join(ROOT, 'public', file)), 'الملف موجود: public/' + file);
}
// السبعة بقت من seo.js: كل مسار لازم يترد فعلًا من handle() — مش ٤٠٤
{
  const os2 = require('node:os');
  process.env.DATA_DIR = process.env.DATA_DIR || os2.tmpdir() + '/dz-test-404-' + process.pid;
  try { fs.mkdirSync(process.env.DATA_DIR, { recursive: true }); fs.writeFileSync(path.join(process.env.DATA_DIR, '.drill'), ''); } catch (e) {}
  process.env.NODE_ENV = 'test';
  let SEO2 = null; try { SEO2 = require(path.join(ROOT, 'seo')); } catch (e) {}
  const serves = (u) => { if (!SEO2) return null; let body = ''; const res = { writeHead() {}, end(x) { body = String(x || ''); } }; const req = { headers: { host: 'example.test', 'x-forwarded-proto': 'https', 'user-agent': 'qa' }, socket: {} }; return SEO2.handle(req, res, new URL('https://example.test' + u), () => ({})) ? body : null; };
  for (const u of ['/prices', '/faq', '/cargo', '/trucks', '/routes', '/international', '/heavy-transport-egypt']) {
    const h = serves(u);
    ok(!!h && /<h1[\s>]/.test(h), 'seo.js بيرد ' + u + ' بصفحة فيها عنوان', h ? h.length : 'مفيش رد');
  }
}

// ---------- المولّد ----------
const GEN = fs.readFileSync(path.join(ROOT, 'scripts', 'build-site-pages.js'), 'utf8');
ok(/render404\(\)/.test(GEN) && GEN.indexOf("'404.html'") > 0, 'المولّد بيطلع صفحة ٤٠٤ مع باقي الصفحات');
ok(GEN.indexOf('SP_OUT') > 0, 'المولّد بيقبل مجلد مخرجات بديل (SP_OUT)');

console.log(fails ? '\nFAILED 404 — ' + fails + '/' + checks : '\nOK 404 — ' + checks + '/' + checks + ' فحص: ٤٠٤ حقيقية بصفحة عربية، و/prices و/faq بيروحوا لصفحاتهم الصح');
process.exit(fails ? 1 : 0);
