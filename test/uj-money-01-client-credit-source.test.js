'use strict';
// ============================================================================
// UJ-MONEY-01 — رصيد العميل الدائن مصدره الواحد: client_credits.
//   قبل: compute.dashboard كان بياخد «client_credits» من -parties.balance.
//   بعد: من جدول client_credits (SUM(remaining) لسطور refund_state='رصيد') — نفس الرقم اللي العميل بيشوفه.
//   parties.balance فضل زي ما هو (مش بنشيله) — بس مش هو اللي بيظهر كرصيد دائن.
//   مثال التيست: دفعة ٥٠٠ في الدفتر من غير فاتورة (المصدر القديم = ٥٠٠) + رصيد مسجل في client_credits = ٣٠٠.
//     قبل: ٥٠٠ · بعد: ٣٠٠ · الفرق ٢٠٠.
//   node test/uj-money-01-client-credit-source.test.js
// ============================================================================
const H = require('./_evharness').boot('money01');
const D = H.D, ins = H.ins, now = D.now();
const K = require('../compute'), IN = require('../invoices');
ins('parties', { code: 'CL-MC', type: 'عميل مباشر', name: 'عميل رصيد', status: 'نشط', approval: 'معتمد', created_at: now, is_test: 0 });
ins('ledger', { date: '2026-12-10', type: 'تحصيل من عميل', party: 'CL-MC', net: 500, currency: 'EGP', method: 'نقدي', review: 'معتمد', created_at: now, is_test: 0 });
IN.addCredit({ party: 'CL-MC', cur: 'جنيه', amount: 300, source: 'اختبار', ref: 'MC-1' });
try { D.bump(); } catch (e) { }
const cc = K.computeAll();
const p = cc.maps.par.get('CL-MC');
H.ok(!!p, 'UJ-MONEY-01: الطرف محسوب');
H.ok(Math.round(Number(p.balance)) === -500, 'UJ-MONEY-01: parties.balance (المصدر القديم) لسه زي ما هو = -٥٠٠', p && p.balance);
H.ok(Number(p.credit_available) === 300, 'UJ-MONEY-01: الرصيد الدائن المتاح على الطرف من client_credits = ٣٠٠', p && p.credit_available);
const d = K.dashboard(null, {});
H.ok(d && d.finance && Number(d.finance.client_credits) === 300, 'UJ-MONEY-01: رقم أرصدة العملاء في اللوحة بقى ٣٠٠ (كان ٥٠٠ من parties.balance)', d && d.finance && d.finance.client_credits);
H.ok(d && d.finance && Number(d.finance.client_credits) !== 500, 'UJ-MONEY-01: الرقم مش جاي من parties.balance بعد التغيير', d && d.finance && d.finance.client_credits);
H.done('الرصيد الدائن: مصدر واحد (client_credits) — ٥٠٠ ← ٣٠٠');
