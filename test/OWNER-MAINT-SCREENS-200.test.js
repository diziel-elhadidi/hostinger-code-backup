'use strict';
// ============================================================================
// test/OWNER-MAINT-SCREENS-200.test.js — ٣١ ديسمبر ٢٠٢٦
//   عيب على برود: حساب المالك (role='portal' + ربط عربية في الداتا) كان بياخد ٤٠٣ على شاشات
//   الصيانة بتاعته — `truck-maint` كانت للتشغيل بس («جدول الصيانة المستحقة للتشغيل»).
//   الإصلاح: المالك يشوف **عربياته هو بس** (dueList مقصوصة على عربياته)، وحساب بلا عربيات ياخد ٤٠٣.
//   node test/OWNER-MAINT-SCREENS-200.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('ownermaint');
const ok = H.ok;
const D = require(path.join(ROOT, 'db'));

(async () => {
  // مالك: طرف OW- + ربط عربية نشط
  const own = H.user('owntest', 'portal');
  D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('OW-9','مالك تجريبي','مالك فرد','نشط','معتمد')").run();
  D.db.prepare("UPDATE users SET party='OW-9' WHERE username='owntest'").run();
  D.db.prepare("INSERT INTO truck_owner_links(truck,owner_party,share_pct,status,created_at) VALUES('TR-X','OW-9',100,'نشط','2026-12-01T00:00:00Z')").run();
  // حساب بوابة عادي بلا عربيات — لازم يفضل مرفوض
  const plain = H.user('plainuser', 'portal');
  D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('CD-9','عميل تجريبي','عميل','نشط','معتمد')").run();
  D.db.prepare("UPDATE users SET party='CD-9' WHERE username='plainuser'").run();

  const ckOwn = H.sess(own), ckPlain = H.sess(plain);
  for (const p of ['truck-maint', 'maint-orders', 'workshop-quotes', 'workorders']) {
    const r = await H.call('GET', '/api/' + p, { cookie: ckOwn });
    ok(r.status === 200, '١) المالك بيفتح ' + p + ' ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 80));
  }
  const rm = await H.call('GET', '/api/truck-maint', { cookie: ckPlain });
  ok(rm.status === 403, '٢) حساب بلا عربيات ⇒ ٤٠٣ على جدول الصيانة', rm.status);
  const ro = await H.call('GET', '/api/truck-maint', { cookie: ckOwn });
  const body = ro.json || {};
  ok(Array.isArray(body.due) && body.due.every((r) => String(r.truck || '') === 'TR-X'), '٣) الجدول مقصوص على عربيات المالك بس', JSON.stringify((body.due || []).map((r) => r.truck)));
  ok(body.scope === 'mine', '٤) الرد معلّم إنه نطاق المالك', body.scope);

  H.done();
})().catch((e) => { console.log('FAIL exception: ' + (e && e.stack || e)); process.exit(1); });
