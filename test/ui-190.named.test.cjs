'use strict';
// UI-190 — مفيش رقم تليفون ظاهر في أي صفحة.
// قرار محمد ٢٦ ديسمبر ٢٠٢٦ ٢:٢٧م (تليجرام 264432840): «مش عاوز رقم تلفون يظهر في اي صفحة … كله ايميلات وواتس اب».
// وزرار الواتساب مسموح — محمد: «نسيبه عادي».
// الفحص على مصدر الواجهة (من غير متصفح): نص الصفحات الظاهر + روابط tel: + أرقام مكتوبة في سكربتات الصفحات.
// قرار محمد ٢٦ ديسمبر (بعد ٥:١٢م): الأمثلة تتشال كمان — صفر رقم موبايل مصري في أي ملف تحت public/، بلا استثناء.
const N = require('./_named')('UI-190');
const fs = N.fs, path = N.path;
const PUB = path.join(N.ROOT, 'public');

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
const all = walk(PUB, []);
const pages = all.filter((p) => /\.html?$/i.test(p));
const rel = (p) => path.relative(N.ROOT, p);
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch (e) { return ''; } };
const AR = '٠١٢٣٤٥٦٧٨٩';
const digitsOf = (s) => { let o = ''; for (const ch of s) { const i = AR.indexOf(ch); o += i >= 0 ? String(i) : ch; } return o; };
const isMobile = (d) => /^(?:\+?20|0020)?0?1[0125]\d{8}$/.test(d);
// ٣١ ديسمبر ٢٠٢٦ (قرار محمد النهاردة): رقمه هو رقم الشركة لحد ما يبقى فيه رقم غرفة عمليات.
//   يعني الفحص مايشوفش «رقم» ويقوم ناطط: يسمح برقم الشركة المعتمد (اللي بيتقرا من الإعدادات
//   في التشغيل، وهنا معرّف بالاسم) ويشتكي من أي رقم تاني مكتوب بإيد في صفحة.
const ALLOWED = new Set(['01000192313', '20233367605']);   // موبايل الشركة (الإعداد) + أرضي الشركة
// المقارنة بآخر ٩ أرقام: نفس الرقم يتكتب +20 2 3336 7605 أو 0233367605 أو 20233367605.
const ALLOWED9 = new Set([...ALLOWED].map((x) => String(x).replace(/\D/g, '').slice(-9)));
const allowedDigits = (d) => ALLOWED9.has(String(d).replace(/\D/g, '').slice(-9));

// (١) روابط tel: — صفر في كل صفحة
// tel: مسموح لرقم الشركة بس — أي رقم تاني في رابط tel: بيفشّل
const telBad = [];
for (const p of pages) {
  for (const m of (read(p).match(/tel:([+0-9()\-\s]+)/gi) || [])) {
    const d = m.replace(/\D/g, '');
    if (!allowedDigits(d)) telBad.push(rel(p) + ':' + d);
  }
}
N.ok(pages.length > 100 && telBad.length === 0, 'روابط tel: لرقم الشركة بس (' + pages.length + ' صفحة تحت public/)', [...new Set(telBad)].slice(0, 6).join(' · '));

// (٢) رقم موبايل في النص الظاهر — صفر (الـplaceholder والسمات مش نص ظاهر)
const shown = [];
for (const p of pages) {
  const s = digitsOf(read(p))
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ');
  for (const m of (s.match(/[0-9][0-9\s\-\.()]{6,}[0-9]/g) || [])) {
    const d = m.replace(/\D/g, '');
    if (isMobile(d)) shown.push(rel(p) + ':' + d);
  }
}
N.ok(shown.length === 0, 'مفيش رقم موبايل ظاهر في نص أي صفحة', shown.slice(0, 6).join(' · '));

// (٣) صفر رقم موبايل مصري في أي ملف تحت public/ — بلا استثناء للأمثلة
const lit = [];
for (const p of all.filter((x) => /\.(html?|js|cjs)$/i.test(x))) {
  // ٢٧ ديسمبر ٢٠٢٦ (قرار محمد 277721673): الـplaceholder المعروف 01XXXXXXXXX مسموح بالاسم — أي رقم مصري غيره لسه بيفشّل.
for (const m of (digitsOf(read(p)).split('01XXXXXXXXX').join('').match(/(?<!\d)01[0125]\d{8}(?!\d)/g) || [])) { if (!allowedDigits(m)) lit.push(rel(p) + ':' + m); }
}
N.ok(lit.length === 0, 'مفيش رقم موبايل مصري مكتوب بإيد في public/ — غير رقم الشركة المعتمد', [...new Set(lit)].slice(0, 8).join(' · '));

// (٤) زرار الواتساب مسموح — وبيفتح واتساب فعلًا، والرقم من الإعدادات مش مكتوب في الصفحة
// ٣١ ديسمبر ٢٠٢٦: سكربت الصفحة في ملف inline منفصل — بنقرا الاتنين
const hw = read(path.join(PUB, 'how-we-work.html')) + read(path.join(PUB, '_inline', 'public--how-we-work-1.js'));
N.ok(/أرسل التأهيل على واتساب/.test(hw), 'زرار how-we-work لسه «أرسل التأهيل على واتساب» (محمد: نسيبه عادي)', '');
N.ok(/wa\.me/.test(hw), 'الزرار بيفتح wa.me — الرقم من الإعدادات، مش مكتوب في الصفحة', '');

N.done();
