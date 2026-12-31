'use strict';
// ============================================================================
// OWNER-DELEGATION — تفويض المالك لصلاحياته على فريقه (قرار محمد ٢٨ ديسمبر ٢٠٢٦)
//   node test/owner-delegation.test.js
//
// القرار اللي التست ده بيقيسه (تليجرام 281786750، ٢٨ ديسمبر ٢٠٢٦ ٢:٥٥ ص):
//   • مالك العربية هو صاحب حساب العربية — مفيش حالة «مالك مش صاحب الحساب».
//   • المالك يحدد مدير العمليات ومدير الحسابات ويوزعهم على الفريق، مرة واحدة أو دائم.
//   • في الفلوس: السواق يستلم عهده · تصفية كاملة · إدارة رحلة · إدارة العربية كاملة.
//   • مفيش تفويض بيتعدى حدود المالك نفسه.
//
// كل فحص بيعدّي على الكود الحقيقي: db.js (مخطط schema.sql) · partyroles · orgteam ·
// linking · custodyflow · ownerdelegation. مفيش mock للصلاحيات.
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = process.env.OWNERDEL_TEST_DIR || path.join(__dirname, '..', '.testdata-ownerdeleg');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = {
  id: egPath, filename: egPath, loaded: true,
  exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW',
    assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  },
};

const D = require('../db');
const PR = require('../partyroles');
const OT = require('../orgteam');
const OD = require('../ownerdelegation');
const LK = require('../linking');
const CF = require('../custodyflow');

let pass = 0, fail = 0;
const ok = (cond, name, extra) => {
  if (cond) { pass++; console.log('✓ ' + name); }
  else { fail++; console.log('✗ ' + name + (extra === undefined ? '' : ' — ' + JSON.stringify(extra))); }
};
const throws = (fn, needle, name) => {
  try { fn(); fail++; console.log('✗ ' + name + ' — ما رفضش'); }
  catch (e) {
    const msg = String((e && e.message) || e);
    if (needle && msg.indexOf(needle) < 0) { fail++; console.log('✗ ' + name + ' — رسالة غلط: ' + msg); }
    else { pass++; console.log('✓ ' + name + ' (' + (e.status || '-') + ')'); }
  }
};

/* ------------------------- التجهيز: نفس شكل الحسابات الحقيقي ------------------------- */
const mkParty = (code, name, type) => D.db.prepare('INSERT INTO parties(code,name,type,status) VALUES(?,?,?,?)').run(code, name, type, 'نشط');
const mkUser = (username, role, party, perms, active) => {
  const id = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,party,perms,active,created_at) VALUES(?,?,?,'s','h',?,?,?,?)")
    .run(username, username, role, party || null, perms === undefined || perms === null ? null : JSON.stringify(perms), active === false ? 0 : 1, D.now()).lastInsertRowid);
  return D.db.prepare('SELECT * FROM users WHERE id=?').get(id);
};
const reload = (username) => D.db.prepare('SELECT * FROM users WHERE username=?').get(username);
const mkTruck = (code, owner1) => D.db.prepare("INSERT INTO trucks(code,head_plate,owner1,status,is_test) VALUES(?,?,?, 'نشط',0)").run(code, code, owner1);
const mkOp = (code, truck, driver) => D.db.prepare("INSERT INTO operations(code,truck,driver,status,is_test) VALUES(?,?,?, 'جديدة',0)").run(code, truck, driver || null);

mkParty('OW-1', 'مالك أول', 'مالك فرد');
mkParty('OW-2', 'مالك تاني', 'مالك فرد');
mkParty('CL-1', 'عميل', 'عميل مباشر');
mkTruck('TR-1', 'OW-1');
mkTruck('TR-2', 'OW-1');
mkTruck('TR-9', 'OW-2');
mkOp('OP-1', 'TR-1', 'DRV-1');
mkOp('OP-2', 'TR-2', null);
mkOp('OP-9', 'TR-9', null);

