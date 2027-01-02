'use strict';
// ============================================================================
// test/FETCH-ERRORS-SWALLOWED-7-SCREENS.test.js — ٢ يناير ٢٠٢٧
//   بند FETCH-ERRORS-SWALLOWED-26 — السبعة الخطرين:
//   كل واحد فيهم نداء بيرجع [] في catch، والنتيجة إن الشاشة تقول «صفر» وهي مش عارفة.
//   الفحص بيفتح **الشاشة الحقيقية** (دوال app.js في jsdom) بنداء بيرجع ٤٠٣/٥٠٠،
//   ويتأكد إن البانر ظهر باسم القسم والكود — وإن الشاشة السليمة مفيهاش بانر.
//   التشغيل: node test/FETCH-ERRORS-SWALLOWED-7-SCREENS.test.js
// ============================================================================
function need(mod) {
  try { return require(mod); }
  catch (e) { console.log('✗ x FETCH-ERRORS-SWALLOWED-7-SCREENS: اعتماد التيست مش موجود: ' + mod); process.exit(1); }
}
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = need('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ok FETCH-ERRORS-SWALLOWED-7-SCREENS: ' + l); } else { fail++; console.log('✗ x FETCH-ERRORS-SWALLOWED-7-SCREENS: ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } };
setTimeout(() => { console.log('✗ x FETCH-ERRORS-SWALLOWED-7-SCREENS: HARD TIMEOUT'); process.exit(3); }, 100000);

const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://x.test/#/waybills', runScripts: 'outside-only', pretendToBeVisual: true });
const W = dom.window;
let FAILS = {};          // 'bol/list' → 403
let TOASTS = [];
const body = (u) => {
  const k = String(u).replace(/^.*\/api\//, '').split('?')[0];
  if (FAILS[k]) { const e = new Error('تعذّر جلب البيانات'); e.status = FAILS[k]; e.__f = 1; return { __err: e }; }
  if (k === 'bol/list') return [{ op_code: 'OP-1', bol_no: 'BOL-1' }];
  if (/^agents\//.test(k)) return { code: 'AG-1', name: 'وكيل', can_edit: true, reg_fee: 0, trip_pct: 0, status: 'نشط', recruits: [] };
  if (k === 'bol/gate') return { reasons: [], conditions: [], printable: false, bol_no: null };
  if (k === 'meta' || k === 'me') return { user: { username: 'a1', name: 'مدير', role: 'admin', must_change: false, applicant: false, driver: false, agent: false, portal: false, prefs: {} }, settings: { brand_name: 'ديزل', currency: 'EGP' }, lists: {}, entities: { partners: true }, app: 'staff' };
  return { rows: [] };
};
W.fetch = async (u, o) => {
  const r = body(u);
  if (r && r.__err) { const e = r.__err; return { ok: false, status: e.status, headers: { get: () => null }, json: async () => { throw e; }, text: async () => '{"error":"تعذّر جلب البيانات","code":"FORBIDDEN"}' }; }
  return { ok: true, status: 200, headers: { get: () => null }, json: async () => r, text: async () => JSON.stringify(r) };
};
W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
W.scrollTo = () => { }; W.alert = () => { }; W.print = () => { W.__printed = (W.__printed || 0) + 1; };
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
         S.meta.entities = S.meta.entities || {}; S.meta.entities.partners = true;`);
    // toast بيتم اعتراضه عشان فاتورة الإيجار
    run(`window.__toasts = []; toast = (m) => { try { window.__toasts.push(String(m)); } catch (e) { } };`);

    const scene = async (name, label, code, call, failKey) => {
      FAILS = {}; if (failKey) FAILS[failKey] = code;
      run(`try { S.data = {}; } catch (e) { } try { if (typeof dzLoadFailsReset === 'function') dzLoadFailsReset(); } catch (e) { } window.__m = document.getElementById('main') || (() => { const d = document.createElement('div'); d.id = 'main'; document.body.append(d); return d; })(); window.__m.replaceChildren();`);
      try { await run(`(async () => { ${call} })()`); } catch (e) { /* الشاشة ممكن تكمل لفشل تاني — البانر لسه لازم يظهر */ }
      await tick(80);
      ok(!!bar(), name + ': البانر ظهر', barTxt());
      ok(barTxt().includes(label), name + ': البانر بيسمّي «' + label + '»', barTxt());
      if (code) ok(barTxt().includes(String(code)), name + ': البانر بيقول الكود ' + code, barTxt());
    };

    // ١) 9310 — بوالص الشحن (bol/list)
    await scene('١) بوالص الشحن', 'مستندات الشحن (BOL)', 403, `await pageWaybills(window.__m);`, 'bol/list');

    // ٢) 22953 — المشاريع (tasks)
    await scene('٢) المشاريع', 'مهام المشاريع', 500, `await pageProjects(window.__m);`, 'tasks');

    // ٣) 8247 — ورق الحوكمة (partners)
    await scene('٣) ورق الحوكمة', 'قايمة الشركاء', 403, `await pageGovernance(window.__m);`, 'partners');

    // ٤) 9137 — دايلوج بوابة البوليصة (parties)
    await scene('٤) بوابة البوليصة', 'الأطراف', 403, `await bolGateDialog({ code: 'OP-1' }, {});`, 'parties');

    // ٥) 6168 — المستخدمين (employees)
    await scene('٥) المستخدمين', 'الموظفين', 500, `await pageUsers(window.__m);`, 'employees');

    // ٦) 18493 — دايلوج الوكيل (drivers)
    await scene('٦) دايلوج الوكيل', 'السائقين', 403, `await agentReview('AG-1');`, 'drivers');

    // ٧) 10012 — فاتورة الإيجار: مش هتتطبع ناقصة
    FAILS = { operations: 500 };
    run(`try { S.data = {}; } catch (e) { } try { if (typeof dzLoadFailsReset === 'function') dzLoadFailsReset(); } catch (e) { } window.__toasts = []; window.__printed = 0;`);   // الكاش لازم يتفضى عشان النداء يفشل فعلًا
    try { await run(`(async () => { await rentInvoiceDoc({ code: 'RB-1', operation: 'OP-1', qty: 1, date: '2027-01-02' }, 'client'); })()`); } catch (e) { }
    await tick(80);
    ok(W.__printed === 0, '٧) فاتورة الإيجار: مفيش طباعة لما البيانات تفشل (فاتورة باسم فاضي أسوأ من مفيش)', 'printed=' + W.__printed);
    ok((W.__toasts || []).some(m => /تعذّر تحميل بيانات الفاتورة/.test(m)), '٨) فاتورة الإيجار: رسالة واضحة للمستخدم', JSON.stringify(W.__toasts || []));

    // ٩) الشاشة السليمة ⇒ مفيش بانر
    FAILS = {};
    run(`try { if (typeof dzLoadFailsReset === 'function') dzLoadFailsReset(); } catch (e) { } window.__m.replaceChildren();`);
    await run(`(async () => { await pageProjects(window.__m); })()`);
    await tick(80);
    ok(!bar(), '٩) الكل سليم ⇒ مفيش بانر (مفيش إزعاج كاذب)', barTxt());
  } catch (e) { fail++; console.log('✗ x FETCH-ERRORS-SWALLOWED-7-SCREENS: استثناء — ' + (e && e.message)); }
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail || !pass ? 1 : 0);
})();
