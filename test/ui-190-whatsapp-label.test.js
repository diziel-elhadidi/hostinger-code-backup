'use strict';
// UI-190 — محمد ٢٦ ديسمبر ٢٠٢٦: «مش عاوز رقم تلفون يظهر في اي صفحة · كله ايميلات وواتس اب» · وزرار الواتساب مسموح.
// الفحص بيقيس الادعاء بالحرف على الصفحات المنشورة تحت public/:
//   ١) أي رابط مكتوب عليه «واتساب» لازم يفتح واتساب فعلًا (wa.me) — مش mailto ولا صفحة داخلية.
//   ٢) ممنوع tel: فاضي أو tel: جواه إيميل (بيحاول يتصل بحاجة مش رقم ⇒ العميل بيضيع).
//   ٣) رقم موبايل ظاهر في النص = مخالف لقرار محمد.
const fs = require('fs'), path = require('path');
const PUB = path.join(__dirname, '..', 'public');
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('✗ ' + m); } else console.log('✓ ' + m); };
function walk(d, out) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (e.name === 'img' || e.name === 'fonts' || e.name === 'node_modules') continue; walk(p, out); } else if (/\.html?$/i.test(e.name)) out.push(p); } return out; }
const pages = walk(PUB, []);
const rel = (p) => path.relative(PUB, p).split(path.sep).join('/');
const ANCHOR = /<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]{0,300}?)<\/a>/gi;

const waWrong = [], telBad = [], phoneShown = [];
for (const p of pages) {
  const h = fs.readFileSync(p, 'utf8');
  let m;
  ANCHOR.lastIndex = 0;
  while ((m = ANCHOR.exec(h))) {
    const href = m[1], txt = m[2].replace(/<[^>]*>/g, ' ');
    if (/واتس\s*اب|whatsapp/i.test(txt) && !/^https?:\/\/(wa\.me|api\.whatsapp\.com|web\.whatsapp\.com)/i.test(href)) waWrong.push(rel(p) + ' → ' + href.slice(0, 60));
    if (/^tel:/i.test(href) && (href.replace(/^tel:/i, '').trim() === '' || href.includes('@'))) telBad.push(rel(p) + ' → ' + href);
  }
  if (/01\d{9}|٠١\d{9}/.test(h.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]*>/g, ' '))) phoneShown.push(rel(p));
}
ok(waWrong.length === 0, 'كل زرار مكتوب عليه «واتساب» بيفتح واتساب فعلًا — ' + waWrong.length + ' مخالف: ' + waWrong.slice(0, 6).join(' · '));
ok(telBad.length === 0, 'مفيش tel: فاضي ولا tel: جواه إيميل — ' + telBad.length + ' مخالف: ' + telBad.slice(0, 6).join(' · '));
ok(phoneShown.length === 0, 'مفيش رقم موبايل ظاهر في نص أي صفحة — ' + phoneShown.length + ': ' + phoneShown.slice(0, 6).join(' · '));
console.log('ui-190: ' + (n - bad) + ' ناجح، ' + bad + ' فاشل  (صفحات: ' + pages.length + ')');
process.exit(bad ? 1 : 0);
