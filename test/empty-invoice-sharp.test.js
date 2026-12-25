'use strict';
// test/empty-invoice-sharp.test.js — EMPTY-INVOICE (دليل أحدّ)
// قرار main ٢٢ ديسمبر: الفاتورة الصادرة حدث محاسبي (بتتقيد في الدفتر)، فمينفعش تطلع على سعر
// لسه بانتظار الموافقة الإدارية — وإلا الدفتر يعترف بمستحق غير معتمد.
// الأب: 1ac3715^ (بتصدر عادي) · البناء: 1ac3715.
const path = require('node:path');
const H = require('./_evharness').boot('emptyinvsharp');
const D = H.D;
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } else console.log('✓ ' + l); };
const now = D.now();
const ins = H.ins;

ins('parties', { code: 'CL-S1', type: 'عميل مباشر', name: 'عميل فاتورة', status: 'نشط', approval: 'معتمد', credit_limit: 100000, created_at: now });
ins('offers', { code: 'OF-S1', date: '2026-12-01', client: 'CL-S1', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 0, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
// نقلة سعرها لسه بانتظار الموافقة الإدارية
ins('operations', { code: 'OP-S-PEND', offer: 'OF-S1', status: 'تحت التشغيل', start_date: '2026-12-02', truck: 'TR-S1', tons: 20, c_rate: 10000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'بانتظار الموافقة', is_test: 0 });
// نقلة معتمدة — للمقارنة
ins('operations', { code: 'OP-S-OK', offer: 'OF-S1', status: 'تحت التشغيل', start_date: '2026-12-02', truck: 'TR-S1', tons: 20, c_rate: 10000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0 });
try { D.bump(); } catch (e) {}
const IN = require(path.join(__dirname, '..', 'invoices'));

let e = null;
try { IN.createFromOp({ opCode: 'OP-S-PEND', dueDays: null, user: 'admin', notes: 'probe' }); } catch (err) { e = err; }
ok(!!e && e.status === 400, 'فاتورة على سعر غير معتمد = ٤٠٠', e && (e.status + ' ' + e.message));
ok(!!e && e.code === 'INVOICE_PRICE_NOT_APPROVED', 'الكود INVOICE_PRICE_NOT_APPROVED', e && e.code);
const n = H.db.prepare("SELECT COUNT(*) n FROM invoices WHERE op_code='OP-S-PEND'").get().n;
ok(Number(n) === 0, 'مفيش صف فاتورة اتكتب على سعر غير معتمد', n);

let e2 = null;
try { IN.createFromOp({ opCode: 'OP-S-OK', dueDays: null, user: 'admin', notes: 'probe' }); } catch (err) { e2 = err; }
ok(!e2, 'النقلة المعتمدة بتصدر عادي (الحارس مش بيمنع الكل)', e2 && e2.message);

console.log('\nEMPTY-INVOICE: ' + (fails ? 'FAILED ' + fails : 'ALL PASS'));
try { H.done(); } catch (e3) {}
process.exit(fails ? 1 : 0);
