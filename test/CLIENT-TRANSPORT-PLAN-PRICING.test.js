'use strict';
// ============================================================================
// test/CLIENT-TRANSPORT-PLAN-PRICING.test.js — ٢ يناير ٢٠٢٧
//   البند: CLIENT-TRANSPORT-PLAN-PRICING — «السعر التقديري: —» ورسالة
//   «النوع غير موجود في قائمة التسعير» على خطة النقل.
//   السبب: شاشة الخطة كانت بتاخد نوع العربية من lists.truck_types، والتسعير بيدوّر
//   على الاسم الحرفي في factors[truck].options (pricing.js:637) — قايمتين مختلفتين.
//   الفحص بيشغّل شاشة الخطط الحقيقية (public/plan.js) في jsdom وبيقرا القايمة المعروضة.
//   التشغيل: node test/CLIENT-TRANSPORT-PLAN-PRICING.test.js
// ============================================================================
function need(mod) {
  try { return require(mod); }
  catch (e) {
    console.log('✗ اعتماد التيست مش موجود: ' + mod + ' — شغّله أو اتأكد إن node_modules موجودة. الفحص مش هيعدّي من غير اعتماده.');
    process.exit(1);
  }
}
const N = require('./_named')('CLIENT-TRANSPORT-PLAN-PRICING');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = need('jsdom');
const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const PLAN = fs.readFileSync(path.join(ROOT, 'public', 'plan.js'), 'utf8');

// قايمة التطبيق وقايمة التسعير مختلفة — دي المشكلة الأصلية
const APP_TRUCKS = ['تريلا', 'جامبو'];
const PRICE_TRUCKS = ['تريلا مسطح', 'جامبو ٤م'];
const PLANS = {
  lists: { truck_types: APP_TRUCKS, cargo_types: ['حديد'], frequency: ['مرة واحدة'], permit_options: ['لا تصاريح'] },
  templates: [], analysis: [],
  plans: [
    { id: 7, name: 'خطة قديمة', from_place: 'القاهرة', to_place: 'أسيوط', truck_type: 'تريلا', tons: 20, trucks_count: 1, frequency: 'مرة واحدة', est_price: null, est_note: 'نوع العربية «تريلا» غير موجود في قائمة التسعير', can_edit: true, can_delete: true },
    { id: 8, name: 'خطة مسعّرة', from_place: 'القاهرة', to_place: 'أسيوط', truck_type: 'تريلا مسطح', tons: 20, trucks_count: 1, frequency: 'مرة واحدة', est_price: 12500, est_cur: 'EGP', can_edit: true, can_delete: true }
  ]
};

const calls = [];
const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>';
const dom = new JSDOM(html, {
  url: 'https://d.test/#/plans', runScripts: 'outside-only', pretendToBeVisual: true,
  beforeParse(w) {
    w.fetch = async (u, o) => {
      const url = String(u); calls.push({ url, m: (o && o.method) || 'GET' });
      let j = {};
      if (/\/api\/portal\/plans$/.test(url)) j = PLANS;
      else if (/\/api\/pricing\/options/.test(url)) j = { enabled: true, places: ['القاهرة', 'أسيوط'], asks: [{ id: 'truck', name: 'نوع السيارة', options: PRICE_TRUCKS }] };
      else if (/\/api\/me$|\/api\/meta$/.test(url)) j = new Proxy({ user: new Proxy({ username: 'c1', role: 'client', kind: 'client' }, { get: (t, k) => (k in t ? t[k] : true) }), settings: { brand_name: 'ديزل', currency: 'EGP' }, lists: new Proxy({}, { get: () => true }) }, { get: (t, k) => (k in t ? t[k] : true) });
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => j, text: async () => '{}' };
    };
    w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
    w.scrollTo = () => { };
  }
});
const W = dom.window;
vm.runInContext(APP, dom.getInternalVMContext(), { filename: 'app.js' });
const run = (c) => vm.runInContext(c, dom.getInternalVMContext());

