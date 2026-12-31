'use strict';
// ============================================================================
// test/ui-116-deletion-confirm.test.js — UI-116 (٣١ ديسمبر ٢٠٢٦)
//   العيب: تنفيذ طلبات حذف الحساب المستحقة (تعمية نهائية مالهاش رجوع) كان بكليك «موافق» واحد.
//   الفحص ده بيشغّل شاشة طلبات الحذف الحقيقية (pageAcctDel) في DOM (jsdom):
//   بيدوس «تنفيذ» ويكتب كلمة غلط ⇒ مفيش أي نداء تنفيذ · بيكتب «تنفيذ» ⇒ النداء بيتبعت.
//   التشغيل: node test/ui-116-deletion-confirm.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 160) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const QUEUE = { rows: [{ id: 7, username: 'qa.del', contact: 'x@y.z', source: 'staff', target: 'QA-DEL', at: '2026-12-01T10:00:00', due_at: '2026-12-31', due_passed: true, appr1: 'a', appr2: 'b', status: 'بانتظار', blocks: [] }] };
const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://dashboard.diziel.app/#/acctdel', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
const calls = [];
w.fetch = async (u, o) => { calls.push({ url: String(u), method: (o && o.method) || 'GET' }); const body = /account-deletion\/queue/.test(String(u)) ? QUEUE : {}; return { ok: true, status: 200, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body) }; };
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);
const execCalls = () => calls.filter((c) => /account-deletion\/execute/.test(c.url)).length;

(async () => {
  await run(`(async () => { await new Promise((r) => setTimeout(r, 60));
    S.meta = { user: { name: 'مدير', role: 'admin', is_owner: true }, settings: {}, entities: {} };
    const host = document.createElement('div'); host.id = 'acctdel-host'; document.body.append(host); await pageAcctDel(host); })()`).catch(() => { });
  const execBtn = [...w.document.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === 'تنفيذ');
  ok(!!execBtn, '١) زرار «تنفيذ» ظاهر لطلب جاهز', execBtn ? 'ok' : 'مفيش زرار');
  if (!execBtn) { console.log('\nUI-116: ' + pass + ' ✓ / ' + fail + ' ✗'); process.exit(1); }

  // ١) كلمة غلط ⇒ مفيش تنفيذ
  execBtn.click(); await new Promise((r) => setTimeout(r, 60));
  const dlg = w.document.querySelector('.modal');
  ok(!!dlg, '٢) نافذة تأكيد مكتوبة اتفتحت (مش كليك موافق/إلغاء)', dlg ? 'ok' : 'مفيش نافذة');
  const ta = dlg && dlg.querySelector('textarea');
  ok(!!ta, '٣) التأكيد بخانة كتابة — مش زرار موافق بس', ta ? 'ok' : 'مفيش خانة');
  if (ta) {
    const before = execCalls();
    ta.value = 'موافق';
    const okBtn = [...dlg.querySelectorAll('button')].find((b) => /نفّذ|تأكيد/.test(b.textContent || ''));
    okBtn.click(); await new Promise((r) => setTimeout(r, 80));
    ok(execCalls() === before, '٤) كلمة غلط ⇒ مفيش أي نداء تنفيذ للسيرفر', 'نداءات: ' + (execCalls() - before));

    // ٢) الكلمة الصح ⇒ التنفيذ
    execBtn.click(); await new Promise((r) => setTimeout(r, 60));
    const dlg2 = w.document.querySelector('.modal'); const ta2 = dlg2 && dlg2.querySelector('textarea');
    if (ta2) {
      ta2.value = 'تنفيذ';
      const ok2 = [...dlg2.querySelectorAll('button')].find((b) => /نفّذ|تأكيد/.test(b.textContent || ''));
      ok2.click(); await new Promise((r) => setTimeout(r, 100));
      ok(execCalls() === before + 1, '٥) كلمة «تنفيذ» ⇒ النداء اتبعت فعلًا', 'نداءات: ' + (execCalls() - before));
    } else { ok(false, '٥) نافذة التأكيد التانية اتفتحت', 'مفيش'); }
  }
  console.log('\nUI-116: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
