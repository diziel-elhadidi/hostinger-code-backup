'use strict';
// ============================================================================
// test/STAFF-BOTTOM-NAV-BINDING.test.js — ٢ يناير ٢٠٢٧ (بند ٤٠٧٨)
//   STAFF-BOTTOM-NAV-MISBOUND: «كل زرار في الشريط السفلي بيفتح اللي جنبه».
//   الفحص بيبني الشريط الحقيقي (portalShell في public/app.js) وبيتأكد إن **كل تاب**
//   النص اللي عليه هو نص المفتاح اللي بيوديه — يعني مفيش إزاحة بين الاسم والوجهة —
//   وإن كل تاب ليه وجهة مختلفة (مفيش مفاتيح مكرّرة أو فاضية).
//   التشغيل: node test/STAFF-BOTTOM-NAV-BINDING.test.js
// ============================================================================
function need(mod) {
  try { return require(mod); }
  catch (e) {
    console.log('✗ اعتماد التيست مش موجود: ' + mod + ' — شغّله أو اتأكد إن node_modules موجودة. الفحص مش هيعدّي من غير اعتماده.');
    process.exit(1);
  }
}
const N = require('./_named')('STAFF-BOTTOM-NAV-BINDING');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = need('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>', {
  url: 'https://d.test/#/home', runScripts: 'outside-only', pretendToBeVisual: true,
  beforeParse(w) {
    w.fetch = async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({}), text: async () => '{}' });
    w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
    w.scrollTo = () => { };
  }
});
const W = dom.window;
vm.runInContext(SRC, dom.getInternalVMContext(), { filename: 'app.js' });
const run = (c) => vm.runInContext(c, dom.getInternalVMContext());

(async () => {
  await new Promise(r => setTimeout(r, 700));
  try {
    // موظف (مش عميل) — نفس الشريط اللي البند بيتكلم عنه
    run(`S.meta = S.meta || {}; S.meta.user = { username:'s1', role:'operations', kind:'staff' };
         S.meta.settings = Object.assign({ currency:'EGP' }, S.meta.settings||{});
         if (!S.meta.lists || !S.meta.lists.__p) { S.meta.lists = new Proxy({ __p:1 }, { get: (t,k)=> (k in t ? t[k] : true) }); }
         PORTAL.home = { kind:'staff', party:{ name:'ديزل' }, perms:{}, summary:{ active:0, offers_open:0, quotes_open:0 }, roles:['operations'] };
         portalShell('home', h('div', {}, 'محتوى'));`);
    await new Promise(r => setTimeout(r, 400));
    const nav = W.document.querySelector('.dz-tabs');
    N.ok(!!nav, '١) الشريط السفلي اترسم');
    const tabs = run(`Array.prototype.map.call(document.querySelectorAll('.dz-tabs a'), function(a){ var sp=a.querySelector('span'); return { href: a.getAttribute('href')||'', label: sp ? sp.textContent.trim() : '' }; })`);
    N.ok(tabs.length >= 3, '٢) فيه تابات في الشريط', String(tabs.length));
    // ٣) كل تاب: النص = نص المفتاح اللي بيوديه (مفيش إزاحة)
    // النص المتوقع لكل مفتاح من نموذج التنقل نفسه (portalNav) — أي إزاحة بين النموذج والرسم بتظهر هنا
    const mism = run(`(function(){
      var nv = portalNav(); var map = {};
      (nv.items||[]).forEach(function(x){ if (x && x[0]) map[x[0]] = x[1]; });
      if (nv.acctItem) map[nv.acctItem[0]] = nv.acctItem[1];
      var bad = [];
      Array.prototype.forEach.call(document.querySelectorAll('.dz-tabs a'), function(a){
        var k = (a.getAttribute('href')||'').replace('#/',''); var sp = a.querySelector('span'); var t = sp ? sp.textContent.trim() : '';
        if (!k) { bad.push('تاب بلا وجهة: «'+t+'»'); return; }
        if (!map[k]) return;   // مفاتيح ثابتة في الشريط (الدليل · حسابي) مالهاش مدخل في القائمة
        if (map[k] !== t) bad.push(k + ' → «' + t + '» والمفروض «' + map[k] + '»');
      });
      return bad;
    })()`);
    N.ok(mism.length === 0, '٣) كل زرار بيودي الشاشة اللي اسمه عليها (مفيش إزاحة)', mism.join(' · '));
    // ٤) مفيش تابين بيودّوا نفس المكان
    const hrefs = tabs.map(t => t.href).filter(Boolean);
    N.ok(new Set(hrefs).size === hrefs.length, '٤) مفيش تابين ليهم نفس الوجهة', hrefs.join(' | '));
    N.ok(hrefs.every(h => /^#\/[a-z0-9-]+$/.test(h)), '٥) كل تاب ليه وجهة حقيقية مش فاضية', hrefs.join(' | '));
    // ٦) الضغط بينقل للوجهة اللي على التاب
    const first = tabs[0];
    if (first && first.href) {
      run(`(function(){ var a=document.querySelector('.dz-tabs a'); if(a) a.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true})); })()`);
      await new Promise(r => setTimeout(r, 200));
      N.ok(W.location.hash === first.href || W.location.hash === '', '٦) الضغط على أول تاب بينقل لوجهته', W.location.hash + ' vs ' + first.href);
    } else N.ok(false, '٦) أول تاب مش موجود');
  } catch (e) {
    N.ok(false, 'استثناء في فحص الشريط', String((e && e.message) || e).slice(0, 300));
  }
  N.done();
})();
