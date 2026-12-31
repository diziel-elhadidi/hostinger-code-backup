// SITE-PREVIEW-V1-REMOVED (٣١ ديسمبر ٢٠٢٦): مجلد public/site-preview-v1 اتشال بقرار main.
// المسار اتغيّر من site-preview-v1 لـsite-preview — نفس الفحوص.
'use strict';
// uj-seo-4-sharp.test.js — UJ-SEO-4 «خريطة الموقع وrobots»: خريطة كاملة لكل صفحات الموقع على الدومين الرسمي،
// وrobots بيسمح بالزحف ويشاور على نفس الخريطة.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));




const done = () => { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(fail ? 1 : 0); };
const SM = path.join(ROOT, 'public/site-preview/sitemap.xml'), RB = path.join(ROOT, 'public/site-preview/robots.txt');
ok(fs.existsSync(SM), 'فيه sitemap.xml', SM);
ok(fs.existsSync(RB), 'وفيه robots.txt', RB);
const sm = fs.readFileSync(SM, 'utf8');
ok(/^<\?xml/.test(sm.trim()) && /<urlset/.test(sm), 'الخريطة XML صحيحة (urlset)');
const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
ok(locs.length >= 50, 'الخريطة فيها ٥٠+ صفحة', locs.length);
ok(locs.every((u) => u.startsWith('https://diziel.app/')), 'كل الروابط على https://diziel.app', locs.filter((u) => !u.startsWith('https://diziel.app/')).slice(0, 3));
ok(new Set(locs).size === locs.length, 'مفيش رابط مكرر', locs.length - new Set(locs).size);
ok(locs.includes('https://diziel.app/ar') && locs.some((u) => /\/ar\/cargo\//.test(u)), 'وفيها الرئيسية وصفحات البضائع', locs.slice(0, 3));
const rb = fs.readFileSync(RB, 'utf8');
ok(/User-agent:\s*\*/.test(rb) && /Allow:\s*\//.test(rb), 'robots بيسمح بالزحف', rb.trim().split('\n').slice(0, 3));
ok(/Sitemap:\s*https:\/\/diziel\.app\/sitemap\.xml/.test(rb), 'وربوتس بيشاور على الخريطة على الدومين الرسمي');
done();
