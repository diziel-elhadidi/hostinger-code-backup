'use strict';
// TEST-EDIT-CITES-DECISION: بند DCPWJT7MFGAR92J1BRKEPQ (صفحة الشروط على diziel.com) — الدومين المرجعي
// ============================================================================
// بند ٥٦٧ — إخلاء المسؤولية في فوتر كل صفحة (+ تحت الإجمالي في صفحة العرض والحجز)
//
// النص معتمد من الوكيل القانوني وبيتنقل حرفيًا. الاختبار بيحرس ٤ حاجات:
//   ١) النص العربي والإنجليزي موجودين بنفس الحروف في مصدر الـlayout (entry.js) —
//      مش في الـprerender بس، عشان ما يتمسحش بعد الـhydration.
//   ٢) الفوتر: الفقرة فوق سطر الحقوق في كل مصدر فوتر (bundle · app.js · مولّد الصفحات).
//   ٣) كل ملف prerender فيه فوتر dz-foot-bot فيه الفقرة، بلغة الصفحة، قبل سطر الحقوق.
//   ٤) الحجم والتباين: مفيش قاعدة أقل من ١٢px على الموبايل.
//   node test/567-disclaimer.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

const ROOT = path.join(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

// النص المعتمد — ممنوع يتغير من غير أمر جديد
const AR = 'ديزل، شركة الشبكة العنكبوتية للنقل البري، وسيط شحن مرخّص، وتتعاقد باسمها لحساب العميل بصفة وكيل بالعمولة للنقل. ديزل ليست ناقلًا ولا تملك الوحدة الناقلة، والنقل بتنفّذه الجهة المشغّلة المذكورة في بوليصة الشحن، وهي المسؤولة عن البضاعة من الاستلام حتى التسليم. الشروط الكاملة على diziel.com/terms.';
const EN = "Diziel (Spider Network Transportian) is a licensed freight broker and contracts in its own name for the customer's account as a commission agent for carriage. Diziel is not a carrier and does not own the carrying vehicle. Carriage is performed by the operator named on the waybill, who is responsible for the goods from collection to delivery. Full terms at diziel.com/terms.";
const esc = (t) => Array.from(t).map((c) => (c.codePointAt(0) > 126 ? '\\u' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0') : c)).join('');

// ---------- ١) مصدر الـlayout (الـbundle) ----------
const ENTRY = rd('public/site-preview/entry.js');
ok(ENTRY.indexOf(esc(AR)) > 0, 'entry.js: النص العربي في المصدر (مش في الـprerender بس)');
ok(ENTRY.indexOf(EN) > 0, 'entry.js: النص الإنجليزي في المصدر');
ok((ENTRY.match(/className:"dz-disc/g) || []).length === 3, 'entry.js: ٣ مواضع (فوتر · تقدير · تذكرة الطلب)', String((ENTRY.match(/className:"dz-disc/g) || []).length));

const iFoot = ENTRY.indexOf('className:"dz-disc"');
const iBot = ENTRY.indexOf('className:"dz-foot-bot"');
ok(iFoot > 0 && iBot > iFoot, 'entry.js: فقرة الفوتر قبل سطر الحقوق مباشرة');
ok(/className:"dz-disc",children:e===0\?"[^"]*":"[^"]*"\}\),\(0,r\.jsxs\)\("div",\{className:"dz-foot-bot"/.test(ENTRY), 'entry.js: الفقرة ملتصقة بسطر الحقوق (مش في مكان تاني)');

const iEst = ENTRY.lastIndexOf('dz-disc dz-disc-inline');
const iEstPrice = ENTRY.indexOf('dz-est-price');
ok(iEstPrice > 0 && iEst > iEstPrice, 'entry.js: فقرة تحت التقدير مباشرة (صفحة عرض السعر)');
ok(ENTRY.lastIndexOf('dz-disc dz-disc-inline') > ENTRY.indexOf('Nothing is stored on the site'), 'entry.js: فقرة في تذكرة الطلب (صفحة الحجز)');

// ---------- ٢) CSS: الحجم والتباين ----------
const CSS = rd('public/site-preview/entry.css');
const discRule = (CSS.match(/\.dz-disc\{[^}]*\}/) || [''])[0];
ok(/font-size:\s*13\.5px/.test(discRule), 'entry.css: نفس مقاس نص الفوتر (13.5px)');
ok(/color:color-mix\(in srgb,var\(--inv-ink\) 7[5-9]%/.test(discRule), 'entry.css: تباين زي نص الفوتر (مش باهت)');
const mob = (CSS.match(/@media \(max-width:640px\)\{\.dz-disc[^}]*\}[^}]*\}/) || [''])[0];
ok(/font-size:12\.5px/.test(mob), 'entry.css: الموبايل 12.5px (مش أقل من ١٢)');

// ---------- ٢ب) العلامة المائية ما تخانقش النص ----------
const dmark = (CSS.match(/\.dz-dmark\{[^}]*\}/) || [''])[0];
ok(dmark.length > 0, 'entry.css: العلامة المائية (dz-dmark) ليها قاعدة — مش صورة بحجمها الأصلي');
const wm = /width:\s*(\d+)px/.exec(dmark);
ok(wm && +wm[1] <= 40, 'entry.css: العلامة المائية مش أكبر من نص الفوتر', dmark);
ok(/max-width:none/.test(discRule) && /width:100%/.test(discRule), 'entry.css: نص الإخلاء بعرض الفوتر كامل', discRule);
ok(/\.dz-dwm\{[^}]*max-width/.test(CSS), 'entry.css: علامة الـprerender (dz-dwm) محدودة العرض');

