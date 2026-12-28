'use strict';
// ============================================================================
// test/client-price-function.test.js — الدالة الواحدة لبناء سعر العميل (clientprice.js)
//
// قرار محمد 282112447: دالة واحدة، وكل مكوّن له: افتراضي في الإعدادات · تجاوز لكل عميل · تجاوز لكل نقلة.
// المرجع: نفس النقلة اللي في تقرير ٢٨ ديسمبر —
//   مورد ٤٨٬٠٠٠ (٣٠ طن × ١٦٠٠) · طريق ٥٠٠ · عطلات ٠ · تحميل ٠ · عمولة ٢٠٪ على المورد ٩٬٦٠٠ ·
//   تأمين ١٬٥٠٠ · إداري ٣٪ · ضريبة ١٤٪.
//
//   node test/client-price-function.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-clientprice-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

const D = require(path.join(ROOT, 'db'));
const CP = require(path.join(ROOT, 'clientprice'));

const REF = { qty: 30, s_rate: 1600, road: 500, detention: 0, loading: 0, insurance: 1500, commission_pct: 0.20, admin_pct: 0.03, vat_rate: 0.14 };

// ---------------------------------------------------------------------------
// ١) المعادلة على النقلة المرجعية — التأمين مدفون (قرار ٢١ ديسمبر) ونصيب المالك بالسلوك الحالي
// ---------------------------------------------------------------------------
const p1 = CP.buildPrice(REF, { operation: 'OP-REF', client: 'CL-REF' });
ok(p1.ok === true, '(١) الدالة حسبت النقلة المرجعية', p1.warnings);
ok(p1.supplier_price === 48000, '(١) سعر المورد ٤٨٬٠٠٠', p1.supplier_price);
ok(p1.commission === 9600, '(١) عمولة ديزل ٢٠٪ × سعر المورد = ٩٬٦٠٠', p1.commission);
ok(p1.client_price === 58100, '(١) سعر العميل قبل الإداري = ٤٨٬٠٠٠ + ٥٠٠ + ٩٬٦٠٠ = ٥٨٬١٠٠', p1.client_price);
ok(p1.admin === 1743, '(١) الإداري ٣٪ = ١٬٧٤٣', p1.admin);
ok(p1.invoice_before_vat === 59843, '(١) الفاتورة قبل الضريبة = ٥٩٬٨٤٣', p1.invoice_before_vat);
ok(p1.vat === 8344, '(١) الضريبة ١٤٪ على (٥٨٬١٠٠ + تأمين ١٬٥٠٠) = ٨٬٣٤٤', p1.vat);
ok(p1.total === 68187, '(١) إجمالي اللي العميل بيدفعه = ٦٨٬١٨٧', p1.total);
const sum8 = r2(p1.supplier_price + p1.components[1].value + p1.components[2].value + p1.components[3].value + p1.commission + p1.admin + p1.vat + (p1.insurance_mode === 'line' ? p1.components[5].value : 0));
ok(sum8 === p1.total, '(١) المعادلة بتقفل: مجموع المكوّنات = الإجمالي', { sum8, total: p1.total });
ok(p1.owner_take === 48500 && p1.owner_share === 'price_minus_commission', '(١) نصيب المالك بالسلوك الحالي = ٤٨٬٥٠٠ (سعر العميل − العمولة)', { take: p1.owner_take, mode: p1.owner_share });

// ---------------------------------------------------------------------------
// ٢) التأمين كمعامل: سطر صريح بدل مدفون
// ---------------------------------------------------------------------------
const p2 = CP.buildPrice(REF, { operation: 'OP-REF', client: 'CL-REF', insurance_mode: 'line' });
ok(p2.client_price === 59600, '(٢) التأمين سطر صريح: سعر العميل = ٥٩٬٦٠٠', p2.client_price);
ok(p2.invoice_before_vat === 61388 && p2.vat === 8554 && p2.total === 69942, '(٢) الفاتورة ٦١٬٣٨٨ · الضريبة ٨٬٥٥٤ · الإجمالي ٦٩٬٩٤٢', { i: p2.invoice_before_vat, v: p2.vat, t: p2.total });
ok(p2.components.find((c) => c.key === 'insurance').mode === 'line', '(٢) وضع التأمين ظاهر في المكوّن', p2.components.find((c) => c.key === 'insurance'));

