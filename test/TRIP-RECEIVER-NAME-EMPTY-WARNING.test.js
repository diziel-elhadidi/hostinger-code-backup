'use strict';
// ============================================================================
// test/TRIP-RECEIVER-NAME-EMPTY-WARNING.test.js — ٢ يناير ٢٠٢٧
//   من غير اسم مستلم البوليصة مش بتصدر (bol.js:184) ⇒ مفيش توقيع مستلم ⇒ «تم التسليم» مستحيلة،
//   والسواق بيقف في آخر خطوة. المطلوب: تحذير ظاهر من أول النقلة وفي طابور العمليات — مش منع.
//   الفحص بيشغّل دوال الشاشة الحقيقية في jsdom وبيتأكد إن التحذير بيظهر/بيغيب، وإن مفيش أي كتابة بتحصل.
//   التشغيل: node test/TRIP-RECEIVER-NAME-EMPTY-WARNING.test.js
// ============================================================================
function need(mod) { try { return require(mod); } catch (e) { console.log('✗ x TRIP-RECEIVER-NAME-EMPTY-WARNING: اعتماد التيست مش موجود: ' + mod); process.exit(1); } }
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = need('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ok TRIP-RECEIVER-NAME-EMPTY-WARNING: ' + l); } else { fail++; console.log('✗ x TRIP-RECEIVER-NAME-EMPTY-WARNING: ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } };
setTimeout(() => { console.log('✗ x TRIP-RECEIVER-NAME-EMPTY-WARNING: HARD TIMEOUT'); process.exit(3); }, 90000);
process.on('uncaughtException', () => { });
process.on('unhandledRejection', () => { });

const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://x.test/#/operations/OP-1', runScripts: 'outside-only', pretendToBeVisual: true });
const W = dom.window;
W.__writes = [];
W.__ops = [];
W.fetch = async (u, o) => {
  const k = String(u).replace(/^.*\/api\//, '').split('?')[0];
  if (o && o.method && o.method !== 'GET') W.__writes.push({ k, method: o.method });
  let json;
  if (/meta|me$/.test(k)) json = { user: { username: 'a1', role: 'admin' }, settings: { brand_name: 'ديزل', currency: 'EGP' }, lists: {}, entities: {} };
  else if (k === 'operations') json = W.__ops;
  else json = { rows: [], ok: true };
  return { ok: true, status: 200, headers: { get: () => null }, json: async () => json, text: async () => JSON.stringify(json) };
};
W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
W.scrollTo = () => { }; W.alert = () => { }; W.print = () => { };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);
const tick = (ms) => new Promise((r) => setTimeout(r, ms || 80));
const warn = () => W.document.querySelector('[data-recv-warn]');

(async () => {
  await tick(350);
  try {
    ok(run(`typeof opReceiverWarn === 'function' && typeof receiverWarnList === 'function'`), '٠) دوال التحذير موجودة في الشاشة');

    // ١) شاشة النقلة: اسم المستلم فاضي ⇒ تحذير ظاهر
    W.__ops = [{ code: 'OP-1', status: 'في الطريق', receiver_name: '' }];
    run(`window.__m = document.getElementById('main'); window.__m.replaceChildren(document.createElement('div'));`);
    await run(`(async () => { await opReceiverWarn(window.__m, 'OP-1'); })()`);
    await tick(80);
    ok(!!warn(), '١) شاشة النقلة: تحذير «اسم المستلم ناقص» ظاهر', '');
    ok(/اسم المستلم ناقص/.test(String(warn() && warn().textContent)), '٢) ونص التحذير مفهوم', String(warn() && warn().textContent).slice(0, 140));
    ok(/البوليصة مش هتطلع والتسليم هيقف/.test(String(warn() && warn().textContent)), '٣) وبيقول النتيجة: البوليصة والتسليم', String(warn() && warn().textContent).slice(0, 160));
    ok(W.document.getElementById('main').children.length > 0, '٤) التحذير مش بديل عن الشاشة — المحتوى لسه موجود');
    ok(W.__writes.length === 0, '٥) التحذير مش بيكتب أي حاجة على السيرفر (الحقل مايتغيّرش)', JSON.stringify(W.__writes));

    // ٢) اسم المستلم موجود ⇒ مفيش تحذير
    W.__ops = [{ code: 'OP-2', status: 'في الطريق', receiver_name: 'أحمد المستلم' }];
    run(`window.__m.replaceChildren(document.createElement('div'));`);
    await run(`(async () => { await opReceiverWarn(window.__m, 'OP-2'); })()`);
    await tick(80);
    ok(!warn(), '٦) اسم المستلم موجود ⇒ مفيش تحذير (مفيش إزعاج كاذب)', String(warn() && warn().textContent));

    // ٣) طابور العمليات: بار واحد بيعدّ النواقص
    const bar = run(`(function(){ const n = receiverWarnList([{code:'OP-1',status:'في الطريق',receiver_name:''},{code:'OP-3',status:'في التحميل',receiver_name:'  '},{code:'OP-4',status:'جديدة',receiver_name:''},{code:'OP-5',status:'في الطريق',receiver_name:'سالم'}]); return n ? n.textContent : ''; })()`);
    ok(/اسم المستلم ناقص في 2 نقلة/.test(String(bar)), '٧) الطابور: بيعدّ النواقص بس (الجديدة واللي عنده اسم مش داخلين)', String(bar).slice(0, 160));
    ok(/OP-1/.test(String(bar)) && /OP-3/.test(String(bar)) && !/OP-5/.test(String(bar)), '٨) وبيعرض أكواد النواقص بس', String(bar).slice(0, 160));

    // ٤) مفيش نواقص ⇒ مفيش بار
    ok(run(`receiverWarnList([{code:'OP-5',status:'في الطريق',receiver_name:'سالم'}])`) === null, '٩) مفيش نواقص ⇒ مفيش بار', '');
  } catch (e) { fail++; console.log('✗ x TRIP-RECEIVER-NAME-EMPTY-WARNING: استثناء — ' + (e && e.message)); }
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail || !pass ? 1 : 0);
})();
