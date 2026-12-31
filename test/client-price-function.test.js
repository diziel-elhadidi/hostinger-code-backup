'use strict';
// ============================================================================
// test/client-price-function.test.js — الدالة الواحدة لبناء سعر العميل (clientprice.js)
//
// قرار محمد 282112447: دالة واحدة، وكل مكوّن له: افتراضي في الإعدادات · تجاوز لكل عميل · تجاوز لكل نقلة.
// قرار محمد 282143390 (٢٨ ديسمبر): المالك بياخد سعر المورد بالظبط · التأمين مدفون · وأربع مكوّنات بمتحمّل
//   (مصاريف تحميل/تفريغ · عطلة تحميل/تفريغ) وكل واحد «على مين»: العميل / المالك / ديزل.
//   وأرقامه المرجعية: عميل ٧١٬٩٥٥ · مورد ٤٩٬٥٠٠ · تأمين ١٬٥٠٠ · ضريبة ١٠٬٠٧٤ · ديزل+الوكيل ١٠٬٨٨١.
//
//  ٣١ ديسمبر ٢٠٢٦ — موديل (ب) owner-net-80 (قرار محمد عبر main): المالك ٨٠٪ من سعر المورد دايمًا ·
//  التأمين ١٣٪ من سعر المورد · الوكيل ٢٪ من سعر المورد · الإداري ٣٪ فوق سعر العميل · ديزل = الباقي.
//  النقلة المرجعية: مورد ٤٩٬٥٠٠ · عميل ٦١٬٥٠٠ ⇒ مالك ٣٩٬٦٠٠ · تأمين ٦٬٤٣٥ · وكيل ٩٩٠ · إداري ١٬٨٤٥ · ديزل ١٦٬٣٢٠.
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

// ---------------------------------------------------------------------------
// ٠) التيست الأساسي — النقلة المرجعية بتاعة قرار محمد ٣١ ديسمبر (owner-net-80، موديل ب):
//    مورد ٤٩٬٥٠٠ · عميل ٦١٬٥٠٠ ⇒ مالك ٣٩٬٦٠٠ · تأمين ٦٬٤٣٥ · وكيل ٩٩٠ · إداري ١٬٨٤٥ · ديزل ١٦٬٣٢٠
// ---------------------------------------------------------------------------
const REF31 = CP.buildPrice({ supplier_price: 49500, agreed_price: 61500 }, { operation: 'OP-REF31', client: 'CL-REF31' });
ok(REF31.ok === true, '(٠) الدالة حسبت النقلة المرجعية', REF31.warnings);
ok(r2(REF31.client_price) === 61500, '(٠) سعر العميل ٦١٬٥٠٠ — المتفق عليه بالحرف', REF31.client_price);
ok(r2(REF31.owner_take) === 39600, '(٠) المالك ٨٠٪ من سعر المورد = ٣٩٬٦٠٠', REF31.owner_take);
ok(r2(REF31.money_rule.insurance_reserve) === 6435, '(٠) التأمين المحجوز ١٣٪ = ٦٬٤٣٥', REF31.money_rule.insurance_reserve);
ok(r2(REF31.money_rule.agent) === 990, '(٠) الوكيل ٢٪ = ٩٩٠', REF31.money_rule.agent);
ok(r2(REF31.admin) === 1845, '(٠) الإداري ٣٪ على سعر العميل = ١٬٨٤٥ (سطر فوق السعر)', REF31.admin);
ok(r2(REF31.invoice_before_vat) === 63345, '(٠) الفاتورة قبل الضريبة = ٦١٬٥٠٠ + ١٬٨٤٥ = ٦٣٬٣٤٥', REF31.invoice_before_vat);
ok(r2(REF31.invoice_before_vat - REF31.owner_take - REF31.money_rule.insurance_reserve - REF31.money_rule.agent) === 16320, '(٠) ديزل = (٦١٬٥٠٠ + ١٬٨٤٥) − ٣٩٬٦٠٠ − ٦٬٤٣٥ − ٩٩٠ = ١٦٬٣٢٠', r2(REF31.invoice_before_vat - REF31.owner_take - REF31.money_rule.insurance_reserve - REF31.money_rule.agent));
ok(r2(REF31.total) === r2(REF31.invoice_before_vat + REF31.vat), '(٠) الإجمالي = الفاتورة + ضريبة ١٤٪', { inv: REF31.invoice_before_vat, vat: REF31.vat, total: REF31.total });

