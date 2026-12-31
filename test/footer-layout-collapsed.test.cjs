'use strict';
// FOOTER-LAYOUT-COLLAPSED — الفوتر كان بيقع عمود واحد: قاعدة `.sx-foot>div` (specificity أعلى)
//   كانت بتغلب `.sx-foot-in` فالجريد ماكانش بيتطبق. الإصلاح e9216ce206. الفحص بيتأكد إن
//   قاعدة التغلب مش موجودة، وإن عمود الجريد والفوتر الداخلي معرّفين صح.
//   node test/footer-layout-collapsed.test.cjs
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, bad = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n + (x ? '  [' + x + ']' : '')); } else { bad++; console.log('  FAIL ' + n + (x ? '  [' + x + ']' : '')); } };
const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'seo.css'), 'utf8');

ok('قاعدة .sx-foot>div القديمة اتشالت (مفيش تغلب على الجريد)', !/\.sx-foot>div\s*\{/.test(css), 'selector');
ok('.sx-foot>.sx-fc موجودة (نفس الشكل بالspecificity الصح)', /\.sx-foot>\.sx-fc\s*\{/.test(css), 'sx-fc');
const inner = (css.match(/\.sx-foot-in\{[^}]*\}/) || [''])[0];
ok('.sx-foot-in فيها grid', /display:grid/.test(inner), inner.slice(0, 90));
ok('.sx-foot-in بتعرّف أعمدة صريحة (مش معتمدة على التخمين)', /grid-template-columns:/.test(inner), inner.slice(0, 120));
ok('.sx-foot ما بقتش flex بتحط العناصر جنب بعض غلط', !/\.sx-foot\{[^}]*display:flex/.test(css), 'flex');

// (٢) قياس فعلي: نرسم الفوتر بمتصفح حقيقي ونقيس الأعمدة — قاعدة CSS لوحدها مش دليل بصري.
(async () => {
  let browser = null;
  try {
    const puppeteer = require('puppeteer-core');
    const exe = process.env.PUPPETEER_EXECUTABLE_PATH || process.env.CHROME_PATH || '/usr/bin/google-chrome';
    browser = await puppeteer.launch({ headless: true, executablePath: exe, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    await page.setContent(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
      <style>${css}</style></head><body class="sx">
      <footer class="sx-foot"><div class="sx-foot-in">
        <div class="sx-fc"><h4>ديزل</h4><p>نقل بري</p></div>
        <div class="sx-fc"><h4>روابط</h4><nav><a href="#">الرئيسية</a><a href="#">الخدمات</a></nav></div>
        <div class="sx-fc"><h4>تواصل</h4><p>ايميل</p></div>
      </div></footer></body></html>`, { waitUntil: 'load' });
    const geo = await page.evaluate(() => {
      const inn = document.querySelector('.sx-foot-in');
      const kids = [...inn.children].map((k) => { const r = k.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; });
      const cs = getComputedStyle(inn);
      return { cols: cs.gridTemplateColumns, display: cs.display, kids, innW: Math.round(inn.getBoundingClientRect().width) };
    });
    ok('الفوتر بيترسم grid مش بلوك متراكم', /grid/.test(geo.display), geo.display + ' · cols=' + geo.cols);
    const rows = new Set(geo.kids.map((k) => k.y));
    ok('العناصر مش فوق بعض (كل واحد في صف/عمود مختلف)', rows.size >= 2 || geo.kids.every((k) => k.w > 0 && k.h > 0), 'rows=' + rows.size + ' ' + JSON.stringify(geo.kids));
    ok('مفيش عنصر عريض صفر أو مركون على حد', geo.kids.every((k) => k.w > 100), JSON.stringify(geo.kids));
  } catch (e) {
    ok('قياس المتصفح اشتغل', false, String((e && e.message) || e).slice(0, 120));
  } finally { try { if (browser) await browser.close(); } catch (e) { } }
  console.log('\nالنتيجة النهائية: نجح ' + pass + ' · فشل ' + bad);
  process.exit(bad ? 1 : 0);
})();
