'use strict';
// ============================================================================
// test/GUIDE-SITE-NAV.test.cjs — ٢ يناير ٢٠٢٧ · محمد عبر main
//   «المستخدم بيدخل الدليل ومش لاقي طريقة يرجع منها للموقع.»
//   المفحوص: صفحة الدليل الحقيقية (public/guide/index.html) في DOM — الشريط موجود،
//   بنفس لينكات الموقع وترتيبه (مأخوذة من diziel.com الشغال)، وزرار رجوع بيوصل للموقع.
//   التشغيل: node test/GUIDE-SITE-NAV.test.cjs
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const { JSDOM } = require('jsdom');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'public', 'guide', 'index.html'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } };

const dom = new JSDOM(HTML, { url: 'https://diziel.com/guide/' });
const d = dom.window.document;

// ١) الشريط موجود
const bar = d.querySelector('.dz-sitebar');
ok(!!bar, '١) ★ شريط الموقع موجود جوه صفحة الدليل', !!bar);
const nav = d.querySelector('.dz-sitebar nav.dz-nav');
ok(!!nav, '٢) ★ فيه <nav> جوه الشريط', !!nav);
ok(nav && nav.getAttribute('aria-label') === 'التنقل', '٣) للشريط aria-label بلغة الصفحة', nav && nav.getAttribute('aria-label'));

// ٢) نفس بنود الموقع بنفس الترتيب (من diziel.com الشغال)
const LINKS = [
  ['الرئيسية', 'https://diziel.com/ar/#/ar'],
  ['الخدمات', 'https://diziel.com/ar/#/ar/services'],
  ['احسب السعر', 'https://diziel.com/ar/#/ar/estimate'],
  ['الشركاء', 'https://diziel.com/ar/#/ar/partners'],
  ['تتبّع شحنة', 'https://diziel.com/ar/#/ar/track'],
  ['التطبيقات', 'https://diziel.com/ar/#/ar/apps'],
  ['من نحن', 'https://diziel.com/ar/#/ar/about'],
  ['دليل الاستخدام', '/guide/'],
];
const got = nav ? [...nav.querySelectorAll('a')].map((a) => [String(a.textContent || '').trim(), a.getAttribute('href')]) : [];
ok(got.length === LINKS.length, '٤) ★ عدد البنود = عدد بنود الموقع (' + LINKS.length + ')', got);
ok(JSON.stringify(got) === JSON.stringify(LINKS), '٥) ★ نفس البنود ونفس الترتيب ونفس اللينكات', { got, want: LINKS });
ok(nav && nav.querySelector('a[aria-current="page"]') && /دليل الاستخدام/.test(nav.querySelector('a[aria-current="page"]').textContent), '٦) بند «دليل الاستخدام» معلّم إنه الصفحة الحالية', nav && nav.querySelector('a[aria-current="page"]').textContent);

// ٣) زرار رجوع فعّال
const back = d.querySelector('a.dz-back');
ok(!!back, '٧) ★ زرار الرجوع موجود', !!back);
ok(back && /^https:\/\/diziel\.com\/ar\//.test(back.getAttribute('href') || ''), '٨) ★ وبيوصل للموقع (مش # ولا جافاسكريبت)', back && back.getAttribute('href'));
ok(back && /رجوع/.test(String(back.textContent || '')), '٩) ونصه «رجوع»', back && back.textContent.trim());

// ٤) الشريط قبل المحتوى (ظاهر من أول الصفحة) ومش جوه مودال مخفي
const header = d.querySelector('header');
ok(bar && header && (bar.compareDocumentPosition(header) & 4) !== 0, '١٠) ★ الشريط قبل محتوى الدليل في الـDOM', null);
ok(bar && !bar.closest('[hidden],[style*="display:none"]'), '١١) الشريط مش مخفي', null);

console.log('\nGUIDE-SITE-NAV: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
