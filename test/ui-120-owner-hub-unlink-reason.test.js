'use strict';
// test/ui-120-owner-hub-unlink-reason.test.js — UI-120
// العيب: فك ربط سواق من عربية في شاشة الملاك كان بضغطة واحدة من غير أي تأكيد،
// والسبب كان نص ثابت «فك ربط من شاشة الملاك» من غير ما حد يكتب سبب حقيقي.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
// SEC-PRIV-PAGES-403 (١ يناير ٢٠٢٧): النسخة الشغالة بقت private/owner-hub/index.html بس (شيلنا نسخة public/)
for (const f of ['private/owner-hub/index.html']) {
  const SRC = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const i = SRC.indexOf('async function unlinkReq(id)');
  const j = SRC.indexOf('async function cancelReq(id)');
  const fn = i > 0 && j > i ? SRC.slice(i, j) : '';
  ok(fn.length > 50, f + ': دالة فك الربط موجودة');
  ok(!/reason: 'فك ربط من شاشة الملاك'/.test(fn), f + ': مفيش سبب ثابت في الكود');
  ok(/prompt\(/.test(fn), f + ': بيسأل عن سبب');
  ok(/confirm\(/.test(fn), f + ': بيسأل تأكيد قبل التنفيذ');
  ok(/String\(why\)\.trim\(\)/.test(fn), f + ': السبب إجباري (فاضي = مفيش فك)');
  ok(/reason: String\(why\)\.trim\(\)/.test(fn), f + ': السبب اللي اتكتب هو اللي بيتبعت');
  ok(/driver_name/.test(fn) && /plate/.test(fn), f + ': رسالة التأكيد بتقول السواق والعربية');
  ok(/REQ_ROWS/.test(SRC), f + ': صفوف الطلبات محفوظة للبحث بالكود');
}
console.log('\nui-120: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
