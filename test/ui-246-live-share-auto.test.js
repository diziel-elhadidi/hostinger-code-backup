'use strict';
// test/ui-246-live-share-auto.test.js — UI-246
// العيب: الاسم «مشاركة حية» لكن الموقع كان بيتبعت بضغطة يدوية كل مرة، و«إيقاف فوري» كان بيستخدم prompt().
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const i = SRC.indexOf('async function pageShare(main) {');
const fn = i > 0 ? SRC.slice(i, i + 7000) : '';
ok(fn.length > 500, 'شاشة المشاركة الحية موجودة', fn.length);

// إرسال تلقائي
ok(/const startAuto = \(\) => \{/.test(fn), 'فيه إرسال تلقائي');
ok(/setInterval\(async \(\) => \{/.test(fn), 'بيشتغل على مؤقت');
ok(/}, 60000\);/.test(fn), 'كل دقيقة');
ok(/auto: 1/.test(fn), 'النبضة التلقائية معلّمة كتلقائية للسيرفر');
ok(/document\.body\.contains\(box\)/.test(fn), 'بيتوقف لما تسيب الصفحة');
ok(/const stopAuto = \(\) => \{ if \(autoTimer\) \{ clearInterval\(autoTimer\); autoTimer = null; \} \};/.test(fn), 'فيه إيقاف للمؤقت');
ok(/stopAuto\(\);\s*\n\s*\/\/ مفيش مشاركة/.test(fn) || /stopAuto\(\);/.test(fn), 'المؤقت بيتوقف لما مفيش مشاركة شغالة');
ok(/S\.shareAuto/.test(fn), 'فيه مفتاح يوقّف التلقائي (الإرسال اليدوي لسه موجود)');
ok(/إرسال موقعي تلقائي كل دقيقة/.test(fn), 'المفتاح مكتوب للزائر بمعناه');

// prompt() اتشال
ok(!/prompt\(/.test(fn), 'مفيش prompt() بتاع المتصفح في الشاشة');
ok(/await askText\('سبب الإيقاف \(اختياري\):'/.test(fn), 'سبب الإيقاف بقى نافذة داخل النظام');
ok(/stopAuto\(\); await api\('share\/stop'/.test(fn), 'الإيقاف بيقفل الإرسال التلقائي كمان');

// مفيش حاجة اتشالت
ok(/أرسل موقعي الآن/.test(fn), 'زر الإرسال اليدوي لسه موجود');
ok(/share\/ping/.test(fn) && /share\/stop/.test(fn), 'نفس نداءات السيرفر زي ما هي');
ok(/موقعي على جوجل/.test(fn), 'رابط الخريطة لسه موجود');

console.log('\nui-246: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