const owner1 = mkUser('owner1', 'portal', 'OW-1', { owner: true });
const owner2 = mkUser('owner2', 'portal', 'OW-2', { owner: true });
const ops1 = mkUser('ops1', 'portal', 'OW-1', { member: true, request: true });        // عضو فريق عادي
const acc1 = mkUser('acc1', 'portal', 'OW-1', { member: true, accountant: true, finance_read: true });   // محاسب
const cli1 = mkUser('cli1', 'portal', 'CL-1', { owner: true });                        // صاحب حساب عميل
const drv1 = mkUser('drv1', 'driver', 'DRV-1', null);
D.db.prepare("INSERT INTO drivers(code,name,phone,user_id,status,supplier) VALUES('DRV-1','سواق','01000000000',?,'نشط','OW-1')").run(drv1.id);

const keysOf = (u) => OT.permsOf(reload(u.username));

/* =========================== ١) مدير العمليات =========================== */
{
  const r = OD.grant({ u: owner1, party: 'OW-1', username: 'ops1', perm: 'ops_manager', scope: 'account', mode: 'permanent' });
  ok(r.ok === true && r.row.state === 'active', '١·١ المالك يفوّض «مدير العمليات» لعضو فريقه', r.row && r.row.state);
  const k = keysOf(ops1);
  ok(k.approve_shipment === true && k.request === true, '١·٢ مدير العمليات بقى يوافق على الشحنة ويطلب (مفاتيح orgteam)', k);
  ok(OD.canOn(reload('ops1'), 'trip_manage', { truck: 'TR-1' }).ok === true, '١·٣ مدير العمليات بيدير رحلة على عربية المالك');
  ok(OD.canOn(reload('ops1'), 'accounts_manager', { truck: 'TR-1' }).ok === false, '١·٤ مدير العمليات مالوش فلوس (مدير حسابات حاجة تانية)');
  ok(OD.canOn(reload('ops1'), 'trip_manage', { truck: 'TR-9' }).ok === false, '١·٥ التفويض على حساب المالك ما بيمتدش لعربية مالك تاني');
}

/* =========================== ٢) مدير الحسابات =========================== */
{
  const r = OD.grant({ u: owner1, party: 'OW-1', username: 'acc1', perm: 'accounts_manager', scope: 'account', mode: 'permanent' });
  ok(r.ok === true, '٢·١ المالك يفوّض «مدير الحسابات»');
  const k = keysOf(acc1);
  ok(k.accounts === true && k.accountant === true && k.finance_read === true, '٢·٢ مدير الحسابات شايف الحسابات ويسجل ويراجع', k);
  ok(OD.canOn(reload('acc1'), 'settle_full', { truck: 'TR-1' }).ok === true, '٢·٣ مدير الحسابات يقدر يعمل تصفية كاملة على عربيات المالك');
  ok(OD.canOn(reload('acc1'), 'trip_manage', { truck: 'TR-1' }).ok === false, '٢·٤ مدير الحسابات مايديرش رحلة (فصل المهام)');
}

/* =========================== ٣) مرة واحدة vs دائم =========================== */
{
  const g = OD.grant({ u: owner1, party: 'OW-1', username: 'ops1', perm: 'custody_receive', scope: 'trip', scopeCode: 'OP-1', mode: 'once' });
  ok(g.ok === true && g.row.mode === 'once', '٣·١ تفويض «استلام عهدة» مرة واحدة على رحلة بعينها');
  const first = OD.consume(reload('ops1'), 'custody_receive', { trip: 'OP-1' }, 'custody:OP-1');
  ok(first.ok === true && first.consumed === true, '٣·٢ أول استخدام بيعدي وبيستهلك التفويض');
  const second = OD.consume(reload('ops1'), 'custody_receive', { trip: 'OP-1' }, 'custody:OP-1');
  ok(second.ok === false, '٣·٣ تاني استخدام مرفوض — «مرة واحدة» خلص');
  const row = D.db.prepare('SELECT * FROM owner_delegations WHERE id=?').get(g.id);
  ok(row.state === 'used' && !!row.used_at && row.used_ref === 'custody:OP-1', '٣·٤ السجل اتعلّم «اتستخدم» بالوقت والمرجع', { state: row.state, ref: row.used_ref });

  const p = OD.grant({ u: owner1, party: 'OW-1', username: 'ops1', perm: 'trip_manage', scope: 'truck', scopeCode: 'TR-1', mode: 'permanent' });
  ok(p.ok === true, '٣·٥ تفويض «إدارة رحلة» دائم على العربية');
  const a = OD.consume(reload('ops1'), 'trip_manage', { truck: 'TR-1' }, 'assign:1');
  const b = OD.consume(reload('ops1'), 'trip_manage', { truck: 'TR-1' }, 'assign:2');
  const c = OD.canOn(reload('ops1'), 'trip_manage', { truck: 'TR-1' });
  ok(a.ok && b.ok && c.ok, '٣·٦ الدائم بيفضل شغال بعد كل استخدام');
  const prow = D.db.prepare('SELECT * FROM owner_delegations WHERE id=?').get(p.id);
  ok(prow.state === 'active' && prow.expires_at === null, '٣·٧ الدائم مالوش تاريخ انتهاء', { state: prow.state, exp: prow.expires_at });
}

