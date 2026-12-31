'use strict';
// test/uj-party-email.test.js — UJ-PARTY-EMAIL: بريد الطرف في الكارت وفي حساب البوابة.
// العيب الأصلي (٢٩ ديسمبر): كارت الطرف مفيهوش بريد، وإنشاء حساب بوابة كان بيبعت { party, name, perms } بدون email.
//
// ٣١ ديسمبر — تصحيح الفحص نفسه: الفحص القديم كان بيقارن نص الكود بنص
//   h('p', ... p.email ? ' • بريد: ' + p.email ...) — وده شكل قديم. الكارت اتحوّل بعدها
//   لـtrf(' • بريد: {v}', { v: p.email }) (تجميع الجملة قبل الترجمة، I18N-SPLIT-STRINGS-1143)،
//   فالمقارنة النصية فضلت حمرا والبند اتقرا غلط كأن «الكارت مش بيعرض بريد».
//   الفحص بقى بيرندر صفحة الطرف الحقيقية (pageParty من public/app.js) جوه DOM (jsdom)
//   ويقرا النص الظاهر — مش بيقارن نص الكود. كمان بيتأكد إن طرف من غير بريد مبيطلعش عليه اللافتة.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const META = fs.readFileSync(path.join(ROOT, 'meta.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 90000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

// ── بيئة DOM جديدة لكل رندر: app.js بيتحمّل من جديد، فالفحص مستقل عن أي حالة سابقة ──
function makeEnv() {
  const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>',
    { url: 'https://dashboard.diziel.app/#/clients/C-1', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.fetch = async () => ({ ok: false, status: 401, headers: { get: () => null }, json: async () => ({}), text: async () => '' });
  w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
  w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
  w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
  const ctx = dom.getInternalVMContext();
  vm.runInContext(SRC, ctx, { filename: 'app.js' });
  vm.runInContext('S.meta = {user:{name:"Owner",role:"admin",manager:false},settings:{company_name:"ديزل"},attach:{kinds:["عقد"],max_mb:5},entities:{parties:{can:{update:true,create:true},fields:[{k:"type",t:"select"},{k:"status",t:"select"}]},operations:{fields:[]},offers:{fields:[]},trucks:{fields:[]},drivers:{fields:[]},tasks:{fields:[]}}};', ctx);
  return { w, ctx };
}

// بيرندر كارت الطرف الحقيقي ويرجّع النص الظاهر
async function renderParty(party) {
  const { w, ctx } = makeEnv();
  const payload = { party, is_client: true, ops_active: 0, ops_total: 0, operations: [], trucks: [], drivers: [], tasks: [], offers: [], statement: null, rating: null, health: null };
  vm.runInContext('api = function (p) { if (String(p).indexOf("party360/") === 0) return Promise.resolve(' + JSON.stringify(payload) + '); return Promise.resolve({}); };', ctx);
  const main = w.document.getElementById('main');
  await Promise.race([
    vm.runInContext('pageParty(document.getElementById("main"), ' + JSON.stringify(party.code) + ')', ctx),
    new Promise((_, no) => setTimeout(() => no(new Error('render timeout')), 20000))
  ]).catch((e) => { console.log('!! رندر فشل: ' + String(e && e.message).slice(0, 200)); });
  return main.textContent || '';
}

(async () => {
  // ١) الحقل موجود في الميتا (مصدر الحقيقة) والميجريشن في db.js
  const partiesBlk = META.slice(META.indexOf('parties: {'), META.indexOf('parties: {') + 2500);
  ok(/F\('email','الإيميل','text'/.test(partiesBlk), 'meta.js: الأطراف فيها حقل email', partiesBlk.indexOf("F('email'"));
  const DB = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
  ok(/ALTER TABLE "parties" ADD COLUMN "email" TEXT/.test(DB), 'db.js: ميجريشن عمود email على parties');

  // ٢) الرندر الحقيقي: الكارت بيعرض البريد
  const WITH = await renderParty({ code: 'C-1', name: 'النور للوجستيك', type: 'client', status: 'نشط', phone: '01001234567', email: 'ops@alnoor-logistics.com', contact: 'م. سامي', address: 'العبور', balance: 0, overdue: 0 });
  const line = (WITH.match(/تليفون:[^0-9]*[^\n]*/) || [''])[0];
  ok(WITH.indexOf('بريد: ops@alnoor-logistics.com') >= 0, 'الكارت بيعرض «بريد: ops@alnoor-logistics.com»', WITH.slice(WITH.indexOf('تليفون'), WITH.indexOf('تليفون') + 140));
  ok(WITH.indexOf('تليفون: 01001234567') >= 0, 'والتليفون جنبه في نفس السطر', line.slice(0, 120));

  // ٣) طرف من غير بريد: مفيش لافتة «بريد:» ومفيش فراغ غريب
  const WITHOUT = await renderParty({ code: 'C-2', name: 'الشرق للنقل', type: 'client', status: 'نشط', phone: '01112223334', email: '', contact: '', address: '', balance: 0, overdue: 0 });
  ok(WITHOUT.indexOf('بريد:') < 0, 'طرف من غير بريد ⇒ مفيش «بريد:» في الكارت', WITHOUT.slice(WITHOUT.indexOf('تليفون'), WITHOUT.indexOf('تليفون') + 100));
  ok(WITHOUT.indexOf('تليفون: 01112223334') >= 0, 'والتليفون لسه ظاهر', '');

  // ٤) نموذج حساب البوابة: خانة بريد متعبّاة من الطرف، والبريد في الـbody + تحقق قبل الإرسال
  const acc = SRC.slice(SRC.indexOf('function portalAccountsBox'), SRC.indexOf('function portalAccountsBox') + 4000);
  ok(/const em = h\('input', \{ type: 'email', dir: 'ltr', value: p\.email \|\| ''/.test(acc), 'خانة بريد متعبّاة من p.email');
  ok(/h\('label', \{\}, 'البريد الإلكتروني للطرف'\), em\)/.test(acc), 'الخانة معروضة في المودال');
  ok(/body: \{ party: p\.code, name: nm\.value, email: mail, perms: readPerms\(pr\) \}/.test(acc), 'البريد في جسم POST portal-accounts', (acc.match(/body: \{ party:[^}]*\}/) || [''])[0]);
  ok(/if \(!\/\^\[\^@\\s\]\+@\[\^@\\s\]\+\\\.\[\^@\\s\]\{2,\}\$\/\.test\(mail\)\)/.test(acc), 'تحقق من صيغة البريد قبل الإنشاء');
  ok(/err\.textContent = 'اكتب بريد صحيح للطرف قبل إنشاء الحساب'/.test(acc), 'رسالة واضحة لو البريد غلط');

  // ٥) صيغة البريد نفسها: حالات مقبولة ومرفوضة
  const RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
  ok(RE.test('ops@alnoor-logistics.com'), 'بريد صحيح مقبول');
  ok(!RE.test('ops@') && !RE.test('ops.alnoor.com') && !RE.test('a@b.c') && !RE.test(' a@b.com'), 'أشكال البريد الغلط مرفوضة');

  console.log('\nuj-party-email: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
