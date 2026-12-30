'use strict';
// ============================================================================
// test/claims-500-staging.test.js — بند CLAIMS-500-STAGING
//
// العيب اللي اتمسك على الستيدج (عيب 130d9059): أول ما العميل يفتح «مطالباتي» قبل ما
// أي مطالبة تتفتح في النظام، جدول `claims` مش موجود في القاعدة، فـprepare بيرمي
// و/api/portal/claims كان بيرد ٥٠٠ على قايمة فاضية — واللي كان كمان بيكسّر claims-consistency.
//
// الدليل هنا سلوكي على المسار الحقيقي: قاعدة من غير جدول claims + حساب عميل مربوط بطرف،
// والطلب بيرد ٢٠٠ بقايمة فاضية، والجدول بيتعمل من المسار نفسه.
// الإصلاح موجود في fcea7bf1 (portal.js: claimstore.ensure + حارس _hasClaims).
//
//   node test/claims-500-staging.test.js
// ============================================================================
const H = require('./_evharness').boot('claims500');
const { ins, db } = H;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 300) : '')); } };

ins('parties', { code: 'CL-500', name: 'عميل المطالبات', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
ins('parties', { code: 'CL-500-B', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
const uid = H.user('cl500', 'portal', { party: 'CL-500' });
const ck = H.sess(uid);

(async () => {
  // ١) ستيدج بالظبط: مفيش مطالبة اتفتحت قبل كده ⇒ الجدول مش موجود
  db.exec('DROP TABLE IF EXISTS claims');
  const r = await H.call('GET', '/api/portal/claims', { cookie: ck });
  ok(r.status === 200, 'CLAIMS-500-STAGING: /api/portal/claims بيرد ٢٠٠ مش ٥٠٠ على قاعدة مفيهاش جدول claims', r.status + ' ' + String(r.body || '').slice(0, 200));
  const j = r.json || {};
  ok(Array.isArray(j.claims) && j.claims.length === 0, 'قايمة فاضية (حالة مشروعة) مش خطأ سيرفر', j.claims);
  const hasTbl = (() => { try { return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='claims'").get(); } catch (e) { return false; } })();
  ok(hasTbl, 'الجدول اتعمل من المسار نفسه (claimstore.ensure) — الطلب اللي بعده مش هيفشل');

  // ٢) والمسار لسه بيرجّع مطالبات العميل الصح بعد ما الجدول موجود
  const C = db.prepare('INSERT INTO claims(code,incident,date,party,amount,status,created_at) VALUES(?,?,?,?,?,?,?)');
  C.run('CLM-500-1', 'INC-500-1', '2026-12-20', 'CL-500', 1500, 'مفتوحة', '2026-12-20T09:00:00Z');
  C.run('CLM-500-2', 'INC-500-2', '2026-12-21', 'CL-500-B', 900, 'مفتوحة', '2026-12-21T09:00:00Z');
  const r2 = await H.call('GET', '/api/portal/claims', { cookie: ck });
  const j2 = r2.json || {};
  ok(r2.status === 200, 'الطلب التاني ٢٠٠', r2.status);
  ok((j2.claims || []).length === 1 && (j2.claims || [])[0].code === 'CLM-500-1', 'بترجع مطالبة العميل نفسه بس (مش مطالبة عميل تاني)', j2.claims);
  ok((j2.claims || [])[0] && (j2.claims || [])[0].amount === 1500, 'المبلغ زي ما هو', (j2.claims || [])[0]);

  console.log('\n' + (fail ? '✗' : '✓') + ' CLAIMS-500-STAGING: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
