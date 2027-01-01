'use strict';
// ============================================================================
// test/OWNER-SEES-INSURANCE-LINE.test.js — ٢ يناير ٢٠٢٧
//   قرار محمد (٢ يناير ٢٠٢٧ ١٢:١٠ص): «المالك بيشوف الفلوس بتاعته وحساب التأمين فقط».
//   الشاشة: #/trips عند المالك (portalTrips في public/app.js) — كارت الرحلة.
//   المفحوص: الكارت **بيرسم** سطر «قسط التأمين» لما السيرفر يبعت الحقل، ومابيرسمهوش
//   لما ما يبعتوش (شاشة العميل). الحقل نفسه بييجي من portal.shipment() لمستأجر owner بس.
//   الشاشة الحقيقية في jsdom (public/app.js + public/style.css) — مش grep على النص.
//   التشغيل: node test/OWNER-SEES-INSURANCE-LINE.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'style.css'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 90000);

// كارت رحلة زي ما portal.shipment() بيبعته للمالك (نفس الحقول اللي الشاشة بتقراها)
const ship = (extra) => Object.assign({
  code: 'OP-OW2', status: 'تم التسليم', stage: 3, cancelled: false,
  start_date: '2027-01-02', from_place: 'القاهرة', to_place: 'أسيوط',
  plate: 'OWA-123', driver_name: 'سيد', cargo: 'حديد',
  price: 95000, currency: 'EGP', remaining: 0, settle_status: 'معتمد للصرف', pay_status: 'مدفوع',
}, extra || {});

async function render(home) {
  const html = '<!doctype html><html lang="ar" dir="rtl"><head><style>' + CSS + '</style></head>'
    + '<body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
  const dom = new JSDOM(html, { url: 'https://dashboard.diziel.app/client/#/trips', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.fetch = async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({}), text: async () => '{}' });
  w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
  w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
  w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
  const ctx = dom.getInternalVMContext();
  let err = null;
  try { vm.runInContext(SRC, ctx, { filename: 'app.js' }); } catch (e) { err = e; }
  const run = (code) => vm.runInContext(code, ctx);
  if (!err) {
    try {
      await run('(async () => { await new Promise((r) => setTimeout(r, 60)); '
        + 'S.meta = { settings: { company_name: "ديزل" }, user: { name: "مالك", role: "owner" } };'
        + 'PORTAL.home = ' + JSON.stringify(home) + ';'
        + 'PORTAL.q = ""; PORTAL.filter = "all";'
        + 'await portalTrips(); })()');
    } catch (e) { err = e; }
  }
  return { dom, w, doc: w.document, run, err };
}

(async () => {
  const ownerHome = {
    kind: 'owner', party: { name: 'مالك', code: 'OW-1' },
    summary: { active: 0, delivered_month: 1, offers_open: 0, quotes_open: 0, need_ok: 0 },
    roles: [], perms: {},
    shipments: [ship({ insurance: { amount: 1900, reserved: 13000, pct: 2, base: 'trip' } })],
  };
  const A = await render(ownerHome);
  ok(!A.err, '١) الشاشة اترسمت في DOM حقيقي من غير أخطاء', A.err && (A.err.name + ': ' + A.err.message));
  const cards = [...A.doc.querySelectorAll('.ship')];
  ok(cards.length === 1, '٢) كارت الرحلة موجود', 'عدد: ' + cards.length);
  const txt = (A.doc.body.textContent || '').replace(/\u00a0/g, ' ');
  ok(/قسط التأمين/.test(txt), '٣) ★ سطر «قسط التأمين» ظاهر على كارت رحلة المالك', txt.slice(0, 200));
  ok(/1,900/.test(txt), '٤) ★ ومبلغه (1,900) ظاهر زي ما السيرفر بعته', txt.slice(0, 200));
  ok(/95,000/.test(txt), '٥) سعر الرحلة لسه ظاهر جنبه (مفيش سطر اتغطى)', txt.slice(0, 200));
  // السطر جوه كارت الرحلة مش في مكان تاني في الصفحة
  const insLine = [...A.doc.querySelectorAll('.ship .dz-ins')];
  ok(insLine.length === 1, '٦) السطر عنصر مخصص (.dz-ins) جوه الكارت', insLine.length);
  ok(insLine.length === 1 && /1,900/.test(insLine[0].textContent), '٧) العنصر نفسه فيه المبلغ', insLine[0] && insLine[0].textContent);
  try { A.dom.window.close(); } catch (e) { }

  // ── عميل: مفيش حقل تأمين في رده ⇒ مفيش سطر ──
  const clientHome = {
    kind: 'client', party: { name: 'عميل', code: 'CL-1' },
    summary: { active: 0, delivered_month: 1, offers_open: 0, quotes_open: 0, need_ok: 0 },
    roles: [], perms: {},
    shipments: [ship({})],
  };
  const B = await render(clientHome);
  ok(!B.err, '٨) شاشة العميل اترسمت', B.err && B.err.message);
  const btxt = (B.doc.body.textContent || '').replace(/\u00a0/g, ' ');
  ok(!/قسط التأمين/.test(btxt), '٩) ★ شاشة العميل مفيهاش سطر التأمين (مش بيتبعت أصلًا)', btxt.slice(0, 160));
  ok(B.doc.querySelectorAll('.ship .dz-ins').length === 0, '١٠) ومفيش عنصر .dz-ins في DOM العميل');
  try { B.dom.window.close(); } catch (e) { }

  console.log('\nOWNER-SEES-INSURANCE-LINE: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
