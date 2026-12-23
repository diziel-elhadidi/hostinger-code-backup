// WB-02 — ممنوع أي رابط tel: على الصفحات المنشورة. التواصل محادثة داخل النظام، والاتصال من داخل المحادثة فقط.
// المصدر الوحيد اللي كان بيطلّع tel: هو seo.js (dock «اتصل»). الصفحات الستاتيكية كانت نضيفة.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const root = path.join(__dirname, '..');

// 1) seo.js نفسه
const seo = fs.readFileSync(path.join(root, 'seo.js'), 'utf8');
assert(!/href=["'`]tel:/.test(seo), 'WB-02: seo.js لسه بيطلّع href="tel:"');
assert(!/tel:\$\{/.test(seo), 'WB-02: seo.js لسه بيبني tel: من الإعدادات');
// الرقم ممكن يفضل في JSON-LD (بيانات منظمة لجوجل) وفي بلوك NAP كنص — الممنوع هو اللينك القابل للضغط
assert(!/href=\\?["'`]?tel:/i.test(seo), 'WB-02: seo.js لسه بيبني href tel:');
assert(!/<a[^>]*tel:/i.test(seo), 'WB-02: فيه <a> بيفتح tel: في seo.js');

// 2) كل صفحات public الثابتة
const pub = path.join(root, 'public');
const bad = [];
(function walk(d) {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const fp = path.join(d, f.name);
    if (f.isDirectory()) { if (f.name !== 'node_modules') walk(fp); continue; }
    if (!/\.(html|js)$/.test(f.name)) continue;
    const s = fs.readFileSync(fp, 'utf8');
    if (/href=["']tel:/.test(s)) bad.push(path.relative(root, fp));
  }
})(pub);
assert.deepStrictEqual(bad, [], 'WB-02: لينكات tel: في: ' + bad.join(', '));

// 3) dock الصفحات لسه فيه عناصره التانية (مانشلناش الدوك نفسه)
assert(/sx-dock/.test(seo), 'WB-02: دوك SEO اختفى');
assert(/#track/.test(seo) && /#calc/.test(seo), 'WB-02: عناصر الدوك التانية اختفت');

console.log('wb-02-no-tel-links: 6✓ 0✗');
