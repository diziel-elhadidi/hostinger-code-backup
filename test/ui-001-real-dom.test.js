'use strict';
// ============================================================================
// test/ui-001-real-dom.test.js — UI-001 (٣١ ديسمبر ٢٠٢٦)
//   العيب: بعد ١.٥ ثانية كان بيتحط فوق #/contracts · #/statement · #/reviews
//   جدول صفوف مخترعة («شركة الدلتا للنقل · OP-2026-101 · 12,500 ج.م») فوق البيانات الحقيقية،
//   ومعه جملة «الشاشة فارغة فعلًا» حتى لو الشاشة فيها بيانات.
//   القرار (محمد عبر main، ٣١ ديسمبر): الجدول يتشال — صفوف مخترعة فوق بيانات حقيقية
//   ≠ شاشة فاضية بصفوف أمثلة. الشارة (dzSampleBadge) والحالة الفاضية الصادقة بيفضلوا.
//   الفحص بيشغّل route() الحقيقية في jsdom على شاشة contracts — مش grep على النص.
//   التشغيل: node test/ui-001-real-dom.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);

// رد السيرفر: صفوف حقيقية على شاشة العقود (شكل pageEntity: {rows,total,facets})
const REAL = {
  rows: [
    { code: 'CT-2026-004', status: 'بانتظار تسعير', client_name: 'مصنع النيل للأسمنت', from_place: 'القاهرة', to_place: 'أسوان', price: 43000 },
    { code: 'CT-2026-005', status: 'متسعّر', client_name: 'مخازن الشرق', from_place: 'طنطا', to_place: 'دمياط', price: 18500 },
  ], total: 2, facets: {},
};
const EMPTY = { rows: [], total: 0, facets: {} };

async function render(hashKey, payload) {
  const html = '<!doctype html><html lang="ar" dir="rtl"><head></head>'
    + '<body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
  const dom = new JSDOM(html, { url: 'https://dashboard.diziel.app/app/#' + hashKey, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.fetch = async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => payload, text: async () => JSON.stringify(payload) });
  w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
  w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
  w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
  const ctx = dom.getInternalVMContext();
  let err = null;
  try { vm.runInContext(SRC, ctx, { filename: 'app.js' }); } catch (e) { err = e; }
  const run = (code) => vm.runInContext(code, ctx);
  if (!err) {
    try {
      await run(`(async () => { await new Promise((r) => setTimeout(r, 80));
        S.meta = { user: { id: 1, name: 'مالك', role: 'admin', username: 'owner' }, settings: { company_name: 'ديزل' },
                   lists: { closed_stages: ['مفقودة'] },
                   entities: { contracts: { title: 'العقود', key: 'contracts', defaultSort: 'code',
                     fields: [ { k: 'code', l: 'الكود', t: 'text' }, { k: 'client_name', l: 'العميل', t: 'text' },
                               { k: 'status', l: 'الحالة', t: 'select', opts: ['بانتظار تسعير', 'متسعّر'] },
                               { k: 'price', l: 'السعر', t: 'number' } ], hiddenGroups: [] } } };
        try { await route(); } catch (e) { window.__routeErr = String(e && e.message); } })()`);
    } catch (e) { err = e; }
  }
  await new Promise((r) => setTimeout(r, 2400));   // ١٥٠٠ms جدول الأمثلة + ١٧٠٠ms الحالة الفاضية + هامش
  return { dom, w, doc: w.document, run, err };
}

(async () => {
  // ── ١) شاشة فيها بيانات حقيقية: ممنوع أي صف مخترع يتحط فوقها ──
  const A = await render('/contracts', REAL);
  ok(!A.err, '١) app.js اتحمّل وroute() اشتغلت في DOM حقيقي', A.err && (A.err.name + ': ' + A.err.message));
  const txtA = A.doc.body.textContent || '';
  ok(A.doc.querySelectorAll('.dz-sample-tbl').length === 0, '٢) مفيش جدول صفوف أمثلة (.dz-sample-tbl) في الـDOM', A.doc.querySelectorAll('.dz-sample-tbl').length);
  ok(!/شركة الدلتا للنقل/.test(txtA), '٣) اسم الشركة المخترع مش ظاهر على الشاشة', (txtA.match(/شركة الدلتا[^\n]{0,30}/) || [''])[0]);
  ok(!/12,500/.test(txtA), '٤) السعر المخترع 12,500 ج.م مش ظاهر', (txtA.match(/12,500[^\n]{0,20}/) || [''])[0]);
  ok(!/OP-2026-101/.test(txtA), '٥) كود النقلة المخترع OP-2026-101 مش ظاهر', (txtA.match(/OP-2026-101[^\n]{0,20}/) || [''])[0]);
  ok(!/الشاشة فارغة فعلًا/.test(txtA), '٦) الجملة الكاذبة «الشاشة فارغة فعلًا» مش ظاهرة');

  // ── ٢) شاشة فاضية فعلًا: الحالة الفاضية الصادقة لازم تظهر ──
  const B = await render('/statement', EMPTY);
  const txtB = B.doc.body.textContent || '';
  ok(B.doc.querySelectorAll('.dz-sample-tbl').length === 0, '٧) الشاشة الفاضية كمان من غير جدول أمثلة', B.doc.querySelectorAll('.dz-sample-tbl').length);
  ok(/مفيش بيانات حقيقية بعد/.test(txtB), '٨) الشاشة الفاضية بتقول الحقيقة: «مفيش بيانات حقيقية بعد»', txtB.slice(0, 160));

  console.log('\nui-001 (DOM حقيقي): ' + pass + ' نجح · ' + fail + ' فشل');
  process.exit(fail ? 1 : 0);
})();
