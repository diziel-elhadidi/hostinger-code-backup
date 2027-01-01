'use strict';
// ============================================================================
// test/uj-price-commission-once.test.js — UJ-PRICE-COMM-1
//   «العمولة بتتحسب مرة واحدة ولا مرتين؟»
//   المسار الحقيقي: عرض مورد ١٠٠٠ + هامش ديزل ١٠٪ → العميل بيدفع ١١٠٠ (مرة واحدة).
//   الحارس: عمولة الشريك التجاري المكتوبة على النقلة (commission_pct) أساسها نولون العميل،
//   ولو النولون ده جاي من عرض مورد قبله العميل فأساسه فيه هامش أصلًا → تنبيه _comm_base_warn
//   ومعه المبلغ لو كان الأساس سعر الوكيل (_comm_base_alt / _comm_base_diff).
//   التيست بيفشل على الكود القديم في الحالة ٣ (مفيش تنبيه = صفر حماية).
//   node test/uj-price-commission-once.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const DIR = process.env.DZ_COMMONCE_DATA || path.join(os.tmpdir(), 'dz-test-commonce');
if (!process.env.DZ_COMMONCE_DATA) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, '.drill'), ''); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';

const D = require('../db');
const K = require('../compute');
const QT = require('../quotes');
const M = require('../meta');

const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const r2 = (v) => Math.round(v * 100) / 100;
const opOf = (code) => { const c = K.computeAll(); return (c.R.operations || []).find((x) => x.code === code); };

ins('parties', { code: 'CL-C1', name: 'عميل العمولة', type: 'عميل' });
ins('parties', { code: 'SP-C1', name: 'مورد العمولة', type: 'مورد' });
ins('offers', { code: 'OF-C1', client: 'CL-C1', currency: 'جنيه', s_currency: 'جنيه', tons: 30, trucks_needed: 1, calc: M.CALC_LUMP, quote_commission: 0.10, status: 'تم الاتفاق', from_place: 'أ', to_place: 'ب', start_date: '2026-12-22' });

// ---- ١) السلسلة الحقيقية: ١٠٠٠ سعر الوكيل + ١٠٪ = ١١٠٠ ----
const f = D.getRow('offers', 'OF-C1');
const comm = QT.commOf(f);
const cp = Math.ceil(r2(1000 * (1 + comm)));   // نفس معادلة clientPrice في quotes.js:56
ins('supplier_quotes', { code: 'SPQ-C1', offer: 'OF-C1', supplier: 'SP-C1', status: QT.ST.accepted, price: 1000, basis: 'للنقلة', trucks: 1, accepted_via: 'العميل', client_price: cp, commission_pct: comm, accepted_at: D.now(), confirm_at: D.now() });
const q = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='SPQ-C1'").get();
const rt = QT.opRates(f, q, M.CALC_LUMP, 1);
ins('operations', { code: 'OP-C1', offer: 'OF-C1', client: 'CL-C1', supplier: 'SP-C1', supplier_snap: 'SP-C1', status: 'جاري التنفيذ', calc: M.CALC_LUMP, qty_plan: 1, c_rate: rt.c_rate, s_rate: rt.s_rate, c_cur: 'جنيه', s_cur: 'جنيه', start_date: '2026-12-22' });
D.bump();

ok(comm === 0.10, '١أ) عمولة الطلب ١٠٪ (من العرض، مش من الإعدادات)', comm);
ok(cp === 1100, '١ب) سعر العميل للشاحنة = ١٠٠٠ × ١.١٠ = ١١٠٠', cp);
ok(rt.c_rate === 1100 && rt.s_rate === 1000, '١ج) نولون العميل ١١٠٠ ونولون الوكيل ١٠٠٠', { c: rt.c_rate, s: rt.s_rate });

const a = opOf('OP-C1');
ok(a && a.client_price === 1100, '١د) client_price النهائي = ١١٠٠ (العمولة جوّاه مرة واحدة)', a && a.client_price);
ok(a && a.client_price_source === 'agreed_offer', '١ح) المصدر مسجّل agreed_offer (سعر العرض المقبول مقدّس)', a && a.client_price_source);
// ٢٨ ديسمبر ٢٠٢٦ (قاعدة محمد عبر main ٣:٣٢م): العمولة = P − العربية − الوكيل − التأمين = الباقي، مش نسبة.
// ١١٠٠ − ١٠٠٠ − ٢٠ (وكيل ٢٪ × نصيب العربية) = ٨٠. الـ٧٪ القديمة اتلغت.
ok(a && a.commission_amt === 52.5, '١هـ) commission_amt = ٥٢٫٥ (٨٪ × B − الإداري − نصيبها من الفصال)', a && a.commission_amt);
ok(a && a.margin === 100, '١و) الهامش = ١٠٠ = الـ١٠٪ بالظبط، مش ٢١٠', a && a.margin);
ok(a && a.client_price !== 1210, '١ز) مفيش ١٢١٠ (ده اللي هيحصل لو العمولة اتضافت تاني)');

// ---- ٢) القيمة محفوظة على عرض المورد بس، مش على النقلة ----
const opRow = D.db.prepare("SELECT commission_pct, commission FROM operations WHERE code='OP-C1'").get();
ok(opRow && (opRow.commission_pct == null || opRow.commission_pct === 0), '٢) commission_pct على النقلة فاضي — مفيش نسخ تلقائي من العرض', opRow && opRow.commission_pct);
const qRow = D.db.prepare("SELECT commission_pct FROM supplier_quotes WHERE code='SPQ-C1'").get();
ok(qRow && qRow.commission_pct === 0.10, '٢) العمولة محفوظة على عرض المورد نفسه', qRow && qRow.commission_pct);

