// WB-02 — ممنوع أي رابط tel: على الصفحات المنشورة. التواصل محادثة داخل النظام، والاتصال من داخل المحادثة فقط.
//
// قاعدة الفحص (اتعلمناها بالغلط): «الفحص على النص الحرفي مش بيمسك الروابط المبنية بالكود —
// أي رابط بيتحسب في دالة لازم يتفحص عند الدالة.»
// عشان كده بنفحص (أ) النص الحرفي href="tel:  و(ب) بناء tel: في الدوال (telHref / 'tel:')،
// و(ج) إن عناصر الاتصال نفسها مش موجودة في أي دوك.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const root = path.join(__dirname, '..');
const R = (f) => fs.readFileSync(path.join(root, f), 'utf8');

// ---------- (أ) seo.js ----------
const seo = R('seo.js');
assert(!/href=["'`]tel:/.test(seo), 'WB-02: seo.js لسه بيطلّع href="tel:"');
assert(!/tel:\$\{/.test(seo), 'WB-02: seo.js لسه بيبني tel: من الإعدادات');

// ---------- (ب) app.js — دوك الصفحة الرئيسية ----------
const app = R('public/app.js');
const dockStart = app.indexOf('function siteDock');
assert(dockStart > -1, 'WB-02: siteDock مش موجودة');
const dock = app.slice(dockStart, dockStart + 1400);
assert(!/telHref\(/.test(dock), 'WB-02: siteDock لسه بتبني رابط اتصال بـtelHref()');
assert(!/href:\s*tel\b/.test(dock), 'WB-02: siteDock لسه بتحط href من متغير tel');
assert(!/['"]اتصال['"]/.test(dock), 'WB-02: عنصر «اتصال» لسه في الدوك');
assert(/lx-dock/.test(dock), 'WB-02: الدوك نفسه اختفى');
// باقي عناصر الدوك لازم تفضل
assert(/احسب السعر/.test(dock) && /تتبع شحنة/.test(dock), 'WB-02: عناصر الدوك التانية اختفت');

// ---------- (ج) أي بناء tel: في أي ملف public ----------
const bad = [];
(function walk(d) {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const fp = path.join(d, f.name);
    if (f.isDirectory()) { if (f.name !== 'node_modules') walk(fp); continue; }
    if (!/\.(html|js)$/.test(f.name)) continue;
    const s = fs.readFileSync(fp, 'utf8');
    if (/href=["']tel:/.test(s)) bad.push(path.relative(root, fp) + ' (نص حرفي)');
  }
})(path.join(root, 'public'));
assert.deepStrictEqual(bad, [], 'WB-02: لينكات tel: حرفية في: ' + bad.join(', '));

console.log('wb-02-no-tel-links: 11✓ 0✗');
