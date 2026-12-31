'use strict';
// ============================================================================
// test/ui-073-settlement-confirm.test.js — UI-073
//   العيب: زرار توقيع المخالصة المالية («دوس») كان بيسجّل التوقيع بكليك واحد من غير أي تأكيد،
//   والتوقيع بيتسجل باسم اللي داس ومش بيرجع.
//   الفحص: بيشغّل شاشة الربط الحقيقية (pageLinks) على تاب «المخالصات» في DOM، يدوس «دوس»،
//   ويتأكد إن **مفيش نداء اتبعت**، وإن نافذة تأكيد فيها الكود والمبلغ ظهرت، وبعد الموافقة بس النداء بيطلع.
//   التشغيل: node test/ui-073-settlement-confirm.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const SETTLE = { id: 7, code: 'ST-2026-7', truck: 'TR-1', owner_party: 'مالك أ', agent_party: 'وكيل ب', amount: 5000, currency: 'جنيه', status: 'معلق' };
const META = { user: { name: 'مدير', username: 'qa.admin', role: 'admin', is_owner: true }, entities: {}, lists: {}, features: {}, settings: { brand_name: 'ديزل' } };

const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://dashboard.diziel.app/#/links', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
const calls = [];
w.fetch = async (u, o) => {
  const url = String(u); const body = o && o.body ? (() => { try { return JSON.parse(o.body); } catch (e) { return {}; } })() : {};
  calls.push({ url, method: (o && o.method) || 'GET', body });
  let out = {};
  if (/links\/all/.test(url)) out = { data: { settlements: [SETTLE], owner_links: [], agent_links: [], driver_links: [], manager_links: [] } };
  else if (/\/meta/.test(url)) out = META;
  else if (/trucks/.test(url)) out = [];
  else if (/settlement\/sign/.test(url)) out = { ok: true };
  return { ok: true, status: 200, json: async () => out, text: async () => JSON.stringify(out) };
};
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };

const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);
const tick = (ms) => run(`(async () => { await new Promise((r) => setTimeout(r, ${ms})); })()`);
const signCalls = () => calls.filter((c) => /settlement\/sign/.test(c.url));

(async () => {
  await tick(40);
  run(`S.meta = ${JSON.stringify(META)}; S.ui.links = { tab: 'settlements', q: '' };`);
  try { await run('pageLinks(document.querySelector("#main"))'); } catch (e) { ok(false, '١) شاشة الربط بترسم', e && e.message); }
  await tick(120);

  const main = w.document.querySelector('#main');
  ok(String(main.textContent).indexOf('ST-2026-7') >= 0, '١) تاب المخالصات بيرسم صف المخالصة', String(main.textContent).slice(0, 80));
  const btn = Array.from(main.querySelectorAll('button')).find((b) => /دوس/.test(b.textContent || ''));
  ok(!!btn, '٢) زرار التوقيع «دوس» موجود', Array.from(main.querySelectorAll('button')).map((b) => (b.textContent || '').trim()).slice(0, 10).join(' | '));

  // ٣) الضغط **مايبعتش** — لازم يسأل الأول
  if (btn) btn.click();
  await tick(120);
  ok(signCalls().length === 0, '٣) مجرد الضغط ما بيسجّلش توقيع (مفيش نداء)', signCalls().length);
  const dlg = Array.from(w.document.querySelectorAll('[role=alertdialog], .modal, .dlg-box')).pop();
  ok(!!dlg, '٤) ظهرت نافذة تأكيد', dlg ? String(dlg.textContent).slice(0, 90) : 'مفيش نافذة');
  const dlgTxt = dlg ? String(dlg.textContent) : '';
  ok(/ST-2026-7/.test(dlgTxt) && /5000/.test(dlgTxt) && /مالك أ/.test(dlgTxt), '٥) النافذة بتعرض الكود والمبلغ والأطراف', dlgTxt.slice(0, 120));

  // ٦) الموافقة بس هي اللي بتسجّل
  const yes = dlg ? Array.from(dlg.querySelectorAll('button')).find((b) => /(تأكيد|موافق|أيوه|نعم|تم)/.test(b.textContent || '')) : null;
  ok(!!yes, '٦) فيه زرار تأكيد في النافذة', dlg ? Array.from(dlg.querySelectorAll('button')).map((b) => (b.textContent || '').trim()).join(' | ') : '');
  if (yes) yes.click();
  await tick(150);
  ok(signCalls().length === 1 && String(signCalls()[0].body.id) === '7', '٧) بعد التأكيد اتبعت نداء التوقيع للمخالصة الصح', JSON.stringify(signCalls().map((c) => c.body)));

  console.log('\nUI-073: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