(async () => {
  await new Promise(r => setTimeout(r, 700));
  try {
    run(`S.meta = S.meta || {}; S.meta.user = { username:'c1', role:'client', kind:'client' }; S.meta.settings = Object.assign({ currency:'EGP' }, S.meta.settings||{}); if (!S.meta.lists || !S.meta.lists.__p) { S.meta.lists = new Proxy({ __p:1 }, { get: (t,k)=> (k in t ? t[k] : true) }); }`);
    vm.runInContext(PLAN, dom.getInternalVMContext(), { filename: 'plan.js' });
    run(`(function(){ var m=document.createElement('div'); m.id='ptest'; document.body.appendChild(m); m.appendChild(window.pageTransportPlans()); })()`);
    await new Promise(r => setTimeout(r, 900));
    const doc = W.document;
    N.ok(!!doc.getElementById('ptest'), '١) شاشة الخطط اتحمّلت');
    N.ok(calls.some(c => /pricing\/options/.test(c.url)), '٢) الشاشة بتقرا قايمة التسعير من السيرفر');

    // نفتح «خطة جديدة» ونقرا قايمة نوع العربية
    const newBtn = Array.from(doc.querySelectorAll('button')).find(b => /خطة جديدة/.test(b.textContent || ''));
    N.ok(!!newBtn, '٣) زرار «خطة جديدة» موجود');
    if (newBtn) { newBtn.dispatchEvent(new W.MouseEvent('click', { bubbles: true })); await new Promise(r => setTimeout(r, 300)); }
    const dlg = doc.querySelector('.overlay .modal');
    N.ok(!!dlg, '٤) نموذج الخطة فتح');
    const selects = dlg ? Array.from(dlg.querySelectorAll('select')) : [];
    // القايمة الصح هي اللي فيها أسماء التسعير
    const hasPrice = selects.some(s => Array.from(s.options).some(o => o.value === PRICE_TRUCKS[0]));
    const hasAppOnly = selects.some(s => Array.from(s.options).some(o => o.value === APP_TRUCKS[0]) && !Array.from(s.options).some(o => o.value === PRICE_TRUCKS[0]));
    N.ok(hasPrice, '٥) قايمة نوع العربية جاية من التسعير («' + PRICE_TRUCKS[0] + '»)', selects.map(s => Array.from(s.options).map(o => o.value).join('/')).join(' | ').slice(0, 200));
    N.ok(!hasAppOnly, '٦) ومفيش قايمة تانية بأسماء مش مسعّرة («' + APP_TRUCKS[0] + '» لوحدها)', selects.map(s => Array.from(s.options).map(o => o.value).join('/')).join(' | ').slice(0, 200));
    run('closeModal && closeModal()');
    await new Promise(r => setTimeout(r, 200));

    // خطة محفوظة بنوع مش مسعّر: لازم يبان السبب قبل الضغط
    const editBtn = Array.from(doc.querySelectorAll('button')).find(b => /تعديل|تعديل الخطة/.test(b.textContent || ''));
    if (editBtn) {
      editBtn.dispatchEvent(new W.MouseEvent('click', { bubbles: true }));
      await new Promise(r => setTimeout(r, 300));
      const d2 = doc.querySelector('.overlay .modal');
      const opts = d2 ? Array.from(d2.querySelectorAll('select option')).map(o => o.textContent) : [];
      N.ok(opts.some(t => /مش في قايمة التسعير/.test(t)), '٧) خطة بنوع مش مسعّر بيبان عليها السبب قبل الحفظ', opts.join(' | ').slice(0, 200));
    } else N.ok(false, '٧) زرار تعديل الخطة مش موجود');
    run('closeModal && closeModal()');
    await new Promise(r => setTimeout(r, 200));
    // خطة بلا سعر: السبب بيظهر مكان «—»
    const txt = (doc.body.textContent || '');
    N.ok(/مش متسعّر/.test(txt) && /غير موجود في قائمة التسعير/.test(txt), '٨) الخطة اللي مش متسعّرة بتوري السبب مكان «—»', txt.slice(0, 160));
    N.ok(/12,500|12500/.test(txt), '٩) والخطة المسعّرة بتوري السعر', txt.slice(0, 160));
  } catch (e) {
    N.ok(false, 'استثناء في فحص الشاشة', String((e && e.message) || e).slice(0, 300));
  }
  N.done();
})();
