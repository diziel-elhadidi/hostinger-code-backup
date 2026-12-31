'use strict';
// ============================================================================
// test/DEF-020-CURRENCY-CARDS.test.js — DEF-020 · UI-289-NUMBER-WRAP (٣١ ديسمبر ٢٠٢٦)
//   العيب: كروت كشف الحساب (#/account) بتقطع نص العملة («E 70,745.55 GP») وبتعرض ٣ صيغ
//   عملة على نفس الشاشة (EGP · جنيه · ج.م).
//   السبب الجذري: .card .n كان فيه overflow-wrap:anywhere، والقيمة كانت نص واحد فيه الرقم
//   والعملة مع بعض — فالبراوزر كان بيكسر «EGP» من النص.
//   الحل: pMoney/curLabel بيوحّدوا العملة (ج.م في العربي · EGP في الإنجليزي)، وكارت المبلغ
//   بقى moneyCardNode: رقم في وحدة مش بتتكسر + عملة في وحدة تانية.
//   + قرار محمد ٣١/١٢ (317780703): كارت «حالة الائتمان» يظهر بس لما فيه حد ائتماني محدد.
//   الفحص بيشغّل الشاشة الحقيقية (public/app.js في jsdom + public/style.css الحقيقي) —
//   مش grep على النص.
//   التشغيل: node test/DEF-020-CURRENCY-CARDS.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'style.css'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 180) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 90000);

// رد /api/portal/statement — نفس شكل رد السيرفر (portal.js:1435)
const baseStmt = () => ({
  currency: 'EGP', direction: 'المستحق عليك للشركة',   // لابل السيرفر الحقيقي
  credit_limit: null, credit_status: null,
  lines: [], currencies: [], extra_label: '',
  totals: { invoiced: 70745.55, paid: 18746.00, balance: 51999.55, overdue: 51999.55, pending: 0 },   // متسقة: balance = invoiced − paid
});
const BOOT = `S.meta = { settings: { company_name: 'ديزل' }, user: { name: 'عميل تجربة', role: 'client' } };
  PORTAL.home = { kind: 'client', party: { name: 'عميل تجربة', code: 'CD-1' },
    summary: { requests_active: 0, active: 0, bols_pending: 0, offers_open: 0 },
    roles: [], perms: { accounts: true, request: true }, requests: [] };`;

// يشغّل app.js في DOM جديد ويرسم شاشة كشف الحساب برد سيرفر معيّن
async function renderAccount(stmt) {
  const html = '<!doctype html><html lang="ar" dir="rtl"><head><style>' + CSS + '</style></head>'
    + '<body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
  const dom = new JSDOM(html, { url: 'https://dashboard.diziel.app/client/#/account', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  // كل الراوتس بترجع نفس رد الكشف: الشاشة اللي بنفحصها هي portalAccount، والبوت الداخلي مالوش دعوة بينا
  w.fetch = async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => stmt, text: async () => JSON.stringify(stmt) });
  w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };   // ضوضاء البوت مش جزء من الفحص
  w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
  w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
  const ctx = dom.getInternalVMContext();
  let err = null;
  try { vm.runInContext(SRC, ctx, { filename: 'app.js' }); } catch (e) { err = e; }
  const run = (code) => vm.runInContext(code, ctx);
  // البوت الداخلي بتاع app.js بيمسك S.meta لوحده — بنستناه يخلص الأول، وبعدين نحط حالتنا ونرسم الشاشة
  if (!err) { try { await run('(async () => { await new Promise((r) => setTimeout(r, 60)); ' + BOOT + ' await portalAccount(); })()'); } catch (e) { err = e; } }
  return { dom, w, doc: w.document, run, err };
}
const labelsOf = (cards) => cards.map((c) => (c.querySelector('.l') || {}).textContent || '');

