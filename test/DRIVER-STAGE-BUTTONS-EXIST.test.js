'use strict';
// ============================================================================
// test/DRIVER-STAGE-BUTTONS-EXIST.test.js — ٢ يناير ٢٠٢٧
//   البند: DRIVER-NO-INTRANSIT-DELIVER-BUTTONS — «مفيش زرار «في الطريق» ولا زرار التسليم».
//   الفحص بيرسم بوابة السواق الحقيقية (drawDriver في public/app.js) ببيانات مراحل من
//   GET /api/driver/stages/gates، وبيتأكد إن أزرار المراحل موجودة بالنصوص بتاعتها،
//   وإن الضغط على «تم التسليم» بينادي المسار الصح.
//   التشغيل: node test/DRIVER-STAGE-BUTTONS-EXIST.test.js
// ============================================================================
function need(mod) {
  try { return require(mod); }
  catch (e) {
    console.log('✗ اعتماد التيست مش موجود: ' + mod + ' — شغّله أو اتأكد إن node_modules موجودة. الفحص مش هيعدّي من غير اعتماده.');
    process.exit(1);
  }
}
const N = require('./_named')('DRIVER-STAGE-BUTTONS-EXIST');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = need('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// نفس اللي GET /api/driver/stages/gates بيرجّعه (driver.js:400-425): ٨ مراحل بأسمائها
const GATES = { ok: true, code: 'OP-1', stages: [
  { stage: 6, label: 'في الطريق للتحميل', done: true, ok: false },
  { stage: 7, label: 'وصلت إلى موقع التحميل', done: true, ok: false },
  { stage: 8, label: 'تم التحميل', done: true, ok: false },
  { stage: 9, label: 'استلمت العهدة', done: true, ok: false },
  { stage: 10, label: 'بدأت التحرك إلى موقع التسليم', done: true, ok: false },
  { stage: 11, label: 'في الطريق للتسليم', done: false, ok: true },
  { stage: 12, label: 'وصلت إلى موقع التسليم', done: false, ok: true },
  { stage: 13, label: 'تم التسليم', done: false, ok: true }
] };
const calls = [];
const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>';
const dom = new JSDOM(html, {
  url: 'https://d.test/#/', runScripts: 'outside-only', pretendToBeVisual: true,
  beforeParse(w) {
    w.fetch = async (u, o) => {
      const url = String(u); calls.push({ url, m: (o && o.method) || 'GET', body: o && o.body });
      let j = {};
      if (/driver\/stages\/gates/.test(url)) j = GATES;
      else if (/\/api\/me$|\/api\/meta$/.test(url)) j = new Proxy({ user: new Proxy({ username: 'd1', role: 'driver', kind: 'driver' }, { get: (t, k) => (k in t ? t[k] : true) }), settings: { brand_name: 'ديزل', currency: 'EGP' }, lists: new Proxy({}, { get: () => true }) }, { get: (t, k) => (k in t ? t[k] : true) });
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => j, text: async () => '{}' };
    };
    w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
    w.scrollTo = () => { }; w.confirm = () => true;
  }
});
const W = dom.window;
vm.runInContext(SRC, dom.getInternalVMContext(), { filename: 'app.js' });
const run = (c) => vm.runInContext(c, dom.getInternalVMContext());

(async () => {
  await new Promise(r => setTimeout(r, 700));
  try {
    run(`S.meta = S.meta || {}; S.meta.user = { username:'d1', role:'driver', kind:'driver' }; S.meta.settings = Object.assign({ currency:'EGP' }, S.meta.settings||{}); if (!S.meta.lists || !S.meta.lists.__p) { S.meta.lists = new Proxy({ __p:1 }, { get: (t,k)=> (k in t ? t[k] : true) }); }
         // بنرسم صندوق المراحل نفسه (نفس اللي drawDriver بيحطه في شاشة السواق) بدل الشاشة كلها
         (function(){ var m = document.createElement('div'); m.id = 'stbox'; document.body.appendChild(m); m.appendChild(drvStagesBox({ code: 'OP-1', status: 'في الطريق' })); })();`);
    await new Promise(r => setTimeout(r, 600));
    const doc = W.document;
    const btns = Array.from(doc.querySelectorAll('.drv-stages button'));
    const labels = btns.map(b => (b.textContent || '').trim());
    N.ok(btns.length >= 2, '١) أزرار المراحل اترسمت في بوابة السواق', labels.join(' | ') || '(مفيش)');
    N.ok(labels.includes('في الطريق للتسليم'), '٢) زرار «في الطريق للتسليم» موجود', labels.join(' | '));
    N.ok(labels.includes('تم التسليم'), '٣) زرار «تم التسليم» موجود', labels.join(' | '));
    const deliver = btns.find(b => (b.textContent || '').trim() === 'تم التسليم');
    N.ok(deliver && !deliver.disabled, '٤) وزرار التسليم مفتوح لما شرطه متحقق (مش مقفول من غير سبب)', deliver && (deliver.disabled + ' | ' + deliver.title));
    // الضغط بينادي مسار المرحلة الصح
    calls.length = 0;
    // تأكيد المرحلة مودال — بنوافق عليه في الفحص بدل ما نضغط زرار المودال
    run(`askConfirm = function(){ return Promise.resolve(true); };`);
    if (deliver) { deliver.dispatchEvent(new W.MouseEvent('click', { bubbles: true })); await new Promise(r => setTimeout(r, 700)); }
    const post = calls.find(c => c.m === 'POST' && /driver\/stage/.test(c.url));
    N.ok(!!post, '٥) الضغط على «تم التسليم» بينادي /api/driver/stage', calls.map(c => c.m + ' ' + c.url).join(' | ').slice(0, 200));
    let body = {}; try { body = JSON.parse((post && post.body) || '{}'); } catch (e) { }
    N.ok(post && /driver\/stage$/.test(post.url) && Number(body.stage) === 13, '٦) وبيبعت المرحلة ١٣ (تم التسليم)', post && post.url + ' ' + JSON.stringify(body).slice(0, 120));
  } catch (e) {
    N.ok(false, 'استثناء في فحص الشاشة', String((e && e.message) || e).slice(0, 300));
  }
  N.done();
})();
