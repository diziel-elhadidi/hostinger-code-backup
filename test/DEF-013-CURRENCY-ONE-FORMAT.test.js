'use strict';
// ============================================================================
// test/DEF-013-CURRENCY-ONE-FORMAT.test.js — DEF-013 (قرار main ١ يناير ٢٠٢٧)
//   العيب: ٣ صيغ عملة (جنيه / ج.م / EGP) على نفس المنصة — تنسيق مكتوب بإيد في أكتر من موضع.
//   القاعدة: صيغة واحدة تتبع لغة الشاشة — عربي «ج.م» · إنجليزي «EGP» — وممنوع الخلط
//   (قاعدة محمد: الشاشة كلها عربي أو كلها إنجليزي).
//   الفحص بيشغّل الدالة المركزية والشاشات الحقيقية في DOM (jsdom) في الوضعين.
//   التشغيل: node test/DEF-013-CURRENCY-ONE-FORMAT.test.js   ·   APP_JS=<نسخة قبل> للسقوط على القديم
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const APP = process.env.APP_JS || path.join(ROOT, 'public', 'app.js');
const SRC = fs.readFileSync(APP, 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 90000);
process.on('uncaughtException', (e) => console.log('uncaught: ' + (e && e.message)));
process.on('unhandledRejection', (e) => console.log('rejected: ' + (e && e.message)));

const AR = 'ج.م', EN = 'EGP';
const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://x.test/#/client', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
const WALLET = { available: 12345.5, credit_limit: 0, moves: [{ kind: 'شحن', at: '2027-01-01 10:00', direction: 'in', amount: 5000 }], topups: [], refunds: [], methods: ['فودافون كاش'] };
const ME = { user: { name: 'عميل', role: 'portal', must_change: 0 }, must_change: 0, ok: true, perms: {}, kind: 'client', party: { name: 'عميل تجريبي' }, summary: { offers_open: 0, active: 0 }, lists: {}, requests: [] };
w.fetch = async (u) => { const url = String(u); const body = /portal\/wallet/.test(url) ? WALLET : ME; return { ok: true, status: 200, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body) }; };
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);

const has = (s, t) => String(s).indexOf(t) >= 0;

(async () => {
  // ١) الدالة المركزية في الوضعين
  const arMoney = run(`(() => { L10N.lang='ar'; return [moneyC(1234.5), pMoney(1234.5), money2(1234.5,'EGP')].join(' | '); })()`);
  const enMoney = run(`(() => { L10N.lang='en'; return [moneyC(1234.5), pMoney(1234.5), money2(1234.5,'EGP')].join(' | '); })()`);
  ok(has(arMoney, AR) && !has(arMoney, EN), '١) عربي: الدالة المركزية بتطبع «ج.م» ومفيش «EGP»', arMoney);
  ok(has(enMoney, EN) && !has(enMoney, AR), '٢) إنجليزي: بتطبع «EGP» ومفيش «ج.م»', enMoney);
  ok(!has(arMoney, 'جنيه') && !has(enMoney, 'جنيه'), '٣) «جنيه» مش ظاهرة في الأرقام في أي وضع', arMoney + ' || ' + enMoney);
  const numAr = (arMoney.match(/1,234\.5/g) || []).length, numEn = (enMoney.match(/1,234\.5/g) || []).length;
  ok(numAr === 3 && numEn === 3, '٤) الرقم نفسه في الوضعين (3 مواضع · 1,234.5)', numAr + '/' + numEn);

  // ٢) شاشة المحفظة الحقيقية — عربي
  const HOME = `{ kind:'client', perms:{request:true,accounts:true}, party:{name:'عميل تجريبي'}, summary:{offers_open:0,active:0}, lists:{}, requests:[] }`;
  run(`L10N.lang='ar'`);
  await run(`(async () => { try { S.meta = { user:{name:'عميل',role:'portal'}, settings:{}, entities:{} }; PORTAL.home = ${HOME}; await portalWallet(); } catch (e) { window.__e1 = String(e && e.message); } })()`);
  const arText = run(`(document.body.innerText || document.body.textContent || '')`);
  ok(has(arText, '12,345.5') || has(arText, '١٢٬٣٤٥'), '٥) المحفظة عربي: المبلغ ظاهر', String(arText).slice(0, 120));
  ok(has(arText, AR) && !has(arText, EN), '٦) المحفظة عربي: «ج.م» بس ومفيش «EGP»', String(arText).slice(0, 200));

  // ٣) نفس الشاشة — إنجليزي
  run(`L10N.lang='en'`);
  await run(`(async () => { try { S.meta = { user:{name:'عميل',role:'portal'}, settings:{}, entities:{} }; PORTAL.home = ${HOME}; await portalWallet(); } catch (e) { window.__e2 = String(e && e.message); } })()`);
  const enText = run(`(document.body.innerText || document.body.textContent || '')`);
  ok(has(enText, EN) && !has(enText, AR), '٧) المحفظة إنجليزي: «EGP» بس ومفيش «ج.م»', String(enText).slice(0, 200));
  ok(!has(enText, 'جنيه'), '٨) المحفظة إنجليزي: مفيش «جنيه»', String(enText).slice(0, 200));

  console.log('\nDEF-013: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
