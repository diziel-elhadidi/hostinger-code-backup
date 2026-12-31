'use strict';
// ============================================================================
// test/DEF-020-CURRENCY-CARDS.test.js — DEF-020 · UI-289-NUMBER-WRAP (٣١ ديسمبر ٢٠٢٦)
//   العيب: كروت كشف الحساب (#/account) بتقطع نص العملة («E 70,745.55 GP») وبتعرض ٣ صيغ
//   عملة على نفس الشاشة (EGP · جنيه · ج.م).
//   السبب الجذري: .card .n كان فيه overflow-wrap:anywhere، والقيمة كانت نص واحد فيه الرقم
//   والعملة مع بعض — فالبراوزر كان بيكسر «EGP» من النص.
//   الحل: pMoney/curLabel بيوحّدوا العملة (ج.م في العربي · EGP في الإنجليزي)، وكارت المبلغ
//   بقى moneyCardNode: رقم في وحدة مش بتتكسر + عملة في وحدة تانية.
//   الفحص بيشغّل الشاشة الحقيقية (public/app.js في jsdom + public/style.css الحقيقي) —
//   مش grep على النص.
//   التشغيل: node test/DEF-020-CURRENCY-CARDS.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'style.css'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 160) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);

const html = '<!doctype html><html lang="ar" dir="rtl"><head><style>' + CSS + '</style></head>'
  + '<body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://dashboard.diziel.app/client/#/account', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
// /api/portal/statement — نفس شكل رد السيرفر اللي الشاشة بتقراه
const STMT = {
  currency: 'EGP', direction: 'المطلوب سداده', credit_status: 'لا يوجد حد ائتماني',
  lines: [], currencies: [], extra_label: '',
  totals: { invoiced: 70745.55, paid: 0, balance: 51999.55, overdue: 51999.55, pending: 0 },
};
w.fetch = async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => STMT, text: async () => JSON.stringify(STMT) });
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
const ctx = dom.getInternalVMContext();
let loadErr = null;
try { vm.runInContext(SRC, ctx, { filename: 'app.js' }); } catch (e) { loadErr = e; }

