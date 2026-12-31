'use strict';
// ============================================================================
// test/uj-hr-2.2-offboard.test.js — بند UJ-HR-2.2 «سحب الصلاحية عند ترك العمل»
//   بيثبت على موديول offboard.js الحقيقي (اللي السيرفر بيركّبه على /api/offboard):
//   معاينة (جلسات · مهام مفتوحة · عهد · صلاحيات) · تنفيذ بيقفل الجلسات ويعطّل الحساب
//   ويحوّل المهام المفتوحة لمسؤول بديل · رفض التنفيذ من غير بديل أو من غير سبب · سجل خروج.
// التشغيل: node test/uj-hr-2.2-offboard.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);
const throws = (fn, re, l) => { let e = null; try { fn(); } catch (x) { e = x; } ok(!!e && (!re || re.test(e.message)), l, e && e.message); };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'offboard-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT, name TEXT, role TEXT, active INTEGER, perms TEXT, party TEXT, updated_at TEXT)`);
db.exec(`CREATE TABLE sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT, user_id INTEGER, expires INTEGER)`);
db.exec(`CREATE TABLE tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, title TEXT, assignee TEXT, status TEXT, updated_at TEXT)`);
db.exec(`CREATE TABLE custody (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, by_user TEXT, returned_at TEXT)`);
const audits = [];
const OB = require('../offboard').setDb({ db, now: () => '2026-12-31T12:00:00Z', audit: (u, a, e, c, d) => audits.push({ u, a, c, d }) });

// مستخدمين
db.prepare("INSERT INTO users (username,name,role,active,perms) VALUES ('leaver','موظف خارج','operations',1,'offers:read,operations:write')").run();
db.prepare("INSERT INTO users (username,name,role,active) VALUES ('heir','مسؤول بديل','operations',1)").run();
db.prepare("INSERT INTO users (username,name,role,active) VALUES ('stopped','حساب موقوف','operations',0)").run();
const leaverId = db.prepare("SELECT id FROM users WHERE username='leaver'").get().id;
db.prepare("INSERT INTO sessions (token,user_id,expires) VALUES ('t1',?,9999999999999)").run(leaverId);
db.prepare("INSERT INTO sessions (token,user_id,expires) VALUES ('t2',?,9999999999999)").run(leaverId);
db.prepare("INSERT INTO tasks (code,title,assignee,status) VALUES ('T-1','متابعة عميل','leaver','جديدة')").run();
db.prepare("INSERT INTO tasks (code,title,assignee,status) VALUES ('T-2','تسعير نقلة','leaver','بانتظار مراجعة كلود')").run();
db.prepare("INSERT INTO tasks (code,title,assignee,status) VALUES ('T-3','مهمة خلصت','leaver','مكتملة')").run();
db.prepare("INSERT INTO custody (code,by_user,returned_at) VALUES ('C-1','leaver',NULL)").run();

// ١) المعاينة
const pv = OB.preview('leaver');
eq(pv.sessions, 2, 'المعاينة بتعد الجلسات المفتوحة (٢)');
eq(pv.open_tasks, 2, 'والمهام المفتوحة (٢) — المكتملة مش داخلة');
eq(pv.open_custody, 1, 'والعهد المفتوحة (١)');
eq(pv.blockers.length, 2, 'وفي حاجزين: مهام + عهدة');
ok(/مهمة مفتوحة/.test(pv.blockers[0]), 'سبب الحاجز مكتوب', pv.blockers[0]);

// ٢) رفض التنفيذ من غير سبب
throws(() => OB.execute({ user: 'leaver', transfer_to: 'heir' }, { username: 'hr1' }), /سبب الخروج/, 'تنفيذ من غير سبب مكتوب بيترفض');

// ٣) رفض التنفيذ من غير مسؤول بديل والمهام مفتوحة
throws(() => OB.execute({ user: 'leaver', reason: 'استقالة' }, { username: 'hr1' }), /المسؤول البديل/, 'تعطيل حساب عليه شغل من غير بديل بيترفض');

// ٤) بديل مش موجود / موقوف
throws(() => OB.execute({ user: 'leaver', reason: 'استقالة', transfer_to: 'ghost' }, { username: 'hr1' }), /غير موجود/, 'بديل غير موجود بيترفض');
throws(() => OB.execute({ user: 'leaver', reason: 'استقالة', transfer_to: 'stopped' }, { username: 'hr1' }), /موقوف/, 'بديل حسابه موقوف بيترفض');

// ٥) التنفيذ السليم
const r = OB.execute({ user: 'leaver', reason: 'استقالة', transfer_to: 'heir' }, { username: 'hr1' });
ok(r.ok === true, 'الخروج اتنفذ');
eq(r.sessions_closed, 2, 'الجلستين اتقفلوا');
eq(r.tasks_moved, 2, 'المهمتين المفتوحتين اتحولوا');
eq(db.prepare("SELECT active FROM users WHERE username='leaver'").get().active, 0, 'الحساب اتعطّل');
eq(db.prepare("SELECT COUNT(*) c FROM sessions WHERE user_id=?").get(leaverId).c, 0, 'مفيش جلسات باقية على المستخدم');
eq(db.prepare("SELECT COUNT(*) c FROM tasks WHERE assignee='heir'").get().c, 2, 'المهام بقت على البديل');
eq(db.prepare("SELECT status FROM tasks WHERE code='T-3'").get().status, 'مكتملة', 'المهمة المقفولة متلمستش');
const lg = OB.log('leaver');
eq(lg.rows.length, 1, 'اتسجل سطر خروج واحد');
ok(/استقالة/.test(lg.rows[0].reason) && lg.rows[0].by === 'hr1', 'السطر فيه السبب ومين نفّذ', lg.rows[0]);
ok(audits.some(a => a.a === 'offboard' && a.c === 'leaver'), 'وفي سطر تدقيق offboard');

// ٦) الراوت والأدوار
function ctx(role, method, p) {
  const out = { status: 0, body: null };
  return {
    out, req: { url: '/api/offboard/preview?user=heir', headers: {} }, res: {}, p, method, u: { role, username: role + '1' },
    send: (res, code, body) => { out.status = code; out.body = body; }, readBody: async () => ({ user: 'heir', reason: 'نقل قسم', transfer_to: 'leaver' }),
    forbid: (m) => { const e = new Error(m); e.status = 403; throw e; }, nf: () => { const e = new Error('nf'); e.status = 404; throw e; }, bad: (m) => { const e = new Error(m); e.status = 400; throw e; }
  };
}
(async () => {
  const c1 = ctx('hr', 'GET', ['offboard', 'preview']);
  ok(await OB.route(c1) === true && c1.out.status === 200 && c1.out.body.user.username === 'heir', 'الـHR بيقرا المعاينة من الراوت', c1.out.status);
  const c2 = ctx('operations', 'GET', ['offboard', 'preview']);
  let denied = null; try { await OB.route(c2); } catch (e) { denied = e; }
  ok(!!denied && denied.status === 403, 'التشغيل العادي ممنوع من إجراء الخروج (٤٠٣)', denied && denied.message);

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail ? 1 : 0);
})();