const REF = { qty: 30, s_rate: 1600, road: 500, detention: 0, insurance: 1500, commission_pct: 0.20, admin_pct: 0.03, vat_rate: 0.14 };

// ---------------------------------------------------------------------------
// ١) المعادلة على النقلة المرجعية — قراراته: مالك بسعر المورد · تأمين مدفون · ضريبة زي الكود
// ---------------------------------------------------------------------------
const p1 = CP.buildPrice(REF, { operation: 'OP-REF', client: 'CL-REF' });
ok(p1.ok === true, '(١) الدالة حسبت النقلة المرجعية', p1.warnings);
ok(p1.supplier_price === 48000, '(١) سعر المورد ٤٨٬٠٠٠', p1.supplier_price);
// ٢٨ ديسمبر (قرار محمد عبر main): الأساس = سعر العميل المتفق، ومفيش سعر متفق هنا ⇒ gross-up
ok(p1.commission === 12000, '(١) نصيب ديزل = ٥٧٬٦٠٠ − مالك ٣٨٬٤٠٠ − تأمين ٦٬٢٤٠ − وكيل ٩٦٠ = ١٢٬٠٠٠', p1.commission);
ok(p1.client_price === 57600, '(١) سعر العميل = سعر المورد ٤٨٬٠٠٠ × ١٫٢٠ = ٥٧٬٦٠٠ (الهامش ٢٠٪ زي ما هو)', p1.client_price);
ok(p1.admin === 1713 && p1.admin_included_in_price === false, '(١) الإداري ٣٪ على أجر النقل ٥٧٬١٠٠ = ١٬٧١٣ — سطر فوق السعر', { admin: p1.admin, inc: p1.admin_included_in_price });
ok(p1.invoice_before_vat === 59313, '(١) الفاتورة قبل الضريبة = ٥٧٬٦٠٠ + إداري ١٬٧١٣ = ٥٩٬٣١٣', p1.invoice_before_vat);
ok(p1.vat === 8303.82, '(١) الضريبة ١٤٪ على ٥٩٬٣١٣ = ٨٬٣٠٣٫٨٢', p1.vat);
ok(p1.total === 67616.82, '(١) إجمالي اللي العميل بيدفعه = ٦٧٬٦١٦٫٨٢', p1.total);
ok(p1.owner_share === 'supplier_price' && p1.owner_take === 38400, '(١) المالك ٨٠٪ من سعر المورد = ٣٨٬٤٠٠ (owner-net-80)', { s: p1.owner_share, t: p1.owner_take });
ok(p1.dizel_and_agent === 20913, '(١) ديزل + الوكيل = ٥٩٬٣١٣ − ٣٨٬٤٠٠ = ٢٠٬٩١٣', p1.dizel_and_agent);
ok(r2(p1.owner_take + p1.dizel_and_agent) === p1.invoice_before_vat, '(١) المعادلة بتقفل: المالك + (ديزل والوكيل) = الفاتورة قبل الضريبة', { sum: r2(p1.owner_take + p1.dizel_and_agent), inv: p1.invoice_before_vat });
ok(r2(p1.invoice_before_vat + p1.vat) === p1.total, '(١) والفاتورة + الضريبة = إجمالي العميل', { inv: p1.invoice_before_vat, vat: p1.vat, total: p1.total });

