'use strict';
// ============================================================================
// بند ٥٦٥ — صفحات الموقع الناقصة: /cargo · /heavy-transport-egypt · /international ·
//              /trucks · /prices · /routes · /faq
//
// الصفحات بتتولد من scripts/build-site-pages.js (مصدر واحد للهيدر والفوتر والمحتوى)،
// والسيرفر بيوصلها على الملفات في public/. الاختبار بيتحقق من تلات حاجات:
//   ١) الملفات المولّدة مطابقة للمولّد (مفيش تعديل بالإيد بيضيع عند إعادة التوليد)
//   ٢) كل صفحة سليمة: عنوان ووصف وكانونيكال وهيدر وفوتر، وكل لينك فيها بيتوصل
//   ٣) المحتوى محكوم بملف التموضع (بند ١٥٣): مفيش «أسطول» ولا وعد سرعة ولا مدة زمنية
//      ولا رقم فلوس، ومفيش كلمات محظورة في الملف.
//   node test/565-site-pages.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const PAGES = ['cargo', 'heavy-transport-egypt', 'international', 'trucks', 'prices', 'routes', 'faq'];
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const SERVER = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

// ---------- ١) المولّد بيطلع نفس الملفات المرفوعة ----------
const tmp = require('./_drill').mk('sites565-');
const run = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-site-pages.js')], { env: Object.assign({}, process.env, { SP_OUT: tmp }), encoding: 'utf8' });
ok(run.status === 0, 'المولّد اشتغل', (run.stderr || '').slice(0, 200));
for (const p of PAGES) {
  const f = path.join(tmp, p + '.html');
  const has = fs.existsSync(f);
  ok(has, 'المولّد بيطلع ' + p + '.html');
  if (!has) continue;
  const gen = fs.readFileSync(f, 'utf8');
  const live = fs.readFileSync(path.join(ROOT, 'public', p + '.html'), 'utf8');
  ok(gen === live, 'الصفحة المرفوعة مطابقة للمولّد: ' + p, gen.length + ' vs ' + live.length);
}

