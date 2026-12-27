'use strict';
// ============================================================================
// test/docscore-enforce.behavior.test.js — DOCSCORE-ENFORCE
//   البند: الصياغة والرسالة مكانها مع مصدر الحالات (licgate.js) — server.js بينادي
//   licgate.assignMsg بدل ما يكتب النص بنفسه.
//   اللي بيتقاس (قيمة): النواقص اللي الحارس بيرجّعها لعربية من غير ورق، ونص الرسالة
//   اللي بتوصل للمستخدم، وإن إسناد نفس العربية تاني مايعيدش الفحص.
//   الهارنس: test/_api-fixture.js
//   node test/docscore-enforce.behavior.test.js
// ============================================================================
const F = require('./_api-fixture').boot('docscore', { noServer: true });
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };

const L = require('../licgate');
const today = require('../dzday').today();

F.ins('trucks', { code: 'TR-DOC', plate: 'ط د ص 1234', status: 'نشط', active: 1, owner: 'OW-1' });

// ١) عربية من غير رخصة/تأمين: الحارس بيرجّع نواقص مسماة
const issues = L.truckAssignIssues('TR-DOC', '', today);
ok(Array.isArray(issues) && issues.length > 0, 'عربية من غير ورق: الحارس بيرجّع نواقص', { count: (issues || []).length });
const msgs = issues.map((i) => String((i && i.msg) || i));
ok(msgs.some((m) => /رخص/.test(m)), 'النواقص فيها الرخصة بالاسم', msgs.slice(0, 4));

// ٢) الرسالة اللي بتوصل للمستخدم: بتسمّي الناقص، مش رسالة عامة
const msg = L.assignMsg(issues);
ok(/لن تُسند العربية قبل الرخصة/.test(msg), 'الرسالة بتقول إن الإسناد ممنوع قبل الرخصة', msg.slice(0, 160));
ok(/الناقص/.test(msg) && msgs.every((m) => msg.includes(m)), 'الرسالة بتسمّي كل ناقص (مش «فيه نواقص»)', msg.slice(0, 200));

// ٣) إسناد نفس العربية تاني (هي هي) مايعيدش الفحص — مفيش نواقص
ok((L.truckAssignIssues('TR-DOC', 'TR-DOC', today) || []).length === 0, 'نفس العربية المسندة بالفعل: مفيش إعادة فحص', 0);

// ٤) كود فاضي = مفيش نواقص (مش رفض بالسكوت)
ok((L.truckAssignIssues('', '', today) || []).length === 0, 'كود فاضي: مفيش نواقص', 0);

// ٥) رسالة فاضية لما مفيش نواقص
ok(/الناقص: $/.test(L.assignMsg([])) || L.assignMsg([]).trim().endsWith('الناقص:'), 'مفيش نواقص = الرسالة من غير أسماء', L.assignMsg([]));

console.log('\n' + (fail ? 'FAILED: ' + fail + ' فشل · ' + pass + ' نجح' : 'PASSED: ' + pass + ' فحص'));
F.done();
process.exit(fail ? 1 : 0);
