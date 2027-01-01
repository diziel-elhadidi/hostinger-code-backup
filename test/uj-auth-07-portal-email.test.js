'use strict';
// UJ-AUTH-07 — 2026-12-22 · إنشاء حساب بوابة من غير إيميل = 400
// كل مسار بيعمل حساب بوابة لازم يطلب إيميل صحيح، لأن كود الدخول بيتبعت عليه.
// التيست بيقرا المصدر نفسه: بيفشل على الكود القديم وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const portal = read('portal.js'), onboard = read('onboard.js');
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// ١) إنشاء حساب من شاشة إدارة الحسابات
const acc = (() => { const i = portal.indexOf("if (p[0] === 'portal-accounts')"); return i < 0 ? '' : portal.slice(i, i + 5000); })();
ok(acc.indexOf("if (method === 'POST' && !p[1])") > 0, 'portal-accounts: مسار الإنشاء موجود');
ok(/if \(!\/\^\[\^@\\s\]\+@/.test(acc), 'portal-accounts: تحقق صيغة الإيميل موجود');
ok(acc.indexOf('بريد العميل إجباري') > 0, 'portal-accounts: رفض من غير إيميل = 400 (bad)');

// ٢) إنشاء عضو فريق من بوابة العميل
const team = (() => { const i = portal.indexOf("if (p[1] === 'team')"); return i < 0 ? '' : portal.slice(i, i + 4000); })();
ok(team.indexOf('بريد الموظف إجباري') > 0, 'portal team: عضو الفريق من غير إيميل = 400');

// ٣) تحويل طلب انضمام لحساب بوابة (المسار اللي كان بيعدّي بإيميل فاضي)
const conv = (() => { const i = onboard.indexOf('function convert('); return i < 0 ? '' : onboard.slice(i, i + 12000); })();   // النافذة كانت ٦٠٠٠ والكتابة على بُعد ٦٨٥٨ حرف، فكانت بتقصّ قبلها
const up = conv.indexOf("run('portal', ref");
ok(up > 0, 'onboard: تحويل الحساب لبوابة موجود');
const pre = up > 0 ? conv.slice(0, up) : '';
ok(pre.indexOf('UJ-AUTH-07') > 0, 'onboard: حارس الإيميل قبل التحويل لبوابة');
// MSA-0101 (١ يناير ٢٠٢٧): «محتاج» بقت «يحتاج» في تحويل الفصحى — التيست كان بيدوّر على النص القديم بالحرف.
ok(pre.indexOf('حساب البوابة يحتاج إيميل صحيح') > 0, 'onboard: رسالة الرفض مفهومة');
ok(conv.lastIndexOf('test(_em)') > 0 && conv.lastIndexOf('test(_em)') < up, 'onboard: الفحص قبل الكتابة');

// ٤) الفحص نفسه بيرفض الفاضي (منطق مش نص)
ok(!EMAIL.test('') && !EMAIL.test('  ') && !EMAIL.test('a@b') && EMAIL.test('a@b.co'), 'منطق الإيميل: الفاضي والغلط مرفوض');

console.log(fail ? ('FAILED ' + fail) : 'PASS');
process.exit(fail ? 1 : 0);
