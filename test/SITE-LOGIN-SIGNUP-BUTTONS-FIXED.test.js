'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — بند SITE-LOGIN-SIGNUP-BUTTONS-FIXED:
// أزرار الدخول/التسجيل في صفحات الموقع كانت على مسار ميت (dashboard.diziel.app/#login) — لازم كلها على index.html#login|#signup.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const N = require('./_named')('SITE-LOGIN-SIGNUP-BUTTONS-FIXED');
const dir = path.join(ROOT, 'public');
const html = fs.readdirSync(dir).filter((f) => f.endsWith('.html'));
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');

const deadHash = html.filter((f) => /dashboard\.diziel\.app\/#(login|signup)/.test(read(f)));
N.ok(deadHash.length === 0, '١) مفيش صفحة على المسار الميت dashboard.diziel.app/#login|#signup', deadHash.join(', '));
const crossHost = html.filter((f) => /dashboard\.diziel\.app\/index\.html#(login|signup)/.test(read(f)));
N.ok(crossHost.length === 0, '٢) مفيش صفحة بتخرج الزائر لهوست تاني للتسجيل/الدخول', crossHost.join(', '));
const onIndex = html.filter((f) => /href="\/index\.html#(login|signup)"/.test(read(f)));
// 2026-12-31: الصفحات السبعة بقت من seo.js، فالثابت في الشجرة بقى 404 وhow-we-work
N.ok(onIndex.length >= 2, '٣) صفحات الموقع الثابتة بتحوّل على /index.html#login|#signup', onIndex.length + ' صفحة: ' + onIndex.slice(0, 6).join(', '));
const seo = fs.readFileSync(path.join(ROOT, 'seo.js'), 'utf8');
N.ok(!/dashboard\.diziel\.app\/(index\.html)?#(login|signup)/.test(seo), '٣ب) seo.js (اللي بيخدم الصفحات) مالوش مسار دخول ميت');
N.ok(onIndex.indexOf('404.html') >= 0 || onIndex.indexOf('cargo.html') >= 0, '٤) صفحات الهبوط الأساسية (404/cargo) ضمن اللي اتصلحت');
N.ok(fs.existsSync(path.join(dir, 'index.html')), '٥) public/index.html موجود');
const app = fs.readFileSync(path.join(dir, 'app.js'), 'utf8');
N.ok(/if \(location\.hash === '#login'\) return showLogin\(\);/.test(app) && /if \(location\.hash === '#signup'\) return showSignup\('client'\);/.test(app), '٦) [بنيوي] التطبيق بيفتح الدخول/التسجيل من الهاش #login و#signup');
N.ok(/function siteEntryState\(hash\)/.test(app) && /siteEntryState\('#signup'\)/.test(app), '٧) [بنيوي] فتح التسجيل بيسجل الحالة في الهاش (رابط قابل للمشاركة والرجوع)');
N.done();