/* =========================== ٤) النطاق: عربية / رحلة =========================== */
{
  const sc1 = mkUser('sc1', 'portal', 'OW-1', { member: true, request: true });
  OD.grant({ u: owner1, party: 'OW-1', username: 'sc1', perm: 'trip_manage', scope: 'truck', scopeCode: 'TR-1', mode: 'permanent' });
  ok(OD.canOn(reload('sc1'), 'trip_manage', { truck: 'TR-2' }).ok === false, '٤·١ تفويض TR-1 ما بيفتحش TR-2');
  ok(OD.canOn(reload('ops1'), 'trip_manage', { truck: 'TR-1' }).ok === true, '٤·٢ نفس التفويض شغال على TR-1');
  const g = OD.grant({ u: owner1, party: 'OW-1', username: 'acc1', perm: 'settle_full', scope: 'truck', scopeCode: 'TR-2', mode: 'permanent' });
  ok(g.ok === true && OD.canOn(reload('acc1'), 'settle_full', { truck: 'TR-2' }).ok === true, '٤·٣ تصفية على عربية بعينها');
}

/* =========================== ٥) استلام العهدة والسواق =========================== */
{
  const g = OD.grant({ u: owner1, party: 'OW-1', username: 'drv1', perm: 'custody_receive', scope: 'truck', scopeCode: 'TR-1', mode: 'permanent' });
  ok(g.ok === true && g.row.delegate_username === 'drv1', '٥·١ المالك يخلي السواق يستلم عهده على عربيته');
  throws(() => OD.grant({ u: owner1, party: 'OW-1', username: 'drv1', perm: 'custody_receive', scope: 'truck', scopeCode: 'TR-9', mode: 'permanent' }), 'مش على حسابك', '٥·٢ مفيش تفويض لسواق على عربية مش على حساب المالك');

  // عضو فريق بيسجّل استلام عهدة على رحلة: لازم تفويض custody_receive
  throws(() => CF.custodyGate('acc1', 'OP-2'), 'مفيش تفويض', '٥·٣ عضو فريق من غير تفويض مايسجّلش استلام عهدة');
  OD.grant({ u: owner1, party: 'OW-1', username: 'acc1', perm: 'custody_receive', scope: 'trip', scopeCode: 'OP-2', mode: 'once' });
  let passed = true; try { CF.custodyGate('acc1', 'OP-2'); } catch (e) { passed = false; }
  ok(passed === true, '٥·٤ بعد التفويض استلام العهدة عدّى');
  throws(() => CF.custodyGate('acc1', 'OP-2'), 'مفيش تفويض', '٥·٥ التفويض «مرة واحدة» قفل بعد الاستلام الأول');
  let drvOk = true; try { CF.custodyGate('drv1', 'OP-1'); } catch (e) { drvOk = false; }
  ok(drvOk === true, '٥·٦ حساب السواق نفسه مايتطلبش تفويض (هو اللي بيستلم)');
  let ownerOk = true; try { CF.custodyGate('owner1', 'OP-1'); } catch (e) { ownerOk = false; }
  ok(ownerOk === true, '٥·٧ صاحب الحساب مايتطلبش تفويض');
}

