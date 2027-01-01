'use strict';
// ============================================================================
// test/NEW-REQUEST-STARTS-CLEAN.test.js — ١ يناير ٢٠٢٧
//   «New transport request» → Single trip → كان بيفتح مسودة قديمة/ملغية على «Review (6 of 6)».
//   السبب: الحالة المحلية (PORTAL.reqDraft) عايشة في الذاكرة بعد الإرسال/الإلغاء،
//   والويزارد بيقرا منها الخطوة (d0.step) والبيانات ⇒ «طلب جديد» = الطلب القديم.
//   الحارس: «جديد» بيصفّر الحالة قبل أي حاجة · الخطوة المحفوظة تتحترم في «كمّل» بس ·
//   الإرسال/الإلغاء/المسح بيصفّروا الحالة.
//   التشغيل: node test/NEW-REQUEST-STARTS-CLEAN.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x ? ' — ' + String(x).slice(0, 240) : ''))); };

const sr = src.indexOf('function startRequest()');
const srBody = sr >= 0 ? src.slice(sr, src.indexOf('async function contractForm', sr)) : '';
t('١) startRequest موجودة', !!srBody);
t('٢) «جديد» بيصفّر الحالة المحلية', /PORTAL\.reqDraft = null; PORTAL\.reqResume = false;/.test(srBody));
t('٣) التصفير قبل فتح قايمة الأنواع', srBody.indexOf('PORTAL.reqDraft = null') < srBody.indexOf("modal('ما نوع الطلب؟'") && srBody.indexOf('PORTAL.reqDraft = null') > 0);
t('٤) الخطوة المحفوظة بتحترم «كمّل» بس', /if \(d0\.step && PORTAL\.reqResume\) step = \+d0\.step;/.test(src));
t('٥) الإرسال الناجح بيصفّر الحالة', /toast\(_code \?[\s\S]{0,900}PORTAL\.reqDraft = null; PORTAL\.reqResume = false; draftCode = null/.test(src));
t('٦) إلغاء الطلب بيصفّر الحالة لو نفس الكود', /cancel', \{ method: 'POST', body: \{ reason: n \} \}\)[\s\S]{0,200}PORTAL\.reqDraft = null/.test(src));
t('٧) مسح المسودة بيصفّر الحالة', /method: 'DELETE' \}\)[\s\S]{0,300}PORTAL\.reqDraft = null/.test(src));
t('٨) مفيش قراءة لـreqDraft.code من غير تصفير مسبق في مسار «جديد»', !/function startRequest\(\)\s*\{\s*PORTAL\.reqKind = ''/.test(src));
t('٩) الاستئناف الصريح مش بيتفعّل من «جديد»', !/startRequest[\s\S]{0,400}reqResume = true/.test(src));

console.log('\nNEW-REQUEST-STARTS-CLEAN: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
