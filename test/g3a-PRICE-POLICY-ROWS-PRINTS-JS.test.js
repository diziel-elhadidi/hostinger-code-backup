'use strict';
// PRICE-POLICY-ROWS-PRINTS-JS — rows() في /price-policy.html بيطبع كود جافاسكربت نص في الجدول
// (خانة colspan بتاخد مصفوفة الدوال بدل رقم). المطلوب: الجدول الفاضي بيطلع نص بس، من غير كود.
const fs = require('node:fs'), path = require('node:path');
// ٣١ ديسمبر ٢٠٢٦: سكربت الصفحة اتحوّل لملف public/_inline/public--price-policy-1.js — القراءة من الـHTML
// لوحده بقت بتقول «الدالة مش موجودة» وهي شغالة. readPage بيقرا الـinline كمان (قاعدة P06).
const HTML = require('./_page').readPage('private/price-policy.html');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok PRICE-POLICY-ROWS-PRINTS-JS: ' + l); } else { fail++; console.log('x PRICE-POLICY-ROWS-PRINTS-JS: ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };
const iA = HTML.indexOf('function rows(tb, list, cells, emptyText) {');
const iB = HTML.indexOf('\n}', iA) + 2;
ok('دالة rows موجودة', iA > 0 && iB > iA);
let rows = null;
if (iA > 0) {
  const el = { innerHTML: '' };
  const $ = () => el;
  rows = new Function('$', HTML.slice(iA, iB) + '\nreturn rows;')($);
}
if (rows) {
  rows('x', [], [(x) => 'a', (x) => 'b'], 'مفيش صفوف');
  const html = rows && global.__last;
}
if (iA > 0) {
  const el = { innerHTML: '' };
  const fn = new Function('$', HTML.slice(iA, iB) + '\nreturn rows;')(() => el);
  fn('x', [], [(x) => 'a', (x) => 'b', (x) => 'c'], 'مفيش صفوف');
  ok('قايمة فاضية: colspan رقم مش كود', /colspan="\d+"/.test(el.innerHTML), el.innerHTML.slice(0, 160));
  ok('قايمة فاضية: مفيش كود جافاسكربت في الخانة', !/=>|function|esc\(/.test(el.innerHTML), el.innerHTML.slice(0, 160));
  ok('النص الفاضي ظاهر', el.innerHTML.includes('مفيش صفوف'));
}
console.log('g3a-PRICE-POLICY-ROWS-PRINTS-JS: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
