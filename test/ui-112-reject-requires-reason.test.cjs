'use strict';
// ============================================================================
// UI-112 — رفض طلب شحن محفظة لازم يكون بسببه
//
// العيب: fueladmin.js:72 كان بيخزّن «مرفوض من الإدارة» لما الرفض يجي من غير سبب — فالسبب الحقيقي
//   بيضيع ومحدش يعرف ليه الطلب اترفض بعد كده.
// الإصلاح: السبب إجباري (٤٠٠ لو ناقص)، والملاحظة بتتخزن «مرفوض — <السبب> (بواسطة <مين>)».
//
// التشغيل: node test/ui-112-reject-requires-reason.test.cjs
// ============================================================================
const H = require('./_evharness').boot('ui112');
const D = H.D;
const FA = require('../fueladmin');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } };

const t = D.now();
const u = { username: 'fu_admin', role: 'admin' };
// ensure() مش مصدّرة — decideTopup بتناديها، فبننده عليها بكود مش موجود عشان الجداول تتعمل
 try { FA.decideTopup(u, 'TP-NONE', false, { note: 'x' }); } catch (e) {}
if (!D.db.prepare('SELECT 1 AS x FROM fuel_wallets LIMIT 1').get()) D.db.prepare("INSERT INTO fuel_wallets(balance,balance_at,total_topup,updated_at,created_at) VALUES(0,?,0,?,?)").run(t, t, t);
D.db.prepare("INSERT INTO fuel_topups(code,amount,date,state,note,created_at) VALUES(?,?,?,?,?,?)").run('TP-UI112', 5000, t.slice(0, 10), 'بانتظار الاعتماد', null, t);
D.bump();
const seeded = D.db.prepare('SELECT code, state FROM fuel_topups WHERE code=?').get('TP-UI112');
ok('الزرع نزل الجدول فعلًا (SELECT مباشر)', !!(seeded && seeded.state === 'بانتظار الاعتماد'), seeded);

let threw = null;
try { FA.decideTopup(u, 'TP-UI112', false, {}); } catch (e) { threw = e; }
ok('رفض من غير سبب = ٤٠٠ (مش تخزين صامت)', !!(threw && threw.status === 400), threw && threw.message);
const still = D.db.prepare('SELECT state, note FROM fuel_topups WHERE code=?').get('TP-UI112');
ok('الطلب فضل «بانتظار الاعتماد» ومحدش اتسجل عليه رفض كدّاب', !!(still && still.state === 'بانتظار الاعتماد' && !still.note), still);

const r = FA.decideTopup(u, 'TP-UI112', false, { note: 'التحويل البنكي مش موجود' });
ok('رفض بسبب = ٢٠٠ والحالة «مرفوض»', !!(r && r.state === 'مرفوض'), r);
const after = D.db.prepare('SELECT state, note FROM fuel_topups WHERE code=?').get('TP-UI112');
ok('السبب الحقيقي متخزن ومين رفض مكتوب', !!(after && /التحويل البنكي مش موجود/.test(String(after.note)) && /fu_admin/.test(String(after.note))), after);
const aud = (() => { try { return D.db.prepare("SELECT * FROM audit WHERE action='fuel_topup_reject' ORDER BY id DESC LIMIT 1").get(); } catch (e) { return null; } })();
ok('الرفض اتسجل في التدقيق بمين رفض', !!(aud && JSON.stringify(aud).includes('fu_admin')), aud && JSON.stringify(aud).slice(0, 160));

console.log('\n' + (fail ? ('FAIL ' + fail + ' من ' + (pass + fail)) : ('كله نجح (' + pass + ')')));
H.done(null, { pass });
