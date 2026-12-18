'use strict';
// حارس البلع: مفيش catch فاضي بيلف كتابة قاعدة بيانات
//   node test/swallow-write.test.js
//   - السبعة ملفات بتوع الأمن والحذف والفلوس والكتابة المركزية لازم يكونوا صفر.
//   - إجمالي الشجرة مسجّل عند ١٩١ (مقيس ١٨ ديسمبر بعد التسجيل) — أي زيادة تفشل الاختبار.
const fs = require('node:fs'); const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const WRITE = /\.run\(|\.exec\(|INSERT\s+INTO|UPDATE\s+|DELETE\s+FROM/i;
const CRITICAL = ['accountdel.js', 'account-delete.js', 'invoices.js', 'paytransfer.js', 'claims.js', 'db.js', 'portal.js'];
const BASELINE = 198;   // مقيس 2026-12-18 بعد تسجيل db.js وportal.js — أي زيادة تفشل

function scanFile(file) {
  const src = fs.readFileSync(file, 'utf8');
  const out = [];
  let idx = -1;
  while ((idx = src.indexOf('try', idx + 1)) !== -1) {
    // لازم try كلمة مستقلة وبعدها {
    const before = src[idx - 1] || ' ';
    if (/[A-Za-z0-9_$.]/.test(before)) continue;
    const m = /^try\s*\{/.exec(src.slice(idx, idx + 40));
    if (!m) continue;
    const start = idx + m[0].length - 1;
    let depth = 0, j = start;
    for (; j < src.length; j++) { if (src[j] === '{') depth++; else if (src[j] === '}') { depth--; if (!depth) break; } }
    const body = src.slice(start + 1, j);
    const rest = src.slice(j + 1, j + 400);
    const cm = /^\s*catch\s*(\([^)]*\))?\s*\{/.exec(rest);
    if (!cm) continue;
    const k = j + 1 + cm[0].length - 1;
    let d2 = 0, kk = k;
    for (; kk < src.length; kk++) { if (src[kk] === '{') d2++; else if (src[kk] === '}') { d2--; if (!d2) break; } }
    if (src.slice(k + 1, kk).trim()) continue;   // الـcatch فيه كود = مش بلع
    if (!WRITE.test(body)) continue;              // مش كتابة قاعدة بيانات
    out.push(src.slice(0, idx).split('\n').length);
  }
  return out;
}

let ok = 0, bad = 0;
function check(name, cond, extra) { if (cond) { ok++; console.log('✓ ' + name); } else { bad++; console.log('✗ ' + name + (extra ? ' — ' + extra : '')); } }

for (const f of CRITICAL) {
  const hits = scanFile(path.join(ROOT, f));
  check(f + ': صفر catch فاضي حوالين كتابة', hits.length === 0, 'سطور: ' + hits.join(','));
}

let total = 0; const per = [];
for (const name of fs.readdirSync(ROOT)) {
  if (!name.endsWith('.js')) continue;
  const p = path.join(ROOT, name);
  if (!fs.statSync(p).isFile()) continue;
  const h = scanFile(p).length;
  if (h) { per.push([name, h]); total += h; }
}
check('إجمالي الشجرة مش أكتر من ' + BASELINE, total <= BASELINE, 'العدد الحالي ' + total + ' — أعلى: ' + per.sort((a, b) => b[1] - a[1]).slice(0, 5).map((x) => x[0] + ':' + x[1]).join(' '));

console.log('\n' + (bad ? 'فشل: ' + bad + ' · نجح: ' + ok : 'تمام: ' + ok + ' اختبار') + ' · إجمالي البلع في الشجرة: ' + total);
process.exit(bad ? 1 : 0);
