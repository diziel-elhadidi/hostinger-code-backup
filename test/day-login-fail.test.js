'use strict';
// اختبار عدّاد الفشل اليومي وقفل بصمة العميل — 5 اختبارات، بلا سيرفر وبلا شبكة.
// التشغيل: node test/day-login-fail.test.js
// ملاحظة: السكيما هنا منقولة حرفيًا من قاعدة برود (CREATE TABLE login_acct/login_fails).
// الاختبار الأول اللي استخدم سكيما مخترعة عدّى على كود بايظ — فالسكيما بقت جزء من الاختبار.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const LLF = require('../loginlock');

const DIR = path.join(os.tmpdir(), 'dz-dayfail-' + Math.random().toString(36).slice(2, 8));
fs.mkdirSync(DIR, { recursive: true });
const DBF = path.join(DIR, 'test.db');

let pass = 0, fail = 0;
// ٢٥ ديسمبر ٢٠٢٦ (مسار التيستات الفاضية): كان بيطبع YES/NO — العدّاد الرسمي بيعد ✓/✗ فسجّله صفر.
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('✓ ' + label); }
  else { fail++; console.log('✗ ' + label + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); }
}

function fresh() {
  try { fs.rmSync(DBF, { force: true }); } catch (e) {}
  const db = new DatabaseSync(DBF);
  db.exec("CREATE TABLE audit(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user TEXT, action TEXT, entity TEXT, code TEXT, detail TEXT, ip TEXT)");
  db.exec("CREATE TABLE login_acct (user TEXT PRIMARY KEY, fails INTEGER NOT NULL DEFAULT 0, first_at INTEGER NOT NULL, last_at INTEGER NOT NULL, locked_until INTEGER, last_ip TEXT, ips INTEGER NOT NULL DEFAULT 0)");
  db.exec("CREATE TABLE login_fails (ip TEXT NOT NULL, user TEXT NOT NULL, fails INTEGER NOT NULL DEFAULT 0, first_at INTEGER NOT NULL, last_at INTEGER NOT NULL, locked_until INTEGER, ever_ok INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(ip, user))");
  const D = {
    db,
    audit(user, action, entity, code, detail) {
      const at = new Date(Date.now()).toISOString();
      db.prepare('INSERT INTO audit(at,user,action,entity,code,detail,ip) VALUES(?,?,?,?,?,?,?)')
        .run(at, String(user || ''), String(action || ''), String(entity || ''), String(code || ''), detail ? JSON.stringify(detail) : null, (detail && detail.ip) || null);
    },
  };
  return D;
}

function attempt(D, user, ip, ua, t) {
  D.db.prepare("INSERT INTO audit(at,user,action,entity,code,detail,ip) VALUES(?,?,?,?,?,?,?)")
    .run(new Date(t).toISOString().slice(0, 19) + 'Z', String(user), 'login_fail', 'users', String(user), JSON.stringify({ reason: 'wrong_password', ua: ua }), ip);
  return LLF.noteFailDay(D, user, ip, ua, t);
}

const UA_A = 'diziel-ai-staff/1';
const UA_B = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/159.0.0.0';
const IP_A = '196.154.24.142';
const IP_B = '41.33.10.9';
const T0 = Date.parse('2026-12-18T06:00:00Z');

