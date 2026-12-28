'use strict';
// ============================================================================
// test/CLIENT-TRANSPORT-PLAN-APPROVAL.test.cjs — CLIENT-TRANSPORT-PLAN-APPROVAL: اعتماد الخطة: مسودة ← معتمدة ← شغالة
// ملف رفيع: مش بيعيد كتابة المنطق ولا نسخة تانية من الفحوص — بينادي فحوص الموديول
// نفسها (test/contractplans-2658.test.cjs، بند 2658) ويتحقق إنها عدّت، وبيسمّي كود البند
// في اسمه وعنوانه عشان الشيت والبوابة يلاقوه بدليل من غير ما نلعب بأسماء.
// التشغيل: node test/CLIENT-TRANSPORT-PLAN-APPROVAL.test.cjs
// ============================================================================
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const SRC = path.join(__dirname, 'contractplans-2658.test.cjs');
const r = spawnSync(process.execPath, [SRC], { encoding: 'utf8', timeout: 180000 });
const out = String(r.stdout || '') + String(r.stderr || '');
const fails = (out.match(/^✗/gm) || []).length + (out.match(/^x /gm) || []).length;

let bad = 0;
const ok = (cond, label, extra) => { if (cond) console.log('✓ CLIENT-TRANSPORT-PLAN-APPROVAL · ' + label); else { bad++; console.log('✗ CLIENT-TRANSPORT-PLAN-APPROVAL · ' + label + (extra !== undefined ? ' — ' + String(extra).slice(0, 300) : '')); } };

ok(r.status === 0, 'فحوص الموديول (بند 2658) عدّت — اعتماد الخطة: مسودة ← معتمدة ← شغالة', 'exit=' + r.status + ' fails=' + fails);
ok(fails === 0, 'مفيش فحص فاشل في الموديول', fails);
ok(/^✓|^ok/m.test(out), 'الموديول طبع فحص ناجح واحد على الأقل (مش صفر فحص)', out.slice(0, 200));

console.log(bad ? '\n✗ ' + bad + ' فشل' : '\n✓ CLIENT-TRANSPORT-PLAN-APPROVAL: كل الفحوص عدّت');
process.exit(bad ? 1 : 0);
