'use strict';
// test/permissions-role-screen.test.js
// PERM-NEGATIVE-ROLE-SCREEN (أمر main، ١ يناير ٢٠٢٧): «تيست سالب لكل دور: كل دور × كل شاشة —
// مسموح/ممنوع، والاختبار يفشل لو الصلاحية اتوسّعت».
//
// التيست بيبني التوقع بنفسه من مصدرين مستقلين عن الدالة اللي بيختبرها:
//   • شاشات الستاف: قوايم meta.entities (read/create/update/del) — نفس القوايم اللي الراوترز بتقراها.
//   • صلاحيات الطرف: مصفوفة partyroles.MATRIX مكتوبة تاني هنا بالحرف.
// وبعد كده بيقارن قرار permissions.can. أي صف بقى مسموح وهو المفروض ممنوع = فشل.
// وفيه كمان بصمة مجمّدة (عدد المسموح لكل دور) بتفشل لو حد وسّع القوايم نفسها.
//
//   node test/permissions-role-screen.test.js
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const PROBE = require('./_permprobe');

let pass = 0, fail = 0;
const ok = (cond, name, extra) => {
  if (cond) { pass++; console.log('✓ ' + name); }
  else { fail++; console.log('✗ ' + name + (extra === undefined ? '' : ' — ' + JSON.stringify(extra))); }
};

const B = PROBE.setup('permrs');
const P = require('../permissions');
const M = require('../meta');

// ---- التوقع المستقل: الستاف ----
const STAFF_ROLES = Object.keys(M.ROLES).filter((r) => r !== 'seed');
const ENTITIES = Object.keys(M.entities);
const ACTIONS = ['view', 'write', 'create', 'del'];
function expectedStaff(role, entity, action) {
  const def = M.entities[entity];
  if (action === 'view') return (def.read || []).includes(role);
  if (action === 'write') return (def.create || []).includes(role) || (def.update || []).includes(role);
  if (action === 'create') return (def.create || []).includes(role);
  if (action === 'del') return (def.del || []).includes(role);
  return false;
}

{
  const bad = [];
  let allowed = 0, denied = 0;
  const perRole = {};
  for (const role of STAFF_ROLES) {
    perRole[role] = 0;
    for (const e of ENTITIES) for (const a of ACTIONS) {
      const want = expectedStaff(role, e, a);
      const got = !!P.can({ role, username: 'u-' + role, id: 1 }, 'screen:' + e + ':' + a, { path: 'raw' });
      if (got) perRole[role]++;
      if (want !== got) bad.push({ role, screen: e, action: a, want, got });
      if (got) allowed++; else denied++;
    }
  }
  ok(bad.length === 0, 'كل دور × كل شاشة × كل فعل: القرار = التوقع المستقل (' + STAFF_ROLES.length + ' دور × ' + ENTITIES.length + ' شاشة × ' + ACTIONS.length + ' فعل = ' + (STAFF_ROLES.length * ENTITIES.length * ACTIONS.length) + ' فحص)', bad.slice(0, 8));
  ok(allowed > 0 && denied > 0, 'الفحص فيه مسموح وممنوع فعلاً (مش كله رفض)', { allowed, denied });

  // بصمة مجمّدة: عدد المسموح لكل دور. بتفشل لو القوايم نفسها اتوسّعت.
  const BASE = path.join(__dirname, 'fixtures', 'permissions-role-screen.json');
  const fp = crypto.createHash('sha256').update(JSON.stringify(perRole)).digest('hex').slice(0, 16);
  let base = null; try { base = JSON.parse(fs.readFileSync(BASE, 'utf8')); } catch (e) { base = null; }
  if (!base) { fs.writeFileSync(BASE, JSON.stringify({ note: 'بصمة مصفوفة (دور × شاشة) — أي توسيع بيفشل التيست. تتحدّث بأمر من main.', fingerprint: fp, perRole }, null, 1) + '\n'); console.log('WROTE ' + BASE); }
  else {
    const grew = Object.keys(perRole).filter((r) => base.perRole && base.perRole[r] != null && perRole[r] > base.perRole[r]);
    ok(grew.length === 0, 'بصمة (دور × شاشة) ما اتوسّعتش', { grew, was: base.fingerprint, now: fp });
    const shrank = Object.keys(perRole).filter((r) => base.perRole && base.perRole[r] != null && perRole[r] < base.perRole[r]);
    ok(shrank.length === 0, 'وبصمة (دور × شاشة) ما اتضيّقتش كمان (التغيير لازم يكون بقرار)', shrank);
  }
}

