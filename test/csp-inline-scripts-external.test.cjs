'use strict';
// CSP-INLINE-SCRIPTS — سياسة CSP على صفحات HTML بتمنع inline (script-src 'self' … من غير unsafe-inline/nonce).
//   أي <script> inline كبير = ميت في المتصفح، والشاشة تبقى «بيحمّل…» للأبد.
//   الفحص: (١) مفيش سكربت inline كبير في صفحات private/ و public/ (ما عدا index.html اللي فيه placeholders سيرفر).
//          (٢) على متصفح حقيقي: الشاشات اللي كانت ميتة بقت تشتغل (سكربت اشتغل + طلب بيانات).
const fs = require('node:fs'), path = require('node:path'), glob = (p) => { const d = path.dirname(p), b = path.basename(p); try { return fs.readdirSync(d).filter(f => new RegExp('^' + b.replace('.', '\\.').replace('*', '.*') + '$').test(f)).map(f => path.join(d, f)); } catch (e) { return []; } };
const ROOT = path.join(__dirname, '..');
const H = require('./_browserharness.js');
let pass = 0, bad = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n + (x ? '  [' + x + ']' : '')); } else { bad++; console.log('  FAIL ' + n + (x ? '  [' + x + ']' : '')); } };

function htmlFiles() {
  const out = [];
  for (const d of ['private', 'public']) {
    const base = path.join(ROOT, d);
    for (const f of fs.readdirSync(base)) {
      const p = path.join(base, f);
      if (fs.statSync(p).isDirectory()) { const i = path.join(p, 'index.html'); if (fs.existsSync(i) && !/app|preview/.test(f)) out.push(i); }
      else if (f.endsWith('.html')) out.push(p);
    }
  }
  return out;
}
function bigInline(file) {
  const s = fs.readFileSync(file, 'utf8');
  // أي <script> بلا src وبلا نوع بيانات (application/json / ld+json) = هيتحجب بالـCSP
  const re = /<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g; let m, n = 0;
  while ((m = re.exec(s))) {
    const attrs = m[1] || '', body = m[2] || '';
    if (/type\s*=\s*["'](application\/ld\+json|application\/json|text\/template)["']/i.test(attrs)) continue;
    if (body.trim()) n++;
  }
  return n;
}

(async () => {
  const bad_pages = [];
  for (const f of htmlFiles()) {
    const rel = path.relative(ROOT, f);
    const n = bigInline(f);
    if (n) bad_pages.push(rel + ' (' + n + ')');
  }
  ok('مفيش أي سكربت inline قابل للتنفيذ في أي صفحة', bad_pages.length === 0, bad_pages.slice(0, 6).join(' · ') || 'نضيف');

  const s = await H.start('cspinline');
  const { browser, page } = await H.open(s, '/owner-hub', { settle: 2500 });
  const calls = []; page.on('request', r => { const u = r.url(); if (u.indexOf('/api/') >= 0) calls.push(u.replace(s.base, '')); });
  await page.reload({ waitUntil: 'domcontentloaded' }); await H.sleep(2200);
  const g = await page.evaluate(() => typeof window.loadReq);
  ok('/owner-hub سكربتها بيشتغل', g === 'function', 'loadReq=' + g);
  ok('/owner-hub بتطلب بيانات', calls.length > 0, calls.slice(0, 2).join(' | ') || 'مفيش');
  await browser.close(); await s.close();

  console.log('\nنجح ' + pass + ' · فشل ' + bad);
  if (pass + bad === 0) { console.log('صفر فحوص = دليل غير صالح'); process.exit(1); }
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL ' + (e && e.message)); process.exit(1); });
