'use strict';
// ============================================================================
// test/CLIENT-ORDER-DETAILS-BROKEN.test.js — ٢ يناير ٢٠٢٧
//   البند: CLIENT-ORDER-DETAILS-BROKEN — شاشة تفاصيل الطلب في تطبيق العميل مرسومة مكسورة
//   (خلفية بيضا · خطوط حمرا وصفرا · أزرار بايظة).
//   السبب: stepper(s, s.stages, times) كانت بتقع لما السيرفر مابيبعتش stages
//   (Cannot read properties of undefined (reading 'map')) — والصفحة كلها تفشل والعميل
//   يفضل على رسالة خطأ. الفحص بيرسم الشاشة الحقيقية ويتأكد إنها بتترسم كاملة.
//   التشغيل: node test/CLIENT-ORDER-DETAILS-BROKEN.test.js
// ============================================================================
function need(mod) {
  try { return require(mod); }
  catch (e) {
    console.log('✗ اعتماد التيست مش موجود: ' + mod + ' — شغّله أو اتأكد إن node_modules موجودة. الفحص مش هيعدّي من غير اعتماده.');
    process.exit(1);
  }
}
const N = require('./_named')('CLIENT-ORDER-DETAILS-BROKEN');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = need('jsdom');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// نفس اللي /api/portal/shipment/:code بيرجّعه — بس **من غير stages** (اللي كسر الشاشة)
const SHIP = { code: 'OP-1', start_date: '2027-01-02', status: 'في الطريق', timeline: [], cargo: 'حديد', tons: 20,
  plate: 'ABC-123', accept_state: 'ok', client_ok: 'موافق', driver_phone: '01000000000' };

async function render(ship) {
  const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>';
  const dom = new JSDOM(html, {
    url: 'https://d.test/#/shipment/OP-1', runScripts: 'outside-only', pretendToBeVisual: true,
    beforeParse(w) {
      w.fetch = async (u) => {
        const url = String(u); let j = {};
        if (/portal\/shipment\//.test(url)) j = ship;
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
  await new Promise(r => setTimeout(r, 700));
  run(`S.meta = S.meta || {}; S.meta.user = { username:'c1', role:'client', kind:'client' }; S.meta.settings = Object.assign({ currency:'EGP' }, S.meta.settings||{}); if (!S.meta.lists || !S.meta.lists.__p) { S.meta.lists = new Proxy({ __p:1 }, { get: (t,k)=> (k in t ? t[k] : true) }); } PORTAL.home = { kind:'client', party:{ name:'شركة' }, perms:{}, summary:{ requests_active:0, active:0, offers_open:0 } };`);
  let threw = null;
  try { await run(`portalShipment('OP-1')`); } catch (e) { threw = String((e && e.message) || e); }
  await new Promise(r => setTimeout(r, 400));
  return { doc: W.document, threw };
}

(async () => {
  // ١) السيرفر مابعتش stages — الحالة اللي كانت بتكسر الشاشة
  const a = await render(SHIP);
  N.ok(!a.threw, '١) الشاشة مابقتش تقع لما stages ناقصة', a.threw || '');
  N.ok(a.doc.querySelectorAll('.panel').length >= 2, '٢) الصفحة اترسمت ببانلاتها (مش صفحة فاضية)', String(a.doc.querySelectorAll('.panel').length));
  N.ok(!!a.doc.querySelector('.steps'), '٣) شريط المراحل اترسم بالقايمة الافتراضية');
  const steps = a.doc.querySelectorAll('.steps .step').length;
  N.ok(steps >= 4, '٤) وفيه مراحل ظاهرة', String(steps));
  const bodyTxt = a.doc.body.textContent || '';
  N.ok(/OP-1/.test(bodyTxt) && /حديد/.test(bodyTxt), '٥) وبيانات الطلب ظاهرة (الكود والبضاعة)', bodyTxt.slice(0, 120));
  N.ok(a.doc.querySelectorAll('#main .err').length === 0, '٦) ومفيش صندوق خطأ أحمر في الصفحة', String(a.doc.querySelectorAll('#main .err').length));

  // ٢) السيرفر بعت stages — لازم تتحترم زي ما هي (مش نستبدلها بالافتراضي)
  const b = await render(Object.assign({}, SHIP, { stages: ['أ', 'ب', 'ج', 'د', 'ه'] }));
  const bSteps = Array.from(b.doc.querySelectorAll('.steps .step')).map(x => (x.textContent || '').trim());
  N.ok(bSteps.length === 5, '٧) لما stages موجودة بتتحترم (٥ مراحل)', String(bSteps.length));
  N.ok(bSteps.join('').includes('ه'), '٨) ونص المراحل اللي من السيرفر هو الظاهر', bSteps.join(' | '));
  N.done();
})();
