'use strict';
// ============================================================================
// UJ-SEO-1 — بنية الصفحات والعناوين: عنوان ووصف وكانونيكال وh1 واحد لكل صفحة
//   node test/uj-seo1-pages.test.js
//
// اللي بيثبته:
//   ١) كل رابط في خريطة الموقع (sitemap) بيتخدم فعلًا — يا من مولّد الصفحات (seo.js)
//      يا من مسار ثابت في server.js — مفيش رابط معلن وبيطلع 404.
//   ٢) كل صفحة ليها: عنوان واحد، وصف بين ٥٠ و١٨٠ حرف، canonical مطابق للرابط،
//      h1 واحد بالظبط، وog:title + og:description.
//   ٣) العناوين مش مكررة بين الصفحات (كل صفحة عنوانها بيوصفها).
//   ٤) الصفحات الثابتة اللي بتتخدم كملفات (سياسة الخصوصية/حذف الحساب/الموردين…) ليها نفس البنية.
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujseo1');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  } };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const ROOT = path.join(__dirname, '..');
const SEO = require('../seo');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const BASE = 'https://example.test';
function render(u) {
  let body = '';
  const res = { writeHead() {}, end(s) { body = String(s || ''); } };
  const req = { headers: { host: 'example.test', 'x-forwarded-proto': 'https', 'user-agent': 'qa-seo' }, socket: {} };
  const served = SEO.handle(req, res, new URL(BASE + u), () => ({}));
  return served ? body : null;
}
function head(html) {
  const g = (re) => { const m = html.match(re); return m ? m[1] : ''; };
  return {
    title: g(/<title>([^<]*)<\/title>/),
    desc: g(/<meta name="description" content="([^"]*)"/),
    canonical: g(/<link rel="canonical" href="([^"]*)"/),
    h1: (html.match(/<h1[\s>]/g) || []).length,
    ogTitle: (html.match(/og:title/g) || []).length,
    ogDesc: (html.match(/og:description/g) || []).length,
  };
}
// الصفحات اللي بيخدمها server.js كملف ثابت (مش مولّدة) — لازم برضه بنفس البنية
const STATIC = {
  '/privacy': 'templates/legal/privacy.html',
  '/account-deletion': 'templates/legal/account-deletion.html',
  '/account-deletion-en': 'templates/legal/account-deletion-en.html',   // ٣١ ديسمبر ٢٠٢٦: اتنقل من public/
  '/partners': 'public/partners.html',
  '/how-we-work': 'public/how-we-work.html',
  '/cargo': 'public/cargo.html',
  '/faq': 'public/faq.html',
  '/prices': 'public/prices.html',
  '/routes': 'public/routes.html',
  '/international': 'public/international.html',
  '/heavy-transport-egypt': 'public/heavy-transport-egypt.html',
  '/guide': 'public/guide/index.html',
  '/en/privacy': 'templates/legal/en/privacy.html',   // ٣١ ديسمبر ٢٠٢٦: اتنقل من public/
};

