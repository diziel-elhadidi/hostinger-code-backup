'use strict';
// ============================================================================
// بند ١٠٣ — صفحة «كيف نعمل معك» + نموذج التأهيل
//   node test/103-how-we-work.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

const ROOT = path.join(__dirname, '..');
const PAGE = path.join(ROOT, 'public', 'how-we-work.html');
const GEN = path.join(ROOT, 'scripts', 'build-site-pages.js');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const SERVER = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

ok(fs.existsSync(PAGE), 'الصفحة موجودة: public/how-we-work.html');
const html = fs.existsSync(PAGE) ? fs.readFileSync(PAGE, 'utf8') : '';

const tmp = require('./_drill').mk('hww103-');
const run = spawnSync(process.execPath, [GEN], { env: Object.assign({}, process.env, { SP_OUT: tmp }), encoding: 'utf8' });
ok(run.status === 0, 'المولّد اشتغل', (run.stderr || '').slice(0, 200));
let gen = '';
try { gen = fs.readFileSync(path.join(tmp, 'how-we-work.html'), 'utf8'); } catch (e) {}
ok(gen.length > 0, 'المولّد بيطلع how-we-work.html');
// 2027-01-01 (أمر main): مقارنة المولّد بالملف المرفوع بتتجاهل **سطر سنة الفوتر** بس.
// السبب: المولّد بياخد السنة من التاريخ الحالي، فأول يناير كل صفحة مولّدة بتختلف سطر واحد
// (© 2026 ⇒ © 2027) والتيست بيقع لوحده من غير ما يكون فيه عيب. القرار: التيست يحمي المحتوى،
// وسنة الفوتر تتجدّد في نشرة (قرار محمد) — مش تعديل بالإيد. أي فرق تاني في الصفحة لسه بيفشّل.
const stripYear = (x) => String(x || '').replace(/©\s*\d{4}/g, '© YYYY');
ok(stripYear(gen) === stripYear(html), 'الملف المرفوع مطابق للمولّد (مفيش تعديل بالإيد) — سنة الفوتر مستثناة', (() => { const a = stripYear(gen), b = stripYear(html); if (a === b) return ''; let i = 0; while (i < a.length && a[i] === b[i]) i++; return 'أول فرق عند حرف ' + i + ': ' + JSON.stringify(b.slice(i, i + 60)) + ' ≠ ' + JSON.stringify(a.slice(i, i + 60)); })());

ok(/<h1>[^<]*كيف نعمل معك/.test(html), 'عنوان الصفحة «كيف نعمل معك»');
ok((html.match(/class="sp-card"/g) || []).length >= 4, 'أربع خطوات');
ok(html.indexOf('السعر بيتقال قبل ما العربية تتحرك') > 0, 'التزام: السعر قبل التحرك');
ok(html.indexOf('ديزل وسيط نقل') > 0, 'صفة الوسيط مذكورة');   // PROD-NAME-DISCLAIMER: «مرخّص» اتشالت بأمر محمد

for (const id of ['qf-name', 'qf-phone', 'qf-co', 'qf-trucks', 'qf-cargo', 'qf-route']) {
  ok(html.indexOf('id="' + id + '"') > 0, 'حقل موجود: ' + id);
}
ok(/type="number"[^>]*min="1"[^>]*max="500"/.test(html), 'عدد الشاحنات من ١ لـ٥٠٠');
ok(html.indexOf('201000192313') === -1 && html.indexOf('mailto:info@diziel.com') > 0, 'الإرسال بيفتح الإيميل — ومفيش رقم شخصي');
ok(/name\.length<3/.test(html), 'تحقق الاسم');
ok(/\^1\[0125\]\[0-9\]\{8\}\$/.test(html), 'تحقق الموبايل المصري');
ok(/Number\(tr\)>=1&&Number\(tr\)<=500/.test(html), 'تحقق عدد الشاحنات');
ok(html.indexOf('مفيش بيانات بتتحفظ على الموقع') > 0, 'الصفحة بتقول إن مفيش بيانات بتتحفظ');

for (const w of ['أسطول', 'شاحناتنا', 'أسرع', 'خلال ٢٤', 'أرخص']) {
  ok(html.indexOf(w) < 0, 'مفيش «' + w + '»');
}

ok(html.indexOf('href="/how-we-work"') > 0, 'لينك الصفحة في فوتر الصفحات المولّدة');
ok(APP.indexOf('/how-we-work') > 0, 'لينك الصفحة في فوتر لوحة التحكم');
ok(/pth === '\/how-we-work' \? '\/how-we-work\.html'/.test(SERVER), 'السيرفر بيوصل /how-we-work على الملف');
ok(SERVER.indexOf("'/how-we-work.html'") > 0, 'الملف مسموح في قايمة الصفحات العامة');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'site-pages.css'), 'utf8');
ok(/\.sp-qf\{/.test(CSS), 'CSS النموذج موجود');

try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
console.log(fails ? '\nFAILED 103 — ' + fails + '/' + checks : '\nOK 103 — ' + checks + '/' + checks + ' فحص: صفحة كيف نعمل معك + نموذج التأهيل');
process.exit(fails ? 1 : 0);
