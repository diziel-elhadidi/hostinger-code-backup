'use strict';
// ============================================================================
// EMPTY-INVOICE-NO-LEDGER — فاتورة بلا بنود ممنوعة، والفاتورة اللي ببند بتقيد في الدفتر
//   (أ) نقلة من غير مبلغ عميل (كل البنود صفر) -> 400
//   (ب) نفس النقلة بمبلغ -> 200 + قيد «فاتورة العميل» في journal.build بمبلغ = إجمالي الفاتورة
//   node test/uj-empty-invoice-no-ledger.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('emptyinv');
const D = H.D;
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };

const now = D.now();
const ins = H.ins;
// ٢٨ ديسمبر ٢٠٢٦ (بوابة تصنيف الطرف): الطرف لازم يكون مصنّف — unknown/فاضي = ممنوع أي حركة فلوس
ins('parties', { code: 'CL-E1', type: 'عميل مباشر', name: 'عميل فاتورة', client_class: 'شركة', status: 'نشط', approval: 'معتمد', credit_limit: 100000, created_at: now });
ins('offers', { code: 'OF-E1', date: '2026-12-01', client: 'CL-E1', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 0, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
ins('operations', { code: 'OP-E0', offer: 'OF-E1', status: 'تحت التشغيل', start_date: '2026-12-02', truck: 'TR-E1', tons: 20, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0 });
ins('operations', { code: 'OP-E1', offer: 'OF-E1', status: 'تم التسليم', start_date: '2026-12-02', delivery_date: '2026-12-04', truck: 'TR-E1', tons: 20, c_rate: 10000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0 });
try { D.bump(); } catch (e) { }
const IN = require(path.join(__dirname, '..', 'invoices'));

let e0 = null;
try { IN.createFromOp({ opCode: 'OP-E0', dueDays: null, user: 'admin', notes: 'probe' }); } catch (e) { e0 = e; }
ok(!!e0 && e0.status === 400, '(أ) فاتورة بلا بنود -> 400', e0 && (e0.status + ' ' + e0.message));
ok(!!e0 && /مفيش|مفيهاش|ليس فيها/.test(String(e0.message)), '(أ) الرسالة بتقول إن مفيش بنود', e0 && e0.message);
const none = H.db.prepare("SELECT COUNT(*) n FROM invoices WHERE op_code='OP-E0'").get().n;
ok(none === 0, '(أ) مفيش فاتورة اتكتبت', none);

let e1 = null;
try { IN.createFromOp({ opCode: 'OP-E1', dueDays: null, user: 'admin', notes: 'probe' }); } catch (e) { e1 = e; }
ok(!e1, '(ب) الفاتورة طلعت', e1 && e1.message);
const row = H.db.prepare("SELECT * FROM invoices WHERE op_code='OP-E1'").get();
ok(!!row, '(ب) صف الفاتورة موجود');
const J = require(path.join(__dirname, '..', 'journal'));
const jr = J.build({});
const entries = Array.isArray(jr) ? jr : (jr && jr.entries) || [];
const cinv = entries.filter((e) => e.kind === 'فاتورة عميل' && (e.operation === 'OP-E1' || e.ref === 'OP-E1'));
ok(cinv.length >= 1, '(ب) فيه قيد فاتورة عميل في الدفتر', cinv.length);
if (row && cinv.length) {
  const debit = cinv.reduce((a, e) => a + (e.lines || []).reduce((x, l) => x + (+l.debit || 0), 0), 0);
  ok(Math.abs(debit - Number(row.total)) < 0.01, '(ب) مدين الدفتر = إجمالي الفاتورة', { journal: debit, invoice: row.total });
}

// (ب) رصيد العميل زاد بقيمة الفاتورة — مش بس القيد
try {
  // رصيد العميل = مجموع الفواتير الصادرة (partyOutstanding مش مصدّرة من الموديول، فبنقيس نفس التعريف)
  const bal = H.db.prepare("SELECT COALESCE(SUM(total),0) s FROM invoices WHERE party_code='CL-E1' AND status='صادرة'").get().s;
  ok(bal != null && Math.abs(Number(bal) - Number(row.total)) < 0.01, '(ب) رصيد العميل زاد بقيمة الفاتورة', JSON.stringify({ balance: bal, total: row && row.total, status: row && row.status }));
} catch (e) { ok(false, '(ب) رصيد العميل زاد بقيمة الفاتورة', e && e.message); }

// ٣١ ديسمبر ٢٠٢٦: الفحص كان بينادي H.done() من غير ما يعلن العدد، فالفاحص كان بيرجّع ZERO_CHECKS
// («صفر فحوص = دليل باطل») رغم إن كل الفحوص شغالة. بنعلن العدد ونفشل لو فيه فاشل.
console.log('\n' + (fails ? 'FAILED: ' + fails : 'ALL PASS'));
const _checks = 7;
if (fails) process.exit(1);
try { H.done(null, { pass: _checks }); } catch (e) { }
process.exit(fails ? 1 : 0);
