'use strict';
// test/477-login-guard-google.test.js — الحارس الواحد على الدخول يغطي جوجل كمان (بند 477).
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const lines = SRV.split('\n');

// ١) عدد نداءات الحارس: مسار كلمة السر/كود الإيميل + مسار جوجل
const calls = lines.map((l, i) => ({ l, n: i + 1 })).filter((x) => /require\('\.\/guards'\)\.loginGuard\(/.test(x.l));
ok(calls.length >= 2, 'الحارس متنادى على مسارين على الأقل', 'عدد النداءات: ' + calls.length);

// ٢) نداء جوه دالة staffGoogle نفسها
const startIdx = lines.findIndex((l) => /const staffGoogle = async/.test(l));
ok(startIdx >= 0, 'دالة staffGoogle موجودة');
let endIdx = lines.length;
for (let i = startIdx + 1; i < lines.length; i++) {
  if (/^  const [A-Za-z_$]+ = (async )?\(/.test(lines[i]) || /^  async function /.test(lines[i])) { endIdx = i; break; }
}
const body = lines.slice(startIdx, endIdx).join('\n');
ok(/require\('\.\/guards'\)\.loginGuard\(/.test(body), 'الحارس متنادى جوه مسار جوجل نفسه');
ok(/lockdownOn,\s*isLockOwner/.test(body), 'بيتمرر له نفس قفل الطوارئ ومالك النظام');
ok(/device_code:/.test(body), 'بيتمرر له كود الجهاز (بند 454)');

// ٣) مسار كود الإيميل (نفس مسار كلمة السر) لسه محمي
ok(/loginGuard\(u, \{ did: _did,/.test(SRV), 'مسار جوجل بينادي الحارس بكوكي الجهاز');
ok(/loginGuard\(u, \{ did, ua: req\.headers\['user-agent'\], ip, req, device_code/.test(SRV), 'مسار كلمة السر/كود الإيميل لسه بينادي الحارس');

// ٤) سلوك الحارس نفسه: قفل طوارئ → ٥٠٣ لغير المالك · مالك → يعدي
const G = require('../guards');
const fakeUser = { id: 7, username: 'u477', role: 'accountant', active: 1, party: null };
const mkDeps = (locked, owner) => ({
  D: { db: { prepare: () => ({ get: () => ({ v: locked ? '1' : '0' }) }) }, getSettings: () => ({}) },
  DV: { isBlocked: () => false, ownerGate: () => null, otherAccount: () => null },
  PG: { loginBlockReason: () => null }, PT: { loginBlockReason: () => null },
  OB: { loginBlockReason: () => null },
  lockdownOn: () => locked, isLockOwner: () => owner, wrongApp: () => null,
});
const ctx = { did: 'did-477', ua: 'jest', ip: '10.0.0.9', req: { headers: {} }, device_code: '', agent: false };
const r1 = G.loginGuard(fakeUser, ctx, mkDeps(true, false));
ok(r1 && r1.status === 503 && r1.action === 'login_blocked_lockdown', 'قفل طوارئ على جهاز غير معروف → ٥٠٣', JSON.stringify(r1));
const r2 = G.loginGuard(fakeUser, ctx, mkDeps(true, true));
ok(!r2 || !r2.status, 'المالك بيعدي وقت القفل', JSON.stringify(r2));
const r3 = G.loginGuard(fakeUser, ctx, mkDeps(false, false));
ok(!r3 || !r3.status, 'من غير قفل → يعدي', JSON.stringify(r3));
const depsBlocked = mkDeps(false, false);
depsBlocked.DV = { isBlocked: () => true, ownerGate: () => null, otherAccount: () => null };
const r4 = G.loginGuard(fakeUser, ctx, depsBlocked);
ok(r4 && r4.status === 403 && r4.action === 'login_blocked_device', 'جهاز محظور → ٤٠٣', JSON.stringify(r4));
const depsNewDev = mkDeps(false, false);
depsNewDev.DV = { isBlocked: () => false, ownerGate: () => ({ ok: false, action: 'login_owner_new_device', msg: 'جهاز جديد', notify: true }), otherAccount: () => null };
const r5 = G.loginGuard(fakeUser, ctx, depsNewDev);
ok(r5 && r5.status === 403 && r5.action === 'login_owner_new_device', 'جهاز جديد لصاحب حساب → يترفض ويتبعت إشعار', JSON.stringify(r5));

console.log('\n477: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
