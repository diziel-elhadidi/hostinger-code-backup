'use strict';
// ٣٠ ديسمبر ٢٠٢٦ — بند «كل كلمة ليها ترجمة عربي وإنجليزي» (مدقق النصوص):
//   (١) زر اللغة كان بيقلب lang/dir لـen/ltr والنصوص عربي بالكامل ⇒ اتجاه إنجليزي ونص عربي.
//   (٢) صفحة الدخول إنجليزي كاملة وصفحات الحمولات/الأسعار/الأسئلة عربي كامل في نفس الوضع ⇒ تغطية جزئية.
//   القاعدة اللي اتنفذت: الصفحة إما كلها باللغة المختارة أو ترجع عربي بالكامل — مفيش صفحة نصها إنجليزي ونصها عربي.
const N = require('./_named')('I18N-ALL-OR-NOTHING');
const idx = N.read('public/index.html');
const en = N.read('public/i18n-en.js');
const app = N.read('public/app.js');

N.ok(/function hasEn\(\)/.test(idx), '١) التبديل بيسأل الأول: الصفحة دي ليها ترجمة؟');
N.ok(/if\(l==='en'&&!hasEn\(\)\)l='ar';/.test(idx), '٢) صفحة من غير ترجمة ⇒ تفضل عربي (مفيش قلب اتجاه مع نص عربي)');
N.ok(/if\(!hasEn\(\)\)return;   \/\/ صفحة من غير ترجمة: مفيش زر لغة خالص/.test(idx), '٣) وصفحة من غير ترجمة مابيظهرلهاش زر لغة أصلاً');
N.ok(/data-i18n/.test(idx) && /__dzI18N===false/.test(idx), '٤) الصفحة تقدر تعلن إنها عربي بالكامل (data-i18n="off" أو __dzI18N=false)');

const PAGES = ['faq.html', 'cargo.html', 'prices.html', 'trucks.html', 'routes.html', 'international.html', 'heavy-transport-egypt.html', 'how-we-work.html', 'partners.html', 'report.html', 'share.html', 'verify.html', '404.html', 'offline.html', 'join.html'];
const missing = PAGES.filter((f) => !/data-i18n="off"/.test(N.read('public/' + f)));
N.ok(missing.length === 0, '٥) كل صفحات الموقع العربي بالكامل معلّمة data-i18n="off"', missing);

N.ok(/"متابعة":"Continue",/.test(en), '٦) زر «متابعة» في الإنجليزي = Continue (مش Follow-up — ترجمة حرفية غلط)');
N.ok(!/"متابعة":"Follow-up"/.test(en), '٧) مفيش «Follow-up» كترجمة لـ«متابعة» تاني');
N.ok(!/اصبح وكيل/.test(app) && !/اصبح وكيل/.test(N.read('public/agent-join.js')), '٨) «أصبح وكيل ديزل» بالهمزة (كانت «اصبح»)');

// صفحة الدخول (التطبيق) عندها ترجمة كاملة — ماتتحطش عليها علامة «عربي بس»
const idxTag = (N.read('public/index.html').match(/<html\b[^>]*>/) || [''])[0];
N.ok(idxTag.length > 0 && !/data-i18n="off"/.test(idxTag), '٩) شل التطبيق/الدخول مش متعلّم إنه عربي بس (عنده ترجمة)', idxTag);
N.ok(/function setLang\(l\)/.test(app) && /'en', 'EN', 'English'/.test(app), '١٠) تبديل اللغة في التطبيق لسه بيحفظ الاختيار ويطبّقه');

N.done();
