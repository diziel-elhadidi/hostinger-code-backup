'use strict';
// ============================================================================
// test/DRIVER-DOCS-BANNER.test.js — ٢ يناير ٢٠٢٧
//   البند: DRIVER-DOCS-BANNER-USES-ENFORCE.
//   لافتة شاشة السواق كانت بتقول «مش هتقدر تبدأ أول نقلة قبل رفعهم واعتمادهم» حتى
//   والمفتاح docs_gate_enforce مقفول — وعد بالمنع مش حاصل.
//   المطلوب: اللافتة تقرا enforce من GET /api/driver/profile-docs:
//     enforce=true  ⇒ النص الحالي (منع حقيقي)
//     enforce=false ⇒ «مستنداتك ناقصة — ارفعهم واعتمدهم» (تحذير)
//   الفحص بيشغّل drvDocsPanel الحقيقية في jsdom وبيتعامل معاها بالعرض، مش بيقيس نص في الكود.
//   التشغيل: node test/DRIVER-DOCS-BANNER.test.js
// ============================================================================
function need(mod) {
  try { return require(mod); }
  catch (e) {
    console.log('✗ اعتماد التيست مش موجود: ' + mod + ' — شغّله أو اتأكد إن node_modules موجودة. الفحص مش هيعدّي من غير اعتماده.');
    process.exit(1);
  }
}
const N = require('./_named')('DRIVER-DOCS-BANNER');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = need('jsdom');
const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const DD = fs.readFileSync(path.join(ROOT, 'public', 'driverdocs.js'), 'utf8');

const STRONG = 'مش هتقدر تبدأ أول نقلة';
const SOFT = 'مستنداتك ناقصة';

async function panel(payload) {
  const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>';
  const dom = new JSDOM(html, {
    url: 'https://d.test/#/me', runScripts: 'outside-only', pretendToBeVisual: true,
    beforeParse(w) {
      w.fetch = async (u) => {
        const url = String(u);
        let j = {};
        if (/driver\/profile-docs/.test(url)) j = payload;
        else if (/\/api\/me$|\/api\/meta$/.test(url)) j = new Proxy({ user: new Proxy({ username: 'd1', role: 'driver', kind: 'driver' }, { get: (t, k) => (k in t ? t[k] : true) }), settings: { brand_name: 'ديزل', currency: 'EGP' }, lists: new Proxy({}, { get: () => true }) }, { get: (t, k) => (k in t ? t[k] : true) });
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => j, text: async () => '{}' };
      };
      w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
      w.scrollTo = () => { };
    }
  });
  const W = dom.window;
  vm.runInContext(APP, dom.getInternalVMContext(), { filename: 'app.js' });
  await new Promise(r => setTimeout(r, 700));
  const run = (c) => vm.runInContext(c, dom.getInternalVMContext());
  run(`S.meta = S.meta || {}; S.meta.user = { username:'d1', role:'driver', kind:'driver' }; S.meta.settings = Object.assign({ currency:'EGP' }, S.meta.settings||{}); if (!S.meta.lists || !S.meta.lists.__p) { S.meta.lists = new Proxy({ __p:1 }, { get: (t,k)=> (k in t ? t[k] : true) }); }`);
  vm.runInContext(DD, dom.getInternalVMContext(), { filename: 'driverdocs.js' });
  run(`(function(){ var m = document.createElement('div'); m.id='ddtest'; document.body.appendChild(m); m.appendChild(window.drvDocsPanel()); })()`);
  await new Promise(r => setTimeout(r, 500));
  return (W.document.getElementById('ddtest') || {}).textContent || '';
}

const base = { docs: [], kinds: ['تحليل مخدرات', 'فيش جنائي'], optional_kinds: [], items: [] };

(async () => {
  // ١) المفتاح مقفول: تحذير، مش وعد بمنع
  const off = await panel(Object.assign({}, base, { enforce: false }));
  N.ok(!/جاري التحميل/.test(off), '١) الشاشة اتحمّلت (مفيش سبينر)', off.slice(0, 90));
  N.ok(off.includes(SOFT), '٢) enforce=false ⇒ «مستنداتك ناقصة — ارفعهم واعتمدهم»', off.slice(0, 160));
  N.ok(!off.includes(STRONG), '٣) ومش بتوعد بمنع مش حاصل', off.slice(0, 160));

  // ٢) المفتاح شغال: نفس النص القديم (المنع حقيقي)
  const on = await panel(Object.assign({}, base, { enforce: true }));
  N.ok(on.includes(STRONG), '٤) enforce=true ⇒ «مش هتقدر تبدأ أول نقلة قبل رفعهم واعتمادهم»', on.slice(0, 160));
  N.ok(!on.includes(SOFT), '٥) ومش بتحذير خفيف لما المنع شغال', on.slice(0, 160));

  // ٣) السيرفر مابعتش الحقل: fail-closed — النص القوي (زي docsgate)
  const miss = await panel(Object.assign({}, base));
  N.ok(miss.includes(STRONG), '٦) الحقل ناقص ⇒ النص القوي (fail-closed، مش وعد مفتوح)', miss.slice(0, 160));

  // ٤) كل المستندات موجودة: مفيش لافتة أصلًا
  const full = await panel({ docs: [], kinds: [], optional_kinds: [], items: [], enforce: false });
  N.ok(!full.includes(SOFT) && !full.includes(STRONG), '٧) مفيش مستند ناقص ⇒ مفيش لافتة', full.slice(0, 120));
  N.done();
})();