if (!process.env.DZ_SCENARIO) (async () => {
  // ── السيناريو الأساسي: عميل من غير حد ائتمان ──
  const A = await renderAccount(baseStmt());
  ok(!A.err, '١) app.js اتحمّل والشاشة اترسمت في DOM حقيقي', A.err && (A.err.name + ': ' + A.err.message));
  ok(!/EGP/.test(A.doc.body.textContent || ''), '٢) الشاشة العربية مفيهاش «EGP» ظاهر', (A.doc.body.textContent || '').match(/EGP[^\n]{0,20}/));

  const ar = A.run(`[pMoney(70745.55,'EGP'), pMoney(51999.55,'جنيه'), pMoney(0,'ج.م'), pMoney(0,'')]`);
  ok(ar[0] === '70,745.55\u00A0ج.م', '٣) EGP بقى «ج.م» في الواجهة العربية', JSON.stringify(ar[0]));
  ok(ar[1] === '51,999.55\u00A0ج.م', '٤) «جنيه» بقت «ج.م» (نفس الصيغة)', JSON.stringify(ar[1]));
  ok(ar[2] === '0\u00A0ج.م' && ar[3] === '0\u00A0ج.م', '٥) العملة الفاضية = الجنيه = «ج.م»', JSON.stringify(ar.slice(2)));
  ok(ar.every((s) => !/EGP|جنيه/.test(s)), '٦) مفيش EGP ولا «جنيه» في الكروت العربية', JSON.stringify(ar));

  const en = A.run(`(() => { const old = L10N.lang; L10N.lang = 'en'; const out = [pMoney(70745.55,'EGP'), pMoney(1000,'USD')]; L10N.lang = old; return out; })()`);
  ok(en[0] === '70,745.55\u00A0EGP', '٧) في الإنجليزي العملة EGP (مفيش عربي في شاشة إنجليزي)', JSON.stringify(en[0]));
  ok(en[1] === '1,000\u00A0USD', '٨) العملة الأجنبية بتفضل بكودها', JSON.stringify(en[1]));

  const cardsA = [...A.doc.querySelectorAll('.card')];
  ok(cardsA.length >= 4, '٩) كروت المؤشرات موجودة في الشاشة', 'عدد: ' + cardsA.length);
  const moneyCards = cardsA.filter((c) => c.querySelector('.n .money'));
  ok(moneyCards.length >= 4, '١٠) كروت المبالغ بقت تستخدم وحدة المبلغ (.money)', 'عدد: ' + moneyCards.length);
  const singleNode = cardsA.filter((c) => { const n = c.querySelector('.n'); return n && !n.querySelector('.money') && /\d/.test(n.textContent) && /(ج\.م|EGP|جنيه|USD)/.test(n.textContent); });
  ok(singleNode.length === 0, '١١) مفيش كارت فيه الرقم والعملة في نص واحد (سبب «E 70,745.55 GP»)', singleNode.map((c) => c.textContent).join(' | '));

  const numv = A.doc.querySelector('.card .n .numv'), curv = A.doc.querySelector('.card .n .curv');
  ok(!!numv && !!curv, '١٢) الرقم والعملة عنصرين منفصلين في الكارت', numv ? numv.outerHTML : 'مفيش');
  ok(!!numv && /^[\d,]+(\.\d+)?$/.test(numv.textContent.trim()), '١٣) وحدة الرقم فيها الأرقام بس', numv && numv.textContent);
  ok(!!curv && curv.textContent.trim() === 'ج.م', '١٤) وحدة العملة فيها «ج.م» بس', curv && curv.textContent);
  const csN = numv ? A.w.getComputedStyle(numv) : {}, csC = curv ? A.w.getComputedStyle(curv) : {};
  ok(csN.whiteSpace === 'nowrap', '١٥) وحدة الرقم nowrap', csN.whiteSpace);
  ok(csN.overflowWrap !== 'anywhere' && csN.wordBreak === 'keep-all', '١٦) وحدة الرقم مش بتتكسر في أي مكان', csN.overflowWrap + ' / ' + csN.wordBreak);
  ok(csC.whiteSpace === 'nowrap', '١٧) وحدة العملة nowrap', csC.whiteSpace);
  ok(csN.unicodeBidi === 'isolate' && csN.direction === 'ltr', '١٨) الرقم معزول ltr جوه نص عربي', csN.unicodeBidi + ' / ' + csN.direction);

  // ── قرار محمد ٣١/١٢ (317780703): كارت «حالة الائتمان» بحد ائتماني وبمن غيره ──
  ok(!labelsOf(cardsA).some((l) => /حالة الائتمان|حد ائتماني/.test(l)), '١٩) مفيش حد ائتماني (الحالة الافتراضية) ⇒ الكارت مش موجود خالص', labelsOf(cardsA).join(' | '));
  ok(!labelsOf(cardsA).some((l) => /المطلوب سداده/.test(l)), '٢٠) لابل «المطلوب سداده» اتشال من الشاشة', labelsOf(cardsA).join(' | '));
  ok(labelsOf(cardsA).filter((l) => /إجمالي الفواتير/.test(l)).length === 1, '٢١) الفواتير لابلها «إجمالي الفواتير»', labelsOf(cardsA).join(' | '));
  ok(labelsOf(cardsA).some((l) => /المستحق عليك للشركة/.test(l)), '٢٢) كارت الرصيد لابلته «المستحق عليك للشركة» (لابل السيرفر)', labelsOf(cardsA).join(' | '));
  // ٢٣) الأرقام المعروضة لازم تحقق balance = invoiced − paid (نفس أرقام المحرّك، مفيش رقم مش مفسّر)
  const numOf = (re) => { const c = cardsA.find((x) => re.test((x.querySelector('.l') || {}).textContent || '')); const n = c && c.querySelector('.n .numv'); return n ? Number(String(n.textContent).replace(/,/g, '')) : null; };
  const vInv = numOf(/إجمالي الفواتير/), vPaid = numOf(/إجمالي الدفعات/), vBal = numOf(/المستحق عليك للشركة/);
  ok(vInv === 70745.55 && vPaid === 18746 && vBal === 51999.55, '٢٣) الأرقام المعروضة = رد السيرفر بالحرف', [vInv, vPaid, vBal].join(' / '));
  ok(Math.abs((vInv - vPaid) - vBal) < 0.005, '٢٤) الرصيد المعروض = إجمالي الفواتير − إجمالي الدفعات (مفيش فرق مش مفسّر)', (vInv - vPaid) + ' مقابل ' + vBal);
  try { A.dom.window.close(); } catch (e) { }

  // ── عميل ديزل حددت له حد ائتمان ── (سيناريو تاني في عملية لوحده: app.js بيمسك حالة عامة)
  let out = '';
  try {
    out = execFileSync(process.execPath, [__filename], { env: Object.assign({}, process.env, { DZ_SCENARIO: 'limit' }), encoding: 'utf8', timeout: 60000 });
  } catch (e) { out = String((e && e.stdout) || '') + String((e && e.stderr) || ''); }
  const lines = out.split('\n').map((l) => l.trim()).filter((l) => /^[✓✗]/.test(l));
  if (!lines.length) { fail++; console.log('✗ ٢٢) سيناريو «فيه حد ائتمان» ما اشتغلش — ' + out.slice(-300)); }
  for (const l of lines) { if (l.startsWith('✓')) pass++; else fail++; console.log(l); }

  console.log('\nDEF-020: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();

// سيناريو الحد الائتماني — عملية مستقلة (DZ_SCENARIO=limit)
if (process.env.DZ_SCENARIO === 'limit') {
  (async () => {
    const B = await renderAccount(Object.assign(baseStmt(), { credit_limit: 50000, credit_status: 'تحت الحد' }));
    const okB = (c, l, x) => console.log((c ? '✓ ' : '✗ ') + l + (!c && x !== undefined ? ' — ' + String(x).slice(0, 180) : ''));
    okB(!B.err, '٢٢) الشاشة اترسمت بحد ائتمان محدد', B.err && (B.err.name + ': ' + B.err.message));
    const cardsB = [...B.doc.querySelectorAll('.card')];
    const creditCard = cardsB.find((c) => /حالة الائتمان/.test((c.querySelector('.l') || {}).textContent || ''));
    okB(!!creditCard, '٢٣) فيه حد ائتماني محدد ⇒ كارت «حالة الائتمان» ظاهر', labelsOf(cardsB).join(' | '));
    okB(!!creditCard && /تحت الحد/.test(creditCard.textContent || ''), '٢٤) الكارت بيوري الحالة اللي ديزل محدداها', creditCard && creditCard.textContent);
    process.exit(0);
  })();
  return;
}
