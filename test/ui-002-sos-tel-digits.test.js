'use strict';
// ============================================================================
// test/ui-002-sos-tel-digits.test.js — UI-002 (٣١ ديسمبر ٢٠٢٦)
//   العيب: رابط المكالمة في شاشة الأماكن بيطلع tel: فاضي لما الرقم مكتوب بأرقام عربية-هندية (٠١٠…)
//   — الـregex القديم /[^+\d]/g بيمسح الأرقام العربية كلها.
//   الفحص بيشغّل app.js الحقيقي في DOM، ويرسم صف مكان برقم عربي-هندي، ويتأكد إن الرابط اتكوّن صح.
//   التشغيل: node test/ui-002-sos-tel-digits.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const PLACE = { code: 'PL-9', name: 'مكان تجربة', kind: 'تحميل', contact_name: 'جهة الاتصال', contact_phone: '٠١٠٠ ١٢٣ ٤٥٦٧', region: 'القاهرة', status: 'نشط' };
const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://dashboard.diziel.app/app/staff/#/places', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.fetch = async (u) => {
  const url = String(u); let body = {};
  if (/places/.test(url)) body = { rows: [PLACE] };
  else if (/meta/.test(url)) body = { user: { name: 'م. تجربة', username: 'qa', role: 'admin' }, entities: { places: { fields: [], can: {} } }, lists: {}, settings: { brand_name: 'ديزل' }, features: {} };
  return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) };
};
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);

(async () => {
  // ١) الدالة نفسها: أرقام عربية-هندية بتتطبّع
  const href = run(`telHref('٠١٠٠ ١٢٣ ٤٥٦٧')`);
  ok(typeof href === 'string' && href.length > 3, '١) telHref بترجّع رقمًا من أرقام عربية-هندية', href);
  const hrefIntl = run(`telHref('+٢٠ ١٠٠ ١٩٢ ٣١٣١')`);
  ok(/^\+201001923131$/.test(String(hrefIntl)), '٢) الرقم الدولي بيتطبّع لـ+201001923131', hrefIntl);
  const hrefEmpty = run(`telHref('')`);
  ok(hrefEmpty === '', '٣) الفاضي مايعملش رابط', JSON.stringify(hrefEmpty));

  // ٢) الشاشة الحقيقية: صف المكان بيرسم رابط مكالمة بالرقم الصح
  await run(`(async () => { await new Promise((r) => setTimeout(r, 40)); })()`);
  let drew = true;
  try { await run(`(async () => { await pagePlaces(document.getElementById('main')); })()`); } catch (e) { drew = false; ok(false, '٤) شاشة الأماكن بترسم', e && e.message); }
  if (drew) ok(true, '٤) شاشة الأماكن بترسم من غير كراش');
  await run(`(async () => { await new Promise((r) => setTimeout(r, 120)); })()`);
  const links = Array.from(w.document.querySelectorAll('#main a[href^="tel:"]')).map((a) => a.getAttribute('href'));
  ok(links.length >= 1, '٥) صف المكان فيه رابط مكالمة', links.join(' | ') || 'مفيش روابط');
  ok(links.every((h) => String(h).replace(/\D/g, '').length >= 7), '٦) الرابط مش فاضي — فيه ٧ أرقام على الأقل', links.join(' | '));

  console.log('\nUI-002-SOS-TEL: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
