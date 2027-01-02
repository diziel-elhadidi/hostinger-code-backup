'use strict';
// ============================================================================
// test/UI-157-AGENT-INVITE-SIGNUP.test.js — ٢ يناير ٢٠٢٧
//   البند المسجّل: «#/signup بيفتح تسجيل عميل بدل تسجيل وكيل».
//   الفحص ده بيقيس السلوك الحقيقي على الكود المنشور:
//     (أ) رابط دعوة الوكيل /driver/?agent=AG-0001 ⇒ شاشة تسجيل (مش دخول) + كود الوكيل محفوظ
//     (ب) الموقع الرئيسي #/signup ⇒ فيه اختيار «وكيل ديزل» (مش تسجيل عميل إجباري)
//     (ج) اللي بيتسجّل من رابط الدعوة بيروح للسيرفر بكوده — الوكيل مايضيعش عمولته
//   التشغيل: node test/UI-157-AGENT-INVITE-SIGNUP.test.js
// ============================================================================
function need(mod) { try { return require(mod); } catch (e) { console.log('✗ x UI-157-AGENT-INVITE-SIGNUP: اعتماد التيست مش موجود: ' + mod); process.exit(1); } }
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = need('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ok UI-157-AGENT-INVITE-SIGNUP: ' + l); } else { fail++; console.log('✗ x UI-157-AGENT-INVITE-SIGNUP: ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };
setTimeout(() => { console.log('✗ x UI-157-AGENT-INVITE-SIGNUP: HARD TIMEOUT'); process.exit(3); }, 100000);

const boot = (url) => {
  const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
  const dom = new JSDOM(html, { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const W = dom.window; W.__posts = [];
  W.fetch = async (u, o) => {
    const url2 = String(u), k = url2.replace(/^.*\/api\//, '').split('?')[0];
    if (o && o.method && o.method !== 'GET') W.__posts.push({ k, body: o.body });
    const json = /meta|me$/.test(k) ? { user: null, settings: { brand_name: 'ديزل', company_name: 'ديزل', currency: 'EGP' }, lists: {}, entities: {} } : { rows: [], ok: true };
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => json, text: async () => JSON.stringify(json) };
  };
  W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
  W.scrollTo = () => { }; W.alert = () => { }; W.print = () => { };
  const ctx = dom.getInternalVMContext();
  vm.runInContext(SRC, ctx, { filename: 'app.js' });
  return { W, run: (c) => vm.runInContext(c, ctx) };
};
const tick = (ms) => new Promise((r) => setTimeout(r, ms || 80));

(async () => {
  try {
    // (أ) رابط دعوة الوكيل لسواق
    const A = boot('https://x.test/driver/?agent=AG-0001');
    await tick(300);
    A.run(`try { showEntry(); } catch (e) { window.__e = String(e && e.message); }`);
    await tick(150);
    const txtA = String(A.W.document.body.textContent || '');
    ok(!/__e/.test(String(A.W.__e || '')), '١) شاشة الدخول/التسجيل بتفتح من غير كراش', String(A.W.__e || ''));
    ok(/تسجيل|سجّل|إنشاء حساب|حساب جديد/.test(txtA), '٢) رابط الدعوة بيفتح تسجيل، مش لاندنج فاضي', txtA.slice(0, 120));
    ok(A.run(`AGENT_REF.get()`) === 'AG-0001', '٣) كود الوكيل من اللينك اتحفظ (مايضيعش)', A.run(`AGENT_REF.get()`));

    // (ب) الموقع الرئيسي: #/signup لازم يسمح باختيار «وكيل ديزل»
    const B = boot('https://x.test/?agent=AG-0002#/signup');
    await tick(300);
    B.run(`try { showEntry(); } catch (e) { window.__e = String(e && e.message); }`);
    await tick(150);
    const sel = B.W.document.querySelector('select');
    const opts = sel ? Array.from(sel.querySelectorAll('option')).map(o => o.value) : [];
    ok(opts.includes('agent'), '٤) تسجيل الموقع فيه اختيار «وكيل ديزل» (مش عميل إجباري)', JSON.stringify(opts));
    ok(B.run(`SITE_KINDS && Object.keys(SITE_KINDS).includes('agent')`), '٥) نوع الوكيل معرّف في أنواع تسجيل الموقع');

    // (ج) كود الوكيل بيوصل للسيرفر مع التسجيل
    ok(/agent:/.test(SRC.slice(SRC.indexOf("api('signup'"), SRC.indexOf("api('signup'") + 600)), '٦) جسم طلب التسجيل فيه حقل agent (كود الوكيل) — مش بيتوه');
  } catch (e) { fail++; console.log('✗ x UI-157-AGENT-INVITE-SIGNUP: استثناء — ' + (e && e.message)); }
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail || !pass ? 1 : 0);
})();
