'use strict';
// ============================================================================
// test/DRIVER-UPLOAD-MODAL.test.js — ٢ يناير ٢٠٢٧
//   البند: DRIVER-UPLOAD-MODAL-STUCK — مودال «رفع: صورة (اختياري)» في «مستنداتي»
//   مش بيتقفل بـ«رفع» ولا «إغلاق» ولا «✕» ولا Escape، وتاريخ الانتهاء مش بيتحفظ.
//   الفحص بيفتح المودال الحقيقي من public/driverdocs.js ويجرّب كل مسار إغلاق،
//   ويرفع ملف فعلي ويتأكد إن التاريخ وصل السيرفر، وبيتحقق من الضابط السالب.
//   التشغيل: node test/DRIVER-UPLOAD-MODAL.test.js
// ============================================================================
function need(mod) {
  try { return require(mod); }
  catch (e) {
    console.log('✗ اعتماد التيست مش موجود: ' + mod + ' — شغّله أو اتأكد إن node_modules موجودة. الفحص مش هيعدّي من غير اعتماده.');
    process.exit(1);
  }
}
const N = require('./_named')('DRIVER-UPLOAD-MODAL');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = need('jsdom');
const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const DD = fs.readFileSync(path.join(ROOT, 'public', 'driverdocs.js'), 'utf8');

const calls = [];
const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>';
const dom = new JSDOM(html, {
  url: 'https://d.test/#/me', runScripts: 'outside-only', pretendToBeVisual: true,
  beforeParse(w) {
    w.fetch = async (u, o) => {
      const url = String(u); calls.push({ url, m: (o && o.method) || 'GET', body: o && o.body });
      let j = {};
      if (/driver\/profile-docs/.test(url)) j = (o && o.method === 'POST') ? { ok: true, id: 9 } : { docs: [], kinds: ['رخصة قيادة'], optional_kinds: [], items: [], enforce: false };
      else if (/\/api\/me$|\/api\/meta$/.test(url)) j = new Proxy({ user: new Proxy({ username: 'd1', role: 'driver', kind: 'driver' }, { get: (t, k) => (k in t ? t[k] : true) }), settings: { brand_name: 'ديزل', currency: 'EGP' }, lists: new Proxy({}, { get: () => true }) }, { get: (t, k) => (k in t ? t[k] : true) });
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => j, text: async () => '{}' };
    };
    w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
    w.scrollTo = () => { };
  }
});
const W = dom.window;
vm.runInContext(APP, dom.getInternalVMContext(), { filename: 'app.js' });
const run = (c) => vm.runInContext(c, dom.getInternalVMContext());

const openDlg = async () => {
  const doc = W.document;
  const up = Array.from(doc.querySelectorAll('#dd button')).find(b => /^رفع/.test((b.textContent || '').trim()));
  if (!up) return null;
  up.dispatchEvent(new W.MouseEvent('click', { bubbles: true }));
  await new Promise(r => setTimeout(r, 250));
  return doc.querySelector('.overlay .modal');
};
const btnIn = (mdl, re) => Array.from(mdl.querySelectorAll('button')).find(b => re.test((b.textContent || '').trim()));