/* =========================== ٦) التصفية الكاملة على المخالصة =========================== */
{
  D.db.prepare("INSERT INTO settlements(code,truck,owner_party,agent_party,amount,currency,status,created_at,created_by) VALUES('ST-1','TR-1','OW-1','AG-1',1000,'EGP','بانتظار الطرفين',?, 'system')").run(D.now());
  const st = D.db.prepare("SELECT * FROM settlements WHERE code='ST-1'").get();
  const accMember = reload('acc1');
  // acc1 عنده accounts_manager على الحساب كله ⇒ settle_full شغال
  const r1 = LK.signSettlement({ id: st.id, side: 'owner', note: 'موافقة', user: accMember, ip: '-' });
  ok(r1.ok === true && r1.side === 'owner', '٦·١ مدير الحسابات المفوَّض يوقّع تصفية باسم المالك', r1.status);
  const plain = mkUser('plain1', 'portal', 'OW-1', { member: true, request: true });
  throws(() => LK.signSettlement({ id: st.id, side: 'owner', note: 'x', user: plain, ip: '-' }), 'مفيش تفويض', '٦·٢ عضو فريق من غير تفويض مايوقّعش تصفية');
  throws(() => LK.signSettlement({ id: st.id, side: 'owner', note: 'x', user: reload('owner2'), ip: '-' }), 'لست طرف', '٦·٣ مالك تاني مايوقّعش تصفية مش بتاعته');
  throws(() => LK.createSettlement({ truck: 'TR-1', amount: 500, currency: 'EGP', note: 'x', user: plain, ip: '-' }), 'مفيش تفويض', '٦·٤ عضو فريق من غير تفويض مايعملش مخالصة');
}

/* =========================== ٧) حدود المالك: مفيش تفويض أكبر من صاحبه =========================== */
{
  OD.grant({ u: owner1, party: 'OW-1', username: 'ops1', perm: 'team_manage', scope: 'account', mode: 'permanent' });
  ok(OD.accountKeys(reload('ops1')).indexOf('team_manage') >= 0, '٧·١ المالك فوّض «إدارة الفريق» لمدير العمليات');
  const mgr = reload('ops1');
  throws(() => OD.grant({ u: mgr, party: 'OW-1', username: 'plain1', perm: 'accounts_manager', scope: 'account', mode: 'permanent' }), 'مش من حقك', '٧·٢ مدير الفريق مايفوّضش «مدير حسابات» — مش على حسابه هو');
  const teamGrant = OD.grant({ u: mgr, party: 'OW-1', username: 'plain1', perm: 'trip_manage', scope: 'truck', scopeCode: 'TR-2', mode: 'permanent' });
  ok(teamGrant.ok === true, '٧·٣ مدير الفريق يفوّض صلاحية عنده هو (إدارة رحلة على عربيته)');
  throws(() => OD.grant({ u: mgr, party: 'OW-1', username: 'plain1', perm: 'truck_manage', scope: 'truck', scopeCode: 'TR-2', mode: 'permanent' }), 'مش من حقك', '٧·٤ مدير الفريق مايفوّضش «إدارة العربية كاملة» — مش عنده');
  throws(() => OD.grant({ u: reload('owner2'), party: 'OW-1', username: 'plain1', perm: 'team_manage', scope: 'account', mode: 'permanent' }), 'جوّه حسابك', '٧·٥ مالك تاني مايفوّضش على حساب مش بتاعه');
  throws(() => OD.grant({ u: cli1, party: 'CL-1', username: 'cli1', perm: 'truck_manage', scope: 'truck', scopeCode: 'TR-1', mode: 'permanent' }), 'مش على حسابك', '٧·٦ صاحب حساب عميل مايفوّضش إدارة عربية مش بتاعته');
  throws(() => OD.grant({ u: owner1, party: 'OW-1', username: 'plain1', perm: 'super_admin', scope: 'account', mode: 'permanent' }), 'غير معروف', '٧·٧ تفويض بره الكتالوج مرفوض');
  throws(() => OD.grant({ u: owner1, party: 'OW-1', username: 'plain1', perm: 'trip_manage', scope: 'account', mode: 'permanent' }), 'مش بيتفوّض على النطاق', '٧·٨ «إدارة رحلة» على الحساب كله مرفوضة — نطاقها عربية/رحلة');
}

