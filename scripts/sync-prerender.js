'use strict';
// ============================================================================
// scripts/sync-prerender.js — مزامنة الفوتر (والإخلاء) في صفحات الـprerender
//
// ⚠️ حدود الملف — اقرا ده قبل ما تفتكره مولّد صفحات:
//   • ده **مزامنة فوتر** بس: بيقرا كل صفحة HTML موجودة في
//     public/site-preview/prerender/ ويصلّح فيها فقرة الإخلاء (dz-disc) قبل سطر
//     الحقوق (dz-foot-bot) بنص واحد معتمد. مفيش أي توليد صفحات.
//   • **مش** بيعمل صفحات جديدة، و**مش** بيعيد بناء التخطيط أو الـbundle. لو
//     اتغيّر تخطيط أو اتضافت صفحة، الصفحة دي هتفضل زي ما هي — لازم المولّد
//     الأصلي (اللي مش في الشجرة، اتولد ببايبلاين خارجي بمتصفح) أو نكتب واحد.
//   • سبب وجوده: الصفحات الـ٨٣ اتولدت بأداة مش موجودة في الشجرة، ومفيش كروم على
//     السيرفر. الملف ده بيحمي اللي الاختبارات بتشترطه (test/567) ويخلّي نص
//     الإخلاء في مكان واحد بدل ٨٣ نسخة.
//
// التشغيل:
//   node scripts/sync-prerender.js            # يكتب التصحيحات
//   node scripts/sync-prerender.js --check    # يقول فيه كام صفحة متأخرة بدون كتابة (كود خروج ١ لو فيه)
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const PDIR = path.join(ROOT, 'public', 'site-preview', 'prerender');
const CHECK = process.argv.includes('--check');

// النص المعتمد (نفس نص الوكيل القانوني — ممنوع يتغير من غير أمر جديد)
const AR = 'ديزل، شركة الشبكة العنكبوتية للنقل البري، وسيط شحن مرخّص، وتتعاقد باسمها لحساب العميل بصفة وكيل بالعمولة للنقل. ديزل ليست ناقلًا ولا تملك الوحدة الناقلة، والنقل بتنفّذه الجهة المشغّلة المذكورة في بوليصة الشحن، وهي المسؤولة عن البضاعة من الاستلام حتى التسليم. الشروط الكاملة على diziel.app/terms.';
const EN = "Diziel (Spider Network Transportian) is a licensed freight broker and contracts in its own name for the customer's account as a commission agent for carriage. Diziel is not a carrier and does not own the carrying vehicle. Carriage is performed by the operator named on the waybill, who is responsible for the goods from collection to delivery. Full terms at diziel.app/terms.";

const FOOT = '<div class="dz-foot-bot"';
const DISC_OPEN = '<p class="dz-disc">';

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.html$/i.test(e.name)) out.push(p);
  }
  return out;
}

const langOf = (rel) => (/(^|[\\/])en([\\/]|$)/.test(rel) || /(^|[\\/])en\.html$/i.test(rel)) ? 'en' : 'ar';

let files = 0, changed = 0, noFooter = 0, ok = 0;
const drift = [];

for (const abs of walk(PDIR)) {
  const rel = path.relative(PDIR, abs);
  const src = fs.readFileSync(abs, 'utf8');
  files++;
  const iFoot = src.indexOf(FOOT);
  if (iFoot < 0) { noFooter++; continue; }
  const text = langOf(rel) === 'en' ? EN : AR;
  const want = DISC_OPEN + text + '</p>';
  const iDisc = src.lastIndexOf(DISC_OPEN, iFoot);
  const near = iDisc >= 0 && iFoot - iDisc < 900;   // الفقرة الملاصقة لسطر الحقوق
  let next = src;
  if (near) {
    const end = src.indexOf('</p>', iDisc);
    if (end > 0 && end < iFoot) {
      const cur = src.slice(iDisc, end + 4);
      if (cur === want) { ok++; continue; }
      next = src.slice(0, iDisc) + want + src.slice(end + 4);
    }
  } else {
    next = src.slice(0, iFoot) + want + src.slice(iFoot);
  }
  if (next !== src) {
    drift.push(rel);
    if (!CHECK) { fs.writeFileSync(abs, next); changed++; }
  }
}

const mode = CHECK ? 'فحص' : 'كتابة';
console.log(`sync-prerender (${mode}): صفحات=${files} · سليمة=${ok} · ${CHECK ? 'متأخرة' : 'اتصلحت'}=${CHECK ? drift.length : changed} · بدون فوتر=${noFooter}`);
if (drift.length) console.log('أول المتأخرة: ' + drift.slice(0, 6).join(' · '));
if (CHECK && drift.length) process.exit(1);