try {
  // 1) الدرجات: 19 / 20 / 21 / 50
  {
    const D = fresh();
    let last = null;
    for (let i = 1; i <= 19; i++) last = attempt(D, 'u1', IP_A, UA_A, T0 + i * 1000);
    ok(last.total === 19 && last.alerted === false, '19 فشل → مفيش تنبيه', last);
    const r20 = attempt(D, 'u1', IP_A, UA_A, T0 + 20000);
    ok(r20.total === 20 && r20.alerted === true, '20 فشل → تنبيه واحد', r20);
    const r21 = attempt(D, 'u1', IP_A, UA_A, T0 + 21000);
    ok(r21.alerted === false, '21 فشل → مفيش تنبيه تاني في نفس اليوم', r21);
    let r = null;
    for (let i = 22; i <= 50; i++) r = attempt(D, 'u1', IP_A, UA_A, T0 + i * 1000);
    ok(r.fp === 50, '50 فشل على نفس البصمة', r);
    const blk = LLF.fpBlocked(D, 'u1', IP_A, UA_A, T0 + 51000);
    ok(blk.blocked === true && blk.seconds > 800, 'البصمة A مقفولة بعد 50', blk);
    const alerts = D.db.prepare("SELECT count(*) c FROM audit WHERE action='login_fail_day_alert'").get().c;
    ok(alerts === 1, 'صف تنبيه واحد بس في التدقيق', alerts);
    const fpl = D.db.prepare("SELECT count(*) c FROM audit WHERE action='login_fail_fp_lock'").get().c;
    ok(fpl >= 1, 'صف قفل البصمة موجود', fpl);
    const rows = D.db.prepare("SELECT user, locked_until FROM login_acct").all();
    ok(rows.length > 0, 'القفل اتكتب في login_acct بأعمدة صحيحة', rows);
  }

  // 2) النجاح مايصفّرش العدّاد اليومي
  {
    const D = fresh();
    for (let i = 1; i <= 25; i++) attempt(D, 'u2', IP_A, UA_A, T0 + i * 1000);
    const before = LLF.dayFails(D, 'u2', T0 + 26000).total;
    const after = LLF.dayFails(D, 'u2', T0 + 30000).total;
    ok(before === 25 && after === 25, 'العدّاد اليومي ثابت بعد النجاح (25)', { before, after });
  }

  // 3) قفل الحساب كله عند 200 من مصادر متعددة
  {
    const D = fresh();
    const uas = ['ua-one', 'ua-two', 'ua-three', 'ua-four'];
    let last = null;
    for (let i = 0; i < 200; i++) last = attempt(D, 'u3', '10.0.' + (i % 40) + '.1', uas[i % 4], T0 + i * 1000);
    ok(last.total === 200 && last.locked === 'account', '200 فشل → قفل الحساب كله', last);
    const acc = D.db.prepare("SELECT count(*) c FROM audit WHERE action='login_fail_acc_lock'").get().c;
    ok(acc >= 1, 'صف قفل الحساب في التدقيق', acc);
    // قفل الحساب بيتفرض من passwordBlocked (accountLockedFor) مش من fpBlocked — فالبند هنا على الصف نفسه
    const accRow = D.db.prepare("SELECT locked_until FROM login_acct WHERE user='u3'").get();
    ok(!!accRow && Number(accRow.locked_until) > T0 + 300000, 'صف الحساب عليه قفل مستقبلي بعد 200', accRow);
  }

  // 4) تحكم سلبي: 10 فشل = مفيش أي صف
  {
    const D = fresh();
    for (let i = 1; i <= 10; i++) attempt(D, 'u4', IP_A, UA_A, T0 + i * 1000);
    const rows = D.db.prepare("SELECT count(*) c FROM audit WHERE action IN ('login_fail_day_alert','login_fail_fp_lock','login_fail_acc_lock')").get().c;
    const blk = LLF.fpBlocked(D, 'u4', IP_A, UA_A, T0 + 20000);
    ok(rows === 0 && blk.blocked === false, '10 فشل → صفر تنبيه وصفر قفل', { rows, blk });
  }

  // 5) بصمتين على نفس الحساب
  {
    const D = fresh();
    for (let i = 1; i <= 50; i++) attempt(D, 'u5', IP_A, UA_A, T0 + i * 1000);
    const a = LLF.fpBlocked(D, 'u5', IP_A, UA_A, T0 + 60000);
    const b = LLF.fpBlocked(D, 'u5', IP_B, UA_B, T0 + 60000);
    ok(a.blocked === true, 'البصمة A مقفولة', a);
    ok(b.blocked === false, 'البصمة B مفتوحة (نفس الحساب)', b);
    const total = LLF.dayFails(D, 'u5', T0 + 61000).total;
    ok(total === 50, 'الحساب نفسه لسه تحت حد الـ200', total);
  }
} catch (e) {
  fail++;
  console.log('NO  استثناء: ' + (e && e.message));
} finally {
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  console.log('');
  console.log('RESULT ' + (fail ? 'FAIL' : 'PASS') + ' ' + pass + '/' + (pass + fail));
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail ? 1 : 0);
}