// ---------- ٢) كل صفحة سليمة ----------
const served = new Set(['/', '/download', '/#login', '/#signup']);
const meta = SERVER.match(/const SPA_META = \{([\s\S]*?)\n  \};/);
if (meta) for (const m of meta[1].matchAll(/'(\/[a-z-]*)':/g)) served.add(m[1]);
for (const f of fs.readdirSync(path.join(ROOT, 'public'))) if (/\.html$/.test(f)) served.add('/' + f);
for (const m of SERVER.matchAll(/(?:pth|pthN) === '(\/[^']*)' \? '([^']+)'/g)) { const t = m[2].replace(/^\//, ''); if ((fs.existsSync(path.join(ROOT, 'public', t)) || fs.existsSync(path.join(ROOT, 'templates', 'legal', t)))) served.add(m[1]); }
ok(served.size >= 10, 'قايمة المسارات المخدومة', served.size);

// نفس ترتيب التنقل بتاع الموقع (من SITE_NAV في app.js) — الصفحات ما تخرجش عنه
// ٣١ ديسمبر ٢٠٢٦ (تصحيح تست): البيان في app.js مابينتهيش بـ`;` (بعد `]]` تعليقات)، فالتعبير القديم
// كان بيلفّ لحد أول `];` في الملف ويلمّ ١٨ زوج (منها مسارات SVG) ⇒ المقارنة تفشل والناف نفسه سليم.
// الصح: السطر اللي فيه `const SITE_NAV` وبس.
const navLine = APP.split('\n').find((l) => l.includes('const SITE_NAV')) || '';
const navHrefs = [...navLine.matchAll(/\['([^']+)',/g)].map((m) => m[1]);
ok(navHrefs.length >= 5, 'SITE_NAV اتقرا من app.js', navHrefs.join(' '));

const FORBIDDEN = ['أسطول', 'شاحناتنا', 'أسرع', 'منظومة', 'تكامل', 'بنية تحتية', 'حلول', 'موثّق', 'مرجع', 'احفاد الفراعنة', 'أحفاد الفراعنة'];
const TIME_PROMISE = /(خلال|في أقل من|في خلال|خلال مدة)\s*[٠-٩0-9]+\s*(ساعة|ساعات|يوم|أيام|دقيقة|دقايق)/;
const MONEY = /(جنيه|ج\.م|\bEGP\b|٪|%)/;

for (const p of PAGES) {
  const html = fs.readFileSync(path.join(ROOT, 'public', p + '.html'), 'utf8');
  ok(/<title>[^<]{8,}<\/title>/.test(html), 'عنوان الصفحة موجود: ' + p);
  const desc = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
  ok(desc.length >= 60 && desc.length <= 220, 'وصف الصفحة مناسب الطول: ' + p, desc.length);
  ok(html.indexOf('rel="canonical" href="https://diziel.com/' + p + '"') > 0, 'كانونيكال صح: ' + p);   // SITE-GENERATOR-CANONICAL: .com هو الصح
  ok(/<html lang="ar" dir="rtl">/.test(html), 'اللغة والاتجاه: ' + p);
  ok(html.indexOf('class="dz-top"') > 0 && html.indexOf('class="dz-foot') > 0, 'نفس هيدر وفوتر الموقع: ' + p);
  ok(html.indexOf('/site-pages.css') > 0 && html.indexOf('/style.css') > 0, 'بيستخدم ستايل الموقع: ' + p);

  // التنقل مطابق لتنقل الموقع
  const nav = (html.match(/<nav class="dz-nav"[\s\S]*?<\/nav>/) || [''])[0];
  const hrefs = [...nav.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  ok(hrefs.length === navHrefs.length && hrefs.every((h, i) => h === navHrefs[i]), 'التنقل مطابق لتنقل الموقع: ' + p, hrefs.join(' '));

  // كل لينك داخلي بيتوصل
  let bad = [];
  for (const m of html.matchAll(/href="([^"]+)"/g)) {
    const h = m[1];
    if (/^(https?:|tel:|mailto:|#)/.test(h)) continue;
    // ٣١ ديسمبر ٢٠٢٦ (تصحيح تست): الجزء بعد # مش جزء من المسار — `/index.html#login` بيتحقق كـ`/index.html`
    const hPath = h.split('#')[0] || '/';
    if (served.has(h) || served.has(hPath)) continue;
    if (/\.[a-z0-9]+$/i.test(h) && fs.existsSync(path.join(ROOT, 'public', h))) continue;   // ملف ستايل/أيقونة موجود على الديسك
    bad.push(h);
  }
  ok(bad.length === 0, 'كل اللينكات في الصفحة بتوصل: ' + p, bad.join(' '));

  // المحتوى محكوم بملف التموضع
  const words = FORBIDDEN.filter((w) => html.indexOf(w) >= 0);
  ok(words.length === 0, 'مفيش كلمة محظورة: ' + p, words.join(' · '));
  ok(!TIME_PROMISE.test(html), 'مفيش وعد بمدة زمنية: ' + p);
  ok(!MONEY.test(html), 'مفيش أرقام فلوس أو نسب: ' + p);
}

// ---------- ٣) المسارات والربط ----------
for (const p of PAGES) ok(new RegExp("(?:pth|pthN) === '/" + p + "' \\? '/" + p + "\\.html'").test(SERVER), 'السيرفر بيوصل /' + p + ' على الملف');
ok(/res\.writeHead\(301, \{ Location: '\/' \+ _sp\[1\] \}\)/.test(SERVER), 'الشرطة الأخيرة بتتحول لغيرها (301)');

console.log(fails ? '\nFAILED 565 — ' + fails + ' فحص' : '\nOK 565 — ٧ صفحات سليمة ومربوطة');
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
process.exit(fails ? 1 : 0);
