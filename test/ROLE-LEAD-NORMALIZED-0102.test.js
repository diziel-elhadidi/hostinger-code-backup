'use strict';
// ============================================================================
// ROLE-LEAD-NORMALIZED-0102 — ٢ يناير ٢٠٢٧
//   normalizeRole بيطبّع أدوار المديرين: ops_mgr ⇒ operations · acc_mgr ⇒ accountant ·
//   sales_mgr ⇒ sales · fleet_mgr ⇒ data (و role_full بيحفظ الاسم المسجّل).
//   أي مقارنة على الاسم الخام بـ'ops_mgr' أو '=== operations' بعد التطبيع لازم تتطابق.
//   التيست ده بيقيس **السلوك**: مدير القسم ياخد نفس قرار القسم الأساسي في المسارات بتاعتنا.
//
//   node test/ROLE-LEAD-NORMALIZED-0102.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('rolelead0102');
const D = H.D;
const R = require(path.join(__dirname, '..', 'roles'));
const CA = require(path.join(__dirname, '..', 'clientapprove'));
const PA = require(path.join(__dirname, '..', 'priceapprove'));
const VG = require(path.join(__dirname, '..', 'vatgate'));

let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const U = (role) => ({ id: 5, username: 'u_' + role, name: 'مستخدم ' + role, role });

// ---------- ١) التطبيع نفسه ----------
ok('١) ops_mgr ⇒ operations مع role_full', R.view(U('ops_mgr')).role === 'operations' && R.view(U('ops_mgr')).role_full === 'ops_mgr', R.view(U('ops_mgr')));
ok('١) acc_mgr ⇒ accountant', R.view(U('acc_mgr')).role === 'accountant', R.view(U('acc_mgr')).role);
ok('١) sales_mgr ⇒ sales', R.view(U('sales_mgr')).role === 'sales', R.view(U('sales_mgr')).role);
ok('١) fleet_mgr ⇒ data', R.view(U('fleet_mgr')).role === 'data', R.view(U('fleet_mgr')).role);

// ---------- ٢) clientapprove: مدير التشغيل يعدّي زي مكتب التشغيل ----------
CA.ensure();
const mkOp = (code, ok2) => D.db.prepare('INSERT OR REPLACE INTO operations(code,status,start_date,client_ok,is_test) VALUES(?,?,?,?,0)').run(code, 'جاري التنفيذ', '2026-12-28', ok2);
const call = (fn, ...a) => { try { return { ok: true, r: fn(...a) }; } catch (e) { return { ok: false, status: e.status, msg: e.message }; } };

mkOp('RL-1', CA.PENDING);
const a1 = call(CA.staffOnBehalf, 'RL-1', U('operations'), 'العميل مش بيرد');
const b1 = call(CA.staffOnBehalf, 'RL-1b', U('ops_mgr'), 'العميل مش بيرد');
mkOp('RL-1b', CA.PENDING);
const b1b = call(CA.staffOnBehalf, 'RL-1b', U('ops_mgr'), 'العميل مش بيرد');
ok('٢) موافقة بدل العميل: operations بتعدّي', a1.ok === true, a1);
ok('٢) موافقة بدل العميل: ops_mgr بتعدّي (كانت ٤٠٣)', b1b.ok === true, b1b);
mkOp('RL-2', CA.PENDING);
const c1 = call(CA.staffOnBehalf, 'RL-2', U('sales'), 'العميل مش بيرد');
ok('٢) ضابط سالب: sales ⇒ ٤٠٣', c1.ok === false && c1.status === 403, c1);

// ---------- ٣) priceapprove: الاعتماد لمدير الحسابات المسجّل (acc_mgr) ----------
ok('٣) priceapprove: acc_mgr بيعدّي', PA.canApprove(U('acc_mgr')) === true, PA.canApprove(U('acc_mgr')));
ok('٣) priceapprove: محاسب عادي مش معتمد للأسعار (قرار ٢٩ ديسمبر)', PA.canApprove(U('accountant')) === false, PA.canApprove(U('accountant')));

// ---------- ٤) vatgate: تفعيل الضريبة لمدير الحسابات بس ----------
const v1 = VG.canActivate(U('acc_mgr')), v2 = VG.canActivate(U('accountant'));
ok('٤) vatgate: acc_mgr بيفعّل', v1 && v1.ok === true, v1);
ok('٤) vatgate: محاسب عادي مابيفعّلش', v2 && v2.ok === false, v2);

// ---------- ٥) مسح: مدير القسم بيملك الاعتماد فعلًا، والموظف العادي لأ ----------
//   السلطة على الاعتماد للمدير (lead) مش لكل موظف في القسم — الفحص هنا إن الدور المدير
//   بيتعرّف عليه بعد التطبيع (مش بيضيع بسبب الاسم)، وإن الموظف العادي ما بياخدهاش.
const SC = require(path.join(__dirname, '..', 'scope'));
const pairs = [['ops_mgr', 'operations', 'operations'], ['sales_mgr', 'sales', 'offers'], ['fleet_mgr', 'data', 'trucks']];
for (const [lead, base, ent] of pairs) {
  const a = SC.canApprove(U(lead), ent, { code: 'X', created_by: 'someone-else' });
  const b = SC.canApprove(U(base), ent, { code: 'X', created_by: 'someone-else' });
  ok('٥) canApprove(' + lead + ') = true (مدير القسم بيعتمد على ' + ent + ')', a === true, { lead: a });
  ok('٥) canApprove(' + base + ') = false (موظف عادي مابيعتمدش)', b === false, { base: b });
}

console.log('\nROLE-LEAD-NORMALIZED-0102: ' + pass + ' ✓ / ' + fail + ' ✗');
try { H.done && H.done(); } catch (e) { }
process.exit(fail ? 1 : 0);