// ---------------------------------------------------------------------------
// ٢) أرقام محمد المرجعية (282143390) — الضريبة جوه الإجمالي
//    T = (مورد ٤٩٬٥٠٠ + تأمين ١٬٥٠٠ + ديزل/وكيل ١٠٬٨٨١) ÷ (1 − ٠٫١٤) = ٧١٬٩٥٥ · الضريبة ١٠٬٠٧٤
// ---------------------------------------------------------------------------
const v = CP.vatSplit(61881, 0.14, 'inclusive');
ok(Math.round(v.total) === 71955, '(٢) الإجمالي ٧١٬٩٥٥ زي رقمه', v.total);
ok(Math.round(v.vat) === 10074, '(٢) الضريبة ١٠٬٠٧٤ زي رقمه', v.vat);
ok(v.base === 61881 && r2(v.total - v.vat) === 61881, '(٢) الوعاء ٦١٬٨٨١ = مورد + تأمين + ديزل/وكيل', { base: v.base });
const vEx = CP.vatSplit(61881, 0.14, 'exclusive');
ok(r2(vEx.vat) === 8663.34 && r2(vEx.total) === 70544.34, '(٢) بالحساب التاني (ضريبة فوق اللي قبلها): ضريبة ٨٬٦٦٣ وإجمالي ٧٠٬٥٤٤ — جاهز للفحص لما يرد', { vat: vEx.vat, total: vEx.total });
const pIncl = CP.buildPrice(REF, { operation: 'OP-REF', client: 'CL-REF', vat_mode: 'inclusive' });
ok(pIncl.vat === 9655.6 && pIncl.total === 68968.6, '(٢) نفس النقلة بوضع الضريبة الجوّه: ٥٩٬٣١٣ ÷ ٠٫٨٦ = ٦٨٬٩٦٨٫٦٠ وضريبة ٩٬٦٥٥٫٦٠', { vat: pIncl.vat, total: pIncl.total });

// ---------------------------------------------------------------------------
// ٣) التأمين كمعامل: سطر صريح بدل مدفون
// ---------------------------------------------------------------------------
const p2 = CP.buildPrice(REF, { operation: 'OP-REF', client: 'CL-REF', insurance_mode: 'line' });
ok(p2.client_price === 57600, '(٣) التأمين سطر صريح مابيغيّرش سعر العميل — المورد ٤٨٬٠٠٠ × ١٫٢٠ = ٥٧٬٦٠٠', p2.client_price);
ok(p2.components.find((c) => c.key === 'insurance').mode === 'line', '(٣) وضع التأمين ظاهر في المكوّن', p2.components.find((c) => c.key === 'insurance'));

// ---------------------------------------------------------------------------
// ٤) نصيب المالك كمعامل (الافتراضي بقى سعر المورد، والقديم لسه موجود)
// ---------------------------------------------------------------------------
const p3 = CP.buildPrice(REF, { operation: 'OP-REF', client: 'CL-REF', owner_share: 'price_minus_commission' });
ok(p3.owner_take === 45600, '(٤) بالوضع القديم نصيب المالك = ٥٧٬٦٠٠ − نصيب ديزل ١٢٬٠٠٠ = ٤٥٬٦٠٠', p3.owner_take);
ok(p3.total === p1.total, '(٤) تغيير نصيب المالك مابيغيّرش سعر العميل', { a: p3.total, b: p1.total });

// ---------------------------------------------------------------------------
// ٥) الأربع مكوّنات بمتحمّل — كل «على مين» بتيست لوحده
// ---------------------------------------------------------------------------
const BEAR = Object.assign({}, REF, { loading_fee: 300, unloading_fee: 200, loading_detention: 100, unloading_detention: 50 });
const pClient = CP.buildPrice(BEAR, { operation: 'OP-B1', client: 'CL-1', bearers: { loading_fee: 'client', unloading_fee: 'client', loading_detention: 'client', unloading_detention: 'client' } });
ok(pClient.client_price === 57600, '(٥) كلها على العميل: سعر العميل زي ما هو ٥٧٬٦٠٠ — الـ٦٥٠ على الفاتورة', pClient.client_price);
ok(pClient.owner_take === 38400 && pClient.client_borne === 650, '(٥) المالك ٣٨٬٤٠٠ (٨٠٪) والعميل متحمّل ٦٥٠', { o: pClient.owner_take, c: pClient.client_borne });

