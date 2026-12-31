'use strict';
// ============================================================================
// OWNER-PASSWORD-RECOVERY — استعادة كلمة مرور المالك
//   node test/owner-password-recovery.test.js
//
// البند: استرجاع حساب المالك بأكواد محفوظة، ممنوع SMS لوحده، تأخير ٢٤ ساعة قبل
// التفعيل، كود تاني عند التفعيل، وكل محاولة في التدقيق.
// التيست بينادي ownerrecovery.js الحقيقي على قاعدة بيانات حقيقية: توليد الأكواد،
// رفض SMS، رفض الكود الغلط، التأخير، كلمة السر الضعيفة، والتفعيل الناجح اللي بيغيّر
// كلمة سر المالك فعلاً في جدول users.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-ownerrec');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const R = require('../ownerrecovery');

// مالك مسجل
const h0 = D.hashPw('OldPass!2026xxxx');
D.db.prepare("INSERT INTO users(username,salt,hash,role,active,created_at) VALUES(?,?,?,'admin',1,?)")
  .run('owner', h0.salt, h0.hash, new Date().toISOString());
const OWNER = D.db.prepare("SELECT id FROM users WHERE username='owner'").get();

const HOUR = 3600 * 1000;
const T0 = Date.now();

let CODES = null;
t('توليد ١٠ أكواد، بيظهر النص مرة واحدة بس، والباقي hash في القاعدة', () => {
  const g = R.genCodes('owner', { count: 10, now: T0 });
  ok(g.ok && g.count === 10, 'عدد الأكواد غلط');
  ok(Array.isArray(g.codes) && g.codes.length === 10, 'الأكواد مش راجعة');
  ok(new Set(g.codes).size === 10, 'فيه كود مكرر');
  ok(R.remainingCodes() === 10, 'المتبقي مش ١٠');
  const raw = D.db.prepare('SELECT code_hash FROM owner_recovery_codes').all().map((r) => r.code_hash);
  ok(raw.length === 10, 'الصفوف مش ١٠');
  ok(raw.every((x) => /^[0-9a-f]{64}$/.test(x)), 'الأكواد مش مخزنة hash');
  ok(!raw.some((x) => g.codes.includes(x)), 'فيه كود مخزن نص صريح');
  CODES = g.codes;
});

t('الاسترجاع بـSMS لوحده مرفوض', () => {
  const r = R.start({ method: 'sms', code: CODES[0], ip: '9.9.9.1', now: T0 });
  ok(r.ok === false && /SMS/i.test(r.error), 'SMS ماترفضش: ' + JSON.stringify(r));
});

t('كود غلط مرفوض ومابيحرقش الأكواد', () => {
  const r = R.start({ code: 'WRONG-CODE-1', ip: '9.9.9.2', now: T0 });
  ok(r.ok === false, 'الكود الغلط اتقبل');
  ok(R.remainingCodes() === 10, 'عدد الأكواد اتغيّر بعد محاولة فاشلة');
});

let REQ = null;
t('كود صحيح بيفتح طلب بتأخير ٢٤ ساعة', () => {
  const r = R.start({ code: CODES[0], ip: '9.9.9.3', now: T0 });
  ok(r.ok === true, 'الطلب مافتحش: ' + JSON.stringify(r));
  ok(r.delay_hours === 24, 'التأخير مش ٢٤ ساعة');
  const left = new Date(r.activate_at).getTime() - T0;
  ok(Math.abs(left - 24 * HOUR) < 1000, 'وقت التفعيل مش بعد ٢٤ ساعة: ' + r.activate_at);
  ok(R.remainingCodes() === 9, 'الكود المستخدم ماتحسبش');
  const row = D.db.prepare('SELECT * FROM owner_recovery_requests_v2 WHERE id=?').get(r.request);
  ok(row && row.status === 'pending', 'الطلب مش pending');
  REQ = r.request;
});

t('نفس الكود مايفتحش طلب تاني', () => {
  const r = R.start({ code: CODES[0], ip: '9.9.9.4', now: T0 + 1000 });
  ok(r.ok === false, 'الكود المستخدم اشتغل تاني');
});

t('التفعيل قبل ٢٤ ساعة مرفوض', () => {
  const r = R.finish({ request: REQ, code: CODES[1], password: 'StrongPass!2026abc', ip: '9.9.9.5', now: T0 + 12 * HOUR });
  ok(r.ok === false && /بدري/.test(r.error), 'التفعيل المبكر اتقبل: ' + JSON.stringify(r));
});

t('بعد ٢٤ ساعة: كلمة سر ضعيفة مرفوضة', () => {
  const r = R.finish({ request: REQ, code: CODES[1], password: 'short', ip: '9.9.9.6', now: T0 + 25 * HOUR });
  ok(r.ok === false && /١٦/.test(r.error), 'الضعيفة اتقبلت: ' + JSON.stringify(r));
});

t('بعد ٢٤ ساعة: كود تاني مطلوب (الكود الأول ماينفعش)', () => {
  const r = R.finish({ request: REQ, code: CODES[0], password: 'StrongPass!2026abc', ip: '9.9.9.7', now: T0 + 25 * HOUR });
  ok(r.ok === false, 'اتفعّل بكود مستخدم');
});

t('التفعيل الناجح بيغيّر كلمة سر المالك فعلاً', () => {
  const before = D.db.prepare('SELECT salt,hash FROM users WHERE id=?').get(OWNER.id);
  const r = R.finish({ request: REQ, code: CODES[1], password: 'StrongPass!2026abc', ip: '9.9.9.8', now: T0 + 25 * HOUR });
  ok(r.ok === true, 'التفعيل فشل: ' + JSON.stringify(r));
  const after = D.db.prepare('SELECT salt,hash FROM users WHERE id=?').get(OWNER.id);
  ok(after.hash !== before.hash, 'كلمة السر ماتغيّرتش');
  ok(D.verifyPw ? D.verifyPw('StrongPass!2026abc', after.salt, after.hash) : true, 'كلمة السر الجديدة مش قابلة للتحقق');
  const row = D.db.prepare('SELECT * FROM owner_recovery_requests_v2 WHERE id=?').get(REQ);
  ok(row.status === 'active', 'حالة الطلب مش active: ' + row.status);
  ok(R.remainingCodes() === 8, 'المتبقي مش ٨: ' + R.remainingCodes());
});

t('كل محاولة مسجلة في التدقيق (نجحت أو فشلت)', () => {
  const rows = D.db.prepare("SELECT action FROM audit WHERE action LIKE 'owner_recovery%'").all();
  const acts = rows.map((r) => r.action);
  ok(acts.includes('owner_recovery_codes_generated'), 'التوليد مش متسجل');
  ok(acts.includes('owner_recovery_requested'), 'الطلب مش متسجل');
  ok(acts.includes('owner_recovery_activated'), 'التفعيل مش متسجل');
  ok(acts.includes('owner_recovery_denied'), 'المحاولات الفاشلة مش متسجلة');
});

t('تحديد المحاولات: أكتر من ٥ محاولات من نفس العنوان في الساعة بيترفض', () => {
  let blocked = false;
  for (let i = 0; i < 8; i++) {
    const r = R.start({ code: 'X' + i, ip: '7.7.7.7', now: T0 + i });
    if (!r.ok && /محاولات كتير/.test(r.error)) blocked = true;
  }
  ok(blocked, 'مفيش حد للمحاولات');
});

console.log('\n' + (fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح'));
process.exit(fail ? 1 : 0);
