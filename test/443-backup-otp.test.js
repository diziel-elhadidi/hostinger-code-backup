'use strict';
// بند 443: كود إيميل قبل إنشاء/تنزيل النسخة — اختبارات الإقفال.
process.env.DZ_TEST_MODE = '1';
// 2026-12-19 (أمر main): دريل بالقاعدة قبل require('../db').
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('otp443-');
const assert = require('node:assert');
const D = require('../db');
let O = require('../backupotp');
let pass = 0, fail = 0;
const auditCount = (a) => D.db.prepare('SELECT count(*) c FROM audit WHERE action=?').get(a).c;
const mkUser = (username, email) => {
  D.db.prepare("INSERT INTO users(username,name,role,active,email,salt,hash) VALUES(?,?,?,1,?,?,?)")
    .run(username, username, 'admin', email, 's' + Math.random().toString(16).slice(2, 8), 'h');
  return D.db.prepare('SELECT * FROM users WHERE username=?').get(username);
};
const u1 = mkUser('otp.owner', 'owner@example.com');
const u2 = mkUser('otp.noemail', '');
const reject = async (fn, re) => { try { await fn(); } catch (e) { if (re) assert.match(e.message, re); return e; } throw new Error('مافيش رفض'); };

async function main() {
  const t = async (n, f) => { try { await f(); pass++; console.log('PASS ' + n); } catch (e) { fail++; console.log('FAIL ' + n + ' — ' + e.message); } };

  await t('1) إنشاء بكود صحيح → مقبول + backup_otp_ok', async () => {
    const r = await O.issue(u1, 'backup_create');
    assert.match(r.code, /^\d{6}$/);
    const before = auditCount('backup_otp_ok');
    assert.strictEqual(O.verify(u1, 'backup_create', r.code), true);
    assert.strictEqual(auditCount('backup_otp_ok'), before + 1);
  });

  await t('2) تنزيل بنفس كود الإنشاء → مرفوض', async () => {
    const r = await O.issue(u1, 'backup_create');
    O.verify(u1, 'backup_create', r.code);
    await reject(() => O.verify(u1, 'backup_download', r.code), /كود غلط|اطلب كود جديد/);
  });

  await t('3) تنزيل بكود جديد → مقبول', async () => {
    const r = await O.issue(u1, 'backup_download');
    assert.strictEqual(O.verify(u1, 'backup_download', r.code), true);
  });

  await t('4) كود منتهي → مرفوض', async () => {
    const r = await O.issue(u1, 'backup_create');
    D.db.prepare('UPDATE backup_otp SET expires=? WHERE user_id=? AND purpose=?').run(Date.now() - 1000, u1.id, 'backup_create');
    await reject(() => O.verify(u1, 'backup_create', r.code), /انتهت/);
  });

  await t('5) حساب بلا إيميل → 403 + backup_otp_no_email', async () => {
    const before = auditCount('backup_otp_no_email');
    const e = await reject(() => O.issue(u2, 'backup_create'));
    assert.strictEqual(e.status, 403);
    assert.strictEqual(auditCount('backup_otp_no_email'), before + 1);
  });

  await t('6) 3 أكواد غلط → إلغاء، والصح بعده مرفوض', async () => {
    const r = await O.issue(u1, 'backup_create');
    const wrong = String((Number(r.code) + 1) % 1000000).padStart(6, '0');
    for (let i = 0; i < 3; i++) { try { O.verify(u1, 'backup_create', wrong); } catch (e) { } }
    await reject(() => O.verify(u1, 'backup_create', r.code), /اتلغى|اطلب كود جديد/);
  });

  await t('7) الفلاج مطفّي → الرد مافيهوش كود (الإيميل بس)', async () => {
    delete require.cache[require.resolve('../backupotp')];
    process.env.DZ_TEST_MODE = '0';
    O = require('../backupotp');
    const r = await O.issue(u1, 'backup_create');
    assert.strictEqual(r.code, undefined, 'الكود رجع في الرد والفلاج مطفّي');
    assert.ok(r.ok === true && r.to, 'الرد ناقص');
    process.env.DZ_TEST_MODE = '1';
  });

  console.log('RESULT ' + (fail ? 'FAIL ' : 'PASS ') + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
}
main().catch(e => { console.log('FAIL fatal — ' + e.message); console.log('RESULT FAIL 0/1'); process.exit(1); });
