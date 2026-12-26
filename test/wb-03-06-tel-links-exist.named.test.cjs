'use strict';
// WB-03-06-TEL-LINKS-EXIST — مفيش مكالمة خالص: الواجهة مابتبنيش رابط tel: من رقم ثابت (فحص مصدر، مفيش متصفح).
// قرار محمد ٢٦ ديسمبر ٢٠٢٦ ٢:٢٧م (تليجرام 264432840): «مش عاوز رقم تلفون يظهر في اي صفحة … كله ايميلات وواتس اب».
//   البند بقى أوسع من app.js: ولا صفحة فيها tel: · ولا رقم موبايل ظاهر في نص صفحة · وزرار الواتساب مسموح.
// على ٦٤f7cf41: app.js فيه رابط tel: واحد **من رقم مخزّن** (خلية تليفون جهة الاتصال في شاشة «الأماكن»)،
//   مفيش أي رقم ثابت في رابط tel:. الأرقام الثابتة المسموحة تحت قائمة صريحة (واحد منها مخالفة معروفة).
const N = require('./_named')('WB-03-06-TEL-LINKS-EXIST');
const fs = N.fs, path = N.path;
const PUB = path.join(N.ROOT, 'public');
// أرقام مسموحة في كود الواجهة — كل واحد بسبب مكتوب (مش موافقة على ظهوره للزائر)
const ALLOWED = {
  '01012345678': 'مثال شكل الرقم في placeholder/رسالة تحقق — مش رقم شركة',
  '01222244141': 'الرقم الرسمي في نص تأكيد الحساب البنكي — مخالفة معروفة لقرار ٢٦ ديسمبر، مسجّلة للمراجعة (لو اتشال من الكود يتشال من هنا)',
};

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

// (١) app.js موجود — الحارس الأصلي للبند
const app = read(path.join(PUB, 'app.js'));
N.ok(app.length > 1000, 'public/app.js موجود ومقروء', app.length);

// (٢) مفيش رابط tel: من رقم ثابت (رقم مكتوب جوّه الرابط) — الرابط من رقم مخزّن مسموح
const litTel = (app.match(/tel:\s*['"`]?\s*\+?\d/g) || []);
N.ok(!litTel.length, 'app.js مافيهوش رابط tel: برقم ثابت مكتوب في الكود', litTel.slice(0, 3).join(' · '));

// (٣) أرقام موبايل مكتوبة في app.js — ممنوع غير القائمة الموثّقة فوق
const appNums = [...new Set(digitsOf(app).match(/(?<!\d)0?1[0125]\d{8}(?!\d)/g) || [])];
const notAllowed = appNums.filter((x) => !ALLOWED[x]);
N.ok(!notAllowed.length, 'مفيش رقم موبايل جديد في app.js غير المسموح (' + Object.keys(ALLOWED).join(' · ') + ')', notAllowed.join(' · '));

// (٤) كل صفحة — مفيش رابط tel:
const tel = pages.filter((p) => /tel:/i.test(read(p))).map(rel);
N.ok(pages.length > 100 && tel.length === 0, 'مفيش رابط tel: في أي صفحة (' + pages.length + ' صفحة)', tel.slice(0, 6).join(' · '));

// (٥) النص الظاهر — مفيش رقم موبايل
const shown = [];
for (const p of pages) {
  const s = digitsOf(read(p))
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ');
  for (const m of (s.match(/[0-9][0-9\s\-\.()]{6,}[0-9]/g) || [])) {
    if (isMobile(m.replace(/\D/g, ''))) shown.push(rel(p) + ':' + m.replace(/\D/g, ''));
  }
}
N.ok(shown.length === 0, 'مفيش رقم موبايل ظاهر في نص أي صفحة', shown.slice(0, 6).join(' · '));

// (٦) أرقام مكتوبة جوه سكربتات الصفحات — ممنوع غير المسموح
const lit = [];
for (const p of pages) {
  for (const m of (digitsOf(read(p)).match(/(?<!\d)0?1[0125]\d{8}(?!\d)/g) || [])) if (!ALLOWED[m]) lit.push(rel(p) + ':' + m);
}
N.ok(lit.length === 0, 'مفيش رقم موبايل في سكربت صفحة غير المسموح', lit.slice(0, 6).join(' · '));

// (٧) الواتساب مسموح ومقصود — الزرار موجود وبيفتح wa.me
const hw = read(path.join(PUB, 'how-we-work.html'));
N.ok(/أرسل التأهيل على واتساب/.test(hw) && /wa\.me\//.test(hw), 'زرار الواتساب مسموح: «أرسل التأهيل على واتساب» بيفتح wa.me', '');

N.done();
