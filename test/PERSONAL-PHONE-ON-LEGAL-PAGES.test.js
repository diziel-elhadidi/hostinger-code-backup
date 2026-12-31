'use strict';
// PERSONAL-PHONE-ON-LEGAL-PAGES — بند: «١٢ ملف بيطبعوا رقم محمد الشخصي +20 100 019 2313 كواتساب
// على صفحات الخصوصية وحذف الحساب». المطلوب: مفيش رقم شخصي على أي صفحة عامة.
const fs = require('node:fs'), path = require('node:path');
const N = require('./_named')('PERSONAL-PHONE-ON-LEGAL-PAGES');
const ROOT = path.join(__dirname, '..');
const NEEDLES = ['201000192313', '20 100 019 2313', '+201000192313', '1000192313'];
const hits = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (!/node_modules|\.git|test/.test(e.name)) walk(p); continue; }
    if (!/\.(html|htm|js|json|md)$/i.test(e.name)) continue;
    let t = ''; try { if (fs.statSync(p).size > 2e6) continue; t = fs.readFileSync(p, 'utf8'); } catch (e2) { continue; }
    if (NEEDLES.some((n) => t.includes(n))) hits.push(path.relative(ROOT, p));
  }
})(path.join(ROOT, 'public'));
N.ok(hits.length === 0, 'مفيش رقم محمد الشخصي على أي ملف عام', hits.slice(0, 12).join(' · '));
N.done();
