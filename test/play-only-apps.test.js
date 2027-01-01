'use strict';
// ============================================================================
// PLAY-ONLY-APPS — ٣١ ديسمبر ٢٠٢٦
// قرار محمد: «مش عاوز ملفات الـapk، كل التوجيه على جوجل بلاي».
//
// الفحوص المسمّاة:
//   ١) صفحة /download (عربي وإنجليزي): زرار Google Play لكل تطبيق من التلاتة،
//      وصفر ملف تحميل مباشر أو لينك .apk.
//   ٢) مفيش '.apk' ولا '/download/apk' في أي صفحة HTML بتتخدم من الموقع
//      (public/ و templates/ — بما فيها معاينات الموقع site-preview وsite-preview-v1).
//   ٣) كل زرار تحميل في الصفحات بيروح على play.google.com.
//   ٤) الروابط القديمة لملفات التطبيقات بتحوّل 301 على صفحة المتجر (مش ملف ومش 404).
//   ٥) الصفحات العامة بترد 200.
//
//   node test/play-only-apps.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('playonly');
const ROOT = path.join(__dirname, '..');

let pass = 0, fails = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

const PLAY = {
  client: 'https://play.google.com/store/apps/details?id=app.diziel.client',
  staff: 'https://play.google.com/store/apps/details?id=app.diziel.staff',
  partner: 'https://play.google.com/store/apps/details?id=app.diziel.partner',
};

