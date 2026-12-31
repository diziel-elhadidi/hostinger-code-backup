'use strict';
// ============================================================================
// UJ-ORG-15 — مصفوفة واحدة للداخلي والخارجي
//   node test/uj-org-15-matrix.test.js
//
// البند: مصفوفة واحدة بتحكم صلاحيات الأدوار (عميل · مالك · مورد · وكيل · وسيط ·
// سواق) والداخلي، والدور المجهول = صفر صلاحية (مفيش fallback لعميل).
// التيست بينادي partyroles.js الحقيقي: MATRIX · roleHas · permsFor · denyPerms ·
// partyRoleOf · kindOfParty.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-org15');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const P = require('../partyroles');

const ROLES = ['client', 'owner', 'supplier', 'agent', 'broker', 'driver'];

t('المصفوفة فيها كل أدوار الأطراف الستة', () => {
  for (const r of ROLES) ok(P.MATRIX[r] && typeof P.MATRIX[r] === 'object', 'الدور ' + r + ' مش في المصفوفة');
  ok(Object.keys(P.MATRIX).length === 6, 'المصفوفة فيها أدوار زيادة: ' + Object.keys(P.MATRIX).join(','));
});

t('كل صف في المصفوفة فيه نفس مفاتيح العميل (مصفوفة واحدة مش متفرقة)', () => {
  const base = Object.keys(P.MATRIX.client).sort().join(',');
  for (const r of ROLES) ok(Object.keys(P.MATRIX[r]).sort().join(',') === base, 'صف ' + r + ' مفاتيحه مختلفة عن العميل');
});

t('الدور المجهول = صفر صلاحية (مفيش fallback لعميل)', () => {
  const p = P.permsFor('ghost', {});
  ok(p.role === null, 'role اتحسب مش null');
  for (const k of Object.keys(P.MATRIX.client)) ok(p[k] === false, 'دور مجهول خد ' + k);
  ok(p.accounts === false && p.owner === false && p.trusted === false, 'دور مجهول خد صلاحية على مستوى الحساب');
});

t('roleHas: السواق ماعندوش حسابات · العميل مابيوافقش على شحنة · المالك بيوافق', () => {
  ok(P.roleHas('driver', 'accounts') === false, 'السواق خد accounts');
  ok(P.roleHas('client', 'approve_shipment') === false, 'العميل خد موافقة شحنة');
  ok(P.roleHas('owner', 'approve_shipment') === true, 'المالك ماعندوش موافقة شحنة');
  ok(P.roleHas('ghost', 'request') === false, 'دور مجهول خد request');
});

t('permsFor: صاحب الحساب بياخد افتراضي دوره', () => {
  const c = P.permsFor('client', {});
  ok(c.request === true && c.map === true, 'العميل ماعندوش طلب/خريطة');
  ok(c.quote === false && c.fleet === false, 'العميل خد منح صريح من غير منح');
  const o = P.permsFor('owner', {});
  ok(o.fleet === false && o.quote === false, 'المالك خد fleet/quote من غير منح صريح');
});

t('permsFor: عضو الفريق مابياخدش أكتر من دوره', () => {
  const m = P.permsFor('client', { member: true, approve_truck: true, offers: true });
  ok(m.member === true, 'العضوية ماتحسبتش');
  ok(m.approve_truck === true, 'مفتاح في الدور ومنحه المالك ماتفعّلش');
  ok(m.offers === true, 'المنح الصريح (offers) من صاحب الحساب للعضو ماتفعّلش');
  const m2 = P.permsFor('client', { member: true });
  ok(m2.offers === false, 'العضو خد offers من غير منح صريح');
  ok(m.owner === false, 'العضو اتحسب صاحب حساب');
});

t('permsFor: المنع الصريح في users.perms بيقفل حتى لو المصفوفة مفتوحة', () => {
  const c = P.permsFor('client', { request: false });
  ok(c.request === false, 'المنع الصريح ماتحترمش');
});

t('المنح الصريح (offers · fleet) مابيتفتحش بالافتراضي', () => {
  for (const r of ROLES) {
    const p = P.permsFor(r, {});
    ok(p.offers === false, 'offers اتفتح افتراضيًا للدور ' + r);
    ok(p.fleet === false, 'fleet اتفتح افتراضيًا للدور ' + r);
  }
});

t('kindOfParty بيحوّل نوع الطرف للدور الصح', () => {
  ok(P.kindOfParty('عميل مباشر') === 'client', 'العميل غلط');
  ok(P.kindOfParty('مورد') === 'supplier', 'المورد غلط');
  ok(P.kindOfParty('مالك فرد') === 'owner', 'المالك غلط');
  ok(P.kindOfParty('وسيط') === 'broker', 'الوسيط غلط');
});

t('partyRoleOf بيرجّع null للطرف الغايب ومابيرميش', () => {
  ok(P.partyRoleOf(null) === null, 'null مارجعش null');
  ok(P.partyRoleOf({ type: 'عميل مباشر', code: 'CL-X' }) === 'client', 'الطرف العادي غلط');
});

t('denyPerms بتقفل كل حاجة وبتسيب العضوية زي ما هي', () => {
  const d = P.denyPerms({ member: true, pending: true });
  ok(d.member === true && d.pending === true, 'العضوية/التعليق ضاعوا');
  for (const k of Object.keys(P.MATRIX.client)) ok(d[k] === false, 'denyPerms سابت ' + k);
});

t('الائتمان (trusted) للعميل بس', () => {
  ok(P.permsFor('client', { trusted: true }).trusted === true, 'العميل ماخدش الائتمان');
  for (const r of ['owner', 'supplier', 'agent', 'broker', 'driver']) {
    ok(P.permsFor(r, { trusted: true }).trusted === false, 'الدور ' + r + ' خد trusted');
  }
});

console.log('\n' + (fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح'));
process.exit(fail ? 1 : 0);
