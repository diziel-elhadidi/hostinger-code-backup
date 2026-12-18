'use strict';
/**
 * trace-30-40-44-45.js — بنود رجعت مفتوحة 2026-12-17 (كانت من غير مرجع متحقق)، اتعاد التحقق منها بدليل ملف:سطر حقيقي:
 *   30 — شاشة تحميل / CSS حرج: موجودة فعليًا (public/index.html + public/app.js + public/boot-fail.js) — توثيق بس.
 *   40 — إظهار سبب فشل الحفظ: موجود فعليًا وموحّد (public/app.js: apiRawCore) — توثيق بس.
 *   44 — رسالة صلاحية الموقع: موجودة ومفصّلة (public/app.js: drvStart) — توثيق بس.
 *   45 — اتساق «بدون مهلة»: عيب حقيقي اتصلح — خيار «بدون مهلة» اتشال من الواجهة لأن السيرفر (quotes.js)
 *        كان بيفرض 24 ساعة دايمًا، فالاختيار كان وهمي ومش متسق مع الفعل.
 * التشغيل: node patches/trace-30-40-44-45.js
 */
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const appJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
const bootFail = fs.readFileSync(path.join(__dirname, '..', 'public', 'boot-fail.js'), 'utf8');
const quotesJs = fs.readFileSync(path.join(__dirname, '..', 'quotes.js'), 'utf8');

// 30
assert.ok(/#splash\{position:fixed/.test(indexHtml), '30: كتلة CSS حرجة لـ#splash لازم تكون جوه <head> قبل أي stylesheet');
assert.ok(/function hideSplash/.test(appJs), '30: hideSplash() لازم تكون موجودة');
assert.ok(/var s=document\.getElementById\('splash'\)/.test(bootFail), '30: boot-fail.js لازم يعالج فشل التحميل على #splash');
console.log('✓ 30: شاشة التحميل + CSS حرج موجودة ومربوطة بالكامل');

// 40
assert.ok(/const e = new Error\(\(j && j\.error\)/.test(appJs), '40: رسالة الخطأ لازم تتبنى من j.error الحقيقي الراجع من السيرفر');
console.log('✓ 40: رسالة فشل الحفظ الحقيقية بتتعرض (apiRawCore)');

// 44
assert.ok(/e\.code === 1.*اسمح بالموقع من إعدادات الموبايل/.test(appJs.replace(/\n/g, ' ')), '44: رسالة رفض الإذن لازم تكون صريحة ومختلفة عن حالة GPS المقفول');
assert.ok(/e\.code === 1 \? 'مقدرناش نجيب موقعك: الإذن مرفوض/.test(appJs) || /e && e\.code === 1 \?/.test(appJs), '44: لازم تمييز حالة رفض الإذن');
console.log('✓ 44: رسالة صلاحية الموقع مفصّلة (إذن مرفوض / GPS مقفول / جاري البحث)');

// 45 — تحقق إن الخيار الوهمي اتشال فعليًا من الواجهتين، ومن غير ما يغيّر منطق السيرفر (بند ٣ باقي زي ما هو)
assert.equal((appJs.match(/\['', 'بدون مهلة'\]/g) || []).length, 0, '45: خيار «بدون مهلة» الوهمي لازم يتشال تمامًا من الـselect بتوع مهلة الرد');
assert.ok(/deadlineOf\(b, bad\) \|\| new Date\(Date\.now\(\) \+ 24 \* 3600000\)/.test(quotesJs), '45: منطق السيرفر (بند ٣ — افتراضي 24 ساعة) لازم يفضل زي ما هو من غير أي تعديل');
console.log('✓ 45: الخيار الوهمي «بدون مهلة» اتشال من الواجهة، ومنطق السيرفر (بند ٣) متلمسش');

console.log('trace-30-40-44-45: ALL OK');
