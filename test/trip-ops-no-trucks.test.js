'use strict';
// test/trip-ops-no-trucks.test.js — TRIP-OPS-NO-TRUCKS (٣١ ديسمبر ٢٠٢٦، مسار العيوب)
// العيب: scope.js trucks() كانت بترفض العربية لأي أوبريشن مش «lead».
// الإصلاح: بقت تسمح لو العربية في opsSet بتاعته (مسنودة لموظفه أو من غير موظف أو اللي هو مسؤولها).
// الاختبار بيشغّل نفس دالة الصلاحية الحقيقية (scope.seeCode) على قاعدة حقيقية بصفوف حقيقية:
//   ١) أوبريشن من غير lead بيفتح عربية مسنودة لموظفه
//   ٢) وبرضه مقفول على عربية مسنودة لموظف تاني
//   ٣) وبرضه مقفول على عربية مسنودة لحد تاني (مش بتسريب)
//   ٤) الأوبريشن اللي معاه lead بيفتح عربية غيره (مفيش كسر للسلوك القديم)
const path = require('path');
const DIR = require('./_drill').mk('tops-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
process.env.ADMIN_PASSWORD = 'To!pass1234'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
const D = require('../db');
const SC = require('../scope');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name));
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role, opts) { const h = D.hashPw('pw-' + name); ins('users', Object.assign({ username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com' }, opts || {})); return D.db.prepare('SELECT * FROM users WHERE username=?').get(name); }

const ops1 = user('tops-ops1', 'operations', { employee: 'E-1' });           // من غير lead
const ops2 = user('tops-ops2', 'operations', { employee: 'E-2' });           // من غير lead
const lead = user('tops-lead', 'ops_mgr', { employee: 'E-9' });  // مدير تشغيل = lead (roles.js LEAD: ops_mgr → operations)
const supplier = ins('parties', { code: 'SP-901', name: 'مورد فحص', type: 'مورد', supplier_class: 'عام' });
const t1 = ins('trucks', { code: 'TR-901', plate: 'ط ف ج 901', supplier, ops_emp: 'E-1' });
const t2 = ins('trucks', { code: 'TR-902', plate: 'ط ف ج 902', supplier, ops_emp: 'E-2' });

ok(SC.seeCode('trucks', 'TR-901', ops1) === true, '١) أوبريشن من غير lead بيفتح العربية المسنودة لموظفه (كان مرفوض قبل الإصلاح)');
ok(SC.seeCode('trucks', 'TR-902', ops1) === false, '٢) ونفس الأوبريشن مقفول على عربية موظف تاني');
ok(SC.seeCode('trucks', 'TR-901', ops2) === false, '٣) والعكس صحيح — مفيش تسريب بين الموظفين');
ok(SC.seeCode('trucks', 'TR-902', lead) === true, '٤) الأوبريشن اللي معاه lead لسه شايف كل العربيات (السلوك القديم ما اتكسرش)');
ok(SC.seeCode('trucks', 'TR-901', lead) === true, '٥) ونفس الحاجة على التانية');

if (fail) { console.log('FAIL ' + fail); process.exit(1); }
console.log('PASS 5/5');
process.exit(0);
