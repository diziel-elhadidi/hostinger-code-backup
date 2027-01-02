'use strict';
// ============================================================================
// test/DRIVER-CHAT-403-SPINNER.test.js — ٢ يناير ٢٠٢٧
//   البند: DRIVER-CHAT-SPINNER-ON-403 (٣٩٦١).
//   السواق غير المؤكَّد بياخد ٤٠٣ ومعاها pv_locked:true (codes.js:176)، وصفحة المحادثة
//   كانت بتعرض «لست من أطراف هذه الرحلة» أو تفضل على سبينر «جاري التحميل» للأبد.
//   المطلوب: أي ٤٠٣ من مسارات الشات معاها pv_locked ⇒ شاشة «أكّد رقم موبايلك» + زرار
//   بيوديه شاشة التأكيد (#/phoneverify) — مش سبينر ومش رسالة خطأ عامة.
//   التشغيل: node test/DRIVER-CHAT-403-SPINNER.test.js
// ============================================================================
function need(mod) {
  try { return require(mod); }
  catch (e) {
    console.log('✗ اعتماد التيست مش موجود: ' + mod + ' — شغّل `npm i ' + String(mod).replace(/^\.\.\//, '') + '` أو اتأكد إن node_modules موجودة. الفحص مش هيعدّي من غير اعتماده.');
    process.exit(1);
  }
}
const N = require('./_named')('DRIVER-CHAT-403-SPINNER');
const fs = require('node:fs'), path = require('node:path');
const { JSDOM } = need('jsdom');

const ROOT = path.join(__dirname, '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'public', 'chat.html'), 'utf8');
const JS = fs.readFileSync(path.join(ROOT, 'public', 'chat.js'), 'utf8');

// نسخة الصفحة اللي بنشغّلها: chat.js جوّه الصفحة (بدل src) عشان jsdom مايحتاجش شبكة
function pageWith(js, mutate) {
  let html = PAGE.replace('<script src="/chat.js?v=10"></script>', '<script>\n' + js + '\n</script>');
  if (mutate) html = mutate(html);
  return html;
}

function run(html, handler) {
  const dom = new JSDOM(html, {
    url: 'https://d.test/chat.html?op=OP-1',
    runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(w) {
      w.fetch = handler;
      w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
      w.scrollTo = () => { };
    }
  });
  return dom;
}

// سيرفر بيرد ٤٠٣ + pv_locked على كل مسارات الشات
const denied403 = async () => ({
  ok: false, status: 403, headers: { get: () => null },
  json: async () => ({ error: 'حسابك مقفول لحد ما تأكد رقم الموبايل', pv_locked: true }),
  text: async () => '{"pv_locked":true}'
});
// سيرفر بيرد ٥٠٠ من غير pv_locked — لازم تفضل رسالة خطأ عامة، مش شاشة التأكيد
const err500 = async () => ({
  ok: false, status: 500, headers: { get: () => null },
  json: async () => ({ error: 'حصل خطأ في السيرفر' }),
  text: async () => '{"error":"x"}'
});

(async () => {
  // ---------- ١) ٤٠٣ + pv_locked ----------
  const d1 = run(pageWith(JS), denied403);
  await new Promise(r => setTimeout(r, 900));
  const doc1 = d1.window.document;
  const txt1 = (doc1.getElementById('msgs') || {}).textContent || '';
  N.ok(!/جاري التحميل/.test(txt1), '١) سبينر «جاري التحميل» مش فاضل على الشاشة', txt1.slice(0, 120));
  N.ok(/أكّد رقم موبايلك/.test(txt1), '٢) الشاشة بتقول «أكّد رقم موبايلك»', txt1.slice(0, 120));
  N.ok(!/لست من أطراف هذه الرحلة/.test(txt1), '٣) ومش بتقول «لست من أطراف هذه الرحلة» (رسالة غلط للسواق المقفول)');
  const links = Array.from(doc1.querySelectorAll('#msgs a'));
  const go = links.find(a => /phoneverify/.test(a.getAttribute('href') || ''));
  N.ok(!!go, '٤) فيه زرار بيوديه شاشة التأكيد', links.map(a => a.getAttribute('href')).join(' | '));
  N.ok(go && /أكّد/.test(go.textContent || ''), '٥) ونص الزرار بيدعوه للتأكيد', go && go.textContent);
  const comp = doc1.getElementById('composer');
  N.ok(comp && comp.hidden, '٦) ومربع الكتابة مقفول (مش بيبعت وهو مقفول)');
  N.ok(d1.window.document.querySelector('#msgs .denied'), '٧) الشاشة معروضة كشاشة منع، مش رسالة في الفراغ');

  // ---------- ٢) خطأ من غير pv_locked: رسالة عامة، مش شاشة تأكيد ----------
  const d2 = run(pageWith(JS), err500);
  await new Promise(r => setTimeout(r, 900));
  const txt2 = (d2.window.document.getElementById('msgs') || {}).textContent || '';
  N.ok(!/جاري التحميل/.test(txt2), '٨) خطأ ٥٠٠: السبينر اتشال برضه', txt2.slice(0, 80));
  N.ok(!/أكّد رقم موبايلك/.test(txt2), '٩) و٥٠٠ من غير pv_locked مابيعرضش شاشة التأكيد (القفل بس هو اللي بيوديها)', txt2.slice(0, 120));
  N.ok(/تعذّر فتح المحادثة/.test(txt2), '٩ب) بيعرض رسالة الخطأ العامة', txt2.slice(0, 120));

  // ---------- ٣) ويدجت ناقص في الصفحة مايقفلش الشاشة على السبينر ----------
  //    (ده كان السبب الميكانيكي للسبينر للأبد: أي خطأ في تركيب الأزرار قبل boot كان بيمنعه)
  const d3 = run(pageWith(JS, (h) => h.replace(/id="mic"/g, 'id="mic-missing"')), denied403);
  await new Promise(r => setTimeout(r, 900));
  const txt3 = (d3.window.document.getElementById('msgs') || {}).textContent || '';
  N.ok(!/جاري التحميل/.test(txt3), '١٠) عنصر ناقص في الصفحة مايسيبش السبينر', txt3.slice(0, 120));
  N.ok(/أكّد رقم موبايلك/.test(txt3), '١١) والشاشة بتوصل لرسالة التأكيد برضه', txt3.slice(0, 120));
  N.done();
})();
