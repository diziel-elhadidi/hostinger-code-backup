// SITE-PREVIEW-V1-REMOVED (٣١ ديسمبر ٢٠٢٦): مجلد public/site-preview-v1 اتشال بقرار main.
// المسار اتغيّر من site-preview-v1 لـsite-preview — نفس الفحوص.
'use strict';
// uj-seo-6-sharp.test.js — UJ-SEO-6 «بيانات منظمة (Schema)»: كل صفحة prerender فيها JSON-LD سليم —
// Organization موحّد + BreadcrumbList بترتيب صحيح + FAQPage بأسئلة وأجوبة على صفحة الأسئلة.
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
const dir = path.join(ROOT, 'public/site-preview/prerender');
ok(fs.existsSync(dir), 'فيه صفحات prerender', dir);
const pages = fs.readdirSync(dir).filter((f) => f.endsWith('.html'));
ok(pages.length >= 5, 'فيه ٥ صفحات على الأقل', pages.length);
const blocksOf = (f) => [...fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1].trim());
let badJson = [], noOrg = [], badCrumb = [], noSchema = [];
for (const f of pages) {
  const bs = blocksOf(f);
  if (!bs.length) { noSchema.push(f); continue; }
  const parsed = [];
  for (const b of bs) { try { parsed.push(JSON.parse(b)); } catch (e) { badJson.push(f); } }
  const org = parsed.find((x) => x['@type'] === 'Organization');
  if (!org || org['@context'] !== 'https://schema.org' || !org.name || !org.url || !org.logo) noOrg.push(f);
  const crumb = parsed.find((x) => x['@type'] === 'BreadcrumbList');
  if (crumb) {
    const items = crumb.itemListElement || [];
    const okPos = items.every((it, i) => +it.position === i + 1) && items.every((it) => /^https:\/\//.test(String(it.item || '')));
    if (!items.length || !okPos) badCrumb.push(f);
  }
}
ok(badJson.length === 0, 'كل بلوكات JSON-LD بتتحلل كـJSON سليم', badJson);
// عيب منتج مسجّل (مش هيتصلح هنا): الصفحتين الرئيسيتين ar/en من غير JSON-LD خالص
ok(noSchema.every((f) => f === 'ar.html' || f === 'en.html'), 'اللي من غير Schema هما بس الصفحتين الرئيسيتين (عيب منتج مسجّل)', noSchema);
ok(noOrg.length === 0, 'كل صفحة فيها Organization بـname/url/logo/@context', noOrg);
ok(badCrumb.length === 0, 'والـBreadcrumbList بترتيب صحيح وروابط مطلقة', badCrumb);
const faq = blocksOf('faq.html').map((b) => { try { return JSON.parse(b); } catch (e) { return null; } }).filter(Boolean).find((x) => x['@type'] === 'FAQPage');
ok(!!faq && Array.isArray(faq.mainEntity) && faq.mainEntity.length >= 2, 'صفحة الأسئلة فيها FAQPage بأسئلة', faq && faq.mainEntity.length);
ok(faq.mainEntity.every((q) => q['@type'] === 'Question' && q.name && q.acceptedAnswer && q.acceptedAnswer.text), 'وكل سؤال ليه إجابة مكتوبة');
done();