const pOwner = CP.buildPrice(BEAR, { operation: 'OP-B2', client: 'CL-2', bearers: { loading_fee: 'owner', unloading_fee: 'owner', loading_detention: 'owner', unloading_detention: 'owner' } });
ok(pOwner.client_price === 57600, '(٥) كلها على المالك: سعر العميل مابيتغيّرش (٥٧٬٦٠٠)', pOwner.client_price);
ok(pOwner.owner_take === 37750, '(٥) نصيب المالك ٣٨٬٤٠٠ − ٦٥٠ = ٣٧٬٧٥٠', pOwner.owner_take);
ok(pOwner.dizel_and_agent === p1.dizel_and_agent, '(٥) ديزل مابيتأثرش بمكوّن على المالك', pOwner.dizel_and_agent);

const pDizel = CP.buildPrice(BEAR, { operation: 'OP-B3', client: 'CL-3', bearers: { loading_fee: 'dizel', unloading_fee: 'dizel', loading_detention: 'dizel', unloading_detention: 'dizel' } });
ok(pDizel.client_price === 57600 && pDizel.owner_take === 38400, '(٥) كلها على ديزل: سعر العميل والمالك زي ما هما', { c: pDizel.client_price, o: pDizel.owner_take });
ok(pDizel.dizel_and_agent === r2(p1.dizel_and_agent - 650), '(٥) ديزل اتحمّلت ٦٥٠: نصيبها ١٠٬٣٤٣ − ٦٥٠ = ٩٬٦٩٣', pDizel.dizel_and_agent);

const pMix = CP.buildPrice(BEAR, { operation: 'OP-B4', client: 'CL-4', bearers: { loading_fee: 'client', unloading_fee: 'owner', loading_detention: 'dizel', unloading_detention: 'owner' } });
ok(pMix.client_borne === 300 && pMix.owner_borne === 250 && pMix.dizel_borne === 100, '(٥) مخلوط: عميل ٣٠٠ · مالك ٢٥٠ · ديزل ١٠٠', { c: pMix.client_borne, o: pMix.owner_borne, d: pMix.dizel_borne });
ok(pMix.client_price === 57600 && pMix.owner_take === 38150, '(٥) سعر العميل ٥٧٬٦٠٠ ونصيب المالك ٣٨٬٤٠٠ − ٢٥٠ = ٣٨٬١٥٠', { c: pMix.client_price, o: pMix.owner_take });

// ---------------------------------------------------------------------------
// ٦) المستوى الأول: افتراضي في الإعدادات
// ---------------------------------------------------------------------------
CP.setDefaults({ commission_pct: 0.15 }, { username: 'owner' });
const p4 = CP.buildPrice({ qty: 30, s_rate: 1600, road: 500, insurance: 1500, admin_pct: 0.03, vat_rate: 0.14 }, { operation: 'OP-REF', client: 'CL-REF' });
const _c4 = p4.components.find((c) => c.key === 'commission');
ok(r2(_c4.pct) === 0.15 && _c4.source === 'settings', '(٦) افتراضي الإعدادات ١٥٪ وصل للمكوّن ومصدره settings', { pct: _c4.pct, src: _c4.source });
ok(p4.commission === 12000, '(٦) بس نصيب ديزل نفسه = الباقي ١٢٬٠٠٠ (الباقي هو الشغال)', p4.commission);

// ---------------------------------------------------------------------------
// ٧) المستوى التاني: تجاوز لكل عميل
// ---------------------------------------------------------------------------
CP.setOverride('client', 'CL-REF', 'commission_pct', 0.10, 'سياسة سعر العميل', { username: 'owner' });
const p5 = CP.buildPrice({ qty: 30, s_rate: 1600, road: 500, insurance: 1500, admin_pct: 0.03, vat_rate: 0.14 }, { operation: 'OP-REF', client: 'CL-REF' });
const _c5 = p5.components.find((c) => c.key === 'commission');
ok(r2(_c5.pct) === 0.10 && _c5.source === 'client', '(٧) تجاوز العميل ١٠٪ وصل للمكوّن ومصدره client', { pct: _c5.pct, src: _c5.source });
ok(p5.commission === 12000, '(٧) ونصيب ديزل = الباقي ١٢٬٠٠٠', p5.commission);
const p5b = CP.buildPrice({ qty: 30, s_rate: 1600, road: 500, insurance: 1500, admin_pct: 0.03, vat_rate: 0.14 }, { operation: 'OP-OTHER', client: 'CL-OTHER' });
ok(p5b.components.find((c) => c.key === 'commission').source === 'settings' && r2(p5b.components.find((c) => c.key === 'commission').pct) === 0.15, '(٧) عميل تاني مابيتأثرش بتجاوز العميل ده — رجع لافتراضي ١٥٪', p5b.components.find((c) => c.key === 'commission').pct);

