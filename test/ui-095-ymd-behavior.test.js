'use strict';
// ============================================================================
// test/ui-095-ymd-behavior.test.js — UI-095 (٣١ ديسمبر ٢٠٢٦)
//   العيب: الفترة اللي بتتبعت للسيرفر (from/to) تطلع بصيغة غلط (YYYY-DD-MM) في أي يوم <= ١٢،
//   فالموظف بيشوف فترة والسيرفر بيرجّع فترة تانية.
//   الفحص ده بيشغّل شاشة «الإجازات» الحقيقية (pageLeaves) في DOM (jsdom) وبيمسك النداء اللي
//   بيروح للسيرفر بالحرف، ويتأكد إن from/to بصيغة YYYY-MM-DD وسليمين.
//   التشغيل: node test/ui-095-ymd-behavior.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 160) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://dashboard.diziel.app/#/leaves', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
const calls = [];
w.fetch = async (u) => { calls.push(String(u)); return { ok: true, status: 200, headers: { get: () => null }, json: async () => [], text: async () => '[]' }; };
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);

(async () => {
  await run(`(async () => {
    await new Promise((r) => setTimeout(r, 60));
    S.meta = { user: { name: 'موظف', role: 'admin', hr: { self: true, manage: true } }, settings: {}, entities: {} };
    S.ui = S.ui || {};
    await pageLeaves(document.querySelector('#main'));
  })()`).catch(() => { });
  const url = calls.find((u) => /hr\/leaves/.test(u)) || '';
  ok(!!url, '١) شاشة الإجازات نادت /api/hr/leaves فعلًا', url || 'مفيش نداء');
  const m = url.match(/[?&]from=([^&]*)[^\n]*?[?&]to=([^&]*)/) || url.match(/from=([^&]+).*?to=([^&]+)/);
  const from = m ? decodeURIComponent(m[1]) : '', to = m ? decodeURIComponent(m[2]) : '';
  ok(/^\d{4}-\d{2}-\d{2}$/.test(from), '٢) from بصيغة YYYY-MM-DD', from);
  ok(/^\d{4}-\d{2}-\d{2}$/.test(to), '٣) to بصيغة YYYY-MM-DD', to);
  ok(!from || Number(from.slice(5, 7)) >= 1 && Number(from.slice(5, 7)) <= 12, '٤) الشهر في مكانه (مش اليوم)', from);
  ok(!to || Number(to.slice(8, 10)) >= 1 && Number(to.slice(8, 10)) <= 31, '٥) اليوم في مكانه (مش الشهر)', to);
  const today = new Date();
  const expTo = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
  ok(to === expTo, '٦) to = تاريخ النهارده الحقيقي', to + ' مقابل ' + expTo);
  ok(from < to, '٧) from قبل to (الفترة منطقية)', from + ' → ' + to);
  const fy = Number(from.slice(0, 4)), ty = Number(to.slice(0, 4));
  ok(ty - fy === 1 || (ty === fy && from <= to), '٨) الفترة سنة افتراضيًا (مش مقلوبة)', from + ' → ' + to);
  console.log('\nUI-095: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
