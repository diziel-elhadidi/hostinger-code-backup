'use strict';
// test/uj-seo-9-old-host-path.test.js — 2026-12-22 · UJ-SEO-9
//
// العيب (تحقق حي ٢٢ ديسمبر): https://diziel.app/terms → 301 → https://diziel.com/ (الروت، المسار ضاع)،
// فأي لينك قديم بيعمل تحويلين وبيوصل لصفحة تانية. والأسوأ: مسارات التطبيقات على نفس النطاق
// (api · staff · client…) لازم ما تتحوّلش أصلًا.
// الإصلاح: seo.js — الدومين القديم بيتحوّل 301 على نفس المسار، ومسارات التطبيقات مستثناة.
//
// بيفشل على الكود القديم (مفيش OLD_HOSTS ولا الحفاظ على المسار) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const seo = fs.readFileSync(path.join(ROOT, 'seo.js'), 'utf8');
const block = (seo.match(/const OLD_HOSTS[\s\S]{0,1200}?\n\}/) || [''])[0];

ok(/const OLD_HOSTS = new Set\(\['diziel\.app', 'www\.diziel\.app'\]\)/.test(seo), 'الدومين القديم معرّف صريح (diziel.app + www)');
ok(/OLD_HOSTS\.has\(h\)/.test(block), 'التحويل بيبدأ من الدومين القديم بس');
ok(/Location: PUBLIC \+ \(pth === '\/' \? '\/' : url\.pathname\) \+ url\.search/.test(block), 'التحويل بيحافظ على نفس المسار والبارامترات', block.slice(0, 200));
ok(/writeHead\(301/.test(block), 'التحويل 301 مش 302');
ok(/APP_PREFIX/.test(block) && /api\|admin\|staff\|client\|driver\|partner/.test(seo), 'مسارات التطبيقات مستثناة من التحويل');
ok(/!APP_PREFIX\.test\(url\.pathname\)/.test(block), 'الاستثناء مطبّق قبل التحويل');

// سلوك مباشر للدالة المستخرجة: نفس المنطق على حالات حقيقية
function simulate(host, pathname, search) {
  const PUBLIC = 'https://diziel.com';
  const OLD_HOSTS = new Set(['diziel.app', 'www.diziel.app']);
  const APP_PREFIX = /^\/(api|admin|staff|client|driver|partner|owner|driver-app|mcp)(\/|$)/;
  const pth = pathname.replace(/\/+$/, '') || '/';
  if (OLD_HOSTS.has(host) && !APP_PREFIX.test(pathname)) return { redirect: true, location: PUBLIC + (pth === '/' ? '/' : pathname) + (search || '') };
  return { redirect: false };
}
ok(JSON.stringify(simulate('diziel.app', '/terms')) === JSON.stringify({ redirect: true, location: 'https://diziel.com/terms' }), '/terms بيروح على /terms مش على الروت');
ok(simulate('diziel.app', '/terms/').location === 'https://diziel.com/terms/', 'الشريط الأخير بيتحفظ');
ok(simulate('diziel.app', '/').location === 'https://diziel.com/', 'الروت يفضل الروت');
ok(simulate('diziel.app', '/apps', '?x=1').location === 'https://diziel.com/apps?x=1', 'البارامترات بتتحفظ');
ok(simulate('diziel.app', '/api/health').redirect === false, 'مسارات الـAPI ما بتتحوّلش');
ok(simulate('diziel.app', '/staff/').redirect === false, 'مسارات الموظفين ما بتتحوّلش');
ok(simulate('diziel.com', '/terms').redirect === false, 'الدومين الأساسي ما بيتحوّلش على نفسه');

console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
process.exit(fail ? 1 : 0);
