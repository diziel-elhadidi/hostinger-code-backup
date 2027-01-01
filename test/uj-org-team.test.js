'use strict';
// ============================================================================
// UJ-ORG-16 · 18 · 19 · 20 · 21 · 22 — فريق الوكيل والمالك: الصلاحيات والأدوار وسجل التدقيق
//   node test/uj-org-team.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujorg');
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
const OT = require('../orgteam');
const PR = require('../partyroles');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

// مالك + وكيل (طرف مورد له سجل وكيل) — نفس شكل البيانات الحقيقي
const OW = D.insert('parties', { name: 'مالك UJ', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', phone: '01000000901', is_test: 0 }, 'test');
const AGP = D.insert('parties', { name: 'وكيل UJ', type: 'مورد', status: 'نشط', approval: 'معتمد', phone: '01000000902', is_test: 0 }, 'test');
try { D.db.prepare('ALTER TABLE agents ADD COLUMN own_party TEXT'); } catch (e) {}
D.db.prepare("INSERT INTO agents(code,name,phone,status,track,own_party) VALUES(?,?,?,?,?,?)").run('AG-UJ', 'وكيل UJ', '01000000902', 'نشط', 'عام', AGP);

const mkUser = (username, party, perms) => {
  const id = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,party,perms,active,created_at) VALUES(?,?,'portal','s','h',?,?,1,?)")
    .run(username, username, party, JSON.stringify(perms || {}), D.now()).lastInsertRowid);
  return D.db.prepare('SELECT * FROM users WHERE id=?').get(id);
};
const partyRow = (code) => D.getRow('parties', code);

const uOwner = mkUser('ow-principal', OW, {});
const uOwnerMember = mkUser('ow-member', OW, { member: true });
const uAgent = mkUser('ag-principal', AGP, {});
const uAgentMember = mkUser('ag-member', AGP, { member: true });
const uAgentReq = mkUser('ag-requester', AGP, { member: true, request: true });
const uAgentAcc = mkUser('ag-accountant', AGP, { member: true, accountant: true, finance_read: true });
const uAgentRev = mkUser('ag-reviewer', AGP, { member: true, finance_read: true });

// ---------- UJ-ORG-16: «يطلب شحنة» لأعضاء فريق الوكيل والمالك ----------
t('UJ-ORG-16 عضو فريق وكيل بصلاحية «يطلب شحنة» بيقدر يطلب — مش مقصورة على نوع حساب العميل', () => {
  const p = OT.permsForAccount(uAgentReq, { p: partyRow(AGP) });
  ok(p.request === true, 'صلاحية الطلب مش واصلة لعضو فريق الوكيل: ' + JSON.stringify(p));
  ok(OT.accountRole({ p: partyRow(AGP) }) === 'agent', 'دور الطرف مش agent');
});

t('UJ-ORG-16 عضو فريق المالك بصلاحية «يطلب شحنة» بيقدر يطلب', () => {
  D.db.prepare('UPDATE users SET perms=? WHERE id=?').run(JSON.stringify({ member: true, request: true }), uOwnerMember.id);
  const p = OT.permsForAccount(D.db.prepare('SELECT * FROM users WHERE id=?').get(uOwnerMember.id), { p: partyRow(OW) });
  ok(p.request === true, 'الطلب مش واصل لعضو فريق المالك: ' + JSON.stringify(p));
});

t('UJ-ORG-16 عضو من غير منحة «يطلب شحنة» ممنوع', () => {
  const p = OT.permsForAccount(uAgentMember, { p: partyRow(AGP) });
  ok(p.request === false, 'عضو من غير منحة عنده طلب: ' + JSON.stringify(p));
});

t('UJ-ORG-16 الراوتات بتستخدم بوابة الصلاحية دي (portal.js)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
  ok(/OT\.permsForAccount\(u, x\)\.request !== true/.test(src), 'را¸وتات الطلب مش بتعدّي من permsForAccount');
  ok(/const REQ_ACCT = \(x\) =>/.test(src), 'REQ_ACCT مش موجودة');
  ok(/x\.role === 'owner'/.test(src.split('\n').find((l) => l.includes('const REQ_ACCT')) || ''), 'المالك مش داخل في REQ_ACCT');
});

// ---------- UJ-ORG-18: الموافقة على الشحنة صلاحية مستقلة ----------
t('UJ-ORG-18 صاحب حساب المالك بيوافق على الشحنة (الصلاحية عنده)', () => {
  const p = OT.permsForAccount(uOwner, { p: partyRow(OW) });
  ok(p.approve_shipment === true, 'المالك مش قادر يوافق: ' + JSON.stringify(p));
});

t('UJ-ORG-18 عضو فريق من غير «يوافق على الشحنة» ممنوع من الموافقة (403)', () => {
  let thrown = null;
  try { OT.needAccount(uAgentMember, { p: partyRow(AGP) }, 'approve_shipment'); } catch (e) { thrown = e; }
  ok(thrown && thrown.status === 403, 'العضو عدّى من غير صلاحية موافقة');
  ok(/يوافق على الشحنة/.test(thrown.message), 'رسالة الرفض مش بتقول الصلاحية الناقصة: ' + thrown.message);
});

t('UJ-ORG-18 عضو فريق بصلاحية «يوافق على الشحنة» بيعدي', () => {
  const u = mkUser('ag-approver', AGP, { member: true, approve_shipment: true });
  ok(OT.needAccount(u, { p: partyRow(AGP) }, 'approve_shipment') === true, 'العضو المصرّح له اتمنع');
});