// ---------------------------------------------------------------------------
// ٨) المستوى التالت: تجاوز لكل نقلة (فوق العميل وفوق الإعدادات)
// ---------------------------------------------------------------------------
CP.setOverride('trip', 'OP-REF', 'commission_pct', 0.05, 'اتفاق خاص على النقلة', { username: 'owner' });
CP.setOverride('trip', 'OP-REF', 'road', 900, 'رسوم طريق فعلية', { username: 'owner' });
const p6 = CP.buildPrice({ qty: 30, s_rate: 1600, road: 500, insurance: 1500, admin_pct: 0.03, vat_rate: 0.14 }, { operation: 'OP-REF', client: 'CL-REF' });
const _c6 = p6.components.find((c) => c.key === 'commission');
ok(r2(_c6.pct) === 0.05 && _c6.source === 'trip', '(٨) تجاوز النقلة ٥٪ وصل للمكوّن ومصدره trip', { pct: _c6.pct, src: _c6.source });
ok(p6.components.find((c) => c.key === 'road').value === 900, '(٨) تجاوز الطريق على النقلة = ٩٠٠ فوق مدخل النقلة ٥٠٠', p6.components.find((c) => c.key === 'road'));
ok(p6.client_price === 57600, '(٨) سعر العميل ٥٧٬٦٠٠ — تجاوز الطريق ٩٠٠ بيدخل الفاتورة مش السعر', p6.client_price);
const p6b = CP.buildPrice({ qty: 30, s_rate: 1600, road: 500, insurance: 1500, admin_pct: 0.03, vat_rate: 0.14 }, { operation: 'OP-OTHER', client: 'CL-REF' });
ok(r2(p6b.components.find((c) => c.key === 'commission').pct) === 0.10, '(٨) نقلة تانية لنفس العميل لسه على تجاوز العميل (١٠٪)', p6b.components.find((c) => c.key === 'commission').pct);
CP.clearOverride('trip', 'OP-REF', 'commission_pct', { username: 'owner' });
const p7 = CP.buildPrice({ qty: 30, s_rate: 1600, road: 500, insurance: 1500, admin_pct: 0.03, vat_rate: 0.14 }, { operation: 'OP-REF', client: 'CL-REF' });
ok(r2(p7.components.find((c) => c.key === 'commission').pct) === 0.10 && p7.components.find((c) => c.key === 'commission').source === 'client', '(٨) بعد شيل تجاوز النقلة رجع لتجاوز العميل (١٠٪)', p7.components.find((c) => c.key === 'commission').pct);

// ---------------------------------------------------------------------------
// ٩) مفيش سكوت: سعر مورد ناقص ومكوّنات بدون مصدر
// ---------------------------------------------------------------------------
const p8 = CP.buildPrice({ qty: 0, road: 100 }, { operation: 'OP-EMPTY', client: 'CL-EMPTY' });
ok(p8.ok === false, '(٩) من غير سعر مورد الدالة بترجّع ok=false', p8.ok);
ok(p8.warnings.some((w) => /سعر المورد/.test(w)), '(٩) تحذير صريح: سعر المورد مش مسجّل', p8.warnings);
ok(p8.warnings.some((w) => /مصاريف تحميل/.test(w)), '(٩) تحذير صريح: مصاريف التحميل مالهاش مصدر', p8.warnings);
ok(p8.components.find((c) => c.key === 'loading_fee').value === 0, '(٩) التحميل دخل صفر صريح', p8.components.find((c) => c.key === 'loading_fee'));

// ---------------------------------------------------------------------------
// ١٠) التدقيق
// ---------------------------------------------------------------------------
let aud = null; try { aud = D.db.prepare("SELECT \"user\", action, code, detail FROM audit WHERE action='price_component_set' ORDER BY id DESC LIMIT 1").get(); } catch (e) { aud = null; }
ok(!!aud && aud.user === 'owner' && /commission_pct|road/.test(String(aud.detail)), '(١٠) تعديل المكوّن في سجل التدقيق باسم صاحبه', aud && { u: aud.user });