/* =========================== ٨) الهدف: ناس المالك بس =========================== */
{
  throws(() => OD.grant({ u: owner1, party: 'OW-1', username: 'owner2', perm: 'trip_manage', scope: 'truck', scopeCode: 'TR-1', mode: 'permanent' }), 'فريق المؤسسة', '٨·١ مفيش تفويض لحساب من مؤسسة تانية');
  const off = mkUser('off1', 'portal', 'OW-1', { member: true }, false);
  throws(() => OD.grant({ u: owner1, party: 'OW-1', username: 'off1', perm: 'trip_manage', scope: 'truck', scopeCode: 'TR-1', mode: 'permanent' }), 'موقوف', '٨·٢ مفيش تفويض لحساب موقوف');
  throws(() => OD.grant({ u: owner1, party: 'OW-1', username: 'ghost', perm: 'trip_manage', scope: 'truck', scopeCode: 'TR-1', mode: 'permanent' }), 'مفيش حساب', '٨·٣ مفيش تفويض لحساب مش موجود');
}

/* =========================== ٩) السحب والانتهاء =========================== */
{
  const g = OD.grant({ u: owner1, party: 'OW-1', username: 'plain1', perm: 'ops_manager', scope: 'account', mode: 'permanent' });
  ok(OD.canOn(reload('plain1'), 'trip_manage', { truck: 'TR-1' }).ok === true, '٩·١ التفويض شغال قبل السحب');
  const rv = OD.revoke({ u: owner1, id: g.id, reason: 'غيّرت رأيي' });
  ok(rv.ok === true && rv.state === 'revoked', '٩·٢ المالك سحب التفويض');
  ok(OD.canOn(reload('plain1'), 'trip_manage', { truck: 'TR-1' }).ok === false, '٩·٣ السحب قفل الصلاحية فورًا');
  ok(keysOf(reload('plain1')).approve_shipment === false, '٩·٤ المفتاح رجع من orgteam كمان');
  throws(() => OD.revoke({ u: owner1, id: g.id }), 'مفيش حاجة تتسحب', '٩·٥ سحب تفويض مسحوب مرفوض');

  const exp = OD.grant({ u: owner1, party: 'OW-1', username: 'acc1', perm: 'custody_receive', scope: 'truck', scopeCode: 'TR-1', mode: 'permanent', expiresAt: new Date(Date.now() + 864e5).toISOString() });
  ok(exp.ok === true && !!exp.row.expires_at, '٩·٦ تفويض بتاريخ انتهاء');
  D.db.prepare('UPDATE owner_delegations SET expires_at=? WHERE id=?').run(new Date(Date.now() - 60000).toISOString(), exp.id);
  OD.sweep();
  ok(OD.canOn(reload('acc1'), 'custody_receive', { truck: 'TR-1' }).ok === false, '٩·٧ التفويض المنتهي بالتاريخ ما بقاش ساري');
  const st = D.db.prepare('SELECT state FROM owner_delegations WHERE id=?').get(exp.id);
  ok(st.state === 'expired', '٩·٨ السجل اتعلّم «منتهي»', st.state);
  throws(() => OD.grant({ u: owner1, party: 'OW-1', username: 'acc1', perm: 'settle_full', scope: 'truck', scopeCode: 'TR-1', mode: 'permanent', expiresAt: '2020-01-01T00:00:00Z' }), 'بعد النهارده', '٩·٩ تاريخ انتهاء في الماضي مرفوض');
}

