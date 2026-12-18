'use strict';
// ============================================================================
// بند ٢٤٩ — صفحة الهبوط (diziel.app) › رجوع الشكل غير المزدحم
//
// الصفحة الرئيسية بقت مكدسة: هيرو + كارت تتبع + إعلان + شريط ٤ أرقام + باند خريطة
// + باند ٣ صور + إعلان + كارت دعوة تطبيقات + أقسام + إعلان فوق الفوتر.
// الهدف: هيدر بسيط + هيرو + كارت التتبع السريع + صف الخدمات (بند ٢٥٠) + أقسام واضحة + فوتر.
//
// public/index.html هيكل بس (~5KB) والرندر من public/app.js، فالفحص هنا على دالة siteHome
// اللي بتبني الصفحة فعليًا — بنقرا جسم الدالة من المصدر ونشوف مكوّناتها بالترتيب.
//   node test/249-landing-uncluttered.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// جسم دالة بالاعتماد على توازن الأقواس — من أول { بعد ترويسة الدالة
function bodyOf(src, header) {
  const i = src.indexOf(header);
  if (i < 0) return null;
  const s = src.indexOf('{', i + header.length - 1);
  let depth = 0;
  for (let j = s; j < src.length; j++) {
    const ch = src[j];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return src.slice(s, j + 1); }
  }
  return null;
}

const home = bodyOf(APP, 'async function siteHome()');
ok(!!home, 'دالة siteHome موجودة في public/app.js');
ok(home.length > 500, 'جسم siteHome اتقرا كامل', home.length + ' حرف');

// ١) المكوّنات المطلوبة في الشكل غير المزدحم
ok(/siteTop\(pub\)/.test(home), 'الهيدر موجود (siteTop)');
ok(/dz-p1-hero/.test(home), 'الهيرو موجود (dz-p1-hero)');
ok(/dz-qtrack/.test(home), 'كارت التتبع السريع موجود (dz-qtrack)');
ok(/homeServicesRow\(\)/.test(home), 'صف الخدمات الواحد مركّب على الصفحة (بند ٢٥٠)');
ok(/landSections\(\)/.test(home), 'الأقسام الواضحة موجودة (landSections)');
ok(/siteFoot\(pub\)/.test(home), 'الفوتر موجود (siteFoot)');

// ٢) البلوكات المكدسة اللي كانت بتزوّد الازدحام اتشالت من الصفحة
const removed = [
  ['statsBar', 'شريط ٤ الأرقام'],
  ['mapHost', 'باند الخريطة'],
  ['photosBand', 'باند الـ٣ صور'],
  ['appsCta', 'كارت دعوة التطبيقات'],
  ['adSlot(', 'مساحات الإعلانات'],
  ['home-map-slot', 'حاوية الخريطة'],
  ['/api/public/stats', 'نداء الأرقام الحية']
];
for (const [needle, label] of removed) ok(home.indexOf(needle) < 0, 'اتشال من الصفحة: ' + label, needle);

// ٣) مفيش بلوكات مكدسة أكتر من ٣ أقسام بعد الهيرو (حماية من رجوع الازدحام)
const blocks = (home.match(/h\('section'/g) || []).length;
ok(blocks <= 3, 'عدد الأقسام اللي siteHome بيبنيها مباشرة ٣ أو أقل', blocks);

// ٤) الدوال المشالة من الصفحة لسه موجودة في الملف (مفيش حذف كود مستخدم في شاشات تانية)
for (const fn of ['function adSlot(', 'function liveMap(']) ok(APP.indexOf(fn) >= 0, 'الدالة لسه موجودة للمكان اللي بيستخدمها: ' + fn);

// ٥) الدوال اللي اتشالت من الصفحة مش بتتنادى من مكان تاني في siteHome
ok(!/photosBand|statsBar|appsCta|mapHost/.test(APP.slice(APP.indexOf('async function siteHome()'), APP.indexOf('async function siteTrackPage()'))), 'مفيش رجوع لاسم بلوك مشال جوه siteHome');

console.log(fails ? '\nFAILED 249 — ' + fails + ' فحص' : '\nOK 249 — كل الفحوصات نجحت');
process.exit(fails ? 1 : 0);
