'use strict';
// UJ-SC-03 (بند ٤٠) — الجلسات والأجهزة.
// الحكم: المستخدم بيشوف جلساته وأجهزته، ويقدر يخرج جهاز عن بُعد ويحظره ويفك الحظر — والمسار مربوط ومحمي.
const fs = require('node:fs'), path = require('node:path');
const CODE = process.env.DZ_CODE || path.join(__dirname, '..');
const SRV = fs.readFileSync(path.join(CODE, 'server.js'), 'utf8');
const APP = fs.readFileSync(path.join(CODE, 'public/app.js'), 'utf8');
const DV = fs.readFileSync(path.join(CODE, 'devices.js'), 'utf8');
let pass = 0, fail = 0;
const chk = (n, c, x) => { if (c) { pass++; console.log('OK   ' + n); } else { fail++; console.log('FAIL ' + n + '  ' + (x || '')); } };

chk('1. مسار sessions مسجل في server.js', /p\[0\] === 'sessions'/.test(SRV));
chk('2. GET بيرجّع قايمة الأجهزة', /DV\.list\(u\.id, u\.token\)/.test(SRV));
chk('3. خروج عن بُعد (revoke)', /DV\.revoke\(u\.id/.test(SRV));
chk('4. حظر جهاز (block)', /DV\.block\(u\.id/.test(SRV));
chk('5. فك الحظر (unblock)', /DV\.unblock\(u\.id/.test(SRV));
chk('6. الجهاز الحالي مايتقفلش من نفسه', /'self'/.test(SRV) && /هذا هو الجهاز الحالي/.test(SRV));
chk('7. كل إجراء بيتسجل في التدقيق', /'session_revoke'/.test(SRV) && /'device_block'/.test(SRV) && /'device_unblock'/.test(SRV));
chk('8. المسار بياخد المستخدم من الجلسة (مش باراميتر)', /sessions'\)[\s\S]{0,200}u\.id/.test(SRV));
chk('9. devices.js فيه list/revoke/block/unblock', /module\.exports = \{[^}]*list[^}]*revoke[^}]*block[^}]*unblock/.test(DV));
chk('10. الجهاز المحظور بيتفحص عند الدخول', /isBlocked/.test(DV) && /isBlocked/.test(SRV));
chk('11. مودال «أجهزتي» موجود', /function devicesModal/.test(APP));
chk('12. لينك «أجهزتي» في قايمة المستخدم', /أجهزتي/.test(APP));
chk('13. الواجهة بتنادي sessions', /api\('sessions/.test(APP) || /sessions\?/.test(APP) || /'sessions'/.test(APP));

console.log('\nRESULT ' + (fail ? 'NO' : 'YES') + ' pass=' + pass + ' fail=' + fail);
process.exit(fail ? 1 : 0);