// ---------------------------------------------------------------------------
// ١١) المحوّل من نقلة محسوبة — قياس الفرق مع المسار الحالي قبل أي ربط
// ---------------------------------------------------------------------------
const EQOP2 = 'CP-ADAPT-1';
try { D.db.prepare('INSERT OR REPLACE INTO operations(code,status,start_date,c_rate,s_rate,tons,c_cur,s_cur,calc,qty_plan,c_overnight,c_road,commission_pct,ins_price,c_vat,c_class,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)').run(EQOP2, 'تم التسليم', '2026-12-28', 2000, 1600, 30, 'جنيه', 'جنيه', 'بالطن', 30, 1000, 500, 0.20, 1500, 'نعم', 'مقاول'); } catch (e) { console.log('  (إدخال نقلة المحوّل: ' + e.message + ')'); }
try { D.bump(); } catch (e) { /* لا */ }
const C2 = require(path.join(ROOT, 'compute')).computeAll(); const ao = C2.maps.ops.get(EQOP2);
ok(!!ao, '(١١) نقلة المحوّل اتحسبت');
if (ao) {
  // ٢٨ ديسمبر ٢٠٢٦ (قرار main ٤:٣٧): النقلة دي سعرها مكتوب بإيد ⇒ مسار hand_price، والعمولة على السعر المكتوب.
  // بنمرّر نفس اللي compute بيمرّره (hand_price = نولون العميل) عشان نقارن نفس المسار.
  const built = CP.fromOperation(Object.assign({}, ao, { hand_price: r2(30 * 2000) }), {});
  ok(built.supplier_price === 48000 && built.commission === 12270, '(١١) المحوّل بياخد نفس مدخلات النقلة: مورد ٤٨٬٠٠٠ ونصيب ديزل ١٢٬٢٧٠ (الباقي على السعر المكتوب)', { s: built.supplier_price, c: built.commission });
  // بعد الربط (قرار محمد 282180975): المسار والدالة لازم يطلعوا نفس الرقم بالظبط
  const gapFare = r2(ao.client_price - built.client_price);
  ok(gapFare === 0, '(١١) بعد الربط: سعر العميل من compute = سعر العميل من الدالة (فرق صفر)', gapFare);
  ok(ao.client_price_source === 'hand_price', '(١١) مصدر سعر العميل مسجّل على النقلة = hand_price', ao.client_price_source);
  const invL = require(path.join(ROOT, 'invoices')).linesFor(ao);
  ok(r2(invL.subtotal) === r2(built.invoice_before_vat), '(١١) فاتورة العميل = فاتورة الدالة قبل الضريبة', { inv: invL.subtotal, fn: built.invoice_before_vat });
  ok(r2(ao.c_vat_amt) === r2(built.vat), '(١١) الضريبة على النقلة = ضريبة الدالة', { op: ao.c_vat_amt, fn: built.vat });
}