// ---------------------------------------------------------------------------
// ٣) نصيب المالك كمعامل
// ---------------------------------------------------------------------------
const p3 = CP.buildPrice(REF, { operation: 'OP-REF', client: 'CL-REF', owner_share: 'supplier_price' });
ok(p3.owner_take === 48000, '(٣) نصيب المالك = سعر المورد بالظبط ٤٨٬٠٠٠', p3.owner_take);
ok(p3.total === p1.total, '(٣) تغيير نصيب المالك مابيغيّرش سعر العميل', { a: p3.total, b: p1.total });

// ---------------------------------------------------------------------------
// ٤) المستوى الأول: افتراضي في الإعدادات
// ---------------------------------------------------------------------------
CP.setDefaults({ commission_pct: 0.15 }, { username: 'owner' });
const p4 = CP.buildPrice({ qty: 30, s_rate: 1600, road: 500, insurance: 1500, admin_pct: 0.03, vat_rate: 0.14 }, { operation: 'OP-REF', client: 'CL-REF' });
ok(p4.commission === 7200 && p4.components.find((c) => c.key === 'commission').source === 'settings', '(٤) افتراضي الإعدادات: ١٥٪ × ٤٨٬٠٠٠ = ٧٬٢٠٠ ومصدره settings', { c: p4.commission, s: p4.components.find((x) => x.key === 'commission').source });

// ---------------------------------------------------------------------------
// ٥) المستوى التاني: تجاوز لكل عميل
// ---------------------------------------------------------------------------
CP.setOverride('client', 'CL-REF', 'commission_pct', 0.10, 'سياسة سعر العميل', { username: 'owner' });
const p5 = CP.buildPrice({ qty: 30, s_rate: 1600, road: 500, insurance: 1500, admin_pct: 0.03, vat_rate: 0.14 }, { operation: 'OP-REF', client: 'CL-REF' });
ok(p5.commission === 4800 && p5.components.find((c) => c.key === 'commission').source === 'client', '(٥) تجاوز العميل: ١٠٪ × ٤٨٬٠٠٠ = ٤٬٨٠٠ ومصدره client', { c: p5.commission, s: p5.components.find((x) => x.key === 'commission').source });
const p5b = CP.buildPrice({ qty: 30, s_rate: 1600, road: 500, insurance: 1500, admin_pct: 0.03, vat_rate: 0.14 }, { operation: 'OP-OTHER', client: 'CL-OTHER' });
ok(p5b.commission === 7200 && p5b.components.find((c) => c.key === 'commission').source === 'settings', '(٥) عميل تاني مابيتأثرش بتجاوز العميل ده', p5b.commission);

// ---------------------------------------------------------------------------
// ٦) المستوى التالت: تجاوز لكل نقلة (فوق العميل وفوق الإعدادات)
// ---------------------------------------------------------------------------
CP.setOverride('trip', 'OP-REF', 'commission_pct', 0.05, 'اتفاق خاص على النقلة', { username: 'owner' });
CP.setOverride('trip', 'OP-REF', 'road', 900, 'رسوم طريق فعلية', { username: 'owner' });
const p6 = CP.buildPrice({ qty: 30, s_rate: 1600, road: 500, insurance: 1500, admin_pct: 0.03, vat_rate: 0.14 }, { operation: 'OP-REF', client: 'CL-REF' });
ok(p6.commission === 2400 && p6.components.find((c) => c.key === 'commission').source === 'trip', '(٦) تجاوز النقلة: ٥٪ × ٤٨٬٠٠٠ = ٢٬٤٠٠ ومصدره trip', p6.commission);
ok(p6.components.find((c) => c.key === 'road').value === 900, '(٦) تجاوز الطريق على النقلة = ٩٠٠ فوق مدخل النقلة ٥٠٠', p6.components.find((c) => c.key === 'road'));
ok(p6.client_price === 48000 + 900 + 2400, '(٦) سعر العميل بالاتنين: ٥١٬٣٠٠', p6.client_price);
const p6b = CP.buildPrice({ qty: 30, s_rate: 1600, road: 500, insurance: 1500, admin_pct: 0.03, vat_rate: 0.14 }, { operation: 'OP-OTHER', client: 'CL-REF' });
ok(p6b.commission === 4800, '(٦) نقلة تانية لنفس العميل لسه على تجاوز العميل (٤٬٨٠٠)', p6b.commission);

