'use strict';
// ============================================================================
// test/BOL-FOUR-COPIES.test.js — ٢ يناير ٢٠٢٧
//   البند: BOL-COPIES-FOUR — قرار محمد: البوليصة تطلع **٤ نسخ**:
//     الأصل (عميل) · الناقل · المستلم · الوكيل/الستاف (نسخة واحدة).
//   كانوا ٦ (زاد عليهم ستاف منفصل + داخلية ديزل) على عقد السيرفر، و٣ على الشاشة.
//   الفحص سلوكي: بيطبع النسخ الأربعة من printHtml الحقيقي، وبيشغّل شاشة المعاينة
//   الحقيقية في jsdom ويضغط على التابات.
//   التشغيل: node test/BOL-FOUR-COPIES.test.js
// ============================================================================
function need(mod) {
  try { return require(mod); }
  catch (e) {
    console.log('✗ اعتماد التيست مش موجود: ' + mod + ' — شغّل `npm i ' + String(mod).replace(/^\.\.\//, '') + '` أو اتأكد إن node_modules موجودة. الفحص مش هيعدّي من غير اعتماده.');
    process.exit(1);
  }
}
const N = require('./_named')('BOL-FOUR-COPIES');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = need('jsdom');

const WANT = ['client', 'carrier', 'consignee', 'agent'];

// ---------------------------------------------------------------- الجزء ١: عقد السيرفر
const D = N.boot();
const B = N.req('bol');
const C = B.BOL_COPIES;
const set = B.BOL_COPY_SET || [];

N.ok(Array.isArray(set) && set.length === 4, '١) النسخ الرسمية ٤', set.join(' · '));
N.ok(JSON.stringify(set) === JSON.stringify(WANT), '٢) وترتيبها عميل · ناقل · مستلم · وكيل/الستاف', set.join(' · '));
N.ok(!set.includes('internal'), '٣) داخلية ديزل مش من النسخ المطبوعة');
N.ok(!set.includes('staff'), '٤) الستاف مش نسخة منفصلة — بقت مع الوكيل');
N.ok(!!C.internal && !!C.staff, '٥) تعريفات داخلية ديزل والستاف لسه موجودة في الكود (متشالتش)', Object.keys(C).join(','));
N.ok(set.every(k => !!C[k]), '٦) كل نسخة في المجموعة ليها تعريف كامل');

const bol = B.issue({ opCode: 'OP-B4-1', snapshot: { route: { from_place: 'أ', to_place: 'ب' }, cargo: { desc: 'خشب' }, money: { client_total: 1000 } }, isTest: true }, 'm');
const full = B.get(bol.id);

const printed = [];
for (const k of set) {
  let html = '';
  try { html = B.printHtml(full, k, { gate: false }) || ''; } catch (e) { html = ''; }
  printed.push({ k, html, len: html.length });
}
N.ok(printed.every(p => p.len > 5000), '٧) الأربعة بيطبعوا فعلًا (مش صفحة فاضية)', printed.map(p => p.k + ':' + p.len).join(' '));
N.ok(printed.every(p => p.html.includes(full.bol_no)), '٨) كل نسخة شايلة رقم البوليصة', full.bol_no);
const codes = printed.map(p => (C[p.k] || {}).doc);
N.ok(new Set(codes).size === 4, '٩) أربع أكواد مستندات مختلفة', codes.join(' · '));
N.ok(printed.every((p, i) => p.html.includes(codes[i])), '١٠) كل ورقة مطبوعة شايلة كود نسختها', codes.join(' · '));
N.ok(printed.every((p, i) => !printed.some((q, j) => j !== i && codes[j] && p.html.includes(codes[j]))), '١١) ومش شايلة كود نسخة تانية');
const nums = set.map(k => C[k].n);
N.ok(JSON.stringify(nums) === JSON.stringify([1, 2, 3, 4]), '١٢) أرقام النسخ ١·٢·٣·٤ بالترتيب', nums.join(','));
N.ok(!printed.some(p => p.html.includes('BOL-T-v1')), '١٣) كود نسخة الستاف المنفصلة مش بيظهر في أي ورقة من الأربعة');

// ---------------------------------------------------------------- الجزء ٢: الشاشة
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const html0 = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html0, { url: 'https://x.test/#/wallet', runScripts: 'outside-only', pretendToBeVisual: true });
const W = dom.window; const calls = [];
W.fetch = async (u, o) => {
  const url = String(u); calls.push({ url, method: (o && o.method) || 'GET' });
  const anyUser = new Proxy({ username: 'u1', name: 'مستخدم', role: 'admin', kind: 'staff', must_change: false }, { get: (t, k) => (k in t ? t[k] : true) });
  const ME = new Proxy({ user: anyUser, kind: 'staff', settings: { brand_name: 'ديزل', company_name: 'ديزل', currency: 'EGP' }, lists: new Proxy({}, { get: () => true }), attach: { kinds: [] } }, { get: (t, k) => (k in t ? t[k] : true) });
  const isPrint = /\/api\/bol\/[^/]+\/print\//.test(url);
  const isMe = /\/api\/me$|\/api\/meta$/.test(url);
  const body = isPrint ? ('<html><body><div class="page">BOL PRINT PAGE ' + url + '</div></body></html>') : '';
  return {
    ok: true, status: 200, headers: { get: () => null },
    json: async () => (isMe ? ME : {}),   // ME كائن مرن (Proxy) زي ما إقلاع التطبيق متوقع — مش JSON متحلّل
    text: async () => (isPrint ? body : '{}')
  };
};
W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
W.scrollTo = () => { }; W.alert = () => { }; W.print = () => { };
vm.runInContext(SRC, dom.getInternalVMContext(), { filename: 'app.js' });
const run = (c) => vm.runInContext(c, dom.getInternalVMContext());

(async () => {
  await new Promise(r => setTimeout(r, 700));
  try {
    run(`S.meta = S.meta || {}; S.meta.user = { username: 'u1', name: 'مستخدم', role: 'admin', kind: 'staff' }; S.meta.settings = Object.assign({ currency: 'EGP' }, S.meta.settings || {}); if (!S.meta.lists || typeof S.meta.lists !== 'object' || !S.meta.lists.__p) { try { S.meta.lists = new Proxy({ __p: 1 }, { get: (t, k) => (k in t ? t[k] : true) }); } catch (e) { S.meta.lists = S.meta.lists || {}; } }`);
    run(`bolPrintPreview('BOL-1');`);
    await new Promise(r => setTimeout(r, 400));
    const doc = W.document;
    const bar = doc.querySelector('.overlay .modal .bar');
    N.ok(!!bar, '١٤) شاشة معاينة البوليصة فتحت');
    const btns = bar ? Array.from(bar.querySelectorAll('button.btn')) : [];
    const tabBtns = btns.filter(b => !/طباعة/.test(b.textContent || ''));
    const labels = tabBtns.map(b => (b.textContent || '').trim());
    N.ok(tabBtns.length === 4, '١٥) الشريط فيه ٤ تابات — مش ٣', labels.join(' | '));
    N.ok(/الوكيل/.test(labels[3] || '') && /الستاف/.test(labels[3] || ''), '١٦) التاب الرابع للوكيل/الستاف', labels[3]);
    N.ok(/٤ نسخ/.test(doc.querySelector('.overlay .modal') ? doc.querySelector('.overlay .modal').textContent : ''), '١٧) النص بيقول ٤ نسخ');
    // الضغط على التاب الرابع لازم يطلب نسخة agent من السيرفر
    calls.length = 0;
    tabBtns[3].dispatchEvent(new W.MouseEvent('click', { bubbles: true }));
    await new Promise(r => setTimeout(r, 400));
    const last = calls.map(c => c.url).filter(u => /\/print\//.test(u));
    N.ok(last.some(u => /\/print\/agent(\?|$)/.test(u)), '١٨) الضغط على التاب الرابع بيطبع نسخة agent', last.join(' '));
    N.ok(!last.some(u => /\/print\/(staff|internal)(\?|$)/.test(u)), '١٩) ومش بيطلب ستاف ولا داخلية');
  } catch (e) {
    N.ok(false, 'استثناء في فحص الشاشة', (e && e.stack) ? String(e.stack).slice(0, 900) : e && e.message);
  }
  N.done();
})();