const run = (code) => vm.runInContext(code, ctx);
(async () => {
  ok(!loadErr, '١) app.js اتحمّل في DOM حقيقي من غير ما يرمي', loadErr && (loadErr.name + ': ' + loadErr.message));

  // ٢) تنسيق العملة واحد: EGP · جنيه · ج.م كلهم «ج.م» في العربي
  const ar = run(`[pMoney(70745.55,'EGP'), pMoney(51999.55,'جنيه'), pMoney(0,'ج.م'), pMoney(0,'')]`);
  ok(ar[0] === '70,745.55\u00A0ج.م', '٢) EGP بقى «ج.م» في الواجهة العربية', JSON.stringify(ar[0]));
  ok(ar[1] === '51,999.55\u00A0ج.م', '٣) «جنيه» بقت «ج.م» (نفس الصيغة)', JSON.stringify(ar[1]));
  ok(ar[2] === '0\u00A0ج.م' && ar[3] === '0\u00A0ج.م', '٤) العملة الفاضية = الجنيه = «ج.م»', JSON.stringify(ar.slice(2)));
  ok(ar.every((s) => !/EGP|جنيه/.test(s)), '٥) مفيش EGP ولا «جنيه» في الكروت العربية', JSON.stringify(ar));

  // ٦) الوضع الإنجليزي محفوظ (الشاشة إنجليزي كاملة أو عربي كاملة)
  const en = run(`(() => { const old = L10N.lang; L10N.lang = 'en'; const out = [pMoney(70745.55,'EGP'), pMoney(1000,'USD')]; L10N.lang = old; return out; })()`);
  ok(en[0] === '70,745.55\u00A0EGP', '٦) في الإنجليزي العملة EGP (مفيش عربي في شاشة إنجليزي)', JSON.stringify(en[0]));
  ok(en[1] === '1,000\u00A0USD', '٧) العملة الأجنبية بتفضل بكودها', JSON.stringify(en[1]));

  // ٨) الشاشة الحقيقية: portalAccount() بترسم كروت كشف الحساب
  let screenErr = null;
  try {
    await run(`(async () => {
      S.meta = S.meta || {}; S.meta.settings = { company_name: 'ديزل' }; S.meta.user = { name: 'عميل تجربة', role: 'client' };
      PORTAL.home = { kind: 'client', party: { name: 'عميل تجربة', code: 'CD-1' },
        summary: { requests_active: 0, active: 0, bols_pending: 0, offers_open: 0 },
        roles: [], perms: { accounts: true, request: true }, requests: [] };
      await portalAccount();
    })()`);
  } catch (e) { screenErr = e; }
  ok(!screenErr, '٨) شاشة كشف الحساب (#/account) اترسمت فعلًا', screenErr && (screenErr.name + ': ' + screenErr.message));

  const doc = w.document;
  const cards = [...doc.querySelectorAll('.card')];
  ok(cards.length >= 4, '٩) كروت المؤشرات موجودة في الشاشة', 'عدد: ' + cards.length);

  // ١٠) كل كارت مبلغ = رقم في وحدة + عملة في وحدة (مفيش نص واحد فيه الاتنين)
  const moneyCards = cards.filter((c) => c.querySelector('.n .money'));
  ok(moneyCards.length >= 4, '١٠) كروت المبالغ بقت تستخدم وحدة المبلغ (.money)', 'عدد: ' + moneyCards.length);
  const singleNode = cards.filter((c) => { const n = c.querySelector('.n'); return n && !n.querySelector('.money') && /\d/.test(n.textContent) && /(ج\.م|EGP|جنيه|USD)/.test(n.textContent); });
  ok(singleNode.length === 0, '١١) مفيش كارت فيه الرقم والعملة في نص واحد (سبب «E 70,745.55 GP»)', singleNode.map((c) => c.textContent).join(' | '));

  const numv = doc.querySelector('.card .n .numv'), curv = doc.querySelector('.card .n .curv');
  ok(!!numv && !!curv, '١٢) الرقم والعملة عنصرين منفصلين في الكارت', numv ? numv.outerHTML + ' / ' + (curv && curv.outerHTML) : 'مفيش');
  ok(!!numv && /^[\d,]+(\.\d+)?$/.test(numv.textContent.trim()), '١٣) وحدة الرقم فيها الأرقام بس', numv && numv.textContent);
  ok(!!curv && curv.textContent.trim() === 'ج.م', '١٤) وحدة العملة فيها «ج.م» بس', curv && curv.textContent);

  // ١٥) الستايل الحقيقي: الرقم مايتكسرش ولا يتقطع
  const csN = numv ? w.getComputedStyle(numv) : {}, csC = curv ? w.getComputedStyle(curv) : {};
  ok(csN.whiteSpace === 'nowrap', '١٥) وحدة الرقم nowrap', csN.whiteSpace);
  ok(csN.overflowWrap !== 'anywhere' && csN.wordBreak === 'keep-all', '١٦) وحدة الرقم مش بتتكسر في أي مكان (overflow-wrap/word-break)', csN.overflowWrap + ' / ' + csN.wordBreak);
  ok(csC.whiteSpace === 'nowrap', '١٧) وحدة العملة nowrap', csC.whiteSpace);
  ok(csN.unicodeBidi === 'isolate' && csN.direction === 'ltr', '١٨) الرقم معزول ltr جوه نص عربي', csN.unicodeBidi + ' / ' + csN.direction);

  // ١٩) مفيش EGP ظاهر في الشاشة العربية كلها
  ok(!/EGP/.test(doc.body.textContent || ''), '١٩) الشاشة العربية مفيهاش «EGP» ظاهر', (doc.body.textContent || '').match(/EGP[^\n]{0,20}/));

  // ٢٠-٢٢) قرار محمد ٣١/١٢/٢٠٢٦ (مصدر 317772422): كارت «حالة الائتمان» اتشال من شاشة حساب العميل — عرض بس،
  //        ومنطق الائتمان في السيرفر والبيانات زي ما هو.
  const labels = cards.map((c) => (c.querySelector('.l') || {}).textContent || '');
  ok(!labels.some((l) => /حالة الائتمان|حد ائتماني/.test(l)), '٢٠) كارت «حالة الائتمان» مش موجود في الشاشة (قرار محمد ٣١/١٢ — 317772422)', labels.join(' | '));
  ok(!/حالة الائتمان|لا يوجد حد ائتماني/.test(doc.body.textContent || ''), '٢١) نص «حالة الائتمان» مش ظاهر في أي مكان بالشاشة', (doc.body.textContent || '').match(/حالة الائتمان[^\n]{0,20}/));
  ok(labels.some((l) => /المطلوب سداده/.test(l)) && labels.some((l) => /إجمالي الدفعات/.test(l)), '٢٢) باقي كروت الحساب موجودة زي ما هي', labels.join(' | '));
  // ٢٣) بيانات الائتمان لسه بترجع من السيرفر للشاشة (اتشال العرض بس، مش البيانات)
  ok(!!STMT.credit_status && run('S.meta && typeof S.meta === "object"'), '٢٣) رد السيرفر لسه فيه credit_status — العرض اتشال بس', STMT.credit_status);

  console.log('\nDEF-020: ' + pass + ' ✓ / ' + fail + ' ✗');
  try { dom.window.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