// ---------- ١) صفحة /download ----------
const A = require(path.join(ROOT, 'apkpage.js'));
for (const lang of ['ar', 'en']) {
  let html = '';
  try { html = String(A.page(lang, { url: '/download', headers: {} })); } catch (e) { html = ''; }
  ok(html.length > 800, 'صفحة /download (' + lang + ') بتتولد', String(html.length));
  for (const k of Object.keys(PLAY)) ok(html.indexOf(PLAY[k]) > -1, 'صفحة /download (' + lang + '): زرار المتجر لتطبيق ' + k);
  ok(html.indexOf('.apk') === -1, 'صفحة /download (' + lang + '): مفيش أي امتداد .apk', (html.match(/[^"']*\.apk[^"']*/g) || []).slice(0, 2).join(' · '));
  ok(html.indexOf('/download/apk') === -1, 'صفحة /download (' + lang + '): مفيش مسار تحميل ملفات');
  const dlAttr = [...html.matchAll(/<a\b[^>]*\sdownload(?:\s*=|\s|>)[^>]*>/gi)].map((m) => m[0]);
  ok(dlAttr.length === 0, 'صفحة /download (' + lang + '): مفيش زرار بيعمل download', dlAttr.slice(0, 2).join(' · '));
  const links = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  const store = links.filter((h) => /^https:\/\/play\.google\.com\/store\/apps\/details\?id=app\.diziel\.(client|staff|partner)$/.test(h));
  ok(store.length === 3, 'صفحة /download (' + lang + '): تلات أزرار متجر بالظبط', 'count=' + store.length);
  const bad = links.filter((h) => /\.apk($|\?)/i.test(h) || h.indexOf('/download/apk') === 0);
  ok(bad.length === 0, 'صفحة /download (' + lang + '): كل اللينكات بريئة من ملفات التطبيقات', bad.join(' · '));
}

// ---------- ٢) كل صفحات HTML ----------
function walkHtml(dir, out) {
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return out; }
  for (const it of ents) {
    const p = path.join(dir, it.name);
    if (it.isDirectory()) { if (it.name !== 'node_modules' && it.name !== '.git') walkHtml(p, out); continue; }
    if (/\.html?$/i.test(it.name)) out.push(p);
  }
  return out;
}
const pages = walkHtml(path.join(ROOT, 'public'), []).concat(walkHtml(path.join(ROOT, 'templates'), []));
ok(pages.length > 20, 'في صفحات HTML بتتفحص', String(pages.length));
const withApk = [], withApkPath = [];
for (const f of pages) {
  const t = fs.readFileSync(f, 'utf8');
  // 2026-12-31 (أمر main): الفحص على لينكات التحميل الفعلية مش على أي نص .apk — صفحات فيها سكربتات مدمجة بتستخدم .apk كاسم متغير.
  if (/(?:href|src)="[^"]*\.apk/i.test(t)) withApk.push(path.relative(ROOT, f));
  if (t.indexOf('/download/apk') > -1) withApkPath.push(path.relative(ROOT, f));
}
ok(withApk.length === 0, 'مفيش أي .apk في أي صفحة HTML (' + pages.length + ' صفحة)', withApk.slice(0, 5).join(' · '));
ok(withApkPath.length === 0, 'مفيش أي /download/apk في أي صفحة', withApkPath.slice(0, 5).join(' · '));

// ---------- ٣) كل زرار تحميل بيروح على المتجر ----------
// زرار تحميل التطبيقات = أي <a> بيشاور على ملف تطبيق (بامتداد apk/aab أو مسار /download/apk أو الاسم الثابت).
const isAppDl = (tag) => {
  const href = (tag.match(/href="([^"]*)"/) || [])[1] || '';
  return /\.(apk|aab)($|\?)/i.test(href) || href.indexOf('/download/apk') === 0 || /diziel-(client|partner|staff)\.(apk|aab)/i.test(href);
};
const dlAnchors = [];
for (const f of pages) {
  const t = fs.readFileSync(f, 'utf8');
  for (const m of t.matchAll(/<a\b[^>]*>/g)) {
    const tag = m[0];
    if (isAppDl(tag)) dlAnchors.push(path.relative(ROOT, f) + ' :: ' + tag.slice(0, 120));
  }
}
ok(dlAnchors.length === 0, 'مفيش زرار تحميل ملف تطبيق في أي صفحة', dlAnchors.slice(0, 3).join(' | '));
const storePages = pages.filter((f) => fs.readFileSync(f, 'utf8').indexOf('play.google.com/store/apps/details?id=app.diziel.') > -1);
ok(storePages.length >= 8, 'صفحات التطبيقات بتوجّه على المتجر', 'count=' + storePages.length);

// ---------- ٤) و٥) السيرفر: تحويل الروابط القديمة + الصفحات 200 ----------
(async () => {
  for (const k of ['client', 'partner', 'staff']) {
    const r = await H.call('GET', '/download/diziel-' + k + '.apk');
    ok(r.status === 301, 'الرابط القديم /download/diziel-' + k + '.apk بيحوّل 301', 'status=' + r.status);
    ok(String((r.headers && r.headers.Location) || '') === PLAY[k], 'التحويل بيروح على صفحة ' + k + ' في المتجر', String((r.headers && r.headers.Location) || ''));
    ok(!/package-archive/.test(String((r.headers && r.headers['Content-Type']) || '')), 'الرد مش ملف تطبيق (' + k + ')', String((r.headers && r.headers['Content-Type']) || ''));
  }
  const deep = await H.call('GET', '/download/apk/client/client-0.3.0-2204.apk');
  ok(deep.status === 301 && String((deep.headers && deep.headers.Location) || '').indexOf('play.google.com') > -1, 'أي مسار /download/apk/* بيحوّل على المتجر', 'status=' + deep.status + ' → ' + String((deep.headers && deep.headers.Location) || ''));

  const urls = ['/download', '/download?lang=en', '/site-preview-v1/prerender/ar/apps.html', '/site-preview-v1/prerender/en/apps.html', '/guide/'];
  for (const u of urls) {
    const r = await H.call('GET', u);
    ok(r.status === 200, 'الصفحة بترد 200: ' + u, 'status=' + r.status);
    ok(String(r.body || '').indexOf('.apk') === -1, 'الصفحة المخدومة بريئة من .apk: ' + u);
  }
  const icon = await H.call('GET', '/icons/dz-mark.png');
  ok(icon.status === 200 && /image\/png/.test(String((icon.headers && icon.headers['Content-Type']) || '')), 'أيقونة الكارت بتتخدم من السيرفر (200 · image/png)', 'status=' + icon.status);
  ok(fs.existsSync(path.join(ROOT, 'public', 'icons', 'site-192.png')), 'ملف الأيقونة موجود على الديسك');

  const dl = await H.call('GET', '/download');
  for (const k of Object.keys(PLAY)) ok(String(dl.body).indexOf(PLAY[k]) > -1, 'الصفحة المخدومة /download فيها زرار المتجر: ' + k);

  H.done('PLAY-ONLY', { pass, fail: fails });
})();
