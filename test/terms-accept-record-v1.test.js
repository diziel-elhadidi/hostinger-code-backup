'use strict';
// ============================================================================
// test/terms-accept-record-v1.test.js (٢٨ ديسمبر ٢٠٢٦ — بند ٦ من قايمة الفلوس)
//   «تسجيل قبول شروط الدفع بإصدار وتاريخ ومين قبل، لحظة الطلب — والبوابة تتحقق
//    من القبول المسجل مش من وجود pay_terms».
//
//   الفحص سلوكي على المسارات الحقيقية: مفيش قبول ⇒ مفيش قبول · القبول بيتسجل
//   بإصدار وتاريخ ومين · إصدار جديد بيطلب قبول جديد · القبول مش بيعمل أي حركة
//   فلوس ولا بيغيّر أي رصيد (ده إثبات موافقة، مش تحصيل).
//   node test/terms-accept-record-v1.test.js
// ============================================================================
const H = require('./_evharness').boot('pay-terms');
const D = require('../db');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

(async () => {
  H.ins('parties', { code: 'CL-TA', name: 'عميل شروط', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.D.bump();
  const uid = H.user('ta_client', 'portal', { party: 'CL-TA', perms: JSON.stringify({ owner: true }) });
  const ck = H.sess(uid);
  const CH = { 'x-app-area': 'client' };

  // ١) قبل أي قبول: مفيش قبول مسجل — والبوابة بتقرا السجل مش الفورم
  const r0 = await H.call('GET', '/api/pay-terms', { cookie: ck, headers: CH });
  ok(r0.status === 200, '١) حالة الشروط ٢٠٠', r0.status + ' ' + String(r0.body).slice(0, 160));
  const j0 = r0.json || {};
  ok(j0.accepted === false, '١) حساب جديد: مفيش قبول مسجل', JSON.stringify(j0).slice(0, 140));
  ok(!!j0.required_version, '١) وفيه الإصدار المطلوب', j0.required_version);

  // ٢) مفيش موافقة صريحة ⇒ مرفوض
  const rNo = await H.call('POST', '/api/pay-terms/accept', { cookie: ck, headers: CH, body: { version: j0.required_version } });
  ok(rNo.status >= 400 && rNo.status < 500, '٢) من غير accepted:true ⇒ مرفوض', rNo.status + ' ' + String(rNo.body).slice(0, 120));
  ok(!D.db.prepare('SELECT 1 x FROM pay_terms_acceptances WHERE user_id=?').get(uid), '٢) ومفيش صف اتسجل', 'rows');

  // ٣) القبول بيتسجل بإصدار وتاريخ ومين
  const rYes = await H.call('POST', '/api/pay-terms/accept', { cookie: ck, headers: CH, body: { accepted: true, version: j0.required_version } });
  ok(rYes.status === 200, '٣) القبول ٢٠٠', rYes.status + ' ' + String(rYes.body).slice(0, 160));
  const jy = rYes.json || {};
  ok(jy.accepted === true, '٣) الرد بيقول مقبول', JSON.stringify(jy).slice(0, 120));
  ok(!!jy.accepted_at, '٣) وفيه التاريخ', jy.accepted_at);
  ok(String(jy.accepted_by || '').length > 0, '٣) وفيه مين قبل', jy.accepted_by);
  const row = D.db.prepare('SELECT * FROM pay_terms_acceptances WHERE user_id=?').get(uid);
  ok(!!row && row.version === j0.required_version, '٣) الصف متسجل بالإصدار', row && row.version);
  ok(!!row && row.party === 'CL-TA', '٣) ومربوط بالحساب/الطرف', row && row.party);
  ok(!!row && !!row.accepted_at, '٣) وبتاريخ', row && row.accepted_at);

  // ٤) النداء التاني مش بيكرر الصف
  const rAgain = await H.call('POST', '/api/pay-terms/accept', { cookie: ck, headers: CH, body: { accepted: true, version: j0.required_version } });
  ok(rAgain.status === 200, '٤) القبول التاني ٢٠٠ (idempotent)', rAgain.status);
  ok(D.db.prepare('SELECT COUNT(*) c FROM pay_terms_acceptances WHERE user_id=?').get(uid).c === 1, '٤) صف واحد بس لنفس الإصدار', 'count');

  // ٥) إصدار جديد ⇒ قبول جديد مطلوب (نص اتغيّر = موافقة جديدة)
  D.setSetting('pay_terms_version', 'v2', { username: 'test' });
  D.bump();
  const rV2 = await H.call('GET', '/api/pay-terms', { cookie: ck, headers: CH });
  const j2 = rV2.json || {};
  ok(j2.required_version === 'v2', '٥) الإصدار المطلوب بقى v2', j2.required_version);
  ok(j2.accepted === false, '٥) والقبول المسجل على v1 مش كفاية', JSON.stringify(j2).slice(0, 140));
  ok(j2.accepted_version === j0.required_version, '٥) لكن الرد بيقول آخر إصدار قبل عليه', j2.accepted_version);
  const rOld = await H.call('POST', '/api/pay-terms/accept', { cookie: ck, headers: CH, body: { accepted: true, version: 'v1' } });
  ok(rOld.status >= 400 && rOld.status < 500, '٥) والقبول على إصدار قديم مرفوض', rOld.status + ' ' + String(rOld.body).slice(0, 120));
  const rNew = await H.call('POST', '/api/pay-terms/accept', { cookie: ck, headers: CH, body: { accepted: true, version: 'v2' } });
  ok(rNew.status === 200 && (rNew.json || {}).accepted === true, '٥) والقبول على v2 بينفع', rNew.status);
  ok(D.db.prepare('SELECT COUNT(*) c FROM pay_terms_acceptances WHERE user_id=?').get(uid).c === 2, '٥) واتسجل صف لكل إصدار', 'rows');

  // ٦) إثبات موافقة مش تحصيل: مفيش أي أثر مالي
  const ledgerBefore = D.db.prepare('SELECT COUNT(*) c FROM ledger').get().c;
  ok(ledgerBefore === 0, '٦) مفيش أي قيد محاسبي اتعمل من القبول', ledgerBefore);
  const acc = D.db.prepare('SELECT * FROM pay_terms_acceptances WHERE user_id=? ORDER BY id').all(uid);
  ok(acc.length === 2 && acc.every((r) => !('amount' in r) && !('net' in r)), '٦) والسجل مفيهوش أي مبلغ — سجل موافقة بس', acc.length);
  ok(!!D.db.prepare("SELECT 1 x FROM audit WHERE action='pay_terms_accept'").get(), '٦) والقبول اتسجل في التدقيق', 'audit');

  // ٧) من غير جلسة: مفيش قبول
  const rAnon = await H.call('POST', '/api/pay-terms/accept', { headers: CH, body: { accepted: true, version: 'v2' } });
  ok(rAnon.status >= 400 && rAnon.status < 500, '٧) من غير جلسة ⇒ مرفوض', rAnon.status);

  console.log((fails ? 'FAILED ' : 'OK ') + (checks - fails) + '/' + checks);
  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); console.log('FAILED 1'); process.exit(1); });