// ---- ٣) الحالة الخطر: حد كتب نسبة عمولة على النقلة اللي نولونها جاي من عرض مورد ----
D.db.prepare("UPDATE operations SET commission_pct=0.10 WHERE code='OP-C1'").run(); D.bump();
const b = opOf('OP-C1');
ok(b && b.commission_amt === 52.5, '٣أ) العمولة = ٥٢٫٥ مهما كانت النسبة المكتوبة', b && b.commission_amt);
ok(b && b.client_price === 1100, '٣ب) client_price لسه ١٬١٠٠ — السعر المتفق ما بيتغيّرش بالعمولة', b && b.client_price);
ok(!!(b && b._comm_base_warn), '٣ج) تنبيه _comm_base_warn ظاهر على النقلة', b && b._comm_base_warn);
ok(b && b._comm_base_alt === 100, '٣د) المبلغ لو كان الأساس سعر الوكيل: ١٠٠٠ × ١٠٪ = ١٠٠', b && b._comm_base_alt);
ok(b && b._comm_base_diff === -47.5, '٣هـ) الفرق = −٤٧٫٥ (٥٢٫٥ مقابل ١٠٠)', b && b._comm_base_diff);

// ---- ٤) نقلة عادية (نولون مكتوب بالإيد، مفيش عرض مورد): التنبيه ميظهرش، والسعر المكتوب ما بيتغيّرش ----
ins('operations', { code: 'OP-C2', client: 'CL-C1', supplier: 'SP-C1', status: 'جاري التنفيذ', calc: M.CALC_LUMP, qty_plan: 1, c_rate: 15000, s_rate: 12000, c_cur: 'جنيه', s_cur: 'جنيه', start_date: '2026-12-22', commission_pct: 0.10 });
D.bump();
const d = opOf('OP-C2');
// العمولة = الباقي بعد العربية والتأمين والوكيل ⇒ ٨١٠ (مش ١٠٪ = ١٥٠٠)
ok(d && d.commission_amt === 774, '٤أ) العمولة على نقلة عادية = ٧٧٤ (٨٪ × B − الإداري − نصيبها من الفصال)', d && d.commission_amt);
ok(d && d.client_price === 15000, '٤ب) client_price = ١٥٬٠٠٠ بالحرف (السعر المكتوب بإيد ما بيتغيّرش — قرار main ٤:٤٢)', d && d.client_price);
ok(!(d && d._comm_base_warn), '٤ج) مفيش تنبيه — التنبيه للحالة اللي أساسها فيه هامش بس', d && d._comm_base_warn);

// ---- ٥) نقلة بدون عرض وبدون سعر مكتوب: المكوّنات بتبني سعر العميل ----
// (قرار main ٢٨ ديسمبر: المكوّنات بتبني لما مفيش سعر متفق عليه ولا مكتوب)
const CP = require('../clientprice');
const comp = CP.buildPrice({ qty: 30, s_rate: 1600, road: 500, extras: 1000 }, { operation: 'OP-C5', client: 'CL-C1' });
ok(comp.source === 'components', '٥أ) مفيش سعر متفق عليه ولا مكتوب ⇒ المصدر components', comp.source);
// ٢٨ ديسمبر (b0e32801): مقام الـgross-up بيشيل الوكيل كمان (١ − الهامش − الوكيل) عشان العربية تاخد سعرها بالظبط
// ⇒ السعر ٦٣٬٧٣١٫٢٥ والهامش ١١٬٤٧١٫٦٣. التسعير ماتغيّرش تاني بعد كده.
// ١ يناير ٢٠٢٧ (نموذج محمد): النولون = ٤٨٬٠٠٠ ÷ ٠٫٨ = ٦٠٬٠٠٠ · الإداري ٣٪ سطر (١٬٨٠٠) · صافي ديزل = ٨٪ − ٣٪ = ٥٪ = ٣٬٠٠٠.
//   التوقع القديم (٦٣٬٧٣١٫٢٥ و١١٬٤٧١٫٦٣) كان الإداري جوّه المقام والعمولة ١٨٪.
ok(comp.client_price === 61800 && comp.commission === 3240, '٥ب) النولون ٦١٬٨٠٠ وصافي ديزل ٣٬٢٤٠ (٨٪ × B + فرق الوكيل − الإداري)', { c: comp.commission, p: comp.client_price });
// وعاء الضريبة = T (قرار وكيل ١ يناير ٢٠٢٧): الإداري ٣٪ × ٦٠٬٠٠٠ = ١٬٨٠٠ سطر عرض **جوّه** T، مابيزودش الإجمالي.
ok(comp.admin === 1800 && comp.admin_included_in_price === true, '٥ب) الإداري ١٬٨٠٠ سطر تفصيل جوّه T (مش ١٬٨٠٩ فوقه)', { a: comp.admin, inc: comp.admin_included_in_price });
ok(comp.invoice_before_vat === 61800, '٥ب) إجمالي العميل قبل الضريبة = ٦١٬٨٠٠ (T — الإداري جوّه)', comp.invoice_before_vat);
// ١ يناير ٢٠٢٧ (قرار محمد): التأمين شغال هنا — الاحتياطي ١٣٪. (قفل الفاتورة مع التأمين المقفول متغطي في MONEY-MODEL-ADMIN-LINE.)
ok(comp.insurance_reserve === 7800, '٥د) التأمين شغال ⇒ احتياطي ١٣٪ × B ٦٠٬٠٠٠ = ٧٬٨٠٠', comp.insurance_reserve);

ok(comp.agreed_price === null && comp.hand_price === null, '٥ج) مفيش سعر متفق ولا مكتوب في النتيجة', { a: comp.agreed_price, h: comp.hand_price });

console.log(fails ? `\n${fails} فشل` : '\nكله نجح');
process.exit(fails ? 1 : 0);
