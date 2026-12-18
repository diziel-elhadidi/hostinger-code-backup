'use strict';
// بند 481-ب: حسابات الـAI ممنوعة من الدخول التفاعلي — والوكلاء اللي بتمشي بمفتاح/توكن بتفضل شغالة.
const fs = require('fs');
const path = require('path');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + (extra ? ' :: ' + extra : '')); } };

// 1) الوحدة: القايمة الافتراضية والفحص
const A = require('../aistaff');
ok('default list has the 5 ai accounts', ['aireports', 'agent01', 'agent02', 'agent03', 'agent04'].every((x) => A.DEFAULT_BLOCK.includes(x)), JSON.stringify(A.DEFAULT_BLOCK));
ok('isBlocked(agent01) true', A.isBlocked('agent01') === true);
ok('isBlocked(AIReports) case-insensitive', A.isBlocked('AIReports') === true);
ok('isBlocked(elhadidi) false', A.isBlocked('elhadidi') === false);
ok('isBlocked(empty) false', A.isBlocked('') === false);
ok('parseList splits comma string', A.parseList('a, b ,c').map((x) => x.trim()).join(',') === 'a,b,c');
ok('parseList empty string -> []', A.parseList('').length === 0);
ok('parseList null -> defaults', A.parseList(null).length === A.DEFAULT_BLOCK.length);

// 2) الإعداد بيتقرا وقت الدخول (مش قايمة مزروعة في الكود)
const dbPath = require.resolve('../db');
const realDb = require.cache[dbPath];
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { getSettings: () => ({ ai_staff_block: ['ops-blocked'] }) } };
delete require.cache[require.resolve('../aistaff')];
const A2 = require('../aistaff');
ok('settings override blocks ops-blocked', A2.isBlocked('ops-blocked') === true);
ok('settings override unblocks agent01', A2.isBlocked('agent01') === false);
if (realDb) require.cache[dbPath] = realDb; else delete require.cache[dbPath];
delete require.cache[require.resolve('../aistaff')];

// 3) البوابة: الحارس على مسار الدخول التفاعلي بس
const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const guard = src.indexOf('_AI.isBlocked(u.username)');
const loginRoute = src.indexOf("p[0] === 'login' && method === 'POST'");
const guardCount = (src.match(/_AI\.isBlocked\(/g) || []).length;
ok('guard exists once', guardCount === 1, 'count=' + guardCount);
ok('guard is inside the login route', guard > loginRoute && loginRoute > -1, 'guard=' + guard + ' login=' + loginRoute);
ok('guard writes an audit row', /D\.audit\(u\.username, 'login_blocked_ai_staff'/.test(src));
ok('guard returns 403 with a clear arabic message', /HttpErr\(403, 'هذا الحساب للاستخدام الآلي/.test(src));
ok('settings key whitelisted', /KNOWN = \[[^\]]*'ai_staff_block'/.test(src));
ok('admin validator present', /'ai_staff_block' in b[\s\S]{0,240}role !== 'admin'/.test(src));
ok('meta echoes the list', /ai_staff_block:/.test(src));
ok('no api-key / token path touched', !/isBlocked\([^)]*key/i.test(src) && !/isBlocked\([^)]*token/i.test(src));

console.log('\n481-ب: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
