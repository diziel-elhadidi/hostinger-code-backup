'use strict';
// UJ-PLAN — قواعد شاشة محمد (2026-12-20): تاريخ dd/mm/yyyy · أرقام لاتينية · مفيش كود داخلي · مفيش تاريخ فاضي
const fs = require('node:fs'); const path = require('node:path');
const { ok, finish } = require('./ujplan-harness.cjs');

const UI = fs.readFileSync(path.join(__dirname, '..', 'public', 'plan.js'), 'utf8');
const SHARE = fs.readFileSync(path.join(__dirname, '..', 'public', 'plan.html'), 'utf8');

ok(!/fmtNum\s*\(/.test(UI), 'شاشة الخطط مش بتستخدم fmtNum (بيرجّع أرقام عربي-هندي)');
ok(!/fmtDate\s*\(/.test(UI), 'شاشة الخطط مش بتستخدم fmtDate (بيرجّع شهر بالاسم)');
ok(/toLocaleString\('en-US'/.test(UI), 'الأرقام بتتنسق بـen-US = أرقام لاتينية 0-9');
ok(/a\[2\] \+ '\/' \+ a\[1\] \+ '\/' \+ a\[0\]/.test(UI), 'التاريخ بيتعرض dd/mm/yyyy');
ok(/return '—'/.test(UI), 'التاريخ الفاضي بيرجع «—» مش فراغ');
ok(!/fmtNum\s*\(|fmtDate\s*\(/.test(SHARE), 'صفحة المشاركة كمان من غير fmtNum/fmtDate');
ok(/a\[2\] \+ '\/' \+ a\[1\] \+ '\/' \+ a\[0\]/.test(SHARE), 'صفحة المشاركة بتعرض dd/mm/yyyy');
ok(/\(v \|\| '—'\)/.test(SHARE), 'صفحة المشاركة بتكتب «—» بدل خانة فاضية');
// مفيش أكواد داخلية على الشاشة: الحالات والتكرار قيم عربية من meta/lists
ok(!/'plan_status'|'plan_frequency'|'DRAFT'|'PRICED'|'USED'|'LOCKED'/.test(UI), 'مفيش أكواد داخلية (DRAFT/PRICED/…) في الواجهة');
finish();
