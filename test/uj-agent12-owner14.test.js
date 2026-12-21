'use strict';
// ============================================================================
// UJ-AGENT-12 · UJ-OWNER-14 — طلب الشحنة من حساب الوكيل والمالك بنفس دورة العميل
//   node test/uj-agent12-owner14.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujao');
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

const OW = D.insert('parties', { name: 'مالك A12', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', phone: '01000000801', is_test: 0 }, 'test');
const AGP = D.insert('parties', { name: 'وكيل A12', type: 'مورد', status: 'نشط', approval: 'معتمد', phone: '01000000802', is_test: 0 }, 'test');
try { D.db.prepare('ALTER TABLE agents ADD COLUMN own_party TEXT'); } catch (e) {}
D.db.prepare("INSERT INTO agents(code,name,phone,status,track,own_party) VALUES(?,?,?,?,?,?)").run('AG-A12', 'وكيل A12', '01000000802', 'نشط', 'عام', AGP);

const mkUser = (username, party, perms) => {
  const id = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,party,perms,active,created_at) VALUES(?,?,'portal','s','h',?,?,1,?)")
    .run(username, username, party, JSON.stringify(perms || {}), D.now()).lastInsertRowid);
  return D.db.prepare('SELECT * FROM users WHERE id=?').get(id);
};
const partyRow = (code) => D.getRow('parties', code);
const uOwner = mkUser('ow-a12', OW, {});
const uOwnerMember = mkUser('ow-a12-member', OW, { member: true });
const uAgent = mkUser('ag-a12', AGP, {});
const uAgentMember = mkUser('ag-a12-member', AGP, { member: true });
const PORTAL = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');

// ---------- UJ-OWNER-14: المالك يطلب شحنة من حسابه ----------
t('UJ-OWNER-14 المالك بقى له صلاحية «يطلب شحنة» في مصفوفة الأدوار', () => {
  ok(PR.roleHas('owner', 'request') === true, 'المالك لسه ممنوع من الطلب في المصفوفة');
});

t('UJ-OWNER-14 حساب المالك نفسه بياخد الطلب فعليًا من الحساب', () => {
  const p = OT.permsForAccount(uOwner, { p: partyRow(OW) });
  ok(p.request === true, 'صلاحية الطلب مش واصلة لحساب المالك: ' + JSON.stringify(p));
});

t('UJ-OWNER-14 عضو فريق المالك من غير منحة «يطلب شحنة» ممنوع', () => {
  const p = OT.permsForAccount(uOwnerMember, { p: partyRow(OW) });
  ok(p.request === false, 'عضو من غير منحة عنده طلب: ' + JSON.stringify(p));
});

t('UJ-OWNER-14 لو المفوَّض قفل الطلب صريح، القفل بيكسب', () => {
  const p = PR.permsFor('owner', { request: false });
  ok(p.request === false, 'قفل المفوَّض ماأثرش على المالك');
});

// ---------- UJ-AGENT-12: الوكيل بيطلب كعميل بنفس الدورة ----------
t('UJ-AGENT-12 الوكيل بيتحدد من سجل الوكلاء مش من role الحساب', () => {
  ok(OT.accountRole({ p: partyRow(AGP) }) === 'agent', 'دور طرف الوكيل مش agent');
  ok(PR.partyRoleOf(partyRow(AGP)) === 'agent', 'partyroles مش شايف الطرف وكيل');
});

t('UJ-AGENT-12 حساب الوكيل نفسه بياخد الطلب', () => {
  const p = OT.permsForAccount(uAgent, { p: partyRow(AGP) });
  ok(p.request === true, 'صلاحية الطلب مش واصلة لحساب الوكيل: ' + JSON.stringify(p));
});

t('UJ-AGENT-12 عضو فريق الوكيل من غير منحة ممنوع من الطلب', () => {
  const p = OT.permsForAccount(uAgentMember, { p: partyRow(AGP) });
  ok(p.request === false, 'عضو وكيل من غير منحة عنده طلب');
});

t('UJ-AGENT-12 السواق لسه ممنوع من الطلب (مفيش تسريب من المفاتيح الجديدة)', () => {
  ok(PR.roleHas('driver', 'request') === false, 'السواق بقى يقدر يطلب');
});

t('UJ-AGENT-12 بوابة الطلبات في portal.js بتقبل عميل أو وكيل أو مالك بس', () => {
  ok(/const REQ_ACCT = \(x\) => !!x && \(x\.kind === 'client' \|\| x\.role === 'agent' \|\| x\.role === 'owner'/.test(PORTAL), 'حارس REQ_ACCT مش بيغطي التلاتة');
  ok(/if \(!REQ_ACCT\(xq\)\) throw forbid\(/.test(PORTAL), 'مفيش رفض صريح لغير التلاتة');
});

t('UJ-AGENT-12 مسار الوكيل مش مسار العميل (isAgent من accountRole)', () => {
  ok(/const isAgent = OT\.accountRole\(x\) === 'agent'/.test(PORTAL), 'الوكيل لسه بياخد مسار العميل');
});

console.log(fail ? `\n${fail} فشل · ${pass} نجح` : `\n${pass} نجح · 0 فشل`);
process.exit(fail ? 1 : 0);
