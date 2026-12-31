'use strict';
// ============================================================================
// test/ui-151-driver-road-expense.test.js — UI-151
//   العيب: السواق على الويب مالوش مدخل يرفع بيه إيصال مصروف الطريق، مع إن الـAPI
//   (POST /api/driver/docs · kind «مصروفات طريق») بيقبله.
//   الفحص: بيشغّل شاشة السواق الحقيقية (drawDriver) في DOM، يدوس الزرار، يملأ الملف والمبلغ،
//   ويضغط «ارفع الإيصال» — ويتأكد إن النداء طلع بالمسار والنوع والمبلغ الصح.
//   التشغيل: node test/ui-151-driver-road-expense.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const HOME = {
  driver: { name: 'سواق تجربة', code: 'DRV-9', driver_code: 'DRV-9', phone: '01000000000' },
  current: { code: 'OP-2026-900', status: 'في الطريق', from_place: 'القاهرة', to_place: 'الإسكندرية', truck: 'TR-1', date: '2026-12-31' },
  stats: { month: 0 }, history: [], whatsapp: '', every: 20
};
const META = { user: { name: 'سواق تجربة', username: 'qa.drv', role: 'driver' }, entities: {}, lists: {}, features: {}, settings: { brand_name: 'ديزل' } };

const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://dashboard.diziel.app/driver/#/', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
const calls = [];
w.fetch = async (u, o) => {
  const url = String(u); const body = o && o.body ? (() => { try { return JSON.parse(o.body); } catch (e) { return {}; } })() : {};
  calls.push({ url, method: (o && o.method) || 'GET', body });
  let out = {};
  if (/driver\/docs/.test(url)) out = { ok: true, doc: { id: 1 } };
  else if (/driver\/home/.test(url)) out = HOME;
  else if (/meta/.test(url)) out = META;
  return { ok: true, status: 200, json: async () => out, text: async () => JSON.stringify(out) };
};
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
w.FileReader = class { readAsDataURL() { this.result = 'data:image/png;base64,AAAA'; setTimeout(() => this.onload && this.onload(), 0); } };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);

(async () => {
  await run(`(async () => { await new Promise((r) => setTimeout(r, 40)); })()`);
  run(`S.meta = ${JSON.stringify(META)}; DRV.home = ${JSON.stringify(HOME)};`);
  let drew = true;
  try { run('drawDriver()'); } catch (e) { drew = false; ok(false, '١) شاشة السواق بترسم', e && e.message); }
  if (drew) ok(true, '١) شاشة السواق بترسم من غير كراش');
  await run(`(async () => { await new Promise((r) => setTimeout(r, 60)); })()`);

  // ٢) المدخل موجود على الشاشة
  const all = Array.from(w.document.querySelectorAll('button'));
  const openBtn = all.find((b) => /إيصال مصروف طريق/.test(b.textContent || ''));
  ok(!!openBtn, '٢) فيه زرار «ارفع إيصال مصروف طريق» في شاشة السواق', all.map((b) => (b.textContent || '').trim()).slice(0, 12).join(' | '));

  // ٣) الضغط بيفتح نافذة الرفع فيها ملف + مبلغ
  if (openBtn) openBtn.click();
  await run(`(async () => { await new Promise((r) => setTimeout(r, 60)); })()`);
  const dlgs = Array.from(w.document.querySelectorAll('.overlay.dlg, .modal, .dlg-box, [role=dialog]'));
  const dlg = dlgs.find((x) => x.querySelector('input[type=file]')) || dlgs[dlgs.length - 1] || null;
  ok(!!dlg, '٣) الضغط بيفتح نافذة الرفع', dlg ? String(dlg.textContent).slice(0, 80) : 'مفيش نافذة');
  const fileInp = dlg ? dlg.querySelector('input[type=file]') : null;
  const amtInp = dlg ? dlg.querySelector('input[type=number]') : null;
  ok(!!fileInp && !!amtInp, '٤) النافذة فيها اختيار ملف + خانة مبلغ', dlg ? Array.from(dlg.querySelectorAll('input')).map((i) => i.type).join(',') : '—');

  // ٤) الرفع بيبعت النداء الصح
  if (dlg && fileInp && amtInp) {
    Object.defineProperty(fileInp, 'files', { value: [{ name: 'receipt.png', size: 1234, type: 'image/png' }], configurable: true });
    amtInp.value = '450';
    const go = Array.from(w.document.querySelectorAll('button')).find((b) => /ارفع الإيصال/.test(b.textContent || ''));
    ok(!!go, '٥) فيه زرار «ارفع الإيصال»', Array.from(w.document.querySelectorAll('button')).map((b) => (b.textContent || '').trim()).slice(-8).join(' | '));
    if (go) go.click();
    await run(`(async () => { await new Promise((r) => setTimeout(r, 150)); })()`);
    const up = calls.filter((c) => /driver\/docs/.test(c.url) && c.method === 'POST');
    ok(up.length === 1, '٦) الرفع من الواجهة بعت POST /api/driver/docs', calls.map((c) => c.method + ' ' + c.url).slice(-6).join(' | '));
    const b = up[0] ? up[0].body : {};
    ok(b.kind === 'مصروفات طريق', '٧) النوع «مصروفات طريق»', JSON.stringify(b.kind));
    ok(Number(b.amount) === 450, '٨) المبلغ اللي كتبه السواق اتبعت', String(b.amount));
    ok(b.code === 'OP-2026-900' && String(b.data || '').length > 0, '٩) الرفع على الرحلة الجارية ومعاه بيانات الملف', JSON.stringify({ code: b.code, dataLen: String(b.data || '').length }));
  }

  console.log('\nUI-151: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
