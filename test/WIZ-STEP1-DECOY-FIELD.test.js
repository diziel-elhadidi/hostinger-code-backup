'use strict';
// ============================================================================
// test/WIZ-STEP1-DECOY-FIELD.test.js — ٢ يناير ٢٠٢٧
//   WIZ-STEP1-DECOY-FIELD: «آخر ميعاد تسليم *» فاضي على الشاشة والخطوة بتعدّي.
//   السبب: `wiz1Val` و`syncDates` بيقروا `document.querySelector('[name="deliver_by"]')` — **أول**
//   عنصر في الصفحة بالاسم. شاشة «تعديل بيانات الطلب» فيها نفس الاسم (`UJ-CLIENT-06`)، فلو ليها
//   قيمة مخزّنة، الفحص بيقراها والويزارد بيعدّي وحقله فاضي.
//   الحارس: المصدر هو **الحقل الظاهر**، والقيمة اللي على الشاشة فاضية ⇒ مفيش تقدّم.
//   التشغيل: node test/WIZ-STEP1-DECOY-FIELD.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : ''))); };
function need(mod) { try { return require(mod); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + mod + ' — شغّل `npm i ' + String(mod).replace(/^\.\.\//, '') + '`. الفحص **ماتعملش**، وده فشل مش نجاح.'); process.exit(1); } }
const fs = require('fs'), vm = require('vm');
const { JSDOM } = need('jsdom');
const SRC = fs.readFileSync(process.argv[2] || 'public/app.js', 'utf8');
const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://x.test/#/client', runScripts: 'outside-only', pretendToBeVisual: true });
const W = dom.window;
const anyUser = new Proxy({ username: 'c1', name: 'C', role: 'client', kind: 'client', must_change: false }, { get: (t, k) => (k in t ? t[k] : true) });
const ME = new Proxy({ user: anyUser, kind: 'client', settings: { brand_name: 'Diziel', currency: 'EGP' }, lists: new Proxy({}, { get: (t, k) => (k in t ? t[k] : []) }), attach: { kinds: [] } }, { get: (t, k) => (k in t ? t[k] : []) });
W.fetch = async (u) => {
  const url = String(u);
  let j = { projects: [] };
  if (/\/api\/(me|meta)$/.test(url)) j = ME;
  else if (/\/draft$/.test(url)) j = { code: 'REQ-TEST-1', status: 'مسودة' };
  return { ok: true, status: 200, headers: { get: () => null }, json: async () => j, text: async () => '{}' };
};
W.matchMedia = () => ({ matches: false, media: '', addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
W.scrollTo = () => {}; W.alert = () => {}; W.print = () => {};
process.on('unhandledRejection', (e) => console.log('REJ', String((e && e.stack) || e).slice(0, 300)));
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// أدوات الشاشة — كلها من الـDOM الحقيقي
const clickNext = () => run(`(() => { const a = document.querySelector('.actions') || document; const b = [...a.querySelectorAll('button')].find(x => /التالي/.test(String(x.textContent))); if (!b) return false; b.click(); return true; })()`);
const clickMode = (v) => run(`(() => { const b = [...document.querySelectorAll('.dz-s2b')].find(x => String(x.dataset.v || '') === ${JSON.stringify(v)}); if (!b) return false; b.click(); return true; })()`);
const lastOf = (nm) => `([...document.querySelectorAll('[name="${nm}"]')].pop())`;
const setField = (nm, val) => run(`(() => { const e = ${lastOf(nm)}; if (!e) return false; e.value = ${JSON.stringify(val)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
const state = () => run(`(() => {
  const db = [...document.querySelectorAll('[name="deliver_by"]')].pop();
  const mErr = [...document.querySelectorAll('.modal-b .err')].map(e => String(e.textContent || '')).join(' | ');
  return { onStep1: !!db, onStep2: !!document.querySelector('[name="from_place"]'),
    dbValue: db ? String(db.value || '') : null,
    dbMarked: !!(db && (db.dataset.miss === '1' || (db.closest('.field') || {}).querySelector && (db.closest('.field') || {}).querySelector('.dz-miss-mark'))),
    marks: document.querySelectorAll('.modal-b [data-miss="1"]').length,
    err: mErr };
})()`);
const future = (days) => { const d = new Date(Date.now() + days * 864e5); return d.toISOString().slice(0, 10); };

(async () => {
  const boot = async () => {
    // ديكوي: حقل تاني بنفس الاسم (زي شاشة تعديل الطلب) مخفي وله قيمة — موجود **قبل** الويزارد في الصفحة
    run(`(() => { const d = document.createElement('input'); d.type = 'date'; d.name = 'deliver_by'; d.value = '2027-03-01';
      d.id = 'dz-decoy-deliver-by'; d.style.display = 'none'; document.body.appendChild(d); return true; })()`);
    await run(`(async()=>{S.meta=S.meta||{};S.meta.user={username:'c1',name:'C',role:'client',kind:'client',must_change:false};S.meta.settings={brand_name:'Diziel',currency:'EGP'};
      PORTAL.home={lists:new Proxy({truck_type_allowed:['تريلا'],truck_types:['تريلا'],truck_type_specs:{},payment_methods:['نقدي'],calc_units:['طن'],transport_types:[]},{get:(t,k)=>(k in t?t[k]:[])}),places:[]};
      PORTAL.projects=[];PORTAL.reqDraft={step:1,cargo:[],w:{},tf:{}};PORTAL.reqResume=true;await requestForm();})()`);
    await wait(350);
  };

  await boot();
  let s = state();
  t('١) المعالج فتح على خطوة ١ وفيها «آخر ميعاد تسليم»', s.onStep1 === true && s.onStep2 === false, s);

  // ---------- «حجز الآن»: الحقل فاضي من الأول ----------
  t('٢) اختيار «حجز الآن»', clickMode('حجز الآن') === true);
  await wait(120);
  t('٣) ★ حقل الويزارد فاضي (وفيه حقل تاني مخفي بنفس الاسم بقيمة) — الضغط على «التالي»', (() => { clickNext(); return true; })() && true);
  await wait(350);
  s = state();
  t('٤) لسه على خطوة ١ (مافيش حقول خطوة ٢)', s.onStep1 === true && s.onStep2 === false, s);
  t('٥) الرسالة بتسمّي «آخر ميعاد تسليم»', /آخر ميعاد تسليم/.test(s.err), s.err);
  t('٦) الحقل نفسه متعلَّم (مش رسالة بس)', s.dbMarked === true || s.marks >= 1, s);

  // ---------- «حجز الآن»: العميل كتب تاريخ وبعدين مسحه ----------
  t('٧) كتابة تاريخ تسليم', setField('deliver_by', future(9)) === true);
  await wait(120);
  t('٨) مسح نفس الحقل (الشاشة بقت فاضية)', setField('deliver_by', '') === true);
  await wait(120);
  t('٩) الحقل الظاهر فاضي فعلًا', state().dbValue === '', state());
  clickNext();
  await wait(350);
  s = state();
  t('١٠) العيب الأصلي: القيمة الممسوحة مابتعدّيش الخطوة (الشاشة قبل الموديل)', s.onStep1 === true && s.onStep2 === false, s);
  t('١١) والرسالة بتسمّي الحقل تاني', /آخر ميعاد تسليم/.test(s.err), s.err);

  // ---------- الضابط الموجب: حقل مليان => الخطوة تتقدّم ----------
  t('١٢) كتابة تاريخ تسليم صحيح', setField('deliver_by', future(9)) === true);
  await wait(120);
  clickNext();
  await wait(600);
  s = state();
  t('١٣) الضابط الموجب: الخطوة اتقدّمت لخطوة ٢ لما الحقل مليان', s.onStep2 === true, s);
  t('١٤) ومفيش علامة ناقص على الحقل', s.marks === 0, s);

  // ---------- «حجز مسبق»: نفس القاعدة ----------
  await boot();
  t('١٥) اختيار «حجز مسبق»', clickMode('حجز مسبق') === true);
  await wait(150);
  setField('pickup_date', future(2)); setField('pickup_time', '09:30');
  await wait(120);
  clickNext();
  await wait(350);
  s = state();
  t('١٦) «حجز مسبق» + «آخر ميعاد تسليم» فاضي = مايقدّمش', s.onStep1 === true && s.onStep2 === false, s);
  t('١٧) والرسالة بتسمّي الحقل', /آخر ميعاد تسليم/.test(s.err), s.err);
  setField('deliver_by', future(5));
  await wait(120);
  t('١٨) مسح تاريخ التسليم في «حجز مسبق»', setField('deliver_by', '') === true);
  await wait(120);
  clickNext();
  await wait(350);
  s = state();
  t('١٩) الممسوح مايقدّمش في «حجز مسبق» كمان', s.onStep1 === true && s.onStep2 === false, s);
  setField('deliver_by', future(5));
  await wait(120);
  clickNext();
  await wait(600);
  s = state();
  t('٢٠) الضابط الموجب في «حجز مسبق»: اتقدّمت لما الحقل مليان', s.onStep2 === true, s);

  console.log('\nWIZ-STEP1-DECOY-FIELD: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(0);
})();
