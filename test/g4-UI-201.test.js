'use strict';
// test/g4-UI-201.test.js — UI-201: صفحة /download ما تقولش «منشور على جوجل بلاي» وتعلّم العميل
//   يسمح بتثبيت ملفات، في نفس الوقت. الفحص بيرندر الصفحة الحقيقية على قاعدة مؤقتة.
const { ROOT, ok, done, tempDb } = require('./_g4');
const path = require('node:path');
tempDb('ui201');
const AP = require(path.join(ROOT, 'apkpage'));
let html = '';
try { html = AP.page('ar', { headers: {} }) } catch (e) { ok(false, 'UI-201 · الصفحة اترندرت', e.message); }
if (html) {
  ok(/Google Play/.test(html), 'UI-201 · الصفحة بتعرض حالة المتجر');
  const soon = /<p class="soon">/.test(html);
  const playBtn = /play\.google\.com\/store\/apps\/details/.test(html);
  ok(!(soon && playBtn), 'UI-201 · مفيش تطبيق بيقول «قريب/مش منشور» وفي نفس الوقت بيحط زرار جوجل بلاي', { soon, playBtn });
  ok(!/اسمح بتثبيت|تثبيت ملفات|unknown sources/i.test(html) || !playBtn, 'UI-201 · مفيش تعليم «اسمح بتثبيت ملفات» مع وجود المتجر');
}
done('UI-201');