// ---------- UJ-ORG-19: دور المحاسب ----------
t('UJ-ORG-19 دور المحاسب بيسجّل وبيشوف الحسابات (accountant + finance_read)', () => {
  const r = OT.setRole({ username: 'ag-member', party: AGP, role: 'accountant', by: 'ag-principal' });
  ok(r.ok, 'تعيين الدور فشل: ' + (r.err || ''));
  const u = D.db.prepare("SELECT * FROM users WHERE username='ag-member'").get();
  const p = OT.permsForAccount(u, { p: partyRow(AGP) });
  ok(p.accountant === true && p.finance_read === true, 'صلاحيات المحاسب ناقصة: ' + JSON.stringify(p));
  ok(OT.roleOf(u) === 'accountant', 'الدور مش محاسب');
});

// ---------- UJ-ORG-20: دور المراجع قراءة فقط ----------
t('UJ-ORG-20 دور المراجع بيقرا الماليات وممنوع من أي كتابة', () => {
  const r = OT.setRole({ username: 'ag-reviewer', party: AGP, role: 'reviewer', by: 'ag-principal' });
  ok(r.ok, 'تعيين المراجع فشل: ' + (r.err || ''));
  const u = D.db.prepare("SELECT * FROM users WHERE username='ag-reviewer'").get();
  const p = OT.permsForAccount(u, { p: partyRow(AGP) });
  ok(p.finance_read === true, 'المراجع مش شايف الماليات');
  ok(p.accountant === false, 'المراجع عنده صلاحية كتابة');
  let thrown = null; try { OT.needAccount(u, { p: partyRow(AGP) }, 'accountant'); } catch (e) { thrown = e; }
  ok(thrown && thrown.status === 403, 'المراجع قدر يسجّل قيد');
});

// ---------- UJ-ORG-21: مفيش قيد من غير صلاحية محاسب ----------
t('UJ-ORG-21 عضو من غير صلاحية محاسب ممنوع من تسجيل قيد/مصروف/دفعة صيانة', () => {
  const u = D.db.prepare("SELECT * FROM users WHERE username='ag-requester'").get();
  for (const key of ['accountant']) {
    let thrown = null; try { OT.needAccount(u, { p: partyRow(AGP) }, key); } catch (e) { thrown = e; }
    ok(thrown && thrown.status === 403, 'عضو من غير محاسب عدّى على ' + key);
  }
  const src = fs.readFileSync(path.join(__dirname, '..', 'appapi.js'), 'utf8');
  const gates = (src.match(/OT\.needAccount\(u, orgCtx\(s\.code\), 'accountant'\)/g) || []).length;
  ok(gates >= 3, 'بوابات المحاسب في appapi.js ناقصة (لقيت ' + gates + ') — لازم قيد + إلغاء قيد + دفعة صيانة');
});

t('UJ-ORG-21 صاحب الحساب بيسجّل عادي (مش محتاج منحة)', () => {
  ok(OT.needAccount(uAgent, { p: partyRow(AGP) }, 'accountant') === true, 'صاحب الحساب اتمنع');
});

// ---------- UJ-ORG-22: سجل تدقيق ----------
t('UJ-ORG-22 سجل تدقيق بيسجل مين عمل إيه وامتى', () => {
  OT.log({ party: AGP, u: { username: 'ag-accountant', name: 'محاسب UJ', perms: JSON.stringify({ member: true, accountant: true }) }, action: 'car_entry', ref_type: 'trucks', ref_code: 'TR-UJ', detail: { amount: 500, category: 'صيانة' } });
  const rows = OT.auditList({ party: AGP });
  ok(rows.length >= 1, 'السجل فاضي');
  const r = rows[0];
  ok(r.actor === 'ag-accountant' && r.action === 'car_entry', 'الصف مش مظبوط: ' + JSON.stringify(r));
  ok(r.role === 'accountant' && r.at, 'الدور أو الوقت ناقص');
  ok(r.detail && r.detail.amount === 500, 'التفاصيل ناقصة');
});

t('UJ-ORG-22 راوت السجل موجود في بوابة الوكيل/المالك (portal.js)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
  ok(/p\[1\] === 'org' && p\[2\] === 'audit'/.test(src), 'راوت /api/portal/org/audit مش موجود');
  ok(/OT\.log\(\{ party: xo\.p\.code, u, action: bo\.ok === true \? 'ship_approve'/.test(src), 'موافقة الشحنة مش متسجلة في سجل التدقيق');
});

// ---------- توحيد الصلاحيات ----------
t('UJ-ORG-19/20 توحيد الصلاحيات: محاسب ⇒ قراءة، مراجع ⇒ مفيش كتابة، عضو فاضي ⇒ يطلب', () => {
  const a = OT.normalizePerms({ member: true, accountant: true });
  ok(a.finance_read === true, 'المحاسب مش بياخد قراءة');
  const b = OT.normalizePerms({ member: true, finance_read: true });
  ok(b.accountant === false, 'المراجع أخد كتابة');
  const c = OT.normalizePerms({ member: true });
  ok(c.request === true, 'عضو من غير أي صلاحية مش بياخد أقل دور');
});

console.log(fail ? `\n${fail} فشل · ${pass} نجح` : `\n${pass} نجح · 0 فشل`);
process.exit(fail ? 1 : 0);
