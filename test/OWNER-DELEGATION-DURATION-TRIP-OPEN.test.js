'use strict';
// تفويض المالك (قرار محمد ٣١ ديسمبر ٢٠٢٦ عبر main): المالك يمنح مدير الحسابات أو مدير التشغيل،
// بتحكم زمني: (أ) مدة محددة تنتهي لوحدها · (ب) نقلة واحدة · (ج) مفتوحة لكل صلاحياته.
// التفويض بيتسجل في التدقيق، وبينتهي تلقائيًا، وغير المالك ميقدرش يمنح.
const DIR = require('./_drill').mk('deleg-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('deleg');
const OD = require('../ownerdelegation');
const D = H.D;
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + m); };
const throws = (fn) => { try { fn(); return null; } catch (e) { return e; } };

try {
  OD.ensure();
  H.ins('parties', { code: 'OW-D1', name: 'مالك التفويض', type: 'مالك فرد', status: 'نشط' });
  H.ins('trucks', { code: 'TRK-D1', head_plate: 'س ص ع 7001', type: 'جامبو', status: 'متاحة', owner1: 'OW-D1', tons: 25 });
  H.ins('operations', { code: 'OP-D1', truck: 'TRK-D1', status: 'جاري التنفيذ', start_date: '2026-12-30' });
  const uOps = H.user('opsmgr1', 'operations', { party: 'OW-D1' });
  const uAcc = H.user('accmgr1', 'accountant', { party: 'OW-D1' });
  const uOut = H.user('outsider1', 'operations', { party: 'OW-OTHER' });
  const me = (name) => ({ username: name, party: 'OW-D1' });

  // ===== (أ) مدة محددة تنتهي لوحدها =====
  const past = new Date(Date.now() - 864e5).toISOString();
  const e1 = throws(() => OD.grant({ party: 'OW-D1', perm: 'ops_manager', username: 'opsmgr1', scope: 'account', mode: 'permanent', expiresAt: past }));
  ok(!!e1 && e1.status === 400, '١) تاريخ انتهاء في الماضي بيترفض (٤٠٠)', e1 && e1.message);
  const future = new Date(Date.now() + 7 * 864e5).toISOString();
  const g1 = OD.grant({ party: 'OW-D1', perm: 'ops_manager', username: 'opsmgr1', scope: 'account', mode: 'permanent', expiresAt: future });
  ok(g1.ok === true && !!g1.id, '٢) منح بمدة محددة (٧ أيام) اتعمل', JSON.stringify(g1.row && g1.row.expires_at));
  ok(!!String(g1.row.expires_at || ''), '٣) التفويض متسجل بتاريخ انتهاء', g1.row.expires_at);
  ok(OD.allKeys(me('opsmgr1')).includes('approve_shipment'), '٤) مدير التشغيل بياخد مفتاح قبول الطلبات', OD.allKeys(me('opsmgr1')).join(','));
  // نعدّي الوقت: نخلي تاريخ الانتهاء فات ونشغّل الكنس
  D.db.prepare("UPDATE owner_delegations SET expires_at=? WHERE id=?").run(past, g1.id);
  OD.sweep();
  const row1 = D.db.prepare('SELECT state FROM owner_delegations WHERE id=?').get(g1.id);
  ok(row1 && row1.state === 'expired', '٥) التفويض المؤقت بينتهي لوحده (state=expired)', row1 && row1.state);
  ok(!OD.allKeys(me('opsmgr1')).includes('approve_shipment'), '٦) وبعد الانتهاء المفتاح بيتشال', OD.allKeys(me('opsmgr1')).join(','));

  // ===== (ب) نقلة واحدة =====
  const g2 = OD.grant({ party: 'OW-D1', perm: 'trip_manage', username: 'accmgr1', scope: 'trip', scopeCode: 'OP-D1', mode: 'once' });
  ok(g2.ok === true, '٧) تفويض على نقلة واحدة اتعمل', JSON.stringify(g2.row && g2.row.scope_code));
  const can1 = OD.canOn(me('accmgr1'), 'trip_manage', { trip: 'OP-D1' });
  ok(can1.ok === true, '٨) المفروض له يقدر على النقلة دي', can1.why);
  const canOther = OD.canOn(me('accmgr1'), 'trip_manage', { trip: 'OP-OTHER' });
  ok(canOther.ok === false, '٩) ونقلة تانية لأ', canOther.why);
  const use1 = OD.consume(me('accmgr1'), 'trip_manage', { trip: 'OP-D1' }, 'OP-D1');
  ok(use1.ok === true, '١٠) أول استخدام عدّى', use1.why);
  const use2 = OD.consume(me('accmgr1'), 'trip_manage', { trip: 'OP-D1' }, 'OP-D1');
  ok(use2.ok === false, '١١) الاستخدام التاني مرفوض (نقلة واحدة خلصت)', use2.why);
  const st2 = D.db.prepare('SELECT state FROM owner_delegations WHERE id=?').get(g2.id);
  ok(st2 && st2.state === 'used', '١٢) وحالته بقت «اتستخدم»', st2 && st2.state);

  // ===== (ج) مفتوح لكل صلاحياته =====
  const g3 = OD.grant({ party: 'OW-D1', perm: 'accounts_manager', username: 'accmgr1', scope: 'account', mode: 'permanent' });
  ok(g3.ok === true && g3.row.expires_at === null, '١٣) تفويض مفتوح (دائم) من غير تاريخ انتهاء', g3.row && g3.row.expires_at);
  const keys3 = OD.allKeys(me('accmgr1'));
  ok(['accounts', 'accountant', 'finance_read', 'settle_full'].every((k) => keys3.includes(k)), '١٤) مدير الحسابات بياخد مفاتيحه كلها', keys3.join(','));
  ok(!!String(g3.row.review_due_at || ''), '١٥) الدائم ليه تاريخ مراجعة (٩٠ يوم)', g3.row.review_due_at);
  D.db.prepare('UPDATE owner_delegations SET review_due_at=? WHERE id=?').run(past, g3.id);
  OD.sweep();
  const st3 = D.db.prepare('SELECT state FROM owner_delegations WHERE id=?').get(g3.id);
  ok(st3 && st3.state === 'review', '١٦) الدائم بعد ٩٠ يوم بيقف «محتاج مراجعة» (مش بيمتد لوحده)', st3 && st3.state);

  // ===== التدقيق =====
  let aud = 0;
  try { aud = Number(D.db.prepare("SELECT count(*) c FROM audit WHERE action LIKE '%delegation_%'").get().c) || 0; } catch (e) { aud = 0; }
  ok(aud >= 2, '١٧) كل منح واستخدام متسجل في التدقيق', aud);

  // ===== غير المالك ميقدرش يمنح =====
  const e2 = throws(() => OD.grant({ party: 'OW-D1', perm: 'accounts_manager', username: 'opsmgr1', scope: 'account', mode: 'permanent', u: { username: 'outsider1', party: 'OW-OTHER' } }));
  ok(!!e2 && (e2.status === 403 || e2.status === 400), '١٨) عضو من حساب تاني ميقدرش يمنح (٤٠٣)', e2 && e2.message);
  H.user('member2', 'operations', { party: 'OW-D1', perms: JSON.stringify({ member: true }) });   // عضو (member=true) — مش صاحب الحساب
  const uMem = Object.assign({}, H.D.db.prepare('SELECT * FROM users WHERE username=?').get('member2') || {}, { username: 'member2', party: 'OW-D1' });
  const e3 = throws(() => OD.grant({ party: 'OW-D1', perm: 'accounts_manager', username: 'opsmgr1', scope: 'account', mode: 'permanent', u: uMem }));
  ok(!!e3 && (e3.status === 403 || e3.status === 400), '١٩) وعضو جوّه الحساب من غير «إدارة الفريق» ميقدرش يمنح', e3 && e3.message);
  ok(!OD.allKeys({ username: 'outsider1' }).length, '٢٠) الحساب الغريب مأخدش أي مفتاح', OD.allKeys({ username: 'outsider1' }).join(','));
} catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
if (bad) process.exitCode = 1;