// ---------------------------------------------------------------------------
// ١٢) الأربع خانات على النقلة نفسها: بتتقرا من صف النقلة ومتحمّلها بيتقرا معاها
// ---------------------------------------------------------------------------
const BEAROP = 'CP-BEAR-1';
try { D.db.prepare('INSERT OR REPLACE INTO operations(code,status,start_date,c_rate,s_rate,tons,c_cur,s_cur,calc,qty_plan,c_road,commission_pct,ins_price,c_vat,c_class,is_test,loading_fee,unloading_fee,loading_detention,unloading_detention,component_bearers) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
  .run(BEAROP, 'تم التسليم', '2026-12-28', 2000, 1600, 30, 'جنيه', 'جنيه', 'بالطن', 30, 500, 0.20, 1500, 'نعم', 'مقاول', 0, 300, 200, 100, 50, JSON.stringify({ loading_fee: 'client', unloading_fee: 'owner', loading_detention: 'dizel', unloading_detention: 'owner' })); } catch (e) { console.log('  (إدخال نقلة المكوّنات: ' + e.message + ')'); }
try { D.bump(); } catch (e) { /* لا */ }   // الإدخال مباشر في القاعدة — لازم نبلّغ الكومبيوت إن في تغيير
const C3 = require(path.join(ROOT, 'compute')).computeAll(); const bo = C3.maps.ops.get(BEAROP);
ok(!!bo, '(١٢) نقلة المكوّنات اتحسبت');
if (bo) {
  ok(bo.loading_fee === 300 && bo.unloading_fee === 200 && bo.loading_detention === 100 && bo.unloading_detention === 50, '(١٢) الأربع خانات موجودة على النقلة بقيمها', { l: bo.loading_fee, u: bo.unloading_fee, ld: bo.loading_detention, ud: bo.unloading_detention });
  const bb = CP.fromOperation(bo, {});
  ok(bb.client_borne === 300 && bb.owner_borne === 250 && bb.dizel_borne === 100, '(١٢) المحوّل بيقرا المتحمّل من النقلة: عميل ٣٠٠ · مالك ٢٥٠ · ديزل ١٠٠', { c: bb.client_borne, o: bb.owner_borne, d: bb.dizel_borne });
  ok(bb.client_price === 57600, '(١٢) سعر العميل = ٥٧٬٦٠٠ (المورد ٤٨٬٠٠٠ × ١٫٢٠)', bb.client_price);
  ok(bb.owner_take === 38150, '(١٢) نصيب المالك = ٣٨٬٤٠٠ − ٢٥٠ = ٣٨٬١٥٠', bb.owner_take);
}

// ---------------------------------------------------------------------------
// ١٣) افتراضي «على مين» من الإعدادات: بيطبّق على نقلة جديدة، ومابيمسّش نقلة قديمة ليها متحمّل متسجل
// ---------------------------------------------------------------------------
const META = require(path.join(ROOT, 'meta'));
ok((META.DEFAULT_LISTS.component_bearers || []).join('|') === 'العميل|المالك|ديزل', '(١٣) قايمة المتحمّلين في النظام: العميل · المالك · ديزل', META.DEFAULT_LISTS.component_bearers);
const opFields = (META.entities.operations.fields || []).map((f) => f.k);
const need = ['loading_fee', 'unloading_fee', 'loading_detention', 'unloading_detention', 'loading_fee_bearer', 'unloading_fee_bearer', 'loading_detention_bearer', 'unloading_detention_bearer'];
ok(need.every((k) => opFields.includes(k)), '(١٣) الأربع خانات و«على مين» موجودين على شاشة النقلة', need.filter((k) => !opFields.includes(k)));

D.setSetting('price_component_bearers', { loading_fee: 'العميل', unloading_fee: 'المالك', loading_detention: 'ديزل', unloading_detention: 'المالك' });
ok(JSON.stringify(CP.settingsBearers()) === JSON.stringify({ loading_fee: 'العميل', unloading_fee: 'المالك', loading_detention: 'ديزل', unloading_detention: 'المالك' }), '(١٣) الافتراضي بيتحفظ ويتقرا من الإعدادات', CP.settingsBearers());
const pNew = CP.buildPrice({ qty: 30, s_rate: 1600, loading_fee: 300, unloading_fee: 200, loading_detention: 100, unloading_detention: 50, insurance: 1500, commission_pct: 0.20, admin_pct: 0.03, vat_rate: 0.14 }, { operation: 'OP-NEW', client: 'CL-NEW' });
ok(pNew.client_borne === 300 && pNew.owner_borne === 250 && pNew.dizel_borne === 100, '(١٣) نقلة جديدة بتاخد افتراضي الإعدادات (عميل ٣٠٠ · مالك ٢٥٠ · ديزل ١٠٠)', { c: pNew.client_borne, o: pNew.owner_borne, d: pNew.dizel_borne });

// نقلة قديمة: متحمّلها متسجل على الصف — الإعداد الجديد مابيمسّهاش
const OLDOP = 'CP-OLD-1';
try {
  D.db.prepare('INSERT OR REPLACE INTO operations(code,status,start_date,c_rate,s_rate,tons,c_cur,s_cur,calc,qty_plan,loading_fee,unloading_fee,loading_detention,unloading_detention,loading_fee_bearer,unloading_fee_bearer,loading_detention_bearer,unloading_detention_bearer,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)')
    .run(OLDOP, 'تم التسليم', '2026-12-20', 2000, 1600, 30, 'جنيه', 'جنيه', 'بالطن', 30, 300, 200, 100, 50, 'المالك', 'المالك', 'المالك', 'المالك');
} catch (e) { console.log('  (إدخال النقلة القديمة: ' + e.message + ')'); }
try { D.bump(); } catch (e) { /* لا */ }
const C4 = require(path.join(ROOT, 'compute')).computeAll(); const oldOp = C4.maps.ops.get(OLDOP);
ok(!!oldOp, '(١٣) النقلة القديمة اتحسبت');
if (oldOp) {
  const ob = CP.fromOperation(oldOp, {});
  ok(ob.client_borne === 0 && ob.owner_borne === 650, '(١٣) النقلة القديمة لسه بمتحمّلها المتسجل (كلها على المالك ٦٥٠) — الإعداد الجديد مامسّهاش', { c: ob.client_borne, o: ob.owner_borne });
}
// شاشة الإعدادات بتبعت الحقل، والسيرفر بيحرسه للمالك
const appSrc = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
ok(/price_component_bearers: Object\.fromEntries/.test(appSrc), '(١٣) شاشة الإعدادات بتبعت افتراضيات المتحمّلين', null);
const srvSrc2 = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const blk = srvSrc2.slice(srvSrc2.indexOf("if ('price_component_bearers' in b)"), srvSrc2.indexOf("if ('price_component_bearers' in b)") + 400);
ok(/isOwner\(u\)/.test(blk) && /forbid\(/.test(blk), '(١٣) تغيير الافتراضي محروس للمالك فقط', blk.slice(0, 70));

// ---------------------------------------------------------------------------
// ١٤) نقلة قديمة من غير سعر مورد: الرقم القديم بالحرف (c_rate fallback)
// ---------------------------------------------------------------------------
const OLDFARE = 'CP-OLD-FARE';
try { D.db.prepare('INSERT OR REPLACE INTO operations(code,status,start_date,c_rate,tons,c_cur,calc,qty_plan,c_overnight,c_road,commission_pct,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,0)').run(OLDFARE, 'تم التسليم', '2026-12-20', 2000, 30, 'جنيه', 'بالطن', 30, 1000, 500, 0.20); } catch (e) { console.log('  (إدخال النقلة القديمة: ' + e.message + ')'); }
try { D.bump(); } catch (e) { /* لا */ }
const C5 = require(path.join(ROOT, 'compute')).computeAll(); const fo = C5.maps.ops.get(OLDFARE);
ok(!!fo, '(١٤) نقلة من غير سعر مورد اتحسبت');
if (fo) {
  // ٢٨ ديسمبر ٢٠٢٦ (قرار main ٤:٤٢): السعر المكتوب بإيد = اللي العميل بيدفعه بالحرف (٦٠٬٠٠٠)، والعمولة جوّاه
  const written = r2(30 * 2000);
  ok(fo.client_price_source === 'hand_price', '(١٤) المصدر مسجّل hand_price (سعر مكتوب بإيد — مفيش مكوّنات)', fo.client_price_source);
  // ٢٨ ديسمبر (قرار main ٤:٤٤): النولون المكتوب + الإضافات (بياتات ١٬٠٠٠ + طريق ٥٠٠) — والعمولة جوّه النولون
  ok(r2(fo.client_price) === r2(written + 1000 + 500), '(١٤) سعر العميل = النولون المكتوب ٦٠٬٠٠٠ + إضافات ١٬٥٠٠ = ٦١٬٥٠٠', { got: fo.client_price, want: r2(written + 1500) });
  ok(r2(fo.commission_amt) === 60270, '(١٤) من غير سعر مورد المسار بيرجع للـgross-up القديم: نصيب ديزل ٦٠٬٢٧٠ على السعر المكتوب (مسار احتياطي بتحذير)', fo.commission_amt);
}

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
