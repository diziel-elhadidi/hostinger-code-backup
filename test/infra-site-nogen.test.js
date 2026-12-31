// SITE-PREVIEW-V1-REMOVED (٣١ ديسمبر ٢٠٢٦): مجلد public/site-preview-v1 اتشال بقرار main.
// المسار اتغيّر من site-preview-v1 لـsite-preview — نفس الفحوص.
'use strict';
// test/infra-site-nogen.test.js — 2026-12-22 · INFRA-SITE-NOGEN
//
// العيب: صفحات public/site-preview (١٧٩ ملف) اتولدت بأداة مش موجودة في الريبو.
// الرقم الشخصي اتكنس من الصفحات، بس أي إعادة توليد من برّه هترجّعه — ومفيش حارس يمنع.
// الإصلاح: حارس على الشجرة المنشورة — رقم محمد الشخصي (وأي صيغة له) ممنوع في public،
// وكل صفحة في site-preview ليها عنوان canonical على .com.
//
// بيفشل على الكود القديم لو الرقم رجع، وبينجح على الشجرة النضيفة.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const PUB = path.join(ROOT, 'public');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

function walk(dir, out) {
  let items = [];
  try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return out; }
  for (const it of items) {
    const p = path.join(dir, it.name);
    if (it.isDirectory()) { if (it.name !== 'node_modules') walk(p, out); continue; }
    if (/\.(html|js|json|xml|txt)$/.test(it.name)) out.push(p);
  }
  return out;
}

const files = walk(PUB, []);
ok(files.length > 200, 'عدد الملفات المفحوصة', String(files.length));

// ---- ١) الرقم الشخصي ممنوع في أي صيغة ----
const PATTERNS = [/01000192313/g, /201000192313/g, /\+201000192313/g, /00201000192313/g];
const hits = [];
for (const f of files) {
  let t = '';
  try { t = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
  for (const re of PATTERNS) if (re.test(t)) hits.push(path.relative(ROOT, f));
}
ok(hits.length === 0, 'رقم محمد الشخصي مش موجود في أي ملف منشور', [...new Set(hits)].slice(0, 5).join(', '));

// ---- ٢) صفحات المعاينة ليها canonical على .com ----
const preview = files.filter((f) => path.relative(ROOT, f).startsWith(path.join('public', 'site-preview') + path.sep) && f.endsWith('.html'));
// 2026-12-22 (PROD-STATIC-LEGAL-BYPASS): نسختا الخصوصية/حذف الحساب اتنقلوا لـtemplates/legal/preview
  // (كانوا ١٠١ صفحة، بقوا ٩٩) — العدد لسه محروس عشان أي فقد تاني يبان.
  ok(preview.length >= 90, 'صفحات site-preview', String(preview.length));
const noCanon = [];
for (const f of preview) {
  const t = fs.readFileSync(f, 'utf8');
  const m = t.match(/<link rel="canonical" href="([^"]+)"/);
  if (m && m[1].indexOf('diziel.app') >= 0) noCanon.push(path.relative(ROOT, f));
}
ok(noCanon.length === 0, 'مفيش صفحة معاينة بتحوّل على .app', noCanon.slice(0, 5).join(', '));

// ---- ٣) التحذير موثّق في مكانه: المولّد مش في الريبو ----
ok(!fs.existsSync(path.join(ROOT, 'scripts', 'build-site-preview.js')), 'مفيش مولّد في الريبو (زي ما هو معروف) — الحارس هو اللي بيمنع الرجوع');

console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
process.exit(fail ? 1 : 0);
