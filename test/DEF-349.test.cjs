'use strict';
// DEF-349 — الأمان والأجهزة (UJ-ADMIN-06): منصات كل حساب، الجهاز المربوط بالجلسة،
// وإنهاء الجلسات يلغي التوكنات كمان (بند ٤٧٩) — إثبات على سيرفر حقيقي.
const DIR = require('./_drill').mk('def349-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('def349');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + m); };

(async () => {
  try {
    const admin = H.user('d349-admin', 'admin');
    const staff = H.user('d349-sales', 'sales');
    const ckA = H.sess(admin), ckS = H.sess(staff);

    // ١+٢) جدول المنصات: للأدمن، ومقفول على غيره
    const rA = await H.call('GET', '/api/sec-platforms', { cookie: ckA });
    ok(rA.status === 200, '١) الأدمن بيقرا /api/sec-platforms', rA.status);
    const rows = Array.isArray(rA.json) ? rA.json : (rA.json && (rA.json.rows || rA.json.platforms)) || [];
    ok(rows.length > 0, '٢) الجدول فيه صف لكل حساب × منصة', JSON.stringify(rA.json).slice(0, 120));
    const rS = await H.call('GET', '/api/sec-platforms', { cookie: ckS });
    ok(rS.status === 403 || rS.status === 401, '٣) غير الأدمن ممنوع', rS.status);

    // ٤) الجهاز مربوط بالجلسة (عمود did) — من غيره «الأجهزة» مش حقيقية
    const DV = require('../devices');
    const did = DV.newDid();
    ok(DV.validDid(did) === true && DV.validDid('junk') === false, '٤) معرّف الجهاز بيتولّد ومرفوض لو بايظ', did);
    H.D.db.prepare('UPDATE sessions SET did=? WHERE token=?').run(did, ckS.replace('sid=', ''));
    const row = H.D.db.prepare('SELECT did FROM sessions WHERE token=?').get(ckS.replace('sid=', ''));
    ok(row && row.did === did, '٥) الجلسة متسجّل عليها الجهاز', row && row.did);

    // ٦+٧) إنهاء كل الجلسات: الجلسة والتوكنات الاتنين
    const AT = require('../authtok');
    const minted = AT.mintRefresh(staff, 'web');
    const before = AT.activeCount(staff);
    ok(before >= 1, '٦أ) فيه توكن تحديث فعّال قبل الإنهاء', before);
    const res = require('../sessionkill').killAll(H.D, staff, 'def349-test');
    ok(res.sessions >= 1, '٦) جلسات المستخدم اتلغت', JSON.stringify(res));
    ok(res.tokens >= 1, '٧) توكنات التحديث اتلغت كمان (بند ٤٧٩)', JSON.stringify(res));
    ok(AT.activeCount(staff) === 0, '٧ب) مفيش توكن تحديث فعّال بعد الإنهاء', AT.activeCount(staff));
    const after = await H.call('GET', '/api/me', { cookie: ckS });
    ok(after.status === 401 || after.status === 403, '٨) الكوكي القديم ما بقاش يعدّي', after.status);
  } catch (e) { bad++; n++; console.log('✗ استثناء: ' + (e && e.message)); }
  try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
  if (bad) process.exitCode = 1;
})();
