'use strict';
// ============================================================================
// test/DEF-373-bol-dev-comment-print.test.cjs — DEF-373 (BOL-DEV-COMMENT-PRINTED)
//   البند: تعليق مطوّر بيتطبع على نسخة العميل في بند «العربية والسائق»:
//   «// قرار محمد ٢٨ ديسمبر: هاتف السائق مابين أطراف مقدّمي الخدمة بس» — تعليق كان جوه template.
//   الفحص: نرندر البوليصة (نفس دالة الطباعة) ونتأكد إن مفيش أي تعليق كود ظاهر في HTML.
//   node test/DEF-373-bol-dev-comment-print.test.cjs
// ============================================================================
const D0 = require('./_drill').mk('def373');
process.env.DATA_DIR = D0;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

(async () => {
  try {
    require('../db');
    const BOL = require('../bol');
    const snap = {
      bol_no: 'DZL-2026-900373', issued_at: '2026-12-31T06:00:00.000Z',
      parties: { shipper: { name: 'شاحن' }, receiver: { name: 'مستلم' }, client: { name: 'عميل' } },
      driver: { name: 'سواق', license_no: 'L-1', phone: '01000000000' },
      truck: { plate: 'ط ط ج 1', trailer: 'مقطورة' },
      cargo: { desc: 'بضاعة', tons: 10 },
      route: { from: 'القاهرة', to: 'الإسكندرية' },
      stops: [{ type: 'load', place: 'القاهرة' }, { type: 'unload', place: 'الإسكندرية' }]
    };
    const bol = { code: 'BOL-373', snapshot: JSON.stringify(snap) };
    for (const copy of ['client', 'carrier', 'receiver']) {
      let html = '';
      try { html = BOL.printHtml(bol, copy, {}); } catch (e) { html = ''; ok('رندر نسخة ' + copy, false, e.message); continue; }
      ok('نسخة ' + copy + ' اترندرت', html.length > 500, 'len=' + html.length);
      ok('DEF-373: مفيش تعليق مطوّر مطبوع على نسخة ' + copy, !/قرار محمد ٢٨/.test(html), 'اللقطة فيها «قرار محمد ٢٨»');
      ok('DEF-373: مفيش «//» ظاهر كتعليق كود في نسخة ' + copy, !/\/\/\s*قرار/.test(html), 'لقيت // قرار');
      ok('بند العربية والسائق موجود في نسخة ' + copy, /العربية والسائق/.test(html));
    }
    ok('DEF-373: بند السائق بيطبع اسم السواق في نسخة الجهة المشغّلة',
      BOL.printHtml(bol, 'carrier', {}).includes('سواق'));
  } catch (e) { fail++; console.log('FAIL استثناء :: ' + (e && e.message)); }
  console.log('DEF-373: ' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
