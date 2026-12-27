'use strict';
// ============================================================================
// test/paylink-client-link.behavior.test.js — PAYLINK-WALLET-GATE-409
//   بوابة `WALLET_PAYOUT` (محفظة السواق والدفع الفوري — شريك دفع وترخيص) كانت في
//   paylink.js:143 على مسار **إنشاء لينك دفع للعميل**، فبترجّع ٤٠٩ على كل لينك.
//   الإصلاح: شيل السطر ده بس. حماية الفاتورة (حالة البوليصة · المبلغ المستحق · finpermit) زي ما هي.
//   الفحص عبر الراوت: POST /api/paylink على بوليصة سارية عليها مستحق.
// ============================================================================
const H = require('./_evharness').boot('paylink');
const D = H.D;
process.env.EASYKASH_API_KEY = 'test-key';
// مزود الدفع مستبدل: التيست بيقيس بواباتنا، مش شبكة إيزي كاش
const EK = require('../easykash');
EK.createPayLink = async () => ({ productCode: 'PC-TEST-1', redirectUrl: 'https://pay.example.test/1', request: {} });

const ACC = H.user('pl_acct', 'accountant');
// بوابة التصريح المالي (finpermit): تسمح بمفتاح TOTP + تصريح مفعّل — مش موضوع البند
D.db.prepare('UPDATE users SET totp_enabled=1 WHERE id=?').run(ACC);
H.ins('fin_permits', { username: 'pl_acct', capability: 'paylink', granted_by: 'owner', granted_at: D.now(), active: 1, reason: 'اختبار' });
D.bump();
const cookie = H.sess(ACC);
const snap = JSON.stringify({ money: { client_prevat: 10300 } });
H.ins('bols', { bol_no: 'BOL-P1', seal_no: 'S1', verify_code: 'V1', op_code: 'OP-PL', status: 'valid', snapshot: snap, issued_by: 't', issued_at: D.now(), created_at: D.now() });
H.ins('bols', { bol_no: 'BOL-P2', seal_no: 'S2', verify_code: 'V2', op_code: 'OP-PL2', status: 'ملغاة', snapshot: snap, issued_by: 't', issued_at: D.now(), created_at: D.now() });
H.ins('bols', { bol_no: 'BOL-P3', seal_no: 'S3', verify_code: 'V3', op_code: 'OP-PL3', status: 'valid', snapshot: snap, issued_by: 't', issued_at: D.now(), created_at: D.now() });
D.bump();
const b3 = D.db.prepare("SELECT id FROM bols WHERE bol_no='BOL-P3'").get();
H.ins('bol_payments', { bol_id: b3.id, operation: 'OP-PL3', amount: 10300, fee: 0, cur: 'EGP', status: 'مدفوعة', ref: 'PAY-P3', paid_at: D.now(), created_by: 't', created_at: D.now() });

(async () => {
  // ١) بوليصة سارية عليها مستحق ⇒ لينك دفع
  const r1 = await H.call('POST', '/api/pay/link', { cookie, body: { bol: 'BOL-P1', milestone: 'deposit' } });
  H.ok(r1 && r1.status === 200, '١) ★ لينك دفع لعميل على بوليصة سارية ⇒ ٢٠٠ (مش ٤٠٩)', [r1 && r1.status, (r1 && r1.json && (r1.json.code || r1.json.error)) || '']);
  H.ok(!!(r1 && r1.json && (r1.json.redirectUrl || r1.json.url || r1.json.productCode)), '٢) ★ الراوت بيرجّع لينك فعلي', r1 && JSON.stringify(r1.json).slice(0, 120));

  // ٢) بوليصة ملغاة ⇒ مرفوضة (الحماية الأصلية لسه شغالة)
  const r2 = await H.call('POST', '/api/pay/link', { cookie, body: { bol: 'BOL-P2', milestone: 'deposit' } });
  H.ok(r2 && r2.status === 400, '٣) بوليصة ملغاة ⇒ مرفوض (٤٠٠)', [r2 && r2.status, r2 && r2.json && r2.json.code]);

  // ٣) بوليصة مدفوعة بالكامل ⇒ مفيش مستحق
  const r3 = await H.call('POST', '/api/pay/link', { cookie, body: { bol: 'BOL-P3', milestone: 'balance' } });
  H.ok(r3 && r3.status === 400, '٤) بوليصة مدفوعة بالكامل ⇒ مفيش مستحق (٤٠٠)', [r3 && r3.status, r3 && r3.json && r3.json.error]);

  H.done('PAYLINK-WALLET-GATE-409');
})();
