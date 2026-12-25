// UI-183 — زرار ودجت «كلّمنا» العائم (.launch) كان bottom:12px، وشريط الموقع الثابت (.lx-dock)
// بياخد ≈٥٦px من تحت، فالزرار كان بيغطي آخر عنصر في الشريط على أي شاشة أقل من 900px.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const w = fs.readFileSync(path.join(__dirname, '..', 'public', 'landing-widget.js'), 'utf8');

// 1) قاعدة الشاشات المتوسطة موجودة وبترفع الزرار فوق الدوك
assert(/@media \(max-width:900px\)\{\.launch\{bottom:72px\}\}/.test(w), 'UI-183: مفيش قاعدة 900px ترفع الزرار');
// 2) قاعدة الموبايل الصغير بقت 72px مش 12px
assert(/\.launch\{left:12px;bottom:72px\}/.test(w), 'UI-183: قاعدة 560px لسه بتحط الزرار على 12px');
assert(!/\.launch\{left:12px;bottom:12px\}/.test(w), 'UI-183: القاعدة القديمة (bottom:12px) لسه موجودة');
// 3) الدوك نفسه لسه ثابت على تحت (سبب المشكلة) — نتأكد إنه موجود فعلاً عشان الإصلاح يبقى ليه لازمة
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
assert(/class: 'lx-dock'/.test(app), 'UI-183: شريط lx-dock مش موجود في app.js — راجع الإصلاح');
const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'seo.css'), 'utf8');
assert(/\.sx-dock\{position:fixed;[^}]*bottom:0/.test(css), 'UI-183: الدوك مش ثابت على تحت');

console.log('ui-183-widget-above-dock: 5✓ 0✗');
