// بند 477: الحارس الواحد — كل شرط بيرجع نفس الحالة/الرسالة اللي كانت في المسارات المتفرقة.
'use strict';
const G = require('../guards');
const loginGuard = G.loginGuard;
const u = { id: 7, username: 'someone', active: 1 };
const base = () => ({
  D: { getSettings: () => ({}) },
  DV: { isBlocked: () => false, ownerGate: () => null, otherAccount: () => null },
  PG: { loginBlockReason: () => null },
  PT: { loginBlockReason: () => null },
  OB: { loginBlockReason: () => null },
  lockdownOn: () => false,
  isLockOwner: () => false,
  wrongApp: () => null,
});
const cases = [
  ['clean', base(), {}, null, null],
  ['wrong_app', Object.assign(base(), { wrongApp: () => ({ error: 'app mismatch', wrong_app: true }) }), {}, 403, 'login_wrong_app'],
  ['lockdown', Object.assign(base(), { lockdownOn: () => true }), {}, 503, 'login_blocked_lockdown'],
  ['lockdown_owner', Object.assign(base(), { lockdownOn: () => true, isLockOwner: () => true }), {}, null, null],
  ['device_blocked', Object.assign(base(), { DV: { isBlocked: () => true, ownerGate: () => null, otherAccount: () => null } }), {}, 403, 'login_blocked_device'],
  ['owner_pending', Object.assign(base(), { DV: { isBlocked: () => false, ownerGate: () => ({ action: 'login_owner_device_pending', msg: 'pending', need_device_code: true }), otherAccount: () => null } }), {}, 403, 'login_owner_device_pending'],
  ['single_account', Object.assign(base(), { D: { getSettings: () => ({ device_single_account: true }) }, DV: { isBlocked: () => false, ownerGate: () => null, otherAccount: () => 'other' } }), {}, 403, 'login_device_other_account'],
  ['partner_suspended', Object.assign(base(), { PG: { loginBlockReason: () => 'شريك موقوف' } }), {}, 403, null],
  ['inactive', base(), {}, 403, null],
];
let bad = 0;
// الدوال الافتراضية لازم تكون موجودة وبتقرأ القفل بنفسها — أي مسار بينادي loginGuard من غير deps لازم يفضل بيقفل.
const dfltOk = typeof G.defaultLockdownOn === 'function' && typeof G.defaultIsLockOwner === 'function';
console.log((dfltOk ? 'PASS ' : 'FAIL ') + 'defaults_present');
if (!dfltOk) bad++;
for (const c of cases) {
  const name = c[0], deps = c[1], ctx = c[2], expStatus = c[3], expAction = c[4];
  const uu = name === 'inactive' ? Object.assign({}, u, { active: 0 }) : u;
  const r = loginGuard(uu, ctx, deps);
  const gotS = r ? r.status : null, gotA = r ? r.action : null;
  const ok = gotS === expStatus && gotA === expAction;
  if (!ok) bad++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + ' -> ' + JSON.stringify({ status: gotS, action: gotA }));
}
console.log(bad ? 'RESULT FAIL ' + bad : 'RESULT PASS ' + (cases.length + 1) + '/' + (cases.length + 1));
process.exit(bad ? 1 : 0);
