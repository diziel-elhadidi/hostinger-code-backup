'use strict';
// بند 443: كود إيميل قبل إنشاء/تنزيل النسخة — 6 اختبارات إقفال.
const assert = require('node:assert');
const D = require('../db');
const O = require('../backupotp');
let pass = 0, fail = 0;
const t = (n, f) => { try { f(); pass++; console.log('PASS ' + n); } catch (e) { fail++; console.log('FAIL ' + n + ' — ' + e.message); } };
const auditCount = (action) => D.db.prepare('SELECT count(*) c FROM audit WHERE action=?').get(action).c;

const mkUser = (username, email) => {
  D.db.prepare("INSERT INTO users(username,name,role,active,email,salt,hash) VALUES(?,?,?,1,?,?,?)")
    .run(username, username, 'admin', email, 's' + Math.random().toString(16).slice(2, 8), 'h');
  return D.db.prepare('SELECT * FROM users WHERE username=?').get(username);
};
const u1 = mkUser('otp.owner', 'owner@example.com');
const u2 = mkUser('otp.noemail', '');

t('1) إنشاء نسخة بكود صحيح → مقبول + backup_otp_ok', () => {
  const r = O.issue(u1, 'backup_create');
  assert.ok(/^\d{6}$/.test(r.code), 'الكود مش 6 أرقام');
  const before = auditCount('backup_otp_ok');
  assert.strictEqual(O.verify(u1, 'backup_create', r.code), true);
  assert.strictEqual(auditCount('backup_otp_ok'), before + 1);
});

t('2) تنزيل بنفس كود الإنشاء → مرفوض (الكود محروق/غرض مختلف)', () => {
  const r = O.issue(u1, 'backup_create');
  O.verify(u1, 'backup_create', r.code);
  assert.throws(() => O.verify(u1, 'backup_download', r.code), /كود غلط|اطلب كود جديد/);
});

t('3) تنزيل بكود جديد → مقبول', () => {
  const r = O.issue(u1, 'backup_download');
  assert.strictEqual(O.verify(u1, 'backup_download', r.code), true);
});

t('4) كود منتهي (بعد 10 دقايق) → مرفوض', () => {
  const r = O.issue(u1, 'backup_create');
  D.db.prepare('UPDATE backup_otp SET expires=? WHERE user_id=? AND purpose=?').run(Date.now() - 1000, u1.id, 'backup_create');
  assert.throws(() => O.verify(u1, 'backup_create', r.code), /انتهت صلاحيته/);
});

t('5) حساب بلا إيميل → 403 + backup_otp_no_email', () => {
  const before = auditCount('backup_otp_no_email');
  let err = null; try { O.issue(u2, 'backup_create'); } catch (e) { err = e; }
  assert.ok(err, 'مافيش رفض');
  assert.strictEqual(err.status, 403);
  assert.strictEqual(auditCount('backup_otp_no_email'), before + 1);
});

t('6) 3 أكواد غلط → الكود يتلغي، والرابع بكود صح = مرفوض', () => {
  const r = O.issue(u1, 'backup_create');
  const wrong = String((Number(r.code) + 1) % 1000000).padStart(6, '0');
  for (let i = 0; i < 3; i++) { try { O.verify(u1, 'backup_create', wrong); } catch (e) { } }
  assert.throws(() => O.verify(u1, 'backup_create', r.code), /اتلغى|اطلب كود جديد/);
});

console.log('RESULT ' + (fail ? 'FAIL ' : 'PASS ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
