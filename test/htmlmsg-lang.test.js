'use strict';
// ============================================================================
// test/htmlmsg-lang.test.js — صفحات الرسائل HTML بلغة الزائر (بند تدقيق النصوص ٣)
//   كانت عربي بس: «محتاج تسجيل دخول» · «النسخة التجريبية» · «البوليصة غير جاهزة» · SSO
//   node test/htmlmsg-lang.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const { msgPage, langOf } = require('../htmlmsg');

// ---------- ١) اختيار اللغة ----------
ok(langOf({ url: '/x?lang=en' }) === 'en', '?lang=en بيفرض الإنجليزي');
ok(langOf({ url: '/x?lang=ar', headers: { 'accept-language': 'en-US,en;q=0.9' } }) === 'ar', '?lang=ar بيغلب هيدر المتصفح');
ok(langOf({ url: '/x', headers: { cookie: 'a=1; dz_lang=en' } }) === 'en', 'كوكي dz_lang=en');
ok(langOf({ url: '/x', headers: { 'accept-language': 'en-GB,en;q=0.9,ar;q=0.8' } }) === 'en', 'Accept-Language إنجليزي أول');
ok(langOf({ url: '/x', headers: { 'accept-language': 'ar-EG,ar;q=0.9' } }) === 'ar', 'Accept-Language عربي');
ok(langOf({ url: '/x' }) === 'ar', 'من غير أي إشارة: عربي (الافتراضي)');

// ---------- ٢) الصفحة نفسها ----------
const en = msgPage({ url: '/x?lang=en' }, { titleAr: 'محتاج تسجيل دخول', titleEn: 'Sign in required', bodyAr: 'سجّل الدخول الأول.', bodyEn: 'Please sign in first.' });
ok(/dir="ltr"/.test(en) && /lang="en"/.test(en), 'الإنجليزي: اتجاه LTR ولغة en', en.slice(0, 60));
ok(/Sign in required/.test(en) && !/محتاج تسجيل دخول/.test(en), 'الإنجليزي: العنوان إنجليزي ومفيش عربي');
ok(/Please sign in first/.test(en), 'الإنجليزي: النص إنجليزي');
const ar = msgPage({ url: '/x' }, { titleAr: 'محتاج تسجيل دخول', titleEn: 'Sign in required', bodyAr: 'سجّل الدخول الأول.', bodyEn: 'Please sign in first.' });
ok(/dir="rtl"/.test(ar) && /lang="ar"/.test(ar), 'العربي: اتجاه RTL ولغة ar');
ok(/محتاج تسجيل دخول/.test(ar) && !/Sign in required/.test(ar), 'العربي: العنوان عربي');
const fallback = msgPage({ url: '/x?lang=en' }, { titleAr: 'عنوان', bodyAr: 'نص' });
ok(/عنوان/.test(fallback) && /نص/.test(fallback), 'لو مفيش إنجليزي: بيرجع العربي (مش صفحة فاضية)');
const esc = msgPage({ url: '/x' }, { titleAr: 'a<b>', bodyAr: 'x' });
ok(/a&lt;b&gt;/.test(esc), 'العنوان بيتعمله escape');

// ---------- ٣) المواضع اتحولت ----------
const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const portal = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
ok(/require\('\.\/htmlmsg'\)/.test(server), 'server.js بيستورد msgPage');
ok((server.match(/msgPage\(req, /g) || []).length >= 6, 'server.js: ٦ صفحات على الأقل بقت msgPage', 'العدد: ' + (server.match(/msgPage\(req, /g) || []).length);
ok(/msgPage\(req, \{ titleAr: 'البوليصة غير جاهزة'/.test(portal), 'portal.js: صفحة البوليصة غير جاهزة بقت بلغة الزائر');
const arOnly = [];
for (const f of ['server.js', 'portal.js']) {
  fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').forEach((ln, i) => {
    if (/res\.end\('<!doctype html/.test(ln) && /[\u0600-\u06FF]/.test(ln)) arOnly.push(f + ':' + (i + 1));
  });
}
ok(arOnly.length === 0, 'مفيش صفحة HTML عربي-بس لسه بتتبعت بـres.end مباشرة', arOnly.slice(0, 4).join(' · '));

console.log(fails ? `\n${fails} فشل` : '\nكله نجح');
process.exit(fails ? 1 : 0);
