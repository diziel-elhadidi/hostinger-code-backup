'use strict';
// WB-03-06-TEL-LINKS-EXIST — مفيش رقم تواصل لديزل ظاهر، ومفيش مكالمة.
// قرار محمد ٢٦ ديسمبر ٢٠٢٦ ٥:١٢م (264676422): «مش عاوز وجود لرقم تواصل نهائي — فقط التواصل واتس آب
//   و إيميل، والأفضل الواتس آب من خلال اسم مستخدم وليس رقم الهاتف».
//   يعني: مفيش رقم ديزل كنص ظاهر في صفحة ولا في app.js ولا في المطبوع (بوليصة · فاتورة · ترويسة مستند)،
//   ومفيش رقم مكتوب في الكود كـfallback — كل زرار واتساب بياخد رابطه من إعداد واحد.
// قرار محمد ٢٦ ديسمبر (عبر main، بعد ٥:١٢م): الأمثلة تتشال كمان — «الـplaceholder اللي فيه رقم موبايل
//   هو رقم بيظهر في الصفحة، حتى لو مثال». يعني صفر رقم موبايل مصري في أي ملف تحت public/، بلا استثناء.
//   أرقام ناس تانية (عميل/مورد/سواق/وكيل/مكان) بتيجي من البيانات — مش مكتوبة في الكود.
const N = require('./_named')('WB-03-06-TEL-LINKS-EXIST');
const fs = N.fs, path = N.path;
const PUB = path.join(N.ROOT, 'public');
const BANNED = ['01222244141'];   // رقم جهة تانية (مش رقم ديزل) — ممنوع بالاسم في أي مكان برضه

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

// (١) app.js موجود
const app = read(path.join(PUB, 'app.js'));
N.ok(app.length > 1000, 'public/app.js موجود ومقروء', app.length);

