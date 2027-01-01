'use strict';
// BROWSER-LANG-NOT-DETECTED — لغة المتصفح كانت مش بتتقرأ: ?lang ثم كوكي dz_lang ثم Accept-Language.
const DIR = require('./_drill').mk('p03blang-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03blang');
const D = H.D;
const HM = require('../htmlmsg');

const page = (req) => HM.msgPage(req, { titleAr: 'عنوان عربي', titleEn: 'English title', bodyAr: 'محتوى', bodyEn: 'content' });

const en = page({ url: '/x', headers: { 'accept-language': 'en-US,en;q=0.9' } });
H.ok(/dir="ltr"/.test(en) && /English title/.test(en), 'BROWSER-LANG-NOT-DETECTED: Accept-Language: en بيعرض الصفحة إنجليزي واتجاه ltr', en.slice(0, 120));

const ar = page({ url: '/x', headers: { 'accept-language': 'ar-EG,ar;q=0.9' } });
H.ok(/dir="rtl"/.test(ar) && /عنوان عربي/.test(ar), 'BROWSER-LANG-NOT-DETECTED: Accept-Language: ar بيعرض عربي rtl');

const forced = page({ url: '/x?lang=en', headers: { 'accept-language': 'ar-EG', cookie: 'dz_lang=ar' } });
H.ok(/English title/.test(forced), 'BROWSER-LANG-NOT-DETECTED: ?lang=en بيغلب الكوكي والمتصفح');

const cookieWins = page({ url: '/x', headers: { 'accept-language': 'en-US', cookie: 'dz_lang=ar' } });
H.ok(/عنوان عربي/.test(cookieWins), 'BROWSER-LANG-NOT-DETECTED: كوكي dz_lang=ar بيغلب Accept-Language (اختيار المستخدم أهم)');

(async () => {
  const r = await H.call('GET', '/download', { headers: { 'accept-language': 'en-US,en;q=0.9' } });
  const b = String(r.body || '');
  H.ok(r.status === 200, 'BROWSER-LANG-NOT-DETECTED: /download بيرجع ٢٠٠', r.status);
  H.ok(/dir="ltr"|lang="en"/i.test(b), 'BROWSER-LANG-NOT-DETECTED: صفحة التحميل بتطلع إنجليزي لمتصفح إنجليزي', b.slice(0, 160));
  H.done();
})();
