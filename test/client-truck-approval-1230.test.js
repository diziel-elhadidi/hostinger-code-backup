'use strict';
// CLIENT-TRUCK-APPROVAL-NEVER-RECORDED (٣٠ ديسمبر ٢٠٢٦): PENDING عند الإسناد + موافقة/رفض المكتب بسبب مكتوب.
const H = require('./_evharness').boot('client-truck-approval-1230');
const CA = require('../clientapprove');
const D = H.D;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const opsU = { username: 'ops1', role: 'operations' }, admU = { username: 'adm1', role: 'admin' };
const row = () => D.db.prepare('SELECT client_ok, client_ok_by, client_ok_note FROM operations WHERE code=?').get('OP-CA1');
H.ins('operations', { code: 'OP-CA1', offer: 'OF-CA1', truck: 'TR-CA', driver: 'DR-CA', status: 'جاري التنفيذ', client_ok: '', is_test: 0 });
ok(String(row().client_ok || '') === '', 'قبل: client_ok فاضي');
const r1 = CA.afterAssign('OP-CA1', opsU);
ok(String(row().client_ok || '') === CA.PENDING, 'الإسناد بيحط «بانتظار موافقة العميل»', row().client_ok);
ok(r1 && r1.ok === true, 'afterAssign ولّد طلب الموافقة', r1);
let e1 = null; try { CA.staffOnBehalf('OP-CA1', opsU, ''); } catch (e) { e1 = e; }
ok(e1 && Number(e1.status) === 400, 'موافقة المكتب بدون سبب مرفوضة', e1 && e1.message);
const a1 = CA.staffOnBehalf('OP-CA1', opsU, 'موافقة هاتفية من العميل');
ok(a1.ok && String(row().client_ok) === CA.APPROVED, 'موافقة المكتب بسبب مسجلة', row().client_ok);
ok(!!D.db.prepare("SELECT 1 FROM audit WHERE action='client_approve_on_behalf' AND code='OP-CA1'").get(), 'تدقيق client_approve_on_behalf');
ok(/بدل العميل/.test(String(row().client_ok_by || '')), 'مكتوب عليها «بدل العميل»', row().client_ok_by);
D.db.prepare("UPDATE operations SET client_ok=? WHERE code=?").run(CA.PENDING, 'OP-CA1');
let e2 = null; try { CA.rejectOnBehalf('OP-CA1', opsU, ''); } catch (e) { e2 = e; }
ok(e2 && Number(e2.status) === 400, 'رفض المكتب بدون سبب مرفوض', e2 && e2.message);
const r2 = CA.rejectOnBehalf('OP-CA1', opsU, 'العميل رافض العربية دي');
ok(r2.ok && String(row().client_ok) === CA.REJECTED, 'الرفض اتسجل على النقلة', row().client_ok);
ok(!!D.db.prepare("SELECT 1 FROM audit WHERE action='client_truck_reject_onbehalf' AND code='OP-CA1'").get(), 'تدقيق client_truck_reject_onbehalf');
D.db.prepare("UPDATE operations SET client_ok=? WHERE code=?").run(CA.PENDING, 'OP-CA1');
const a2 = CA.staffOnBehalf('OP-CA1', admU, '');
ok(a2.ok && String(row().client_ok) === CA.APPROVED, 'أدمن ديزل يوافق من غير سبب', row().client_ok);
let e3 = null; try { CA.staffOnBehalf('OP-CA1', { username: 'sales1', role: 'sales' }, 'سبب طويل كفاية'); } catch (e) { e3 = e; }
ok(e3 && Number(e3.status) === 403, 'دور تاني ممنوع', e3 && e3.message);
console.log(fail ? 'FAILED ' + fail : 'PASS ' + pass);
H.done();
process.exit(fail ? 1 : 0);
