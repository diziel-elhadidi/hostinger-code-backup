'use strict';
// ============================================================================
// test/OWNER-ADD-TRUCK-HIDDEN.test.js — ٢ يناير ٢٠٢٧
//   العيب: زرار «ضيف عربية» في بوابة المالك كان **بيختفي** لما الحساب مش مسموح له ⇒ رفض صامت في أول خطوة.
//   القاعدة (أمر main): أي عنصر المستخدم مش مسموح له بيه يظهر **معطّل + سبب**، مش يختفي.
//   الفحص بيشغّل صفحة عربياتي الحقيقية في jsdom بحالتين: بدون صلاحية / بصلاحية.
//   التشغيل: node test/OWNER-ADD-TRUCK-HIDDEN.test.js
// ============================================================================
function need(mod) { try { return require(mod); } catch (e) { console.log('✗ x OWNER-ADD-TRUCK-HIDDEN: اعتماد التيست مش موجود: ' + mod); process.exit(1); } }
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = need('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ok OWNER-ADD-TRUCK-HIDDEN: ' + l); } else { fail++; console.log('✗ x OWNER-ADD-TRUCK-HIDDEN: ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } };
setTimeout(() => { console.log('✗ x OWNER-ADD-TRUCK-HIDDEN: HARD TIMEOUT'); process.exit(3); }, 90000);
// إقلاع app.js بيرسم شل كامل على بيانات ميتا مبسّطة وبيفشل — ده مش موضوع الفحص (بنفحص صفحة عربياتي نفسها)
process.on('uncaughtException', () => { });
process.on('unhandledRejection', () => { });

const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://x.test/#/trucks', runScripts: 'outside-only', pretendToBeVisual: true });
const W = dom.window;
W.fetch = async (u) => {
  const k = String(u).replace(/^.*\/api\//, '').split('?')[0];
  let json;
  if (/meta|me$/.test(k)) json = { user: { username: 'o1', role: 'portal' }, settings: { brand_name: 'ديزل', currency: 'EGP' }, lists: {} };
  else if (k === 'portal/home') json = W.__home || { kind: 'owner', trucks: [], lists: {}, perms: { owner: true, fleet: false, member: true } };
  else if (k === 'portal/links') json = { active: [], pending: [], ok: true, rows: [] };
  else json = { rows: [], ok: true };
  return { ok: true, status: 200, headers: { get: () => null }, json: async () => json, text: async () => JSON.stringify(json) };
};
W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
W.scrollTo = () => { }; W.alert = () => { }; W.print = () => { };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);
const tick = (ms) => new Promise((r) => setTimeout(r, ms || 80));

(async () => {
  await tick(350);
  try {
    // ١) حساب مالك بدون منحة الأسطول ⇒ الزرار ظاهر معطّل + سبب
    W.__home = { kind: 'owner', trucks: [], lists: {}, perms: { owner: true, fleet: false, member: true }, user: { name: 'مالك' } };
    run(`PORTAL.home = window.__home; S.meta = S.meta || {}; S.meta.user = { username: 'o1', role: 'portal' };
         // بنمسك مخرج الصفحة من portalShell بدل ما نعتمد على الشل الكامل (الشل مش موضوع الفحص)
         window.__shell = null; portalShell = (cur, ...body) => { window.__shell = body; const el = document.createElement('div'); body.forEach(x => { if (x && x.nodeType) el.append(x); }); document.getElementById('main').replaceChildren(el); };`);
    try { await run(`(async () => { await portalTrucks(); })()`); } catch (e) { console.log('DBG1 ' + (e && e.message)); }
    await tick(120);
    const btns = Array.from(W.document.querySelectorAll('button')).filter(b => /ضيف عربية/.test(b.textContent || ''));
    ok(btns.length > 0, '١) زرار «ضيف عربية» موجود — مش مختفي', 'عدد الأزرار: ' + btns.length);
    ok(btns.some(b => b.disabled === true || b.getAttribute('aria-disabled') === 'true'), '٢) والزرار معطّل (مش شغال بالغلط)', btns.map(b => b.disabled));
    ok(/مش مسموح له يضيف عربيات/.test(String(W.document.body.textContent || '')), '٣) وسبب المنع مكتوب للمستخدم', String(W.document.body.textContent || '').slice(0, 200));

    // ٢) حساب له منحة ⇒ الزرار شغال ومفيش سبب منع
    W.__home = { kind: 'owner', trucks: [], lists: {}, perms: { owner: true, fleet: true, member: false }, user: { name: 'مالك' } };
    run(`PORTAL.home = window.__home;`);
    W.document.getElementById('main').replaceChildren();
    try { await run(`(async () => { await portalTrucks(); })()`); } catch (e) { console.log('DBG1 ' + (e && e.message)); }
    await tick(120);
    const btns2 = Array.from(W.document.querySelectorAll('button')).filter(b => /ضيف عربية/.test(b.textContent || ''));
    ok(btns2.length > 0, '٤) الحساب المسموح ليه بيشوف الزرار', btns2.length);
    ok(btns2.some(b => !b.disabled), '٥) والزرار شغال (مش معطّل)', btns2.map(b => b.disabled));
    ok(!/مش مسموح له يضيف عربيات/.test(String(W.document.body.textContent || '')), '٦) ومفيش سبب منع ظاهر لما يكون مسموح', String(W.document.body.textContent || '').slice(0, 160));
  } catch (e) { fail++; console.log('✗ x OWNER-ADD-TRUCK-HIDDEN: استثناء — ' + (e && e.message)); }
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail || !pass ? 1 : 0);
})();
