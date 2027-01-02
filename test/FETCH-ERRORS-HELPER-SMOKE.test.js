'use strict';
// ============================================================================
// test/FETCH-ERRORS-HELPER-SMOKE.test.js — ٢ يناير ٢٠٢٧
//   الجولة التانية من FETCH-ERRORS-SWALLOWED-26: الـ١٩ موضع المنخفضين اتصلّحوا بنفس الـhelper.
//   الفحص: (أ) الـhelper نفسه — بيرجّع الافتراضي، بيسجّل القسم والكود، مابيكررش، والمسح بيشيل البانر.
//          (ب) سموك على ٥ شاشات حقيقية — كل واحدة نداء فيها بيفشل ⇒ بانر باسم القسم.
//   التشغيل: node test/FETCH-ERRORS-HELPER-SMOKE.test.js
// ============================================================================
function need(mod) { try { return require(mod); } catch (e) { console.log('✗ x FETCH-ERRORS-HELPER-SMOKE: اعتماد التيست مش موجود: ' + mod); process.exit(1); } }
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = need('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ok FETCH-ERRORS-HELPER-SMOKE: ' + l); } else { fail++; console.log('✗ x FETCH-ERRORS-HELPER-SMOKE: ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };
setTimeout(() => { console.log('✗ x FETCH-ERRORS-HELPER-SMOKE: HARD TIMEOUT'); process.exit(3); }, 100000);

const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://x.test/#/users', runScripts: 'outside-only', pretendToBeVisual: true });
const W = dom.window;
let FAILS = {};
const body = (u) => {
  const k = String(u).replace(/^.*\/api\//, '').split('?')[0];
  if (FAILS[k]) { const e = new Error('تعذّر جلب البيانات'); e.status = FAILS[k]; e.__f = 1; return { __err: e }; }
  if (k === 'meta' || k === 'me') return { user: { username: 'a1', name: 'مدير', role: 'admin', must_change: false, applicant: false, driver: false, agent: false, portal: false, prefs: {} }, settings: { brand_name: 'ديزل', currency: 'EGP' }, lists: {}, entities: { partners: true }, app: 'staff' };
  if (/^agents\//.test(k)) return { code: 'AG-1', name: 'وكيل', can_edit: true, reg_fee: 0, trip_pct: 0, status: 'نشط', recruits: [] };
  return { rows: [] };
};
W.fetch = async (u) => {
  const r = body(u);
  if (r && r.__err) { const e = r.__err; return { ok: false, status: e.status, headers: { get: () => null }, json: async () => { throw e; }, text: async () => '{"error":"تعذّر جلب البيانات","code":"FORBIDDEN"}' }; }
  return { ok: true, status: 200, headers: { get: () => null }, json: async () => r, text: async () => JSON.stringify(r) };
};
W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
W.scrollTo = () => { }; W.alert = () => { }; W.print = () => { };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);
const bar = () => W.document.querySelector('[data-load-fail]');
const barTxt = () => String((bar() && bar().textContent) || '');
const tick = (ms) => new Promise((r) => setTimeout(r, ms || 60));

(async () => {
  await tick(400);
  try {
    run(`S.meta = S.meta || {}; S.meta.user = { username: 'a1', name: 'مدير', role: 'admin', must_change: false };
         S.meta.lists = S.meta.lists || {}; S.meta.settings = S.meta.settings || {};
         S.meta.entities = { partners: true };`);

    // (أ) الـhelper نفسه
    ok(run(`typeof dzGet === 'function' && typeof dzLoadFail === 'function' && typeof dzLoadFailsReset === 'function'`), '١) الـhelper موجود (dzGet · dzLoadFail · dzLoadFailsReset)');
    const got = await run(`(async () => { dzLoadFailsReset(); return await dzGet('اختبار', Promise.reject(Object.assign(new Error('x'), { status: 403 })), 'افتراضي'); })()`);
    ok(got === 'افتراضي', '٢) dzGet بيرجّع الافتراضي بدل ما يرمي', String(got));
    ok(JSON.stringify(run(`S.loadFails`)).includes('اختبار'), '٣) dzGet بيسجّل اسم القسم', JSON.stringify(run(`S.loadFails`)));
    ok(JSON.stringify(run(`S.loadFails`)).includes('403'), '٤) dzGet بيسجّل الكود', JSON.stringify(run(`S.loadFails`)));
    run(`dzLoadFail('اختبار', { status: 500 });`);
    ok(run(`S.loadFails.length`) === 1, '٥) نفس القسم مايتكررش في البانر', JSON.stringify(run(`S.loadFails`)));
    run(`dzLoadFailMount();`);
    ok(!!bar() && /اختبار/.test(barTxt()) && /403/.test(barTxt()), '٦) البانر بيرسم الاسم والكود', barTxt());
    ok(/إعادة المحاولة/.test(barTxt()), '٧) البانر فيه زرار إعادة المحاولة');
    run(`dzLoadFailsReset(); dzLoadFailMount();`);
    ok(!bar(), '٨) المسح بيشيل البانر (مفيش بانر قديم بيلزق)');

    // (ب) سموك ٥ شاشات
    const smoke = async (name, label, key, call, code) => {
      FAILS = {}; FAILS[key] = code || 500;
      run(`try { S.data = {}; } catch (e) { } dzLoadFailsReset(); window.__m = document.getElementById('main') || (() => { const d = document.createElement('div'); d.id = 'main'; document.body.append(d); return d; })(); window.__m.replaceChildren();`);
      try { await run(`(async () => { ${call} })()`); } catch (e) { }
      await tick(80);
      ok(!!bar() && barTxt().includes(label), name + ': بانر باسم «' + label + '»', barTxt());
    };
    // الخمسة دول بيعتمدوا على مواضع **الجولة التانية** بالتحديد — عشان الفحص يقع على الكود اللي قبلها
    await smoke('٩) الاعتمادات', 'الموظفين', 'employees', `await pageApprovals(window.__m);`, 403);
    await smoke('١٠) خطة التطوير', 'خطة التطوير', 'devplan/apps-all', `await devApps();`, 500);
    await smoke('١١) طلبات المستندات', 'طلبات المستندات', 'assist/doc-requests', `await asstDocReqs();`, 500);
    await smoke('١٢) عرض سعر', 'الأطراف', 'parties', `await pageSalesQuote(window.__m, 'SQ-1');`, 403);
    await smoke('١٣) مراجعة التسجيل', 'الموظفين', 'employees', `await signupReview('U-1');`, 500);
  } catch (e) { fail++; console.log('✗ x FETCH-ERRORS-HELPER-SMOKE: استثناء — ' + (e && e.message)); }
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail || !pass ? 1 : 0);
})();
