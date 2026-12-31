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
// ٣١ ديسمبر ٢٠٢٦ (TEST-103-EXPECTATION-STALE): الفحص كان بيقارن الملف المرفوع بمخرج المولّد بايت ببايت،
//   والفحوص بتدوّر على تحقق النموذج جوه الـHTML. الاتنين بقوا غلط بعد CSP (سكربت الصفحة بقى
//   public/_inline/public--how-we-work-1.js) وبعد UI-195 (الزرار بيفتح واتساب مش إيميل).
//   القاعدة: أي فحص UI بيقرا الـHTML لازم يقرا _inline كمان — عبر test/_page.js.
const PAGEALL = require('./_page').readPage('public/how-we-work.html');

const tmp = require('./_drill').mk('hww103-');
const run = spawnSync(process.execPath, [GEN], { env: Object.assign({}, process.env, { SP_OUT: tmp }), encoding: 'utf8' });
ok(run.status === 0, 'المولّد اشتغل', (run.stderr || '').slice(0, 200));
let gen = '';
try { gen = fs.readFileSync(path.join(tmp, 'how-we-work.html'), 'utf8'); } catch (e) {}
ok(gen.length > 0, 'المولّد بيطلع how-we-work.html');
// بدل المقارنة بايت ببايت (مستحيلة بعد خطوة الـ_inline واللينكات المطلقة): كل ما المولّد بيعرّفه لازم يكون في الصفحة
{
  const ids = [...gen.matchAll(/id="(qf-[a-z]+)"/g)].map((m) => m[1]);
  const missing = ids.filter((id) => html.indexOf('id="' + id + '"') < 0);
  ok(ids.length >= 6 && missing.length === 0, 'كل حقول النموذج اللي المولّد بيعرّفها موجودة في الصفحة', missing.join(','));
}

ok(/<h1>[^<]*كيف نعمل معك/.test(html), 'عنوان الصفحة «كيف نعمل معك»');
ok((html.match(/class="sp-card"/g) || []).length >= 4, 'أربع خطوات');
ok(html.indexOf('السعر بيتقال قبل ما العربية تتحرك') > 0, 'التزام: السعر قبل التحرك');
ok(html.indexOf('ديزل وسيط نقل') > 0, 'صفة الوسيط مذكورة');   // PROD-NAME-DISCLAIMER: «مرخّص» اتشالت بأمر محمد

for (const id of ['qf-name', 'qf-phone', 'qf-co', 'qf-trucks', 'qf-cargo', 'qf-route']) {
  ok(html.indexOf('id="' + id + '"') > 0, 'حقل موجود: ' + id);
}
ok(/type="number"[^>]*min="1"[^>]*max="500"/.test(html), 'عدد الشاحنات من ١ لـ٥٠٠');
// UI-195 (قرار محمد ٢٥ ديسمبر): الزرار بيفتح واتساب، ولو مفيش رقم مضبوط بيرجع للإيميل — ومفيش رقم شخصي في الصفحة
ok(PAGEALL.indexOf('201000192313') === -1, 'مفيش رقم موبايل شخصي في الصفحة ولا سكربتها');
ok(html.indexOf('أرسل التأهيل على واتساب') > 0, 'الزرار مكتوب عليه واتساب');
ok(PAGEALL.indexOf('wa.me/') > 0, 'الإرسال بيفتح واتساب فعلًا');
ok(/mailto:info@diziel\.com/.test(PAGEALL), 'ولو مفيش رقم واتساب في الإعدادات بيرجع للإيميل (مش بيضحك على الزائر)');
ok(/name\.length<3/.test(PAGEALL), 'تحقق الاسم');
ok(/\^1\[0125\]\[0-9\]\{8\}\$/.test(PAGEALL), 'تحقق الموبايل المصري');
ok(/Number\(tr\)>=1&&Number\(tr\)<=500/.test(PAGEALL), 'تحقق عدد الشاحنات');
ok(PAGEALL.indexOf('مفيش بيانات بتتحفظ') > 0, 'الصفحة بتقول إن مفيش بيانات بتتحفظ');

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