// ---------- ٣) كل صفحات prerender ----------
const PDIR = path.join(ROOT, 'public/site-preview/prerender');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : (e.name.endsWith('.html') ? [path.join(d, e.name)] : []));
const pages = walk(PDIR);
let footPages = 0, bad = [];
for (const f of pages) {
  const h = fs.readFileSync(f, 'utf8');
  if (h.indexOf('class="dz-foot-bot"') < 0) continue; // صفحة مش من الـlayout ده (صفحات ٥٦٥ المولّدة)
  footPages++;
  const lang = (/<html[^>]*lang="([a-zA-Z-]+)"/.exec(h) || [, 'ar'])[1].toLowerCase();
  const want = lang.startsWith('en') ? EN : AR;
  const n = (h.match(/class="dz-disc"/g) || []).length;
  const i1 = h.indexOf('class="dz-disc"'), i2 = h.indexOf('class="dz-foot-bot"');
  if (n !== 1 || h.indexOf(want) < 0 || !(i1 > 0 && i2 > i1)) bad.push(path.relative(PDIR, f) + ' (n=' + n + ')');
}
ok(footPages >= 70, 'prerender: لاقى صفحات الـlayout', String(footPages));
ok(bad.length === 0, 'prerender: كل صفحة فيها الفقرة بلغتها قبل سطر الحقوق', bad.slice(0, 6).join(' · '));

// ---------- ٤) فوتر لوحة التحكم (app.js) ----------
const APP = rd('public/app.js');
const sf = APP.slice(APP.indexOf('function siteFoot('), APP.indexOf('function siteFoot(') + 9000);
ok(sf.indexOf('lx-disc') > 0, 'app.js siteFoot: الفقرة موجودة');
ok(sf.indexOf(AR) > 0, 'app.js siteFoot: النص العربي كامل');
ok(sf.indexOf("class: 'lx-disc'") < sf.indexOf("class: 'lx-copy'"), 'app.js siteFoot: الفقرة فوق سطر الحقوق');

// ---------- ٥) الصفحات السبعة المولّدة (بند ٥٦٥) ----------
const PAGES = ['cargo', 'heavy-transport-egypt', 'international', 'trucks', 'prices', 'routes', 'faq'];
const tmp = require('./_drill').mk('disc567-');
const run = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-site-pages.js')], { env: Object.assign({}, process.env, { SP_OUT: tmp }), encoding: 'utf8' });
ok(run.status === 0, 'مولّد الصفحات اشتغل', (run.stderr || '').slice(0, 200));
const badGen = [];
for (const p of PAGES) {
  let html = '';
  try { html = fs.readFileSync(path.join(tmp, p + '.html'), 'utf8'); } catch (e) { badGen.push(p + ' (مفيش ملف)'); continue; }
  const i1 = html.indexOf('class="lx-disc"'), i2 = html.indexOf('class="lx-copy"');
  if (html.indexOf(AR) < 0 || !(i1 > 0 && i2 > i1)) badGen.push(p);
}
ok(badGen.length === 0, 'المولّد: الفقرة فوق سطر الحقوق في السبعة', badGen.join(' · '));
const STYLE = rd('public/style.css');
ok(/\.lx-disc\{[^}]*font-size:13\.5px/.test(STYLE), 'style.css: مقاس نص الفوتر');
ok(/@media \(max-width:640px\)\{\.lx-disc\{font-size:12\.5px\}\}/.test(STYLE), 'style.css: الموبايل 12.5px');

// ---------- ٦) عرض السعر المطبوع (بند ٤١٩) ----------
const SQ = rd('public/snt-quote.html');
ok(SQ.indexOf('class="q-disc"') > 0 && SQ.indexOf(AR) > 0, 'snt-quote: الفقرة تحت الإجمالي');
ok(SQ.indexOf('class="q-disc"') > SQ.indexOf('class="note">جميع الأسعار'), 'snt-quote: تحت سطر الإجمالي مباشرة');
ok(/\.q-disc \{[^}]*font-size: 12px/.test(SQ), 'snt-quote: 12px (مش أصغر)');

// ---------- ٧) بند ٤٥٥: عنوان واحد في الـbundle ----------
const TITLE = 'ديزل | وسيط شحن للبضائع في مصر';
ok(ENTRY.indexOf('`${W[0]} | ' + esc('وسيط شحن للبضائع في مصر') + '`') > 0, 'entry.js: عنوان الرئيسية «' + TITLE + '»');
ok(ENTRY.indexOf('\\u062C\\u0627\\u0645\\u0628\\u0648 \\u0648\\u062A\\u0631\\u064A\\u0644\\u0627 \\u0648\\u0644\\u0648\\u0628\\u062F`') < 0, 'entry.js: العنوان القديم (جامبو وتريلا ولوبد) اتشال');
ok(rd('public/site-preview/prerender/ar.html').indexOf('<title>' + TITLE + '</title>') > 0, 'prerender/ar.html: نفس العنوان');

try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
console.log(fails ? '\nFAILED 567 — ' + fails + '/' + checks + ' فحص' : '\nOK 567 — ' + checks + '/' + checks + ' فحص: الفقرة في كل فوتر بنصها المعتمد');
process.exit(fails ? 1 : 0);
