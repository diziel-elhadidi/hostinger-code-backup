'use strict';
// ============================================================================
// test/ui-163-agent-new-suggestion.test.js — UI-163 (٣١ ديسمبر ٢٠٢٦)
//   العيب: الوكيل على الويب كان يقدر يلغي اقتراح عربية بس — مفيش زرار يعمل اقتراح جديد.
//   الفحص: بيشغّل نموذج الاقتراح الحقيقي (agTruckRequestForm) في DOM (jsdom)، بيختار المالك،
//   بيكتب لوحة، ويدوس «ابعت الاقتراح» — ويتأكد إن النداء راح على POST agent/truck-requests
//   بالحقول الصح. وكمان إن النموذج بيتبني أصلًا (الزرار موجود).
//   التشغيل: node test/ui-163-agent-new-suggestion.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 150) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const LINKS = { links: [{ code: 'OW-1', name: 'مالك تجربة', status: 'active' }], rows: [{ code: 'OW-1', name: 'مالك تجربة', status: 'active' }] };
const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://dashboard.diziel.app/agent/#/fleet', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
const calls = [];
w.fetch = async (u, o) => { calls.push({ url: String(u), method: (o && o.method) || 'GET', body: o && o.body }); const b = /agent\/links/.test(String(u)) ? LINKS : {}; return { ok: true, status: 200, headers: { get: () => null }, json: async () => b, text: async () => JSON.stringify(b) }; };
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);
const sent = () => calls.filter((c) => /agent\/truck-requests/.test(c.url) && /POST/.test(c.method));

(async () => {
  await run(`(async () => { await new Promise((r) => setTimeout(r, 60));
    S.meta = { user: { name: 'وكيل', role: 'agent' }, settings: {}, entities: {} };
    const host = document.createElement('div'); host.id = 'ag-host'; document.body.append(host);
    const f = agTruckRequestForm(() => { });
    host.append(f); })()`).catch((e) => { console.log('ERR ' + e.message); });
  await new Promise((r) => setTimeout(r, 150));
  const go = [...w.document.querySelectorAll('button')].find((b) => /ابعت الاقتراح/.test(b.textContent || ''));
  ok(!!go, '١) فيه زرار «ابعت الاقتراح للمالك» (النموذج موجود)', go ? 'ok' : (w.document.body.textContent || '').slice(0, 120));
  if (!go) { console.log('\nUI-163: ' + pass + ' ✓ / ' + fail + ' ✗'); process.exit(1); }
  const sel = [...w.document.querySelectorAll('select')].find((x) => [...x.options].some((o) => /مالك تجربة/.test(o.textContent || ''))) || w.document.querySelector('select');
  ok(!!sel && sel.options.length > 1, '٢) قايمة الملاك اتحمّلت في النموذج', sel ? String(sel.options.length) : 'مفيش');
  if (sel) { sel.value = sel.options[1].value; }
  const plate = [...w.document.querySelectorAll('input')].find((i) => /لوحة/.test((i.closest('.field') || {}).textContent || ''));
  if (plate) plate.value = 'TR-163';
  go.click(); await new Promise((r) => setTimeout(r, 150));
  const s = sent();
  ok(s.length === 1, '٣) الاقتراح اتبعت للسيرفر مرة واحدة', 'نداءات: ' + s.length);
  ok(s.length ? /TR-163/.test(String(s[0].body || '')) : false, '٤) اللوحة اللي اتكتبت هي اللي اتبعتت', s.length ? String(s[0].body).slice(0, 100) : '');
  console.log('\nUI-163: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
