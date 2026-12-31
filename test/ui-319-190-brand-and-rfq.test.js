'use strict';
// UI-319 — اسم البراند الإنجليزي «Diziel» في صفحات التحقق وإعادة كلمة السر (كان «Diesel»).
// UI-190 — قرار محمد ٢٦ ديسمبر ٢٠٢٦ ٢:٢٧م (تليجرام 264432840): «مش عاوز رقم تلفون يظهر في اي صفحة …
//   كله ايميلات وواتس اب» · وزرار الواتساب مسموح («نسيبه عادي»).
//   يعني البند اتقلب: الزرار بقى واتساب فعلًا (wa.me) بدل ما كان بيقول واتساب ويفتح mailto.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
const PUB = path.join(__dirname, '..', 'public');
let n = 0;
const ok = (c, m) => { assert(c, m); n++; };

// --- UI-319 ---
['verify.html', 'pod-verify.html', 'reset.html'].forEach((f) => ok(!/Diesel/.test(R(f)), 'UI-319: «Diesel» لسه في ' + f));
ok(/Verify a Diziel bill of lading/.test(R('verify.html')), 'UI-319: verify.html مش بيقول Diziel');
ok(/Verify a Diziel delivery proof/.test(R('pod-verify.html')), 'UI-319: pod-verify.html مش بيقول Diziel');
ok(/New password — Diziel/.test(R('reset.html')), 'UI-319: reset.html مش بيقول Diziel');

// --- UI-190: الزرار واتساب (مسموح) وبيفتح واتساب فعلًا ---
const hw = R('how-we-work.html');
ok(/أرسل التأهيل على واتساب/.test(hw), 'UI-190: زرار التأهيل بيقول واتساب (محمد: نسيبه عادي)');
ok(/wa\.me\//.test(hw), 'UI-190: الزرار بيفتح wa.me — مش mailto');
ok(/بياناتك/.test(hw) && /مفيش بيانات بتتحفظ على الموقع/.test(hw), 'UI-190: الملاحظة تحت الزرار صادقة (رسالة جاهزة، مفيش حفظ)');

// --- UI-190: مفيش رقم تليفون ظاهر في أي صفحة تحت public/ ---
function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
const pages = walk(PUB, []).filter((p) => /\.html?$/i.test(p));
const rel = (p) => path.relative(path.join(__dirname, '..'), p);
const AR = '٠١٢٣٤٥٦٧٨٩';
const digitsOf = (s) => { let o = ''; for (const ch of s) { const i = AR.indexOf(ch); o += i >= 0 ? String(i) : ch; } return o; };
const isMobile = (d) => /^(?:\+?20|0020)?0?1[0125]\d{8}$/.test(d);

const tel = pages.filter((p) => /tel:/i.test(fs.readFileSync(p, 'utf8'))).map(rel);
ok(pages.length > 100 && tel.length === 0, 'UI-190: مفيش رابط tel: في أي صفحة (' + pages.length + ' صفحة) — ' + tel.slice(0, 4).join(' · '));

const shown = [];
for (const p of pages) {
  const s = digitsOf(fs.readFileSync(p, 'utf8'))
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ');
  for (const m of (s.match(/[0-9][0-9\s\-\.()]{6,}[0-9]/g) || [])) {
    if (isMobile(m.replace(/\D/g, ''))) shown.push(rel(p));
  }
}
ok(shown.length === 0, 'UI-190: مفيش رقم موبايل ظاهر في نص أي صفحة — ' + shown.slice(0, 4).join(' · '));

console.log('ui-319-190-brand-and-rfq: ' + n + '✓ 0✗');
