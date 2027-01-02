'use strict';
// ============================================================================
// test/route-permission-message.test.js — UJ-PERM-01 (١٢ ديسمبر) / تصحيح ٣١ ديسمبر
//   العيب الأصلي: راوت موجود ومحمي بصلاحية كان بيرد «الصفحة غير موجودة»، فالموظف يفتكر
//   الشاشة ناقصة وهي موجودة (البوالص · الوقود · الإعدادات).
//   الإصلاح (h60): كارت صلاحية واضح باسم الصلاحية المطلوبة + زر «اطلب صلاحية».
//
//   تصحيح ٣١ ديسمبر: الفحص القديم كان بيدوّر على نصوص وترتيب سطور بعينهم من نسخة قديمة
//   («ودي مش صفحة مفقودة ولا عيب في النظام» و`else if (!permCard(k, main)) main.append(...)`).
//   الكارت اتكتب بصيغة تانية («ليس عيبًا في النظام وليست الصفحة مفقودة») والسطر اتغيّر شكله،
//   فالفحص فضل أحمر والبند اتقرا كأن الشاشة بترد «الصفحة غير موجودة» — وهي بترد كارت صلاحية.
//   الفحص بقى بينفّذ permCard الحقيقية من public/app.js في DOM ويقرا اللي بيتعرض.
// التشغيل: node test/route-permission-message.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else { console.log('✓ ' + l); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>',
  { url: 'https://dashboard.diziel.app/#/journal', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.fetch = async () => ({ ok: false, status: 401, headers: { get: () => null }, json: async () => ({}), text: async () => '' });
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
vm.runInContext('S.meta = { user: { name: "سامي", username: "sami", role: "sales" }, entities: { clients: {}, offers: {} }, settings: {} };', ctx);

// بينفّذ الكارت الحقيقي على راوت محمي ويعرّج على DOM
function card(k) {
  const main = w.document.createElement('div');
  const ret = vm.runInContext('permCard(' + JSON.stringify(k) + ', window.__main)', ctx) ;
  return { ret, text: main.textContent || '' };
}
w.__main = w.document.createElement('div');
function card2(k) {
  const main = w.document.createElement('div');
  w.__main = main;
  const ret = vm.runInContext('permCard(' + JSON.stringify(k) + ', window.__main)', ctx);
  return { ret, text: main.textContent || '', html: main.innerHTML };
}

// ١) راوت محمي بيرجّع كارت، مش «الصفحة غير موجودة»
const j = card2('journal');
ok(j.ret === true, 'permCard(«journal») بترجّع true (الراوت معروف ومحمي)', j.ret);
ok(j.text.indexOf('ليست لديك صلاحية') >= 0, 'الكارت عنوانه «ليست لديك صلاحية هذه الشاشة»', j.text.slice(0, 80));
ok(j.text.indexOf('الصفحة غير موجودة') < 0, 'الكارت مبيقولش «الصفحة غير موجودة»', j.text);
ok(/ليست الصفحة مفقودة|مش صفحة مفقودة/.test(j.text), 'الكارت بيقول صراحة إنها مش صفحة مفقودة', j.text.slice(0, 200));
ok(j.text.indexOf('الحسابات والمالية') >= 0, 'الكارت بيسمّي الصلاحية المطلوبة («الحسابات والمالية»)', j.text.slice(0, 200));
ok(/اطلب صلاحية/.test(j.text), 'فيه زر «اطلب صلاحية»');
ok(/الرجوع للوحة التحكم/.test(j.text), 'فيه طريق رجوع للوحة التحكم');

// ٢) راوت مش محمي/مش معروف: مفيش كارت (بيرجع false ويسيب الشاشة لمسار الكيانات أو السقوط)
const c = card2('clients');
ok(c.ret === false && (c.text || '').indexOf('صلاحية') < 0, 'permCard(«clients») بترجّع false — مسار الكيانات بيمسكها', { ret: c.ret, text: c.text.slice(0, 60) });

// ٣) كل راوت محمي في ROUTE_PERM بيرجّع كارت فعلًا (مش واحد بس)
const keys = vm.runInContext('Object.keys(ROUTE_PERM)', ctx);
const missed = keys.filter((k) => { const r = card2(k); return r.ret !== true || r.text.indexOf('صلاحية') < 0; });
ok(keys.length >= 20, 'ROUTE_PERM فيه قايمة راوتات محمية', String(keys.length));
ok(missed.length === 0, 'كل راوت محمي بيرجّع كارت صلاحية', missed.join(','));

// ٤) الترتيب: كارت الصلاحية قبل مسار السقوط، و«الصفحة غير موجودة» مش بتطلع لراوت محمي
const iCard = SRC.indexOf('else if (permCard(k, main))');
const iNoPerm = SRC.indexOf('noPermCard(k)) { }');
const iFallback = SRC.indexOf("tr('الصفحة غير موجودة')");
ok(iCard > 0, 'الراوتر بينادي permCard(k, main)', iCard);
ok(iNoPerm > 0 && iNoPerm < iFallback, 'مسار «معروف بدون صلاحية» (noPermCard) قبل مسار السقوط', { iNoPerm, iFallback });
ok(iCard > 0 && iFallback > iCard, 'مسار السقوط «الصفحة غير موجودة» بعد كارت الصلاحية', { iCard, iFallback });

// ٥) مسار السقوط واحد بس (مفيش نسخة تانية بترد «مفقودة» من مكان مختلف)
const fallbacks = (SRC.match(/tr\('الصفحة غير موجودة'\)/g) || []).length;
ok(fallbacks === 1, 'مسار السقوط «الصفحة غير موجودة» واحد بس', String(fallbacks));

console.log((fails ? '✗ ' : '✓ ') + checks + ' فحص، ' + fails + ' فشل');
process.exit(fails ? 1 : 0);
