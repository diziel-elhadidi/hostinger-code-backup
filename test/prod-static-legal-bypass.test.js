'use strict';
// ============================================================================
// PROD-STATIC-LEGAL-BYPASS (2026-12-22)
// العيب: سيرفر الويب (Apache/LiteSpeed + Passenger) بيخدم أي ملف موجود تحت public/
// من الديسك قبل ما الطلب يوصل لـNode. دليل من الإنتاج:
//   /privacy.html  → 200 · etag · last-modified · content-type: text/html (من غير charset) ← من الديسك
//   /privacy       → 200 · cache-control: no-cache · x-frame-options: DENY               ← من Node
// فملفات القانون اللي فيها __ADDR__ كانت بتتسلّم خام على مسارات .html، وفرع الاستبدال
// في server.js كان كود ميت على المسارات دي.
// الحل: الملفات اتنقلت لـtemplates/legal (بره الجذر الاستاتيكي) والمسارات العامة زي ما هي.
// الاختبار بيحرس:
//   ١) مفيش ملف HTML فيه placeholder تحت public/ (يعني السيرفر الاستاتيكي ماعندوش حاجة يسربها).
//   ٢) الملفات السبعة موجودة في templates/legal وبعد fill() مفيش placeholder.
//   ٣) server.js بيربط المسارات السبعة بـtemplates/legal (مش public).
//   node test/prod-static-legal-bypass.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { fill } = require('../legaladdr');
// ٢٣ ديسمبر ٢٠٢٦: خط التقديم بقى اتنين — العنوان (legaladdr) ثم نسبة عمولة الوكيل (legalpct)،
// زي legalFill في server.js بالحرف. أي علامة بتفضل = هتظهر للزوار.
const { fill: pctFill } = require('../legalpct');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };

const ROOT = path.join(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));

// المسارات العامة السبعة اللي كانت بتتسرب + مكانها الجديد
const PAGES = [
  ['/terms.html', 'terms.html', 'templates/legal/terms.html'],
  ['/privacy.html', 'privacy.html', 'templates/legal/privacy.html'],
  ['/account-deletion.html', 'account-deletion.html', 'templates/legal/account-deletion.html'],
  ['/site-preview/privacy/index.html', 'site-preview/privacy/index.html', 'templates/legal/preview/site-preview/privacy/index.html'],
  ['/site-preview/account-deletion/index.html', 'site-preview/account-deletion/index.html', 'templates/legal/preview/site-preview/account-deletion/index.html'],
  ['/site-preview-v1/privacy/index.html', 'site-preview-v1/privacy/index.html', 'templates/legal/preview/site-preview-v1/privacy/index.html'],
  ['/site-preview-v1/account-deletion/index.html', 'site-preview-v1/account-deletion/index.html', 'templates/legal/preview/site-preview-v1/account-deletion/index.html'],
];

// ١) مفيش ملف في public/ فيه علامات العنوان (اللي السيرفر الاستاتيكي بيخدمه خام)
{
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  const pub = path.join(ROOT, 'public');
  const hits = walk(pub).filter((f) => /\.(html|htm)$/i.test(f)).filter((f) => /__ADDR/.test(fs.readFileSync(f, 'utf8')));
  ok(hits.length === 0, 'public/: مفيش أي HTML فيه __ADDR (الاستاتيكي مالوش حاجة يسربها)', hits.map((f) => path.relative(ROOT, f)).join(', '));
}

// ٢) الملفات اتنقلت، وبعد الاستبدال مفيش placeholder
for (const [url, rel, tpl] of PAGES) {
  ok(!exists(path.join('public', rel)), url + ': الملف مش تحت public/ (السيرفر الاستاتيكي مش هيخدمه)');
  ok(exists(tpl), url + ': موجود في ' + tpl);
  if (exists(tpl)) {
    const out = pctFill(fill(rd(tpl), ''), null);
    ok(!/__[A-Z][A-Z0-9_]*__/.test(out), url + ': بعد fill() مفيش placeholder', (out.match(/__[A-Z][A-Z0-9_]*__/) || [''])[0]);
    const withAddr = pctFill(fill(rd(tpl), '١٢ شارع الجلاء، القاهرة'), null);
    ok(!/__[A-Z][A-Z0-9_]*__/.test(withAddr), url + ': بعد fill() بعنوان مفيش placeholder');
  }
}

// ٣) ربط server.js
{
  const S = rd('server.js');
  ok(/const LEGAL_DIR = path\.join\(__dirname, 'templates', 'legal'\)/.test(S), 'server.js: LEGAL_DIR معرّف على templates/legal');
  ok(S.indexOf("'/terms.html': 'terms.html'") > 0 && S.indexOf("'/privacy.html': 'privacy.html'") > 0 && S.indexOf("'/account-deletion.html': 'account-deletion.html'") > 0,
    'server.js: المسارات الثلاثة المباشرة ليها فرع بيخدم من templates/legal');
  const routes = S.match(/path\.join\(LEGAL_DIR/g) || [];
  ok(routes.length >= 4, 'server.js: مسارات /terms و/privacy/ar و/account-deletion والمباشرة بتقرا من LEGAL_DIR', routes.length);
  ok(/const root = _legalRel \? path\.join\(LEGAL_DIR, 'preview'/.test(S), 'servePreview: نسخ المعاينة بتقرا من templates/legal/preview');
  ok(/if \(_legalRel\) \{/.test(S), 'servePreview: الاستبدال مربوط بمسار المعاينة القانوني');
  // الفرع القديم مايفضلش يخدم الملفات اللي اتنقلت (مصيدة الكود الميت)
  ok(!/fs\.readFileSync\(full, 'utf8'\)\);\s*\/\/ UJ-LEGAL-ADDR-01/.test(S) || S.indexOf('PROD-STATIC-LEGAL-BYPASS: الـ٣ ملفات') > 0,
    'server.js: الفرع القديم موثّق إنه بقى لـaccount-deletion-en.html بس');
}

console.log('\n' + (checks - fails) + '/' + checks + ' نجحوا');
process.exit(fails ? 1 : 0);
