'use strict';
// test/quotepdf-181.test.cjs — بند ١٨١: مخرج PDF لعرض السعر (صفحة A4 للطباعة/الحفظ) بالترقيم المسجّل.
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.QP_DIR || path.join(__dirname, '..', '.testdata-qp181');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db');
const SQ = require('../salesquotes');
const QP = require('../quotepdf');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;
SQ.init(D);

// عرض مسجّل بترقيم salesquotes نفسه
const no = SQ.nextNo('SNT', '2026-12-18');   // SNT = العلامة الافتراضية
const code = SQ.nextCode();
const linesJson = JSON.stringify([
  { desc: 'نقل ٣٠ طن القاهرة ← الإسكندرية', qty: 2, unit: 'نقلة', price: 12500 },
  { desc: 'خدمة تحميل', qty: 1, unit: 'خدمة', price: 1500 },
]);
db.prepare(`INSERT INTO sales_quotes(code,no,brand,status,client,client_name,attn,date,validity,subtitle,lines,terms,letter)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(code, no, 'SNT', 'مسودة', 'CL-Q1', 'شركة النيل للتجارة', 'أ. أحمد', '2026-12-18', 15, 'عرض سعر نقل بري', linesJson, 'الأسعار سارية ١٥ يوم. الدفع ٥٠٪ مقدم.', 'نتشرف بخدمتكم.');

const H = QP.html(QP.getQuote(no), { currency: 'ج.م' });
if (process.env.QP_DUMP) { try { fs.writeFileSync(process.env.QP_DUMP, H); } catch (e) {} }
ok(/^\<!doctype html\>/i.test(H), 'مخرج HTML كامل');
ok(/@page\s*\{\s*size:\s*A4/.test(H), 'مقاس A4 للطباعة');
ok(H.includes('ديزل'), 'اسم الشركة في الترويسة');
ok(H.includes(no), 'رقم العرض المسجّل ظاهر', no);
ok(H.includes('شركة النيل للتجارة') && H.includes('أ. أحمد'), 'اسم العميل وعناية');
ok(H.includes('نقل ٣٠ طن القاهرة ← الإسكندرية'), 'بنود العرض ظاهرة');
ok(/26,500\.00/.test(H) || /26500/.test(H), 'الإجمالي محسوب (٢×١٢٥٠٠ + ١٥٠٠ = ٢٦٥٠٠)', (H.match(/[\d,]+\.\d\d/g) || []).slice(-3).join(' '));
ok(/الأسعار سارية/.test(H) && /\u2066/.test(H), 'الشروط ظاهرة والأرقام معزولة اتجاهيًا (٥٠٪ ما تطلعش ٠٪)');
ok(/window\.print\(\)/.test(H), 'زرار الطباعة/الحفظ كـPDF');
ok(/@media print[^}]*\.noprint\s*\{\s*display:\s*none/.test(H), 'الزرار مش بيطبع في الورقة');

// ---- الصلاحية والمسارات ----
(async () => {
  const mk = (u, p) => { let out = null, head = null; const res = { writeHead: (c, h) => { head = { c, h }; }, end: (b) => { out = b; } }; return { ctx: { req: { url: '/api/quotes/' + encodeURIComponent(no) + '/print' }, res, p: p || ['quotes', no, 'print'], method: 'GET', u, send: () => {}, forbid: (m) => Object.assign(new Error(m || 'forbidden'), { status: 403 }), bad: (m) => Object.assign(new Error(m), { status: 400 }), nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }) }, head: () => head, out: () => out }; };
  let x = mk({ id: 4, username: 'sales1', role: 'sales' });
  let done = await QP.route(x.ctx);
  ok(done === true && x.head().c === 200 && String(x.head().h['Content-Type']).includes('text/html'), 'موظف المبيعات بياخد العرض');
  ok(/noindex/.test(String(x.head().h['X-Robots-Tag'] || '')), 'المخرج مش للفهرسة');
  x = mk({ id: 9, username: 'other', role: 'portal', party: 'CL-OTHER' });
  let code2 = 0; try { await QP.route(x.ctx); } catch (e) { code2 = e.status; }
  ok(code2 === 403, 'عميل تاني ممنوع', String(code2));
  x = mk({ id: 8, username: 'cl', role: 'portal', party: 'CL-Q1' });
  await QP.route(x.ctx);
  ok(x.head() && x.head().c === 200, 'عميل العرض نفسه بيشوف عرضه');
  x = mk({ id: 4, username: 'sales1', role: 'sales' }, ['quotes', 'SQ-NOPE-99', 'print']);
  let c3 = 0; try { await QP.route(x.ctx); } catch (e) { c3 = e.status; }
  ok(c3 === 404, 'عرض غير موجود → 404', String(c3));
  console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
