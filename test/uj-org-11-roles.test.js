'use strict';
// ============================================================================
// UJ-ORG-11 — أدوار المالك والوكيل
//   node test/uj-org-11-roles.test.js
//
// البند: أدوار فريق الوكيل/المالك (صاحب حساب · عضو · محاسب · مراجع) بمفاتيحها،
// وصاحب الحساب عنده كل حاجة، والمنع هو الافتراضي. التيست بينادي orgteam.js الحقيقي:
// isPrincipal · can · gate · need · setRole · permsForAccount على قاعدة بيانات حقيقية.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-org11');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const O = require('../orgteam');

const mkUser = (username, role, perms, party) => {
  const h = D.hashPw('Pass!2026xxxxxx');
  const info = D.db.prepare("INSERT INTO users(username,salt,hash,role,active,created_at,perms,party) VALUES(?,?,?,?,1,?,?,?)")
    .run(username, h.salt, h.hash, role, new Date().toISOString(), JSON.stringify(perms || {}), party || null);
  return Number(info.lastInsertRowid);
};
const OWNER_ID = mkUser('org-owner', 'owner', {});
const PARTY = 'OW-1';
const M1 = mkUser('org-member', 'portal', { member: true, request: true }, PARTY);
const A1 = mkUser('org-acc', 'portal', { member: true, accountant: true, finance_read: true, accounts: true }, PARTY);

t('الأدوار الأربعة معرّفة بتسمياتها', () => {
  ok(JSON.stringify(O.ROLES) === JSON.stringify(['principal', 'member', 'accountant', 'reviewer']), 'الأدوار غلط: ' + O.ROLES);
  for (const r of O.ROLES) ok(O.ROLE_LABELS[r], 'دور من غير تسمية: ' + r);
  ok(Object.keys(O.LABELS).length === 5, 'مفاتيح الصلاحيات مش ٥: ' + Object.keys(O.LABELS).join(','));
});

t('مصفوفة الأدوار: العضو بيطلب بس · المحاسب بيسجّل · المراجع بيقرا', () => {
  ok(JSON.stringify(O.ROLE_KEYS.member) === JSON.stringify(['request']), 'مفاتيح العضو غلط');
  ok(O.ROLE_KEYS.accountant.includes('accountant') && O.ROLE_KEYS.accountant.includes('finance_read'), 'مفاتيح المحاسب غلط');
  ok(!O.ROLE_KEYS.accountant.includes('approve_shipment'), 'المحاسب بيوافق على شحنة');
  ok(JSON.stringify(O.ROLE_KEYS.reviewer) === JSON.stringify(['finance_read', 'accounts']), 'مفاتيح المراجع غلط');
  ok(!O.ROLE_KEYS.reviewer.includes('accountant'), 'المراجع بيسجّل');
});

t('صاحب الحساب بيتعرف عليه من الدور', () => {
  ok(O.isPrincipal({ role: 'owner' }) === true, 'owner مش صاحب حساب');
  ok(O.isPrincipal({ role: 'partner_owner' }) === true, 'partner_owner مش صاحب حساب');
  ok(O.isPrincipal({ role: 'driver' }) === false, 'driver اتحسب صاحب حساب');
});

t('عضو الفريق مايورثش صاحب الحساب حتى لو users.perms فيه owner', () => {
  ok(O.isPrincipal({ role: 'owner', perms: JSON.stringify({ member: true, owner: true }) }) === false, 'العضو ورث صاحب الحساب');
});

t('صاحب الحساب عنده كل المفاتيح', () => {
  const u = { role: 'owner', username: 'org-owner' };
  for (const k of Object.keys(O.LABELS)) ok(O.can(u, k) === true, 'صاحب الحساب ماعندوش ' + k);
});

t('دور التشغيل: بيطلب وبيوافق على الشحنة ومابيسجّلش قيود', () => {
  const u = { role: 'operations', username: 'ops1', perms: '{}' };
  ok(O.can(u, 'request') === true, 'التشغيل ماعندوش طلب');
  ok(O.can(u, 'approve_shipment') === true, 'التشغيل ماعندوش موافقة شحنة');
  ok(O.can(u, 'accountant') === false, 'التشغيل عنده محاسبة');
});

