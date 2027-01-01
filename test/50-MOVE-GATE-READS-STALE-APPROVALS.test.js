'use strict';
// MOVE-GATE-READS-STALE-APPROVALS + MOVE-GATE-CLIENT-WINDOW-CLOSES (٣٠/١٢/٢٠٢٦):
//   البوابة كانت بتقرا owner_ok/driver_ok ناقصين من الـSELECT فترجّع «مستنية قبول السواق» دايمًا،
//   ونافذة موافقة العميل كانت بتتقفل لما client_ok يبقى فاضي أو المالك/السواق يوافقوا قبل العميل.
const fs = require('node:fs'), path = require('node:path');
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('✗ ' + m); } else console.log('✓ ' + m); };
const S = fs.readFileSync(path.join(__dirname, '..', 'stages.js'), 'utf8');
const P = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
const C = fs.readFileSync(path.join(__dirname, '..', 'clientapprove.js'), 'utf8');
const sel = (S.match(/SELECT code, truck, driver[^']*FROM operations WHERE code=\?/) || [''])[0];
ok(/owner_ok/.test(sel) && /driver_ok/.test(sel), '١) استعلام بوابة التحرك بيجيب owner_ok و driver_ok');
ok(/price_mode/.test(sel), '٢) وبيجيب price_mode (بوابة المالك بتقرأه)');
ok(/client_ok, owner_ok, driver_ok, price_mode, status FROM operations/.test(S), '٢-ب) الراوت نفسه بيبعت الصف كامل لـmoveReadyOf');
ok(/_need\(o\) \? null : o/.test(S), '٢-ج) دفاع: صف ناقص بيتقرا تاني من القاعدة');
ok(/MOVE-GATE-READS-STALE-APPROVALS/.test(S), '٣) تعليق البند موجود عند الاستعلام');
ok(!/if \(!o\.client_ok\) throw bad\('هذه الرحلة لا تحتاج موافقتك على السيارة'\)/.test(P), '٤) العميل مش بياخد ٤٠٠ لما client_ok فاضي');
ok(/موافقتك على السيارة مسجلة بالفعل/.test(P), '٥) الرفض بقى للحالة المسجّلة فعلًا بس');
ok(/MOVE-GATE-CLIENT-WINDOW-CLOSES/.test(P) && /MOVE-GATE-CLIENT-WINDOW-CLOSES/.test(C), '٦) البند معلَّم في الاتنين');
ok(/String\(o\.client_ok \|\| ''\) === ''/.test(C), '٧) «فاضي» بيتعامل كـ«محتاج موافقة» زي «بانتظار»');
// ترتيب مستقل: stateOf بيحسم من القيم النهائية مش من ترتيب الموافقات
const OA = fs.readFileSync(path.join(__dirname, '..', 'opsaccept.js'), 'utf8');
ok(/if \(o\.driver_ok !== YES\) return 'pending_driver';\s*\n\s*return 'accepted';/.test(OA), '٨) accepted لما الاتنين «نعم» مهما كان الترتيب');
console.log('\nالنتيجة: نجح ' + n + ' · فشل ' + bad);
if (bad) process.exitCode = 1;
