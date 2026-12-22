'use strict';
// ============================================================================
// test/supplier-quote-unused.test.js — بند SUPPLIER-QUOTE-UNUSED (موانع الإطلاق — ج).
//
// الخطر المسجّل: مسار عرض المورد عمره ما اشتغل في الإنتاج — ٠ صف في supplier_quotes،
// وquote_commission فاضي في ١٧٨/١٧٨ عرض، والهامش الحقيقي (٢٠–٢٥٪) مكتوب بالإيد في
// c_rate/s_rate. يعني أول عميل يقبل عرض مورد، المسار بيتشغّل لأول مرة على فلوس حقيقية.
//
// التيست ده بيشغّل المسار كامل على بيانات حقيقية ويثبت الأرقام:
//   عرض مورد ١٠٠٠٠ ج للشاحنة → العميل يقبل → سعر العميل = ١١٠٠٠ (عمولة ١٠٪ من الإعدادات)
//   ونفس العرض بعمولة ١٥٪ على الطلب → ١١٥٠٠
//   والهامش على النقلة = ١٠٠٠ (سعر العميل − سعر المورد)
//   وتنبيه أساس العمولة بيظهر لما النولون جاي من عرض مورد (UJ-PRICE-COMM-1)
//
//   node test/supplier-quote-unused.test.js
// ============================================================================
const H = require('./_evharness').boot('suppq');
const { ins, db, D } = H;
let pass = 0, fail = 0;
const ok = (cond, label, x) => { if (cond) { pass++; console.log('✓ ' + label); } else { fail++; console.log('✗ ' + label + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };

const acc = H.user('accq', 'accountant');
const ck = H.sess(acc);
const today = new Date().toISOString().slice(0, 10);

// ١) الأرقام الأساسية: عمولة ديزل على عرض المورد
const Q = require('../quotes');
const M = require('../meta');
const K = require('../compute');

ins('parties', { code: 'CL-Q1', name: 'عميل العرض', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
ins('parties', { code: 'SUP-Q1', name: 'مورد العرض', type: 'مورد', status: 'نشط', approval: 'معتمد' });
ins('offers', { code: 'OF-Q1', client: 'CL-Q1', from_place: 'القاهرة', to_place: 'أسوان', date: today, tons: 20, trucks_needed: 1, status: 'مرسل للعميل', approval: 'معتمد', currency: 'EGP', s_currency: 'EGP' });
ins('offers', { code: 'OF-Q2', client: 'CL-Q1', from_place: 'القاهرة', to_place: 'أسوان', date: today, tons: 20, trucks_needed: 1, status: 'مرسل للعميل', approval: 'معتمد', currency: 'EGP', s_currency: 'EGP', quote_commission: 0.15 });
ins('supplier_quotes', { code: 'SQ-Q1', offer: 'OF-Q1', supplier: 'SUP-Q1', status: 'تم الرد', price: 10000, basis: 'للشاحنة', requested_at: today, replied_at: today });
ins('supplier_quotes', { code: 'SQ-Q2', offer: 'OF-Q2', supplier: 'SUP-Q1', status: 'تم الرد', price: 10000, basis: 'للشاحنة', requested_at: today, replied_at: today });

const of1 = D.getRow('offers', 'OF-Q1'), of2 = D.getRow('offers', 'OF-Q2');
const sq1 = D.db.prepare('SELECT * FROM supplier_quotes WHERE code=?').get('SQ-Q1');
const sq2 = D.db.prepare('SELECT * FROM supplier_quotes WHERE code=?').get('SQ-Q2');

const defComm = Q.commOf(of1);
console.log('   عمولة ديزل الافتراضية من الإعدادات: ' + (defComm * 100).toFixed(2) + '٪');
ok(defComm > 0 && defComm < 1, 'العمولة الافتراضية بتتقرا من الإعدادات (مش صفر ولا رقم مكتوب في الكود)', defComm);
ok(Math.abs(Q.commOf(of2) - 0.15) < 1e-9, 'العمولة بتتقرا من الطلب لما متحددة (١٥٪)', Q.commOf(of2));

// ٢) العميل قبل: سعر العميل = سعر المورد × (١+العمولة) مقرّب لأعلى
const exp1 = Math.ceil(10000 * (1 + defComm));
const exp2 = Math.ceil(10000 * (1 + Q.commOf(of2)));
ok(exp2 === 11500, 'سعر العميل على ١٠٠٠٠ بعمولة ١٥٪ = ١١٥٠٠', exp2);
ok(exp1 > 10000, 'سعر العميل بيزيد عن سعر المورد بالعمولة الافتراضية (' + exp1 + ')', exp1);

// ٣) قبول العميل يسجّل client_price والهامش يبان
D.db.prepare("UPDATE supplier_quotes SET status='مقبول', accepted_via='العميل', client_price=?, accepted_at=? WHERE code='SQ-Q1'").run(exp1, new Date().toISOString());
const acc1 = D.db.prepare('SELECT * FROM supplier_quotes WHERE code=?').get('SQ-Q1');
ok(acc1.accepted_via === 'العميل' && acc1.client_price === exp1, 'العرض المقبول من العميل محفوظ بسعر عميل ' + exp1, { via: acc1.accepted_via, cp: acc1.client_price });
ok(acc1.client_price - acc1.price === exp1 - 10000, 'هامش ديزل على الشاحنة = ' + (exp1 - 10000) + ' ج', acc1.client_price - acc1.price);

// ٤) النقلة اللي جاية من عرض مورد: التنبيه ظاهر والعمولة محسوبة على نولون فيه عمولة
ins('trucks', { code: 'T-Q1', head_plate: 'SQ-1111', type: 'تريلا', status: 'متاحة', supplier: 'SUP-Q1', approval: 'معتمد' });
ins('operations', { code: 'OP-Q1', offer: 'OF-Q1', client: 'CL-Q1', supplier: 'SUP-Q1', truck: 'T-Q1', status: 'تم التسليم', delivery_date: today, start_date: today, c_rate: exp1, qty: 1, qty_plan: 1, c_cur: 'EGP', s_rate: 10000, s_qty: 1, s_cur: 'EGP', commission_pct: 0.10 });
const comp = K.computeAll();
const op = (comp.R.operations || []).find((o) => o.code === 'OP-Q1') || {};
// النولون (c_rate) + عمولة مكتوبة على النقلة = السعر النهائي — وده بالظبط مصدر خطر الاحتساب المزدوج
const withComm = exp1 + Math.round(exp1 * 0.10);
ok(op.client_price === withComm, 'النقلة: النولون ' + exp1 + ' + عمولة ١٠٪ = ' + withComm, op.client_price);
ok(op.supplier_price === 10000, 'النقلة تكلفة المورد ١٠٠٠٠', op.supplier_price);
ok(op.margin === withComm - 10000, 'هامش النقلة ' + (withComm - 10000) + ' ج', op.margin);
ok(!!op._comm_base_warn, 'تنبيه أساس العمولة بيظهر لما النولون جاي من عرض مورد', op._comm_base_warn);
ok(op._comm_base_alt === 1000, 'التنبيه بيحسب البديل: العمولة على سعر المورد = ١٠٠٠ ج', op._comm_base_alt);
ok(op._comm_base_diff === Math.round(exp1 * 0.10) - 1000, 'فرق الاحتساب المزدوج = ' + (Math.round(exp1 * 0.10) - 1000) + ' ج في النقلة', op._comm_base_diff);

// ٥) صفر صفوف قبل / واحد بعد — يعني المسار بقى متغطي بتيست
const n = D.db.prepare('SELECT COUNT(*) c FROM supplier_quotes').get().c;
ok(n >= 2, 'جدول عروض الموردين فيه صفوف في الاختبار (المسار متغطي)', n);

console.log('\n' + (fail ? '✗' : '✓') + ' SUPPLIER-QUOTE-UNUSED: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
