'use strict';
// ============================================================================
// test/BOL-PRINT-PAGES.test.js — البند: BOL-PRINT-PAGES
//   «البوليصة ورقتين بالظبط — ١–٥ في صفحة، ٦–٨ + الشروط في التانية»
//   المشكلة: splitIdx كان بيتحسب ومش بيتستخدم، فكل الأقسام كانت في صفحة ١ ⇒ تفيض
//   لورقة تالتة شبه فاضية وبلوك التوقيعات لوحده.
//   node test/BOL-PRINT-PAGES.test.js
// ============================================================================
const N = require('./_named')('BOL-PRINT-PAGES');
const D = N.boot();
const B = N.req('bol');

const snap = {
  route: { from_place: 'القاهرة', to_place: 'الإسكندرية' },
  cargo: { desc: 'حديد', tons: 20 },
  truck: { plate: 'ABC-123', driver: { name: 'سيد' } },
  parties: { receiver: { name: 'مخازن النور', phone: '0111' } },
  money: { client_total: 52000, supplier_total: 47000, admin3: 1400, offer_code: 'OF-PG' },
};
const bol = B.issue({ opCode: 'OP-PG-1', snapshot: snap, isTest: true }, 'mohamed');
const full = B.get(bol.id);

for (const key of ['client', 'carrier', 'internal']) {
  let html = '';
  try { html = B.printHtml(full, key, { gate: false }) || ''; } catch (e) { html = ''; }
  const pages = (html.match(/<div class="page/g) || []).length;
  N.ok(pages === 2, key + ': البوليصة صفحتين بالظبط', 'عدد الصفحات: ' + pages);

  const cut = html.indexOf('<div class="page', html.indexOf('<div class="page') + 5);
  const p1 = html.slice(0, cut), p2 = html.slice(cut);

  for (const t of ['الأطراف', 'المسار والأوقات', 'الشحنة', 'العربية والسائق']) {
    N.ok(p1.includes(t), key + ': صفحة ١ فيها «' + t + '»');
  }
  for (const t of ['تسليم البضاعة', 'الأجرة', 'التوقيعات الإلكترونية']) {
    N.ok(p2.includes(t), key + ': صفحة ٢ فيها «' + t + '»');
    N.ok(!p1.includes('>' + t + '<'), key + ': «' + t + '» مش في صفحة ١');
  }
  // «تأكيد الأطراف» بيظهر بس لما يكون فيه تأكيدات مسجلة — لو ظهر يبقى في صفحة ٢
  if (html.includes('تأكيد الأطراف')) N.ok(p2.includes('تأكيد الأطراف') && !p1.includes('تأكيد الأطراف'), key + ': «تأكيد الأطراف» في صفحة ٢ لو موجود');
  N.ok(p2.includes('الشروط وبنود الاتفاق'), key + ': الشروط في صفحة ٢');
  N.ok(p1.includes('صفحة 1 من 2') || p1.includes('1 من 2'), key + ': فوتر صفحة ١ مكتوب فيه 1 من 2');
  N.ok(p2.includes('2 من 2'), key + ': فوتر صفحة ٢ مكتوب فيه 2 من 2');
}

// مفيش قسم ضاع في التقسيم: كل الأقسام اللي كانت بتترسم لسه موجودة
const SRC = N.read('bol.js');
N.ok(/const page1Secs = secs\.slice\(0, splitAt\)/.test(SRC), 'الكود بيقسم الأقسام على صفحتين (page1Secs)');
N.ok(/const page2Secs = secs\.slice\(splitAt\)/.test(SRC), 'والنص التاني (page2Secs) بيدخل صفحة ٢');
N.ok(/\$\{page1Secs\.join\(''\)\}/.test(SRC) && /\$\{page2Secs\.join\(''\)\}/.test(SRC), 'الصفحتين بيستخدموا الأقسام المقسمة فعلًا');
N.ok(!/const splitIdx = Math\.max\(0, secs\.length - 4\);/.test(SRC), 'splitIdx الميت اتشال');
N.done();
