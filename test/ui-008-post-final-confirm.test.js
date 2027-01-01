'use strict';
// ============================================================================
// test/ui-008-post-final-confirm.test.js — UI-008 (٣١ ديسمبر ٢٠٢٦)
//   العيب: الترحيل النهائي للقيد (مالوش رجوع — التصحيح بقيد عكسي) كان بيتنفذ بضغطة واحدة.
//   الفحص: بيشغّل لوحة اليومية الحقيقية (glDraftPanel) في DOM (jsdom) بمسودة قيد:
//   رفض التأكيد ⇒ مفيش ترحيل · الموافقة ⇒ الترحيل بيتبعت · ونص التأكيد بيوري المدين والدائن.
//   التشغيل: node test/ui-008-post-final-confirm.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 150) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const ENTRIES = { entries: [{ id: 11, no: 'JV-11', status: 'draft', lines: [{ account_code: '1100', debit: 1500, credit: 0 }, { account_code: '4100', debit: 0, credit: 1500 }] }] };
const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://dashboard.diziel.app/#/journal', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
const calls = [];
w.fetch = async (u, o) => { calls.push({ url: String(u), method: (o && o.method) || 'GET' }); const b = /gl\/entries/.test(String(u)) ? ENTRIES : {}; return { ok: true, status: 200, headers: { get: () => null }, json: async () => b, text: async () => JSON.stringify(b) }; };
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);
const postCalls = () => calls.filter((c) => /gl\/entry\/11\/post/.test(c.url)).length;

(async () => {
  await run(`(async () => { await new Promise((r) => setTimeout(r, 60));
    S.meta = { user: { name: 'مدير', role: 'admin', is_owner: true, finance: true, money_boss: true }, settings: {}, entities: {} };
    const host = document.createElement('div'); document.body.append(host);
    host.append(glDraftPanel()); })()`).catch(() => { });
  await new Promise((r) => setTimeout(r, 200));
  const btn = [...w.document.querySelectorAll('button')].find((b) => /رحّل نهائي/.test(b.textContent || ''));
  ok(!!btn, '١) زرار «رحّل نهائي» ظاهر على المسودة', btn ? 'ok' : ('مفيش زرار | ' + (w.document.body.textContent || '').slice(0, 120)));
  if (!btn) { console.log('\nUI-008: ' + pass + ' ✓ / ' + fail + ' ✗'); process.exit(1); }

  btn.click(); await new Promise((r) => setTimeout(r, 90));
  const dlg = w.document.querySelector('.modal');
  const txt = (dlg && dlg.textContent) || '';
  ok(!!dlg && /نهائي/.test(txt), '٢) تأكيد صريح قبل الترحيل', txt.slice(0, 80));
  ok(/1,500/.test(txt), '٣) التأكيد بيوري المدين والدائن بالأرقام', txt.slice(0, 120));
  const noBtn = dlg && [...dlg.querySelectorAll('button')].find((b) => /إلغاء|رجوع|لا|تراجع/.test(b.textContent || '') && !/رحّل/.test(b.textContent || ''));
  if (noBtn) { noBtn.click(); await new Promise((r) => setTimeout(r, 80)); }
  ok(postCalls() === 0, '٤) رفض التأكيد ⇒ مفيش ترحيل', 'نداءات: ' + postCalls());

  btn.click(); await new Promise((r) => setTimeout(r, 90));
  const dlg2 = w.document.querySelector('.modal');
  const yes = dlg2 && [...dlg2.querySelectorAll('button')].find((b) => /رحّل نهائي|موافق|تأكيد|نعم/.test(b.textContent || ''));
  if (yes) { yes.click(); await new Promise((r) => setTimeout(r, 150)); }
  ok(postCalls() === 1, '٥) الموافقة ⇒ الترحيل اتبعت مرة واحدة', 'نداءات: ' + postCalls());
  console.log('\nUI-008: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