/* =========================== ١٠) إدارة الفريق بقت مفوَّضة =========================== */
{
  const plain = reload('plain1');
  ok(OT.permsOf(plain).role === 'member', '١٠·١ plain1 عضو فريق');
  ok(OD.accountKeys(plain).indexOf('team_manage') < 0, '١٠·٢ من غير تفويض: مفيش إدارة فريق');
  OD.grant({ u: owner1, party: 'OW-1', username: 'plain1', perm: 'team_manage', scope: 'account', mode: 'permanent' });
  ok(OD.accountKeys(reload('plain1')).indexOf('team_manage') >= 0, '١٠·٣ بعد التفويض: إدارة الفريق على حسابه');
  ok(OT.permsOf(reload('owner1')).member === false, '١٠·٤ صاحب الحساب مش عضو — مازال هو المالك');
}

/* =========================== ١١) مدير العربية (linking) =========================== */
{
  const o = reload('owner1');
  const ops = reload('ops1');
  ok(LK.managerScopes('TR-1', ops).indexOf('trips') >= 0, '١١·١ تفويض إدارة الرحلة بيفتح نطاق trips في linking');
  const g = LK.grantManager({ truck: 'TR-1', manager_user_id: plain1User().id, manager_name: 'plain1', scope: 'payments', note: 'تفويض', user: o, ip: '-' });
  ok(g.ok === true, '١١·٢ المالك بيفوّض مدير عربية');
  throws(() => LK.grantManager({ truck: 'TR-2', manager_user_id: plain1User().id, manager_name: 'plain1', scope: 'trips', note: 'x', user: ops, ip: '-' }), 'فوّضه', '١١·٣ عضو فريق مش مفوَّض إدارة العربية مايفوّضش مدراء');
}
function plain1User() { return reload('plain1'); }

/* =========================== ١٢) التدقيق =========================== */
{
  const n = D.db.prepare("SELECT count(*) c FROM org_actions WHERE action LIKE 'delegation_%'").get().c;
  ok(n >= 4, '١٢·١ كل منح/سحب/استخدام اتكتب في org_actions', n);
  const a = D.db.prepare("SELECT count(*) c FROM audit WHERE action LIKE 'owner_delegation_%'").get().c;
  ok(a >= 4, '١٢·٢ واتكتب في سجل التدقيق العام', a);
}

/* =========================== ١٣) الحسابات التانية ما اتأثرتش =========================== */
{
  ok(OD.accountKeys(reload('owner2')).length === 0, '١٣·١ مالك تاني مالوش أي تفويض من OW-1');
  ok(OD.accountKeys(reload('acc1')).indexOf('team_manage') < 0, '١٣·٢ تفويض plain1 ما وصلش acc1');
  const k = OT.permsOf(reload('owner1'));
  ok(k.request === true && k.approve_shipment === true && k.accountant === true, '١٣·٣ صاحب الحساب زي ما هو: كل مفاتيحه', k);
}

/* =========================== ١٤) العهدة تفويض منفصل =========================== */
{
  const fin1 = mkUser('fin1', 'portal', 'OW-1', { member: true, accountant: true, finance_read: true });
  OD.grant({ u: owner1, party: 'OW-1', username: 'fin1', perm: 'accounts_manager', scope: 'account', mode: 'permanent' });
  ok(OD.canOn(reload('fin1'), 'settle_full', { truck: 'TR-1' }).ok === true, '١٤·١ مدير الحسابات بيصفي');
  ok(OD.canOn(reload('fin1'), 'custody_receive', { trip: 'OP-1' }).ok === false, '١٤·٢ مدير الحسابات مايفتحش استلام العهدة — تفويض لوحده');
  throws(() => CF.custodyGate('fin1', 'OP-1'), 'مفيش تفويض', '١٤·٣ استلام العهدة مرفوض لمدير الحسابات');
  OD.grant({ u: owner1, party: 'OW-1', username: 'fin1', perm: 'custody_receive', scope: 'account', mode: 'permanent' });
  let okNow = true; try { CF.custodyGate('fin1', 'OP-1'); } catch (e) { okNow = false; }
  ok(okNow === true, '١٤·٤ بعد تفويض العهدة صراحةً عدّى');
}

