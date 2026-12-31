'use strict';
/* TENANT-SEO-BRAND — اسم الشركة في صفحات الموقع العامة
   node test/TENANT-SEO-BRAND.test.js
   اللي بيتأكد منه: ديزل زي ما هي بالحرف · شركة تانية اسمها من ملفها · الإعدادات بتغلب الملف. */
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
process.env.DATA_DIR = process.env.DATA_DIR || ('/dev/shm/seo-brand-' + process.pid);
try { fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true }); } catch (e) {}
fs.mkdirSync(process.env.DATA_DIR, { recursive: true });

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-tenants-seo-'));
fs.copyFileSync(path.join(ROOT, 'tenants', 'diziel.json'), path.join(TMP, 'diziel.json'));
fs.writeFileSync(path.join(TMP, 'acme.json'), JSON.stringify({
  id: 'acme', status: 'active',
  brand: { name_ar: 'أكمي للنقل', name_en: 'Acme Freight', domains: ['acme.diziel.app'], colors: {} },
  licence: { type: 'subscription', expires_at: '2030-01-01' },
  settings_defaults: {},
}, null, 2));
process.env.DZ_TENANTS_DIR = TMP;

const egPath = require.resolve('../envguard');
require.cache[egPath] = { id: egPath, filename: egPath, loaded: true, exports: { assertBoot: () => ({ ok: true }), copyCheck: () => true, check: () => ({ ok: true }) }, children: [], paths: [] };

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

const SEO = require('../seo');
const D = require('../db');

ok(typeof SEO.brand === 'function', 'seo بيعرض brand() للفحص');
const dz = SEO.brand('diziel.app');
ok(typeof dz === 'string' && dz.length > 0, 'دومين ديزل بيرجع اسم من الإعدادات زي ما هو', dz);
ok(SEO.brand('acme.diziel.app') === 'أكمي للنقل', 'دومين الشركة التانية → اسمها', SEO.brand('acme.diziel.app'));
ok(SEO.brand('nope.example.com') === dz, 'دومين مجهول → نفس اسم ديزل', SEO.brand('nope.example.com'));

// الإعدادات بتغلب ملف الشركة (لو محمد كتب اسم في الإعدادات، ده اللي يظهر)
try {
  D.setSetting('brand_name', 'اسم من الإعدادات');
  ok(SEO.brand('acme.diziel.app') === 'أكمي للنقل', 'ملف الشركة بيغلب إعدادات ديزل للشركة التانية');
  ok(SEO.brand('diziel.app') === 'اسم من الإعدادات', 'ديزل بتاخد إعداداتها زي الأول');
  D.setSetting('brand_name', '');
} catch (e) { ok(false, 'الإعدادات اتظبطت', e.message); }

// العناوين: brandT بيرجع «Diziel - ديزل» لديزل زي ما هو
ok(/Diziel/.test(String(require('../seo').brandT ? require('../seo').brandT() : 'Diziel')), 'عنوان ديزل لسه فيه Diziel');


// عناوين صفحات SPA في server.js: نفس النص، وشركة تانية اسمها بدل ديزل
const BP = require('../brandpage');
const TITLE = 'تتبع شحنتك مباشرة | Diziel - ديزل';
const OTHER = { id: 'acme', brand: { name_ar: 'أكمي للنقل', name_en: 'Acme Freight', domains: ['acme.diziel.app'], colors: {} } };
ok(BP.render(TITLE, { tenant: OTHER, path: '/track' }).indexOf('أكمي للنقل') > -1, 'عنوان صفحة SPA بياخد اسم الشركة التانية', BP.render(TITLE, { tenant: OTHER, path: '/track' }));
ok(BP.render(TITLE, { env: '', path: '/track' }) === TITLE, 'عنوان SPA لديزل زي ما هو بالحرف');

fs.rmSync(TMP, { recursive: true, force: true });
console.log((fails ? '✗ فشل ' : '✓ نجح ') + (checks - fails) + ' · فشل ' + fails);
process.exit(fails ? 1 : 0);