// شيل التجاوزات والرجوع للمستوى اللي تحته
CP.clearOverride('trip', 'OP-REF', 'commission_pct', { username: 'owner' });
const p7 = CP.buildPrice({ qty: 30, s_rate: 1600, road: 500, insurance: 1500, admin_pct: 0.03, vat_rate: 0.14 }, { operation: 'OP-REF', client: 'CL-REF' });
ok(p7.commission === 4800 && p7.components.find((c) => c.key === 'commission').source === 'client', '(٦) بعد شيل تجاوز النقلة رجع لتجاوز العميل (٤٬٨٠٠)', p7.commission);

// ---------------------------------------------------------------------------
// ٧) مفيش سكوت: سعر مورد ناقص ومصاريف تحميل بدون مصدر
// ---------------------------------------------------------------------------
const p8 = CP.buildPrice({ qty: 0, road: 100 }, { operation: 'OP-EMPTY', client: 'CL-EMPTY' });
ok(p8.ok === false, '(٧) من غير سعر مورد الدالة بترجّع ok=false', p8.ok);
ok(p8.warnings.some((w) => /سعر المورد/.test(w)), '(٧) تحذير صريح: سعر المورد مش مسجّل', p8.warnings);
ok(p8.warnings.some((w) => /مصاريف التحميل/.test(w)), '(٧) تحذير صريح: مصاريف التحميل مالهاش مصدر — مش بتختفي', p8.warnings);
ok(p8.components.find((c) => c.key === 'loading').value === 0, '(٧) التحميل دخل صفر صريح', p8.components.find((c) => c.key === 'loading'));

// ---------------------------------------------------------------------------
// ٨) التدقيق: كل تعديل متسجل باسم اللي عمله
// ---------------------------------------------------------------------------
let aud = null; try { aud = D.db.prepare("SELECT \"user\", action, code, detail FROM audit WHERE action='price_component_set' ORDER BY id DESC LIMIT 1").get(); } catch (e) { aud = null; }
ok(!!aud && aud.user === 'owner' && /commission_pct|road/.test(String(aud.detail)), '(٨) تعديل المكوّن في سجل التدقيق باسم صاحبه', aud && { u: aud.user, d: String(aud.detail).slice(0, 80) });

// ---------------------------------------------------------------------------
// ٩) المحوّل من نقلة محسوبة (compute) — قياس الفرق بين الدالة والمسار الحالي
//    مش ربط: الفرق لازم يبان بالأرقام قبل ما أي مسار يتغيّر.
// ---------------------------------------------------------------------------
const EQOP2 = 'CP-ADAPT-1';
try { D.db.prepare('INSERT OR REPLACE INTO operations(code,status,start_date,c_rate,s_rate,tons,c_cur,s_cur,calc,qty_plan,c_overnight,c_road,commission_pct,ins_price,c_vat,c_class,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)').run(EQOP2, 'تم التسليم', '2026-12-28', 2000, 1600, 30, 'جنيه', 'جنيه', 'بالطن', 30, 1000, 500, 0.20, 1500, 'نعم', 'مقاول'); } catch (e) { console.log('  (إدخال نقلة المحوّل: ' + e.message + ')'); }
const C2 = require(path.join(ROOT, 'compute')).computeAll(); const ao = C2.maps.ops.get(EQOP2);
ok(!!ao, '(٩) نقلة المحوّل اتحسبت');
if (ao) {
  const built = CP.fromOperation(ao, {});
  ok(built.supplier_price === 48000 && built.commission === 9600, '(٩) المحوّل بياخد نفس مدخلات النقلة: مورد ٤٨٬٠٠٠ وعمولة ٩٬٦٠٠', { s: built.supplier_price, c: built.commission });
  const gapFare = r2(ao.client_price - built.client_price);
  ok(gapFare === 13000, '(٩) الفرق بين سعر العميل الحالي والدالة = ١٣٬٠٠٠ (فرق النولون ١٢٬٠٠٠ + بياتات ١٬٠٠٠) — ده اللي الربط هيغيّره', gapFare);
  const curTotal = r2(require(path.join(ROOT, 'invoices')).linesFor(ao).subtotal + ao.c_vat_amt);
  ok(r2(curTotal - built.total) === 14877, '(٩) فرق الإجمالي المدفوع = ١٤٬٨٧٧ (المسار الحالي ٨٣٬٠٦٤ مقابل الدالة ٦٨٬١٨٧)', { cur: curTotal, fn: built.total });
}

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