/* =========================== ١٥) مراجعة ٩٠ يوم للدائم =========================== */
{
  const rv1 = mkUser('rv1', 'portal', 'OW-1', { member: true, request: true });
  const g = OD.grant({ u: owner1, party: 'OW-1', username: 'rv1', perm: 'ops_manager', scope: 'account', mode: 'permanent' });
  const days = Math.round((Date.parse(g.row.review_due_at) - Date.parse(g.row.granted_at)) / 864e5);
  ok(days === 90, '١٥·١ الدائم بياخد مراجعة بعد ٩٠ يوم', days);
  ok(OD.canOn(reload('rv1'), 'trip_manage', { truck: 'TR-1' }).ok === true, '١٥·٢ شغال قبل المراجعة');
  D.db.prepare('UPDATE owner_delegations SET review_due_at=? WHERE id=?').run(new Date(Date.now() - 60000).toISOString(), g.id);
  OD.sweep();
  const st = D.db.prepare('SELECT state FROM owner_delegations WHERE id=?').get(g.id);
  ok(st.state === 'review', '١٥·٣ بعد ٩٠ يوم بقى «محتاج مراجعة»', st.state);
  ok(OD.canOn(reload('rv1'), 'trip_manage', { truck: 'TR-1' }).ok === false, '١٥·٤ ووقف فعّاليته لحد ما المالك يراجع');
  ok(keysOf(rv1).approve_shipment === false, '١٥·٥ المفتاح اتشال من orgteam كمان');
  const rn = OD.renew({ u: owner1, id: g.id });
  ok(rn.ok === true && Date.parse(rn.review_due_at) > Date.now(), '١٥·٦ المالك جدّد — دورة ٩٠ يوم جديدة');
  ok(OD.canOn(reload('rv1'), 'trip_manage', { truck: 'TR-1' }).ok === true, '١٥·٧ رجع شغال بعد التجديد');
  const once = OD.grant({ u: owner1, party: 'OW-1', username: 'rv1', perm: 'custody_receive', scope: 'trip', scopeCode: 'OP-1', mode: 'once' });
  throws(() => OD.renew({ u: owner1, id: once.id }), 'مايتجددش', '١٥·٨ «مرة واحدة» مايتجددش — منح جديد');
}

/* =========================== ١٦) العضو مايورثش صاحب الحساب =========================== */
{
  const sneaky = mkUser('sneaky', 'portal', 'OW-1', { member: true, owner: true, request: true });
  const p = PR.permsFor('owner', { member: true, owner: true });
  ok(p.owner === false, '١٦·١ permsFor: عضو بعلم owner=true لسه owner=false', p.owner);
  ok(OT.isPrincipal(reload('sneaky')) === false, '١٦·٢ orgteam.isPrincipal: عضو مش صاحب حساب');
  ok(OT.permsOf(reload('sneaky')).role === 'member', '١٦·٣ دوره member مش principal');
  ok(OT.permsOf(reload('sneaky')).approve_shipment === false, '١٦·٤ ماواخدش مفاتيح صاحب الحساب');
  ok(OT.isPrincipal(reload('owner1')) === true, '١٦·٥ صاحب الحساب لسه principal');
}

/* =========================== ١٧) السند القانوني للعربية =========================== */
{
  const TA = require('../truckauthority');
  const g = TA.gateFor(reload('owner1'), 'TR-1');
  ok(g.ok === true && g.why === 'owner', '١٧·١ صاحب الحساب بيعقد على عربيته', g.why);
  const m = TA.gateFor(reload('sc1'), 'TR-1');
  ok(m.ok === false, '١٧·٢ عضو فريق مش مفوَّض إدارة العربية مايعقدش', m.reason && m.reason.slice(0, 30));
  OD.grant({ u: owner1, party: 'OW-1', username: 'sc1', perm: 'truck_manage', scope: 'truck', scopeCode: 'TR-1', mode: 'permanent' });
  const m2 = TA.gateFor(reload('sc1'), 'TR-1');
  ok(m2.ok === true && m2.why === 'delegated_truck_manage', '١٧·٣ بعد تفويض «إدارة العربية كاملة» بيعقد', m2.why);
}

console.log('\nOWNER-DELEGATION RESULT pass=' + pass + ' fail=' + fail);
process.exit(fail ? 1 : 0);
