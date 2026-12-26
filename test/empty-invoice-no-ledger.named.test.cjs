'use strict';
// ============================================================================
// EMPTY-INVOICE-NO-LEDGER — مفيش فاتورة بلا بنود، ومفيش فاتورة على سعر غير معتمد
//   الفاتورة الصادرة حدث محاسبي (بتتقيد في الدفتر)، فمينفعش تطلع بصفر ولا على سعر
//   لسه بانتظار الموافقة الإدارية — وإلا الدفتر يعترف بمستحق غير معتمد.
//   التيست بينادي نفس مسار الإصدار اللي الشاشة بتناديه (invoices.createFromOp).
//   الأب: 1ac37152^ · الإصلاح: 1ac37152
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('empty-inv-named');
const D = H.D;
const CODE = 'EMPTY-INVOICE-NO-LEDGER';
let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};

const now = D.now();
H.ins('parties', { code: 'CL-E1', type: 'عميل مباشر', name: 'عميل فاتورة', status: 'نشط', approval: 'معتمد', credit_limit: 100000, created_at: now });
H.ins('offers', { code: 'OF-E1', date: '2026-12-01', client: 'CL-E1', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 0, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
H.ins('operations', { code: 'OP-E0', offer: 'OF-E1', status: 'تحت التشغيل', start_date: '2026-12-02', truck: 'TR-E1', tons: 20, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0 });
H.ins('operations', { code: 'OP-E1', offer: 'OF-E1', status: 'تم التسليم', start_date: '2026-12-02', delivery_date: '2026-12-04', truck: 'TR-E1', tons: 20, c_rate: 10000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0 });
H.ins('operations', { code: 'OP-E2', offer: 'OF-E1', status: 'تم التسليم', start_date: '2026-12-02', delivery_date: '2026-12-04', truck: 'TR-E1', tons: 20, c_rate: 12000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'بانتظار الموافقة', is_test: 0 });
try { D.bump(); } catch (e) {}
const IN = require(path.join(__dirname, '..', 'invoices'));

let e0 = null;
try { IN.createFromOp({ opCode: 'OP-E0', dueDays: null, user: 'admin', notes: 'probe' }); } catch (e) { e0 = e; }
ok(!!e0 && e0.status === 400, 'فاتورة بلا بنود مرفوضة 400', e0 && (e0.status + ' ' + e0.message));
const none0 = D.db.prepare("SELECT COUNT(*) n FROM invoices WHERE op_code='OP-E0'").get().n;
ok(Number(none0) === 0, 'مفيش صف فاتورة اتكتب للنقلة الفاضية', none0);

let e2 = null;
try { IN.createFromOp({ opCode: 'OP-E2', dueDays: null, user: 'admin', notes: 'probe' }); } catch (e) { e2 = e; }
ok(!!e2 && e2.status === 400 && String(e2.code || '') === 'INVOICE_PRICE_NOT_APPROVED', 'فاتورة على سعر غير معتمد مرفوضة بالكود الصح', e2 && (e2.status + ' ' + e2.code + ' ' + e2.message));
const none2 = D.db.prepare("SELECT COUNT(*) n FROM invoices WHERE op_code='OP-E2'").get().n;
ok(Number(none2) === 0, 'مفيش فاتورة اتكتبت على سعر غير معتمد', none2);

let e1 = null;
try { IN.createFromOp({ opCode: 'OP-E1', dueDays: null, user: 'admin', notes: 'probe' }); } catch (e) { e1 = e; }
ok(!e1, 'النقلة المعتمدة بمبلغ: الفاتورة طلعت', e1 && e1.message);
const row = D.db.prepare("SELECT * FROM invoices WHERE op_code='OP-E1'").get();
ok(!!row && Number(row.total) > 0, 'الفاتورة اتكتبت بإجماليها', row && JSON.stringify({ total: row.total, status: row.status }));

H.done(null, { pass, fail });