(async () => {
  await new Promise(r => setTimeout(r, 700));
  try {
    run(`S.meta = S.meta || {}; S.meta.user = { username:'d1', role:'driver', kind:'driver' }; S.meta.settings = Object.assign({ currency:'EGP' }, S.meta.settings||{}); if (!S.meta.lists || !S.meta.lists.__p) { S.meta.lists = new Proxy({ __p:1 }, { get: (t,k)=> (k in t ? t[k] : true) }); }`);
    vm.runInContext(DD, dom.getInternalVMContext(), { filename: 'driverdocs.js' });
    run(`(function(){ var m = document.createElement('div'); m.id='dd'; document.body.appendChild(m); m.appendChild(window.drvDocsPanel()); })()`);
    await new Promise(r => setTimeout(r, 500));
    const doc = W.document;

    // ١) المودال بيفتح
    let mdl = await openDlg();
    N.ok(!!mdl, '١) مودال الرفع فتح من «مستنداتي»');
    N.ok(mdl && /تاريخ الانتهاء/.test(mdl.textContent || ''), '٢) فيه خانة تاريخ الانتهاء');

    // ٢) Escape
    doc.dispatchEvent(new W.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await new Promise(r => setTimeout(r, 250));
    N.ok(!doc.querySelector('.overlay .modal'), '٣) Escape بيقفل المودال');

    // ٣) ✕
    mdl = await openDlg();
    const x = mdl && btnIn(mdl, /^×$/);
    N.ok(!!x, '٤) فيه زرار ✕');
    if (x) { x.dispatchEvent(new W.MouseEvent('click', { bubbles: true })); await new Promise(r => setTimeout(r, 250)); }
    N.ok(!doc.querySelector('.overlay .modal'), '٥) ✕ بيقفل المودال');

    // ٤) «إغلاق»
    mdl = await openDlg();
    const closeB = mdl && btnIn(mdl, /^إغلاق$/);
    N.ok(!!closeB, '٦) فيه زرار «إغلاق»');
    if (closeB) { closeB.dispatchEvent(new W.MouseEvent('click', { bubbles: true })); await new Promise(r => setTimeout(r, 250)); }
    N.ok(!doc.querySelector('.overlay .modal'), '٧) «إغلاق» بيقفل المودال');

    // ٥) الضابط السالب: «رفع» من غير ملف ⇒ رسالة، والمودال فاضل مفتوح
    mdl = await openDlg();
    const upBtn = mdl && btnIn(mdl, /^رفع$/);
    N.ok(!!upBtn, '٨) فيه زرار «رفع» جوه المودال');
    if (upBtn) { upBtn.dispatchEvent(new W.MouseEvent('click', { bubbles: true })); await new Promise(r => setTimeout(r, 300)); }
    N.ok(!!doc.querySelector('.overlay .modal'), '٩) «رفع» من غير ملف مايقفلش المودال (خطأ مفهوم بدل إغلاق صامت)');
    N.ok(/اختر ملف/.test((doc.querySelector('.overlay .modal') || {}).textContent || ''), '١٠) وبيقول «اختر ملفاً أولاً»');

    // ٦) الرفع الحقيقي: ملف + تاريخ ⇒ التاريخ يتبعت والمودال يقفل
    mdl = doc.querySelector('.overlay .modal');
    const fileIn = mdl.querySelector('input[type=file]'), dateIn = mdl.querySelector('input[type=date]');
    const f = new W.File([new Uint8Array([1, 2, 3, 4])], 'lic.jpg', { type: 'image/jpeg' });
    Object.defineProperty(fileIn, 'files', { value: [f], configurable: true });
    dateIn.value = '2027-06-30';
    calls.length = 0;
    const upBtn2 = btnIn(mdl, /^رفع$/);
    if (upBtn2) { upBtn2.dispatchEvent(new W.MouseEvent('click', { bubbles: true })); await new Promise(r => setTimeout(r, 800)); }
    const post = calls.find(c => c.m === 'POST' && /driver\/profile-docs/.test(c.url));
    N.ok(!!post, '١١) الرفع بعت POST /api/driver/profile-docs', calls.map(c => c.m + ' ' + c.url).join(' | ').slice(0, 160));
    let body = {}; try { body = JSON.parse((post && post.body) || '{}'); } catch (e) { }
    N.ok(body.expiry === '2027-06-30', '١٢) تاريخ الانتهاء اللي كتبته وصل السيرفر', String(body.expiry));
    N.ok(!doc.querySelector('.overlay .modal'), '١٣) وبعد الرفع الناجح المودال اتقفل');
  } catch (e) {
    N.ok(false, 'استثناء في فحص الشاشة', String((e && e.stack) || (e && e.message) || e).slice(0, 400));
  }
  N.done();
})();
