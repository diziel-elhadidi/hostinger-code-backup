'use strict';
// test/ui-165-owner-sees-agent-suggestions.test.js — UI-165 (٣١ ديسمبر ٢٠٢٦)
//   العيب: المالك ماكانش شايف اقتراحات الوكيل على الويب.
//   الفحص: بيشغّل صندوق اقتراحات الوكلاء الحقيقي (ownerTruckRequestsBox) في DOM (jsdom) برد سيرفر
//   فيه اقتراح معلّق، ويتأكد إن الاقتراح ظاهر بزرار «اقبل» و«ارفض»، وإن القبول بيبعت النداء الصح.
//   التشغيل: node test/ui-165-owner-sees-agent-suggestions.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 150) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const REQS = { requests: [{ id: 5, status: 'pending', head_plate: 'TR-165', type: 'ترلة', brand: 'مرسيدس', agent_name: 'وكيل تجربة' }] };
const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://dashboard.diziel.app/client/#/account', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
const calls = [];
w.fetch = async (u, o) => { calls.push({ url: String(u), method: (o && o.method) || 'GET' }); const b = /portal\/truck-requests/.test(String(u)) ? REQS : {}; return { ok: true, status: 200, headers: { get: () => null }, json: async () => b, text: async () => JSON.stringify(b) }; };
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);

(async () => {
  await run(`(async () => { await new Promise((r) => setTimeout(r, 60));
    S.meta = { user: { name: 'مالك', role: 'portal' }, settings: {}, entities: {} };
    const host = document.createElement('div'); host.id = 'own-host'; document.body.append(host);
    host.append(ownerTruckRequestsBox()); })()`).catch((e) => { console.log('ERR ' + e.message); });
  await new Promise((r) => setTimeout(r, 200));
  const host = w.document.querySelector('#own-host');
  const txt = (host && host.textContent) || '';
  ok(/وكيل تجربة/.test(txt) && /مستنية قرارك/.test(txt), '١) اقتراح الوكيل ظاهر للمالك (باسم الوكيل وعدد المستني)', txt.slice(0, 100));
  const acc = [...w.document.querySelectorAll('#own-host button')].find((b) => /اقبل/.test(b.textContent || ''));
  const rej = [...w.document.querySelectorAll('#own-host button')].find((b) => /ارفض/.test(b.textContent || ''));
  ok(!!acc && !!rej, '٢) زرار «اقبل» و«ارفض» موجودين للمالك', [!!acc, !!rej].join(' / '));
  if (acc) {
    acc.click(); await new Promise((r) => setTimeout(r, 90));
    const dlg = w.document.querySelector('.modal');
    const yes = dlg && [...dlg.querySelectorAll('button')].find((b) => /موافق|تأكيد|نعم/.test(b.textContent || ''));
    if (yes) { yes.click(); await new Promise((r) => setTimeout(r, 150)); }
    const posted = calls.filter((c) => /portal\/truck-requests\/5\/accept/.test(c.url) && /POST/.test(c.method));
    ok(posted.length === 1, '٣) القبول بيبعت النداء الصح (بعد تأكيد)', 'نداءات: ' + posted.length);
  } else { ok(false, '٣) القبول بيبعت النداء الصح', 'مفيش زرار'); }
  console.log('\nUI-165: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