// ---- التوقع المستقل: مصفوفة أدوار الطرف (مكتوبة هنا بالحرف) ----
const PARTY_MATRIX = {
  client: { driver_phone: 1, map: 1, request: 1, approve_truck: 1, fleet: 0, quote: 0, offers: 1, fuel_wallet: 0, approve_shipment: 0, accountant: 0, finance_read: 0 },
  owner: { driver_phone: 1, map: 1, request: 1, approve_truck: 0, fleet: 1, quote: 0, offers: 0, fuel_wallet: 1, approve_shipment: 1, accountant: 1, finance_read: 1 },
  supplier: { driver_phone: 0, map: 1, request: 1, approve_truck: 0, fleet: 1, quote: 1, offers: 0, fuel_wallet: 1, approve_shipment: 1, accountant: 1, finance_read: 1 },
  agent: { driver_phone: 1, map: 1, request: 1, approve_truck: 0, fleet: 1, quote: 1, offers: 1, fuel_wallet: 1, approve_shipment: 1, accountant: 1, finance_read: 1 },
  broker: { driver_phone: 1, map: 1, request: 1, approve_truck: 0, fleet: 0, quote: 1, offers: 1, fuel_wallet: 0, approve_shipment: 0, accountant: 0, finance_read: 0 },
  driver: { driver_phone: 0, map: 1, request: 0, approve_truck: 0, fleet: 0, quote: 0, offers: 0, fuel_wallet: 0, approve_shipment: 0, accountant: 0, finance_read: 0 },
};
const ACCOUNT_LEVEL = { accounts: { client: 1, owner: 1, supplier: 1, agent: 1, broker: 1, driver: 0 }, trusted: { client: 1 }, owner: { owner: 1, agent: 1 } };
{
  const bad = [];
  for (const [role, keys] of Object.entries(PARTY_MATRIX)) {
    for (const [k, want] of Object.entries(keys)) {
      const got = P.can({ role }, 'party:' + k, { path: 'matrix', role }) ? 1 : 0;
      if (got !== want) bad.push({ role, k, want, got });
    }
    for (const [k, map] of Object.entries(ACCOUNT_LEVEL)) {
      const want = map[role] === 1 ? 1 : 0;
      const got = P.can({ role }, 'party:' + k, { path: 'matrix', role }) ? 1 : 0;
      if (got !== want) bad.push({ role, k, want, got });
    }
  }
  ok(bad.length === 0, 'مصفوفة أدوار الطرف: ٦ أدوار × ١٤ مفتاح = ٨٤ فحص سالب/موجب', bad.slice(0, 8));
}

// ---- حالات حرجة بالاسم (لو اتوسّعت، لازم حد ياخد باله) ----
{
  const C = [
    ['السواق مايطلبش نقل', P.can({ role: 'driver' }, 'party:request', { path: 'matrix', role: 'driver' }), false],
    ['السواق مالوش فلوس', P.can({ role: 'driver' }, 'party:accounts', { path: 'matrix', role: 'driver' }), false],
    ['العميل ماياخدش أسطول بالافتراضي', P.partyPerms('client', {}).fleet, false],
    ['العميل ماياخدش أسطول حتى بمنحة (برّه الدور)', P.partyPerms('client', { fleet: true }).fleet, false],
    ['المالك ماياخدش موافقة العربية', P.partyPerms('owner', { approve_truck: true }).approve_truck, false],
    ['المراجع المستقل مايكتبش على الحسابات', P.can({ role: 'reviewer', username: 'review1', id: 10 }, 'screen:ledger:write'), false],
    ['المبيعات مايقدرش يحفظ إعدادات النظام', P.can({ role: 'sales' }, 'settings:write'), false],
    ['المحاسب مايقدرش يعدّل نقلة مقفلة مالياً', P.can({ role: 'accountant' }, 'ops:locked_edit'), false],
    ['مشرف القسم (ops_mgr) ماياخدش بوابة الأدمن', P.can({ role: 'ops_mgr' }, 'settings:write'), false],
    ['دور مجهول = صفر صلاحية', P.partyPerms('mystery', {}).request, false],
    ['مفتاح مش معروف = مرفوض', P.can({ role: 'admin' }, 'whatever:thing'), false],
  ];
  let bad = [];
  for (const [name, got, want] of C) if (!!got !== !!want) bad.push({ name, got, want });
  ok(bad.length === 0, 'حالات حرجة بالاسم: ' + C.length + ' فحص سالب', bad);
}

console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