(async () => {
  const urls = SEO.urls();
  const served = {}; const notServed = [];
  for (const u of urls) {
    const html = render(u);
    if (html) served[u] = html; else notServed.push(u);
  }

  await t('UJ-SEO-1 خريطة الموقع فيها الصفحات الأساسية ومفيش تكرار', () => {
    ok(urls.length > 100, 'عدد الروابط قليل — ' + urls.length);
    for (const u of ['/', '/prices', '/routes', '/cities', '/trucks', '/faq', '/cargo', '/international', '/heavy-transport-egypt', '/heavy-loads']) ok(urls.includes(u), 'ناقص من الخريطة: ' + u);
    ok(new Set(urls).size === urls.length, 'فيه روابط مكررة في خريطة الموقع');
  });

  await t('UJ-SEO-1 كل رابط معلن في الخريطة بيتخدم فعلًا (مفيش رابط بيطلع 404)', () => {
    // الرابط اللي seo.js مش بيولّده لازم server.js يخدمه بمسار صريح. العدد من الكود نفسه،
    // مش من قايمة ثابتة بتقدم مع الوقت — القايمة القديمة كانت ناقصة /download وهي متخدمة
    // في server.js:4479 (صفحة تحميل التطبيقات)، فالفحص كان بيفشل على صفحة شغالة.
    const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
    const bad = notServed.filter((u) => u !== '/' && srv.indexOf("'" + u + "'") <= 0);
    ok(bad.length === 0, 'روابط معلنة ومش بتتخدم: ' + bad.slice(0, 5).join(' '));
  });

  await t('UJ-SEO-1 كل صفحة مولّدة: عنوان + وصف + canonical + h1 واحد + og', () => {
    const bad = [];
    for (const [u, html] of Object.entries(served)) {
      const h = head(html);
      const why = [];
      if (!h.title) why.push('بدون عنوان');
      if (h.title.length > 75) why.push('عنوان طويل ' + h.title.length);
      if (!h.desc) why.push('بدون وصف');
      else if (h.desc.length < 50 || h.desc.length > 180) why.push('وصف بطول ' + h.desc.length);
      if (!h.canonical) why.push('بدون canonical');
      else if (h.canonical !== BASE + (u === '/' ? '/' : u)) why.push('canonical غلط: ' + h.canonical);
      if (h.h1 !== 1) why.push('h1 = ' + h.h1);
      if (!h.ogTitle || !h.ogDesc) why.push('بدون og');
      if (why.length) bad.push(u + ' [' + why.join('، ') + ']');
    }
    ok(bad.length === 0, bad.length + ' صفحة ناقصة: ' + bad.slice(0, 4).join(' | '));
  });

  await t('UJ-SEO-1 مفيش عنوانين متطابقين لصفحتين مختلفتين', () => {
    const seen = new Map(); const dup = [];
    for (const [u, html] of Object.entries(served)) {
      const ti = head(html).title;
      if (!ti) continue;
      if (seen.has(ti)) dup.push(seen.get(ti) + ' = ' + u + ' (' + ti.slice(0, 30) + ')'); else seen.set(ti, u);
    }
    ok(dup.length === 0, 'عناوين مكررة: ' + dup.slice(0, 4).join(' | '));
  });

  await t('UJ-SEO-1 الصفحات الثابتة (خصوصية/حذف حساب/موردين/…) بنفس البنية', () => {
    const bad = [];
    for (const [u, file] of Object.entries(STATIC)) {
      const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
      const h = head(html);
      const why = [];
      if (!h.title) why.push('بدون عنوان');
      if (!h.desc || h.desc.length < 50) why.push('وصف ناقص');
      if (!h.canonical) why.push('بدون canonical');
      // الدومين الحقيقي .com — diziel.app بيعمل 301 ليه (UJ-SEO-CANON-01، تحقق حي ٢٢ ديسمبر ٢٠٢٦)
      else if (h.canonical !== 'https://diziel.com' + u) why.push('canonical غلط: ' + h.canonical);
      if (!h.ogTitle || !h.ogDesc) why.push('بدون og');
      if (h.h1 !== 1) why.push('h1 = ' + h.h1);
      if (why.length) bad.push(file + ' [' + why.join('، ') + ']');
    }
    ok(bad.length === 0, bad.join(' | '));
  });

  await t('UJ-SEO-1 robots.txt بيعلن الخريطة والخريطة XML سليمة', () => {
    let rb = '', sm = '';
    const res = (o) => ({ writeHead() {}, end(s) { o.v = String(s || ''); } });
    let r1 = { v: '' }, r2 = { v: '' };
    SEO.handle({ headers: { host: 'example.test', 'x-forwarded-proto': 'https' }, socket: {} }, res(r1), new URL(BASE + '/robots.txt'), () => ({}));
    SEO.handle({ headers: { host: 'example.test', 'x-forwarded-proto': 'https' }, socket: {} }, res(r2), new URL(BASE + '/sitemap.xml'), () => ({}));
    rb = r1.v; sm = r2.v;
    ok(/Sitemap:\s*https?:\/\/\S+\/sitemap\.xml/i.test(rb), 'robots.txt مش بيعلن sitemap');
    ok(/^<\?xml/.test(sm) && /<urlset/.test(sm), 'sitemap.xml مش XML سليم');
    ok((sm.match(/<url>/g) || []).length === urls.length, 'عدد روابط الخريطة مختلف عن urls()');
  });

  console.log('\n' + (fail ? '✗' : '✓') + ' UJ-SEO-1: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e)); process.exit(1); });
