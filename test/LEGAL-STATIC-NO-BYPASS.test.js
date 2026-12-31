'use strict';
// ============================================================================
// test/LEGAL-STATIC-NO-BYPASS.test.js — ٣١ ديسمبر ٢٠٢٦ (أمر main)
//   أي صفحة قانونية تحت public/ بيقدّمها السيرفر الاستاتيكي **قبل** Node ⇒ نصها وأرقامها مايتعدلوش،
//   وأي تعديل في الإعدادات مايوصلش للزائر. الفحص: مفيش صفحة قانونية على الديسك تحت public/،
//   وكل روابط القانون بترد ٢٠٠ من Node بلا علامات خام (يعني عدّت على legaladdr.fill).
//   node test/LEGAL-STATIC-NO-BYPASS.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('legalnobypass');
const ok = H.ok;

const PUB = path.join(ROOT, 'public');
const LEGAL_DIR = path.join(ROOT, 'templates', 'legal');

// ١) مفيش صفحة قانونية على الديسك تحت public/ (المعاينات site-preview مستثناة: محجوبة أصلًا في server.js)
function walk(dir, out) {
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return out; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (/^(site-preview|site-preview-v1|guide|preview)$/.test(e.name)) continue; walk(p, out); }
    else if (/\.html$/i.test(e.name) && /(privacy|terms|account-deletion)/i.test(p)) out.push(path.relative(ROOT, p));
  }
  return out;
}
const left = walk(PUB, []);
ok(left.length === 0, '١) مفيش صفحة قانونية استاتيكية تحت public/', JSON.stringify(left));

// ٢) القوالب موجودة في templates/legal
for (const f of ['privacy-index.html', 'terms-index.html', 'account-deletion-index.html', 'en/privacy.html', 'en/privacy-index.html', 'en/terms-index.html', 'en/terms-en-index.html', 'privacy-en-index.html', 'account-deletion-en-index.html', 'ar-privacy-index.html']) {
  ok(fs.existsSync(path.join(LEGAL_DIR, f)), '٢) القالب موجود: ' + f);
}

// ٣) كل رابط قانوني بيرد ٢٠٠ من Node بلا علامات خام
const URLS = ['/privacy', '/privacy/', '/privacy/en/', '/en/privacy', '/en/privacy/', '/terms/', '/terms/en', '/terms/en/', '/en/terms/', '/account-deletion/', '/account-deletion/en/', '/account-deletion-en.html', '/ar/privacy/'];
(async () => {
  for (const u of URLS) {
    const r = await H.call('GET', u, {});
    const b = String(r.body || '');
    ok(r.status === 200, '٣) ' + u + ' ⇒ ٢٠٠', r.status);
    ok(!/__[A-Z][A-Z0-9_]*__/.test(b), '٤) ' + u + ' بلا علامة خام (عدّى على legaladdr.fill)');
  }
  H.done();
})().catch((e) => { console.log('FAIL exception: ' + (e && e.stack || e)); process.exit(1); });
