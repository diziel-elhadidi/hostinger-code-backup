'use strict';
// test/public-links-404.test.cjs — PUBLIC-LINK-404-W-TOKEN-PORTAL (٢٥ ديسمبر ٢٠٢٦).
// العيب: رابطين عامين بيرجّعوا 404 — /w/<token> و/portal. الشاشتين موجودة، والناقص مسار.
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_ujops');
const t = H.harness();
const srv = H.read('server.js');

// ١) /portal — كان ٤٠٤، والبوابة الويب للعميل موجودة في public/app/client
const portalRoute = /pth === '\/portal'[\s\S]{0,200}Location: '\/app\/client\/'/.test(srv);
t.ok(portalRoute, 'مسار /portal بقى بيحوّل على بوابة العميل /app/client/ بدل ٤٠٤', '');
t.ok(fs.existsSync(path.join(__dirname, '..', 'public', 'app', 'client', 'index.html')), 'صفحة بوابة العميل موجودة فعلًا (public/app/client/index.html)', '');

// ٢) /w/<token> — المسار بيخدم صفحة التتبع العامة، والملف موجود
const wRoute = /\/\^\\\/w\\\/\[A-Za-z0-9_-\]\{24,64\}/.test(srv) || /pth\)\)\s*\{\s*\/\/ 2026-12-08: صفحة تتبع/.test(srv) || /trackpub\.html/.test(srv);
t.ok(wRoute, 'مسار /w/<token> موجود في server.js', '');
t.ok(fs.existsSync(path.join(__dirname, '..', 'private', 'trackpub.html')), 'صفحة التتبع العامة موجودة (private/trackpub.html)', '');

// ٣) MANAGER-SCREEN-404 — الملف موجود ومتسجل في صفحات الستاف
t.ok(fs.existsSync(path.join(__dirname, '..', 'private', 'manager', 'index.html')), 'شاشة المدير موجودة (private/manager/index.html)', '');
t.ok(/'\/manager\/index\.html': 1/.test(srv), 'شاشة المدير متسجلة في صفحات الستاف المحمية (PRIV_PAGES)', '');

// ٤) OWNER-HUB-SCREEN-EMPTY — الشاشة موجودة والـiframe بيحمّلها
t.ok(fs.existsSync(path.join(__dirname, '..', 'public', 'owner-hub', 'index.html')), 'صفحة مركز الملاك موجودة (public/owner-hub/index.html)', '');
t.ok(/iframe'?\s*,\s*\{\s*src: '\/owner-hub\/'/.test(H.read('public/app.js')) || /src:'\/owner-hub\/'/.test(H.read('public/app.js')), 'شاشة #/owner-hub بتحمّل الصفحة في iframe', '');

// ٥) PROJECTS-SCREEN-STUCK-LOADING — مفيش انتظار مفتوح لنداء المهام
const app = H.read('public/app.js');
const proj = app.slice(app.indexOf('async function pageProjects'), app.indexOf('async function pageProjects') + 900);
t.ok(/Promise\.race\(\[api\('tasks'\)/.test(proj), 'شاشة المشاريع بتحط مهلة على نداء المهام (مش استناه للأبد)', '');
t.done();
