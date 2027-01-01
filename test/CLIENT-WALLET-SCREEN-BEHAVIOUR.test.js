'use strict';
// ============================================================================
// test/CLIENT-WALLET-SCREEN-BEHAVIOUR.test.js — ١ يناير ٢٠٢٧
//   بديل الفحص النصّي القديم (client-wallet-screen.test.js) اللي كان بيقيس وجود نص
//   `api('wallet')` في الكود — والشاشة الحقيقية بتنادي `api('portal/wallet')`، فالفحص
//   كان أحمر على كود سليم. ده فحص سلوكي: بيشغّل portalWallet() الحقيقية في jsdom
//   وبيتعامل معاها بضغطات، وبيراقب الـfetch نفسه.
//   التشغيل: node test/CLIENT-WALLET-SCREEN-BEHAVIOUR.test.js
// ============================================================================
// HARNESS-DEP-GUARD (١ يناير ٢٠٢٧ — أمر main): لو اعتماد التيست مش موجود، التيست **يفشل برسالة
//   واضحة** بدل ما يكراش بـstack ويدّي «✓0 ✗0» اللي بيخفي التغطية. الكراش مش نتيجة.
function need(mod) {
  try { return require(mod); }
  catch (e) {
    console.log('✗ اعتماد التيست مش موجود: ' + mod + ' — شغّل `npm i ' + String(mod).replace(/^\.\.\//, '') + '` أو اتأكد إن node_modules موجودة. الفحص **ماتعملش**، وده فشل مش نجاح.');
    process.exit(1);
  }
}
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = need('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 100000);

const WALLET = {
  available: 4321.5, credit_limit: 0, pending_topup: 200, pending_refund: 0,
  methods: ['انستاباي', 'تحويل بنكي'],
  moves: [{ kind: 'شحن', amount: 1000, direction: 'in', at: '2026-12-30T10:00:00', op_code: 'OP-1' }],
  topups: [{ id: 7, amount: 200, status: 'بانتظار التأكيد', method: 'انستاباي', ref_no: 'R1' }],
  refunds: []
};

const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://x.test/#/wallet', runScripts: 'outside-only', pretendToBeVisual: true });
const W = dom.window; const calls = [];
W.fetch = async (u, o) => {
  const url = String(u); calls.push({ url, method: (o && o.method) || 'GET', body: o && o.body });
  // هيكل /api/meta و/api/me لازم يقبل أي مفتاح صلاحيات (Proxy) — الإقلاع بيقرا عشرات المفاتيح
  //   وإحنا بنقيس شاشة المحفظة، مش نظام الصلاحيات.
  const anyUser = new Proxy({ username: 'c1', name: 'عميل', role: 'client', kind: 'client', must_change: false }, { get: (t, k) => (k in t ? t[k] : true) });
  const ME = new Proxy({ user: anyUser, kind: 'client', settings: { brand_name: 'ديزل', company_name: 'ديزل', currency: 'EGP' }, lists: {}, wallet: { available: true }, attach: { kinds: [] } }, { get: (t, k) => (k in t ? t[k] : {}) });
  let json = {};
  if (/\/api\/me$/.test(url) || /\/api\/meta$/.test(url)) json = ME;
  else if (/portal\/wallet$/.test(url)) json = WALLET;
  else if (/portal\/wallet\/topup/.test(url)) json = { ok: true, id: 8 };
  else if (/portal\/wallet\/refund/.test(url)) json = { ok: true, id: 9 };
  return { ok: true, status: 200, headers: { get: () => null }, json: async () => json, text: async () => JSON.stringify(json) };
};
W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
W.scrollTo = () => { }; W.alert = () => { }; W.print = () => { };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);

(async () => {
  await new Promise((r) => setTimeout(r, 600));   // نسيب إقلاع التطبيق يستقر الأول
  try {
    run(`S.meta = S.meta || {}; S.meta.user = { username: 'c1', name: 'عميل', role: 'client', kind: 'client', must_change: false }; S.meta.lists = S.meta.lists || {}; S.meta.settings = Object.assign({ brand_name: 'ديزل', company_name: 'ديزل', currency: 'EGP' }, S.meta.settings || {}); S.me = S.meta.user; PORTAL.kind = 'client'; if (typeof S.meta.wallet === 'undefined') S.meta.wallet = { available: true };`);
    await run(`(async () => { await portalWallet(); })()`);
  } catch (e) { console.log('boot: ' + (e && e.message)); }
  await new Promise((r) => setTimeout(r, 300));

  const txt = () => run(`String((document.querySelector('#main') || document.body).textContent || '')`);
  ok(calls.some((c) => /\/api\/portal\/wallet$/.test(c.url)), '١) الشاشة بتقرا من /api/portal/wallet (المسار الحقيقي)', calls.map((c) => c.url));
  ok(!calls.some((c) => /\/api\/wallet(\?|$)/.test(c.url)), '٢) مفيش نداء على مسار قديم /api/wallet', calls.map((c) => c.url));
  const shown = txt();
  // الرقم بيتعرض بـtoLocaleString('ar-EG') — أرقام عربية-هندية. بنقبل الصيغتين.
  const arFmt = (4321.5).toLocaleString('ar-EG'), enFmt = (4321.5).toLocaleString('en-US');
  ok(shown.indexOf(arFmt) >= 0 || shown.indexOf(enFmt) >= 0 || /[٤4][٬,\.]?[٣3][٢2][١1]/.test(shown), '٣) الرصيد المتاح ظاهر على الشاشة', shown.slice(0, 300));
  ok(shown.indexOf('الحد الائتماني') >= 0, '٤) الحد الائتماني معروض جنب الرصيد', shown.slice(0, 300));
  ok(shown.indexOf('شحن مستني تأكيد') >= 0 || shown.indexOf('200') >= 0, '٥) الشحن المعلّق ظاهر', shown.slice(0, 300));

  // قنوات الشحن من السيرفر — مفيش فيزا (قرار محمد)
  const opts = run(`[...document.querySelectorAll('select option')].map((o) => String(o.value || o.textContent))`);
  ok(opts.includes('انستاباي') && opts.includes('تحويل بنكي'), '٦) قنوات الشحن جاية من السيرفر', opts);
  ok(!opts.some((o) => /فيزا|visa|ماستر/i.test(o)), '٧) مفيش فيزا في اختيارات الشحن', opts);

  // طلب شحن من الشاشة
  const topOk = await run(`(async () => {
    const b = [...document.querySelectorAll('button')].find((x) => /اطلب شحن/.test(String(x.textContent || '')));
    if (!b) return false;
    const ins = [...document.querySelectorAll('input')];
    const amt = ins.find((i) => i.type === 'number'); if (amt) amt.value = '500';
    const sel = document.querySelector('select'); if (sel) sel.value = 'انستاباي';
    b.click(); return true;
  })()`);
  await new Promise((r) => setTimeout(r, 300));
  const top = calls.find((c) => /portal\/wallet\/topup/.test(c.url));
  ok(topOk, '٨) زر «اطلب شحن» موجود ومضغوط');
  ok(!!top && top.method === 'POST', '٩) الضغط على «اطلب شحن» بعت POST لـ portal/wallet/topup', top && top.url);
  ok(!!top && /"amount":\s*500/.test(String(top.body || '')), '١٠) المبلغ المطلوب في جسم الطلب', top && String(top.body).slice(0, 200));

  // طلب استرجاع
  const refOk = await run(`(() => {
    const b = [...document.querySelectorAll('button')].find((x) => /اطلب استرجاع/.test(String(x.textContent || '')));
    if (!b) return false;
    const ins = [...document.querySelectorAll('input')].filter((i) => i.type === 'number');
    if (ins[1]) ins[1].value = '150';
    b.click(); return true;
  })()`);
  await new Promise((r) => setTimeout(r, 300));
  const ref = calls.find((c) => /portal\/wallet\/refund/.test(c.url));
  ok(refOk, '١١) زر «اطلب استرجاع» موجود ومضغوط');
  ok(!!ref && ref.method === 'POST', '١٢) الاسترجاع بعت POST لـ portal/wallet/refund', ref && ref.url);

  console.log('\nCLIENT-WALLET-SCREEN-BEHAVIOUR: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
