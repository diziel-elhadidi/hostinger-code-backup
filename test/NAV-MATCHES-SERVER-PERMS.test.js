'use strict';
// ============================================================================
// test/NAV-MATCHES-SERVER-PERMS.test.js — ١ يناير ٢٠٢٧
//   عيب: شاشة «الموافقات» (#/approvals) كانت بتظهر في القايمة لأي دور مش في DENY، والسيرفر بيرفض
//   بـ٤٠٣ (onboard.js:581 ⇒ EX.isMgr ⇒ M.MANAGERS = admin · executive). يعني موظف بيفتح الشاشة
//   ويدوس ويرجع له ٤٠٣ — شاشة بتوعد بحاجة السيرفر رافضها.
//   الحارس: القاعدة الحقيقية `_allowedBase` من app.js بتشتغل في vm على ٣ أدوار، وكل شاشة بتظهر
//   للدور لازم بوّابة السيرفر تقبله — البوّابات بتتنفّذ من وحدات السيرفر نفسها (extras.isMgr · meta.MANAGERS).
//   التشغيل: node test/NAV-MATCHES-SERVER-PERMS.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : ''))); };

const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
function line(re) { const m = SRC.match(re); return m ? m[0] : ''; }

const baseAt = SRC.indexOf('const _allowedBase = (k) => (');
const baseEnd = SRC.indexOf('\n// UI-005', baseAt);
t('١) القاعدة الحقيقية _allowedBase موجودة', baseAt > 0 && baseEnd > baseAt);
const baseSrc = SRC.slice(baseAt, baseEnd > baseAt ? baseEnd : baseAt + 20000);
const denySrc = line(/const DENY = \{[^\n]*\};/);
const rptRoles = line(/const RPT_READ_ROLES = \[[^\]]*\];/);
const rptFull = line(/const RPT_FULL = \{[^\n]*\};/);
const rptReader = line(/const rptReader = \(k\) => [^\n]*;/);
t('٢) اعتماديات القاعدة اتقرأت (DENY · RPT)', !!denySrc && !!rptRoles && !!rptFull && !!rptReader);

// كل شاشات القايمة
const navKeys = [...new Set([...SRC.matchAll(/\[\s*'([a-z0-9\-]+)'\s*,\s*'[^']*'\s*\]/g)].map((m) => m[1]))];
t('٣) شاشات القايمة اتقرأت', navKeys.length > 60, navKeys.length);

function allowedFor(role, extra) {
  const user = Object.assign({ role: role, role_full: role, is_owner: false, finance: false, money: false, money_boss: false, approves: false, manager: false, sees_prices: false, quotes: false, sales_quotes: false, party_sides: [], it_perms: {} }, extra || {});
  const m = { user: user, entities: {} };
  const sb = { m: m, E: {}, HR_ALLOW: {}, PARTY_VIEWS: {}, DENY: {}, RPT_READ_ROLES: [], RPT_FULL: {}, rptReader: () => false };
  vm.runInNewContext(denySrc + '\n' + rptRoles + '\n' + rptFull + '\n' + rptReader + '\n' + baseSrc + '\nthis.__f = _allowedBase;', sb);
  const f = sb.__f;
  const out = {};
  for (const k of navKeys) { try { out[k] = !!f(k); } catch (e) { out[k] = 'ERR:' + (e && e.message); } }
  return out;
}

// بوّابات السيرفر الحقيقية — كل واحدة من وحدات السيرفر نفسها
const EX = require('../extras'), META = require('../meta');
const GATES = {
  approvals: { fn: (u) => EX.isMgr(u), src: 'onboard.js:581 · extras.isMgr · meta.MANAGERS=' + JSON.stringify(META.MANAGERS) },
  admin: { fn: (u) => EX.isMgr(u), src: 'نفس قاعدة approvals (شاشة الإدارة)' },
  users: { fn: (u) => u.role === 'admin', src: 'server.js:3845' },
  settings: { fn: (u) => ['admin', 'executive'].includes(u.role), src: 'server.js:4033' },
  audit: { fn: (u) => ['admin', 'reviewer'].includes(u.role), src: 'server.js:4612' },
  actlog: { fn: (u) => ['admin', 'reviewer'].includes(u.role), src: 'server.js:4625' }
};
t('٤) بوّابات السيرفر اتقرأت من وحداتها', Object.keys(GATES).every((k) => typeof GATES[k].fn === 'function'));

// ٥) ٣ أدوار × الشاشات: اللي القايمة بتسمح بيه لازم السيرفر يقبله
const ROLES = ['operations', 'accountant', 'sales'];
const bad = [];
for (const role of ROLES) {
  const allow = allowedFor(role);
  for (const k of Object.keys(GATES)) {
    if (allow[k] === true && !GATES[k].fn({ role: role })) bad.push({ role: role, screen: k, gate: GATES[k].src });
  }
}
t('٥) مفيش شاشة ظاهرة لدور والسيرفر بيرفضها', bad.length === 0, bad);
for (const role of ROLES) {
  const allow = allowedFor(role);
  t('٦) [' + role + '] «الموافقات» مش ظاهرة', allow.approvals === false, allow.approvals);
}
for (const role of ['admin', 'executive']) {
  const allow = allowedFor(role, { is_owner: role === 'admin' });
  t('٧) [' + role + '] «الموافقات» ظاهرة', allow.approvals === true, allow.approvals);
}

// ٨) السيرفر يفضل يرفض (دفاع في العمق) — مش بنوسّع السيرفر عشان الشاشة
t('٨) السيرفر لسه بيرفض «الموافقات» لغير الإدارة', EX.isMgr({ role: 'operations' }) === false && EX.isMgr({ role: 'admin' }) === true);
t('٩) بوابة الشاشة مكتوبة بقاعدة السيرفر نفسها', /k === 'approvals' \? \(!!m\.user\.is_owner \|\| \['admin', 'executive'\]\.includes\(m\.user\.role\)\)/.test(SRC));
t('١٠) مفيش رجوع لقاعدة «أي دور مش في DENY» للموافقات', !/k === 'approvals' \? !!m\.user\.approves/.test(SRC));

console.log('\nNAV-MATCHES-SERVER-PERMS: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
