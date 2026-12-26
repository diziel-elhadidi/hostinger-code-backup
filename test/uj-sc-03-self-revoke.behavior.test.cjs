'use strict';
// ============================================================================
// UJ-SC-03 — «متقفلش جلستك الحالية» في devices.js كانت ميتة
//   العيب: توكن الجلسة مخزّن بالهاش (D.th)، والمقارنة كانت s.token === curToken
//   (هاش ضد خام) — يعني الشرط عمره ما بيتحقق، فإلغاء الجلسة الحالية بيمسحها
//   والمستخدم بيتقفل من نفسه.
//   القياس سلوكي: بعد محاولة إلغاء/حظر الجهاز الحالي، الجلسة لسه موجودة والمستخدم
//   لسه داخل، والرد 'self'. والجهاز التاني بيتقفل فعلاً (مفيش انحدار).
//   الإصلاح: 10684c2c · الأب: 10684c2c^
//   node test/uj-sc-03-self-revoke.behavior.test.cjs
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('sc03-');
const D = require('../db');
const devices = require('../devices');
let pass = 0, fail = 0;
const CODE = 'UJ-SC-03';
const ok = (l, c, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};
const UID = 97031;
const RAW_A = 'raw-token-aaaa-1111', RAW_B = 'raw-token-bbbb-2222';
let err = null, ids = {};
const countSessions = () => D.db.prepare('SELECT count(*) c FROM sessions WHERE user_id=?').get(UID).c;
try {
  D.db.prepare('INSERT OR REPLACE INTO users (id,username,name,role,active) VALUES (?,?,?,?,1)').run(UID, 'sc03user', 'مستخدم SC-03', 'owner');
  const ins = D.db.prepare('INSERT OR REPLACE INTO sessions (token,user_id,expires,did,ua,ip,created,last_seen) VALUES (?,?,?,?,?,?,?,?)');
  ins.run(D.th(RAW_A), UID, Date.now() + 86400000, 'didA', 'Mozilla/5.0 (Windows NT 10.0)', 'ipA', Date.now(), Date.now());
  ins.run(D.th(RAW_B), UID, Date.now() + 86400000, 'didB', 'Mozilla/5.0 (iPhone)', 'ipB', Date.now(), Date.now());
  const l = devices.list(UID, RAW_A);
  ok('فيه جلستين للمستخدم قبل أي إلغاء', l.sessions.length === 2, { n: l.sessions.length });
  ids = { a: (l.sessions.find(s => s.ip === 'ipA') || {}).id, b: (l.sessions.find(s => s.ip === 'ipB') || {}).id };
  ok('الجلسة الحالية والتانية ليهم معرّفات', !!ids.a && !!ids.b && ids.a !== ids.b, ids);

  // (١) إلغاء الجلسة الحالية من نفس التوكن — لازم يترفض بحالة 'self'
  const rSelf = devices.revoke(UID, ids.a, RAW_A);
  ok('إلغاء جلستك الحالية بيرجع self', rSelf === 'self', { returned: rSelf });
  ok('وبعدها لسه عندك جلستين (متقفلتش من نفسك)', countSessions() === 2, { sessions: countSessions() });
  ok('والجلسة الحالية لسه بتقرا في القايمة', devices.list(UID, RAW_A).sessions.length === 2, { n: devices.list(UID, RAW_A).sessions.length });

  // (٢) حظر الجهاز الحالي — لازم يترفض بنفس الحالة
  const bSelf = devices.block(UID, ids.a, RAW_A, 'self-test');
  ok('حظر جهازك الحالي بيرجع self', bSelf === 'self', { returned: bSelf });
  ok('ومفيش جهاز اتحظر في القايمة', devices.list(UID, RAW_A).blocked.length === 0, { blocked: devices.list(UID, RAW_A).blocked.length });
  ok('والجلسة لسه موجودة بعد محاولة الحظر', countSessions() === 2, { sessions: countSessions() });

  // (٣) إلغاء الجلسة التانية (مش الحالية) — لازم يقفلها فعلاً
  const rOther = devices.revoke(UID, ids.b, RAW_A);
  ok('إلغاء الجلسة التانية بيرجع true', rOther === true, { returned: rOther });
  ok('والجلسة التانية اتقفلت فعلاً (بقيت واحدة)', countSessions() === 1, { sessions: countSessions() });
  ok('والجلسة الحالية لسه شغالة', devices.list(UID, RAW_A).sessions.length === 1, { n: devices.list(UID, RAW_A).sessions.length });
} catch (e) { err = e; ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
