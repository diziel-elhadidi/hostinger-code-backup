'use strict';
// ============================================================================
// test/ui-139-overpay-message.test.js — UI-139 (٣١ ديسمبر ٢٠٢٦)
//   العيب: الواجهة تقول للعميل «الزيادة هتتسجل رصيد» والسيرفر بيرفض أي مبلغ فوق المتبقي.
//   الفحص ده بيشغّل شاشة «ادفع الآن» الحقيقية (portalDuesPanel) في DOM (jsdom)، بيكتب مبلغ أكبر
//   من المتبقي، ويتأكد إن: مفيش وعد برصيد · رسالة «أكبر من المتبقي» ظاهرة · زرار التأكيد مقفول.
//   التشغيل: node test/ui-139-overpay-message.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 160) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const DUES = { enabled: true, dues: [{ bol_no: 'BOL-139', total: 1000, paid: 0, remaining: 1000, next: { k: 'dep', label: 'مقدم', due: 500 }, milestones: [{ label: 'مقدم', due: 500 }, { label: 'باقي', due: 500 }] }] };
const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://dashboard.diziel.app/client/#/pay', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
const calls = [];
w.fetch = async (u, o) => { calls.push(String(u)); return { ok: true, status: 200, headers: { get: () => null }, json: async () => (/portal\/dues/.test(String(u)) ? DUES : {}), text: async () => JSON.stringify(DUES) }; };
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);

(async () => {
  await run(`(async () => { await new Promise((r) => setTimeout(r, 60)); S.meta = { user: { name: 'عميل', role: 'portal' }, settings: {}, entities: {} }; const b = await portalDuesPanel(""); document.body.append(b); })()`).catch(() => { });
  const payBtn = [...w.document.querySelectorAll('button')].find((b) => /ادفع الآن/.test(b.textContent || ''));
  ok(!!payBtn, '١) زرار «ادفع الآن» ظاهر في مستحقات العميل', payBtn ? 'ok' : 'مفيش زرار');
  if (!payBtn) { console.log('\nUI-139: ' + pass + ' ✓ / ' + fail + ' ✗'); process.exit(1); }
  payBtn.click(); await new Promise((r) => setTimeout(r, 60));
  const ez = [...w.document.querySelectorAll('button')].find((b) => /إيزي كاش/.test(b.textContent || ''));
  ok(!!ez, '٢) شاشة اختيار طريقة الدفع فتحت', ez ? 'ok' : 'مفيش');
  if (ez) { ez.click(); await new Promise((r) => setTimeout(r, 80)); }
  const amt = w.document.querySelector('input.dz-amt');
  ok(!!amt, '٣) شاشة تأكيد الدفع فيها خانة المبلغ', amt ? 'ok' : 'مفيش');
  if (amt) {
    amt.value = '1500';
    amt.dispatchEvent(new w.Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 40));
    const modalTxt = (w.document.querySelector('.modal') || {}).textContent || '';
    ok(!/رصيد/.test(modalTxt), '٤) مفيش أي وعد «الزيادة هتتسجل رصيد» في شاشة الدفع', (modalTxt.match(/[^.،]{0,30}رصيد[^.،]{0,30}/) || [''])[0]);
    ok(/أكبر من المتبقي/.test(modalTxt), '٥) رسالة «المبلغ أكبر من المتبقي» ظاهرة', (modalTxt.match(/أكبر من المتبقي[^.]{0,40}/) || [''])[0]);
    const go = [...w.document.querySelectorAll('.modal button')].find((b) => /تأكيد والدفع/.test(b.textContent || ''));
    ok(!!go && go.disabled === true, '٦) زرار التأكيد مقفول مع مبلغ أكبر من المتبقي', go ? ('disabled=' + go.disabled) : 'مفيش زرار');
    const before = calls.filter((c) => /portal\/pay\/start/.test(c)).length;
    if (go && !go.disabled) go.click();
    await new Promise((r) => setTimeout(r, 60));
    ok(calls.filter((c) => /portal\/pay\/start/.test(c)).length === before, '٧) مفيش نداء دفع اتبعت بمبلغ زيادة', '');
    amt.value = '500';
    amt.dispatchEvent(new w.Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 40));
    const go2 = [...w.document.querySelectorAll('.modal button')].find((b) => /تأكيد والدفع/.test(b.textContent || ''));
    ok(!!go2 && go2.disabled === false, '٨) مبلغ سليم ⇒ زرار التأكيد شغال', go2 ? ('disabled=' + go2.disabled) : 'مفيش زرار');
  }
  console.log('\nUI-139: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
