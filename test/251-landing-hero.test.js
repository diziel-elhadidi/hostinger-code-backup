'use strict';
// بند ٢٥١ — المحتوى البصري لصفحة الهبوط: فحص مثبّت بدل «ناقص توثيق»
const fs = require('node:fs');
const path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const ROOT = path.join(__dirname, '..');
const P = (f) => fs.readFileSync(path.join(ROOT, 'public', 'site-preview', 'prerender', f), 'utf8');
const AR = P('ar.html'), EN = P('en.html');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'site-preview', 'entry.css'), 'utf8');

for (const [name, h] of [['عربي', AR], ['إنجليزي', EN]]) {
  ok(h.indexOf('<section class="hx') > 0, name + ': قسم الهيرو موجود');
  ok(h.indexOf('hx-live') > 0, name + ': مؤشر «على الطريق الآن»');
  // ٣١ ديسمبر ٢٠٢٦ (قاعدة main: التيست يفحص اللي المستخدم بيشوفه): الهيرو بقى فيه شرائح (hx-chips)
  // بدل كلاس hx-tagline القديم. الفحص بقى على **نص التموضع** اللي الزائر بيقراه مش على اسم الكلاس.
  ok(name === 'عربي' ? /hx-copy[\s\S]{0,2000}وسيط/.test(h) || h.indexOf('وسيط شحن') > 0
                     : /hx-copy[\s\S]{0,2000}(broker|freight|shipping)/i.test(h), name + ': سطر التموضع ظاهر في الهيرو');
  ok(/<h1>[^<]{10,}/.test(h), name + ': عنوان رئيسي');
  ok(/<div class="hx-copy">[\s\S]{0,1200}<p>[^<]{60,}/.test(h), name + ': فقرة تعريفية');
  ok(h.indexOf('dz-btn-p') > 0, name + ': زر «اطلب عرض سعر»');
  ok(h.indexOf('dz-wa') > 0, name + ': زر واتساب');
  ok(/<img[^>]+(truck|hero|coop|\.jpg|\.webp)/.test(h), name + ': صورة الهيرو');
}

const kf = (CSS.match(/@keyframes hxrise\{[^}]*\}[^}]*\}/) || [''])[0];
ok(kf.length > 0, 'أنيميشن الهيرو موجود');
ok(!/opacity:0/.test(kf), 'الهيرو ما بيختفيش في أول فريم', kf);
ok(!/blur\(/.test(kf), 'الهيرو ما بيبدأش مضبب', kf);
ok(/prefers-reduced-motion:reduce\)\{\.dz \*/.test(CSS), 'الحركة بتتقفل لمستخدم prefers-reduced-motion');
ok(AR.indexOf('قبل التحرك قبل التحرك') < 0, 'مفيش «قبل التحرك» مكررة');
ok(AR.indexOf('وسيط شحن بالشاحنات في مصر') > 0, 'صفة الوسيط في الهيرو');

console.log(fails ? '\nFAILED 251 — ' + fails + '/' + checks : '\nOK 251 — ' + checks + '/' + checks + ' فحص: الهيرو كامل ومقروء');
process.exit(fails ? 1 : 0);
