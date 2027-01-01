'use strict';
// UJ-PRICE-COMM-1 — حارس أساس العمولة: عمولة على نولون جاي من عرض مورد قبله العميل لازم تنبيه + فرق محسوب
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PRICE-COMM-1');
const D = N.bootDb();
const K = N.req('compute');
N.ins(D, 'parties', { code: 'CL-C1', name: 'عميل عمولة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
N.ins(D, 'parties', { code: 'SP-C1', name: 'مورد عمولة', type: 'مورد', status: 'نشط', approval: 'معتمد' });
N.ins(D, 'offers', { code: 'OF-C1', client: 'CL-C1', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price: 1100, trucks_needed: 1, currency: 'EGP', is_test: 0 });
N.ins(D, 'supplier_quotes', { code: 'SQ-C1', offer: 'OF-C1', supplier: 'SP-C1', price: 1000, basis: 'للنقلة', status: 'مقبول', accepted_via: 'العميل', client_price: 1100, trucks: 1, take: 1 });
N.ins(D, 'operations', { code: 'OP-C1', offer: 'OF-C1', client: 'CL-C1', supplier: 'SP-C1', status: 'جاري التنفيذ', c_rate: 1100, s_rate: 1000, qty: 1, calc: 'مقطوع', commission_pct: 0.1, is_test: 0 });
const c = K.computeAll();
const op = (c.R.operations || []).find((x) => x.code === 'OP-C1');
N.ok(!!op, 'النقلة اتقريت في الحساب', !!op);
// ٢٨ ديسمبر ٢٠٢٦ (قاعدة محمد عبر main ٣:٣٢م): العمولة = P − العربية − الوكيل − التأمين = الباقي، مش نسبة.
//   ⇒ ١١٠٠ − ١٠٠٠ − ٢٠ (وكيل ٢٪ × نصيب العربية ١٠٠٠) = ٨٠. وتنبيه «العمولة جوه العمولة» بقى بلا معنى: مفيش أساس نسبة يضخّمها.
N.ok(op.commission_amt === 52.5, 'العمولة = ٨٪ × B ١٬٢٥٠ − الإداري − نصيبها من الفصال = ٥٢٫٥ (M-436)', op && op.commission_amt);
N.ok(!!op._comm_base_warn, 'تنبيه أساس العمولة لسه ظاهر (مقارنة عرض المورد مقابل النولون)', op && op._comm_base_warn);
N.ok(op._comm_base_alt === 100, 'العمولة لو أساسها سعر الوكيل ١٠٠٠ = ١٠٠', op && op._comm_base_alt);
N.ok(op._comm_base_diff === -47.5, 'الفرق بقى −٤٧٫٥ (العمولة ٥٢٫٥ مقابل ١٠٠)', op && op._comm_base_diff);
N.ins(D, 'offers', { code: 'OF-C2', client: 'CL-C1', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price: 1000, trucks_needed: 1, currency: 'EGP', is_test: 0 });
N.ins(D, 'operations', { code: 'OP-C2', offer: 'OF-C2', client: 'CL-C1', status: 'جاري التنفيذ', c_rate: 1000, s_rate: 900, qty: 1, calc: 'مقطوع', commission_pct: 0.1, is_test: 0 });
if (D.bump) D.bump();
const c2 = K.computeAll();
const op2 = (c2.R.operations || []).find((x) => x.code === 'OP-C2');
N.ok(op2 && op2._comm_base_warn == null, 'نقلة من غير عرض مورد مقبول مفيش تنبيه', op2 && op2._comm_base_warn);
N.done();
