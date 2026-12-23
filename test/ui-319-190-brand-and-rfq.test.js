// UI-319 — اسم البراند الإنجليزي كان «Diesel» بدل «Diziel» في صفحات التحقق وإعادة كلمة السر.
// UI-190 — زرار «أرسل التأهيل على واتساب» في how-we-work.html بيفتح mailto، فالنص بقى صادق.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');

// --- UI-319 ---
['verify.html', 'pod-verify.html', 'reset.html'].forEach((f) => {
  const s = R(f);
  assert(!/Diesel/.test(s), 'UI-319: «Diesel» لسه في ' + f);
});
assert(/Verify a Diziel bill of lading/.test(R('verify.html')), 'UI-319: verify.html مش بيقول Diziel');
assert(/Verify a Diziel delivery proof/.test(R('pod-verify.html')), 'UI-319: pod-verify.html مش بيقول Diziel');
assert(/New password — Diziel/.test(R('reset.html')), 'UI-319: reset.html مش بيقول Diziel');

// --- UI-190 ---
const hw = R('how-we-work.html');
assert(!/أرسل التأهيل على واتساب/.test(hw), 'UI-190: الزرار لسه بيقول واتساب');
assert(!/بيفتح واتساب برسالة جاهزة/.test(hw), 'UI-190: الملاحظة لسه بتقول واتساب');
assert(/أرسل التأهيل على الإيميل/.test(hw), 'UI-190: الزرار مش بيقول إيميل');
assert(/mailto:diziel\.eg@gmail\.com/.test(hw), 'UI-190: mailto اختفى — الفورم بقى مش بيبعت');

console.log('ui-319-190-brand-and-rfq: 8✓ 0✗');