t('الدور المجهول = مفيش أي مفتاح (المنع هو الافتراضي)', () => {
  const u = { role: 'ghost', username: 'ghost1', perms: '{}' };
  for (const k of Object.keys(O.LABELS)) ok(O.can(u, k) === false, 'دور مجهول خد ' + k);
  const d = { role: 'driver', username: 'drv1', perms: '{}' };
  for (const k of Object.keys(O.LABELS)) ok(O.can(d, k) === false, 'السواق خد ' + k);
});

t('المحاسب بيسجّل وبيقرا ومابيوافقش على شحنة', () => {
  const u = { role: 'accountant', username: 'acc1', perms: '{}' };
  ok(O.can(u, 'accountant') === true, 'المحاسب ماعندوش محاسبة');
  ok(O.can(u, 'finance_read') === true, 'المحاسب ماعندوش قراءة');
  ok(O.can(u, 'approve_shipment') === false, 'المحاسب بيوافق على شحنة');
  const r = { role: 'reviewer', username: 'rev1', perms: '{}' };
  ok(O.can(r, 'finance_read') === true, 'المراجع ماعندوش قراءة');
  ok(O.can(r, 'accountant') === false, 'المراجع بيسجّل');
});

t('gate بيرجّع رسالة منع وneed بيرمي ٤٠٣', () => {
  const u = { role: 'member_role_test', username: 'org-member', perms: JSON.stringify({ member: true, request: true }) };
  const m = O.gate(u, 'accountant');
  ok(typeof m === 'string' && m.length > 3, 'gate مارجعش رسالة منع');
  let err = null;
  try { O.need(u, 'accountant'); } catch (e) { err = e; }
  ok(err && err.status === 403, 'need مارماش ٤٠٣');
});

t('setRole بيغيّر الدور وبيحدّث الصلاحيات فعلاً في users.perms', () => {
  const r = O.setRole({ username: 'org-member', party: PARTY, role: 'accountant', by: 'org-owner' });
  ok(r.ok === true, 'setRole فشل: ' + JSON.stringify(r));
  const row = D.db.prepare('SELECT perms FROM users WHERE id=?').get(M1);
  const p = JSON.parse(row.perms);
  ok(p.accountant === true && p.finance_read === true, 'صلاحيات المحاسب ماتحطّتش: ' + row.perms);
  ok(p.approve_shipment === false, 'موافقة الشحنة اتفعّلت غلط');
  const back = O.setRole({ username: 'org-member', party: PARTY, role: 'reviewer', by: 'org-owner' });
  ok(back.ok === true, 'الرجوع لمراجع فشل');
  const p2 = JSON.parse(D.db.prepare('SELECT perms FROM users WHERE id=?').get(M1).perms);
  ok(p2.accountant === false && p2.finance_read === true, 'المراجع لسه بيسجّل: ' + JSON.stringify(p2));
});

t('setRole بيرفض صاحب الحساب والدور المجهول', () => {
  ok(O.setRole({ username: 'org-owner', party: PARTY, role: 'accountant', by: 'x' }).err, 'صاحب الحساب اتغيّر');
  ok(O.setRole({ username: 'org-member', party: PARTY, role: 'principal', by: 'x' }).err, 'دور principal اتقبل');
  ok(O.setRole({ username: 'nobody', party: PARTY, role: 'member', by: 'x' }).err, 'عضو مش موجود اتقبل');
});

t('تغيير الدور بيتسجل في سجل التدقيق', () => {
  const rows = D.db.prepare("SELECT * FROM org_actions WHERE action='team_role'").all();
  ok(rows.length >= 2, 'التغييرات مش متسجلة: ' + rows.length);
});

t('المراجع مايقدرش يكتب (isReviewerOnly)', () => {
  const u = { role: 'portal', username: 'org-member', perms: JSON.stringify({ member: true, finance_read: true, accounts: true }) };
  ok(O.isReviewerOnly(u) === true, 'المراجع مش متعرّف كمراجع');
  ok(O.roleOf(u) === 'reviewer', 'roleOf غلط: ' + O.roleOf(u));
  ok(O.isReviewerOnly({ role: 'portal', perms: JSON.stringify({ member: true, accountant: true }) }) === false, 'المحاسب اتحسب مراجع');
});

console.log('\n' + (fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح'));
process.exit(fail ? 1 : 0);