// (٢) مفيش رابط tel: برقم ثابت — بره التعليقات
// TEL-322993762 (٣١ ديسمبر ٢٠٢٦، قرار main): رقم الشركة ورقم محمد **لازم** يبقوا روابط قابلة للضغط.
// اللي ممنوع: tel: فاضي، أو tel: جوّه إيميل. والتعليقات مش كود — الفحص بيتجاهلها.
const appNoComments = app.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
const litTel = (appNoComments.match(/tel:\s*['"`]?\s*\+?\d/g) || []);
N.ok(!litTel.length, 'app.js مافيهوش رابط tel: برقم مكتوب (بره التعليقات)', litTel.slice(0, 3).join(' · '));

// (٣) رقم ديزل ممنوع بالاسم — ولا في صفحة ولا في سكربت
const bannedHits = all.filter((p) => /\.(html?|js|cjs)$/i.test(p) && BANNED.some((b) => read(p).includes(b))).map(rel);
N.ok(!bannedHits.length, 'مفيش أثر للرقم ' + BANNED.join(' · ') + ' في أي ملف تحت public/', bannedHits.slice(0, 6).join(' · '));

// (٤) مفيش رابط واتساب برقم ديزل مكتوب في الكود — الرابط من الإعداد
const waLit = (app.match(/wa\.me\/(?:\+?20|0?1[0125])[0-9]{8,}/g) || []);
N.ok(!waLit.length, 'app.js مافيهوش wa.me برقم مكتوب (الرابط من الإعداد)', waLit.slice(0, 3).join(' · '));

// (٥) أرقام مصرية مكتوبة في app.js — مسموح أمثلة الشكل بس
// ٢٧ ديسمبر ٢٠٢٦ (قرار محمد 277721673): الـplaceholder المعروف 01XXXXXXXXX مسموح بالاسم — أي رقم مصري غيره لسه بيفشّل.
// PHONE-322993762 (٣١ ديسمبر ٢٠٢٦، قرار محمد): رقمه الشخصي 01000192313 بقى الرقم الرسمي المنشور.
// القاعدة القديمة «صفر رقم موبايل مصري في public/» اتغيّرت: الرقم المعتمد مسموح ومنشور، وأي رقم تاني ممنوع.
const ALLOWED_PHONES = ['01000192313', '201000192313', '20233367605'];
const _notAllowed = (n) => !ALLOWED_PHONES.some((a) => String(n).replace(/\D/g, '').endsWith(a.replace(/\D/g, '').slice(-9)));
const appNums = [...new Set((app.split('01XXXXXXXXX').join('').match(/(?<!\d)01[0125]\d{8}(?!\d)/g) || []))].filter(_notAllowed);
N.ok(!appNums.length, 'مفيش رقم موبايل غير المعتمد مكتوب في app.js (المعتمد: ' + ALLOWED_PHONES.join(' · ') + ')', appNums.join(' · '));

// (٦) المطبوع: تليفون الشركة مابيتطبعش في ترويسة/بوليصة/فاتورة
N.ok(!/['"]ت:\s*['"]\s*\+\s*s\.company_phone/.test(app) && !/phone:\s*s\.company_phone/.test(app), 'app.js مابيطبعش تليفون الشركة في ترويسة مستند أو بوليصة', '');

// (٧) كل صفحة — tel: برقم الشركة/محمد بس، ممنوع فاضي وممنوع إيميل
// قرار main ٣١ ديسمبر: موقع شركة نقل برقم مش قابل للضغط على الموبايل = عيب مش ميزة.
const TEL_OK = ['20233367605', '201000192313', '01000192313'];
const badTel = [];
for (const p of pages) {
  const html = read(p);
  for (const m of html.matchAll(/tel:([^"'<>\s]*)/gi)) {
    const v = String(m[1] || '').trim();
    const digits = v.replace(/\D/g, '');
    const okNum = TEL_OK.some((a) => digits.endsWith(a.replace(/\D/g, '').slice(-9)));
    if (!digits || /@/.test(v) || !okNum) badTel.push(rel(p) + ' → tel:' + v.slice(0, 30));
  }
}
N.ok(pages.length > 100 && badTel.length === 0, 'كل روابط tel: على رقم الشركة/محمد، مفيش فاضي ومفيش إيميل (' + pages.length + ' صفحة)', badTel.slice(0, 6).join(' · '));

// (٨) النص الظاهر — مفيش رقم موبايل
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

// (٩) أرقام مكتوبة جوه سكربتات الصفحات — أمثلة الشكل بس
const lit = [];
for (const p of all.filter((x) => /\.(html?|js|cjs)$/i.test(x))) {
// ٢٧ ديسمبر ٢٠٢٦ (قرار محمد 277721673): الـplaceholder المعروف 01XXXXXXXXX مسموح بالاسم — أي رقم مصري غيره لسه بيفشّل.
  const src = digitsOf(read(p)).split('01XXXXXXXXX').join('');
  for (const m of src.matchAll(/(?<!\d)01[0125]\d{8}(?!\d)/g)) lit.push(rel(p) + ':' + m[0]);
}
N.ok(!lit.length, 'صفر رقم موبايل مصري في أي ملف تحت public/ (بلا استثناء)', [...new Set(lit)].slice(0, 8).join(' · '));

// (١٠) الواتساب مسموح — الزرار موجود وبيفتح wa.me من قيمة مش من رقم مكتوب
const hw = read(path.join(PUB, 'how-we-work.html'));
N.ok(/أرسل التأهيل على واتساب/.test(hw) && /wa\.me\//.test(hw) && !/wa\.me\/\d/.test(hw), 'زرار الواتساب بيفتح wa.me من الإعداد (مفيش رقم مكتوب في الصفحة)', '');

// (٣) waLink لازم يقبل رابط كامل أو رقم — والفاضي مايطلعش زرار
const vm = require('node:vm');
const L2 = app.split('\n');
const iNum = L2.findIndex((l) => l.startsWith('function waNum'));
const iLink = L2.findIndex((l) => l.startsWith('function waLink'));
if (iNum < 0 || iLink < 0) N.ok(false, 'دوال واتساب (waNum/waLink) موجودة في app.js', '');
else {
  const ctx = { encodeURIComponent, arDigits: (v) => String(v == null ? '' : v) };
  const code = L2.slice(iNum, iLink).join('\n') + '\n' + L2.slice(iLink, iLink + 6).join('\n') + '\n;({ waLink });';
  const W = vm.runInNewContext(code, ctx).waLink;
  N.ok(/^https:\/\/wa\.me\/diziel2027(\?text=|$)/.test(W('https://wa.me/diziel2027', 'س')),
    'waLink: رابط كامل بيتبعت زي ما هو (+ ?text=) — مش بيتحول لأرقام', W('https://wa.me/diziel2027', 'س'));
  N.ok(W('01000192313', '') === 'https://wa.me/201000192313', 'waLink: رقم محلي بيتحول لـwa.me دولي', W('01000192313', ''));
  N.ok(W('', 'س') === '' && W(null, '') === '', 'waLink: الإعداد الفاضي = مفيش رابط (الزرار يختفي)', '');
}

N.done();
