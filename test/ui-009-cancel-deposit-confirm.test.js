'use strict';
// ============================================================================
// test/ui-009-cancel-deposit-confirm.test.js — UI-009 (٣١ ديسمبر ٢٠٢٦)
//   العيب: إلغاء النقلة (اللي بيرجّع/بيحوّل العربون) كان بيتنفذ بضغطة واحدة من غير تأكيد.
//   الفحص: بيشغّل شاشة خطة السداد الحقيقية (pagePayPlan) في DOM (jsdom) بخطة واقعية:
//   من غير سبب ⇒ مفيش نداء · بسبب + رفض التأكيد ⇒ مفيش نداء · بسبب + موافقة ⇒ النداء بيتبعت.
//   التشغيل: node test/ui-009-cancel-deposit-confirm.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 150) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const PLAN = {
  code: 'OP-9', currency: 'جنيه', can_start: { mode: 'on', why: 'العربون لسه مش مدفوع', deposit: { amount: 1000 } },
  plan: [{ id: 1, key: 'deposit', label: 'عربون حجز', pct: 10, amount: 1000, paid_amount: null, status: 'مستحقة', due_at: '2026-12-31' }],
};
const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://dashboard.diziel.app/#/payplan/OP-9', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
const calls = [];
w.fetch = async (u, o) => { calls.push({ url: String(u), method: (o && o.method) || 'GET' }); return { ok: true, status: 200, headers: { get: () => null }, json: async () => PLAN, text: async () => JSON.stringify(PLAN) }; };
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);
const cancelCalls = () => calls.filter((c) => /payplan\/cancel/.test(c.url)).length;
const findBtn = (re) => [...w.document.querySelectorAll('button')].find((b) => re.test(b.textContent || ''));

(async () => {
  await run(`(async () => { await new Promise((r) => setTimeout(r, 60));
    S.meta = { user: { name: 'مدير', role: 'admin' }, settings: {}, entities: {} };
    const host = document.createElement('div'); document.body.append(host);
    await pagePayPlan(host, 'OP-9'); })()`).catch(() => { });
  const show = findBtn(/اعرض الخطة/);
  if (show) { show.click(); await new Promise((r) => setTimeout(r, 150)); }
  const btn = findBtn(/سجّل الإلغاء/);
  ok(!!btn, '١) زرار «سجّل الإلغاء» موجود في شاشة خطة السداد بعد عرض الخطة', btn ? 'ok' : 'مفيش زرار');
  if (!btn) { console.log('\nUI-009: ' + pass + ' ✓ / ' + fail + ' ✗'); process.exit(1); }
  const why = [...w.document.querySelectorAll('input[type=text]')].find((i) => /سبب الإلغاء/.test(i.placeholder || ''));
  ok(!!why, '٢) خانة سبب الإلغاء موجودة', why ? 'ok' : 'مفيش خانة');

  btn.click(); await new Promise((r) => setTimeout(r, 60));
  ok(cancelCalls() === 0, '٣) من غير سبب ⇒ مفيش أي نداء إلغاء', 'نداءات: ' + cancelCalls());

  if (why) why.value = 'العميل غيّر رأيه';
  btn.click(); await new Promise((r) => setTimeout(r, 90));
  const dlg = w.document.querySelector('.modal');
  ok(!!dlg && /إلغاء النقلة/.test(dlg.textContent || ''), '٤) نافذة تأكيد صريحة قبل الإلغاء', dlg ? dlg.textContent.slice(0, 60) : 'مفيش نافذة');
  const noBtn = dlg && [...dlg.querySelectorAll('button')].find((b) => /إلغاء|رجوع|لا|تراجع/.test(b.textContent || '') && !/سجّل/.test(b.textContent || ''));
  if (noBtn) { noBtn.click(); await new Promise((r) => setTimeout(r, 60)); }
  ok(cancelCalls() === 0, '٥) رفض التأكيد ⇒ مفيش نداء إلغاء (العربون مااتلمسش)', 'نداءات: ' + cancelCalls());

  btn.click(); await new Promise((r) => setTimeout(r, 90));
  const dlg2 = w.document.querySelector('.modal');
  const yes = dlg2 && [...dlg2.querySelectorAll('button')].find((b) => /موافق|تأكيد|نعم/.test(b.textContent || ''));
  if (yes) { yes.click(); await new Promise((r) => setTimeout(r, 150)); }
  ok(cancelCalls() === 1, '٦) الموافقة ⇒ نداء إلغاء واحد للسيرفر', 'نداءات: ' + cancelCalls());
  console.log('\nUI-009: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
