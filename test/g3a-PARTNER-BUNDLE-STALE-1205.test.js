'use strict';
// PARTNER-BUNDLE-STALE-1205 — تطبيقات مش واصلة للمستخدمين: باندل الستاف من ٤ ديسمبر،
// وباندل الشريك ناقصه شغل ١٧–٢١ ديسمبر. المطلوب: كل باندل منشور مبني بعد ٢١ ديسمبر.
const { execSync } = require('node:child_process');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok PARTNER-BUNDLE-STALE-1205: ' + l); } else { fail++; console.log('x PARTNER-BUNDLE-STALE-1205: ' + l + (x !== undefined ? ' — ' + String(x) : '')); } };
const last = (p) => { try { return execSync('git log -1 --format=%cI -- ' + p, { cwd: ROOT, encoding: 'utf8' }).trim(); } catch (e) { return ''; } };
const CUT = '2026-12-21';
for (const app of ['partner', 'staff', 'client']) {
  const d = last('public/app/' + app + '/main.dart.js');
  ok('باندل ' + app + ' مبني بعد ' + CUT, !!d && d >= CUT, d || 'مفيش تاريخ');
}
console.log('g3a-PARTNER-BUNDLE-STALE-1205: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
