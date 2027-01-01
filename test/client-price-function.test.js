'use strict';
// ============================================================================
// test/client-price-function.test.js — الدالة الواحدة لبناء سعر العميل (clientprice.js)
//
// قرار محمد 282112447: دالة واحدة، وكل مكوّن له: افتراضي في الإعدادات · تجاوز لكل عميل · تجاوز لكل نقلة.
// قرار محمد 282143390 (٢٨ ديسمبر): المالك بياخد سعر المورد بالظبط · التأمين مدفون · وأربع مكوّنات بمتحمّل
//   (مصاريف تحميل/تفريغ · عطلة تحميل/تفريغ) وكل واحد «على مين»: العميل / المالك / ديزل.
//   وأرقامه المرجعية: عميل ٧١٬٩٥٥ · مورد ٤٩٬٥٠٠ · تأمين ١٬٥٠٠ · ضريبة ١٠٬٠٧٤ · ديزل+الوكيل ١٠٬٨٨١.
//
// ⚠️ ١ يناير ٢٠٢٧ — **تحديث توقعات على القاعدة المقفولة `RULE-MONEY-MODEL-FINAL` (١ يناير ٢٠٢٧، ٣:٠٧ ص)**،
//   اللي حلّت موديل ٢٨ ديسمبر: العميل = النولون + ٣٪ إداري + المصاريف (مفيش gross-up) · المالك = ٨٠٪ × النولون
//   · التأمين ١٣٪ أو القسط المكتوب · الوكيل ٢٪ من النولون. **صفر تعديل كود** — التوقعات بس اللي كانت على الموديل القديم.
//   كل بلوك تحت متحدَّث فيه كومنت بيقول القاعدة والتاريخ. البلوكات اللي لسه على أرقام العمولة القديمة **متعلّقة**
//   لحد ما معنى `commission_amt` يتحدد (سؤال مفتوح عند main) — مكتوب عندها «معلّق».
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

const REF = { qty: 30, s_rate: 1600, road: 500, detention: 0, insurance: 1500, commission_pct: 0.08, admin_pct: 0.03, vat_rate: 0.14 };   // ٨٪ = نسبة ديزل الإعدادات (٥٪ صافي + ٣٪ إداري) — الموديل المعتمد ١ يناير ٢٠٢٧

// ---------------------------------------------------------------------------
// ١) المعادلة على النقلة المرجعية — قراراته: مالك بسعر المورد · تأمين مدفون · ضريبة زي الكود
// ---------------------------------------------------------------------------
const p1 = CP.buildPrice(REF, { operation: 'OP-REF', client: 'CL-REF' });
ok(p1.ok === true, '(١) الدالة حسبت النقلة المرجعية', p1.warnings);
ok(p1.supplier_price === 48000, '(١) سعر المورد ٤٨٬٠٠٠', p1.supplier_price);
// ٢٨ ديسمبر (قرار محمد عبر main): الأساس = سعر العميل المتفق، ومفيش سعر متفق هنا ⇒ gross-up
// معلّق: قيمة العمولة نفسها — معنى `commission_amt` لسه سؤال مفتوح عند main (النولون ناقص الوكيل؟ ٨٪ × النولون؟).
// ١ يناير ٢٠٢٧ (قرار محمد): العمولة = الباقي على سعر النقل — ٦٠٬٠٠٠ − ٤٨٬٠٠٠ − وكيل ١٬٢٠٠ − تأمين ١٣٪ ٧٬٨٠٠ = ٣٬٠٠٠.
//   الإداري ١٬٧٨٥ مش جزء منها (سطر إيراد لوحده)، ومفيش نسبة بتحسبها.
ok(p1.commission === 3000, '(١) عمولة ديزل = الباقي: ٦٠٬٠٠٠ − ٤٨٬٠٠٠ − ١٬٢٠٠ − ٧٬٨٠٠ = ٣٬٠٠٠', p1.commission);
// ١ يناير ٢٠٢٧ (RULE-MONEY-MODEL-FINAL): النولون = مورد ٤٨٬٠٠٠ ÷ ٠٫٨ = ٦٠٬٠٠٠ (المالك ٨٠٪ × ٦٠٬٠٠٠ = ٤٨٬٠٠٠ = سعر المورد),
//   والإداري ٣٪ سطر فوق السعر مش جوّاه، والضريبة على (النولون + الإداري) — التأمين مش في وعاء الضريبة.
ok(p1.client_price === 60000, '(١) النولون: ٤٨٬٠٠٠ ÷ ٠٫٨ = ٦٠٬٠٠٠ (مفيش gross-up للمصاريف)', p1.client_price);
ok(p1.admin === 1785 && p1.admin_included_in_price === false, '(١) الإداري ٣٪ × ٥٩٬٥٠٠ = ١٬٧٨٥ سطر فوق السعر', { admin: p1.admin, inc: p1.admin_included_in_price });
ok(p1.invoice_before_vat === 61785, '(١) الفاتورة قبل الضريبة = ٦٠٬٠٠٠ + إداري ١٬٧٨٥ = ٦١٬٧٨٥', p1.invoice_before_vat);
ok(p1.vat === 8649.9, '(١) الضريبة ١٤٪ × ٦١٬٧٨٥ = ٨٬٦٤٩٫٩٠', p1.vat);
ok(p1.total === 70434.9, '(١) إجمالي اللي العميل بيدفعه = ٧٠٬٤٣٤٫٩٠', p1.total);
ok(p1.owner_share === 'supplier_price' && p1.owner_take === 48000, '(١) المالك بياخد سعر المورد بالظبط ٤٨٬٠٠٠ (قرار 282143390)', { s: p1.owner_share, t: p1.owner_take });
ok(p1.dizel_and_agent === 13785, '(١) ديزل + الوكيل = ٦٠٬٠٠٠ − ٤٨٬٠٠٠ + إداري ١٬٧٨٥ = ١٣٬٧٨٥', p1.dizel_and_agent);
// الإقفال على القاعدة المقفولة: نصيب المالك + ديزل/الوكيل + الضريبة = إجمالي اللي العميل بيدفعه.
//   (قبل كده كان بيجمع مورد + طريق + عمولة + إداري ثابت ١٤٥٥ — أرقام الموديل القديم.)
const sum8 = r2(p1.owner_take + p1.dizel_and_agent + p1.vat);
ok(sum8 === p1.total, '(١) المعادلة بتقفل: مالك ٤٨٬٠٠٠ + ديزل/وكيل ١٣٬٧٨٥ + ضريبة ٨٬٦٤٩٫٩٠ = ٧٠٬٤٣٤٫٩٠', { sum8, total: p1.total });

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
// ١ يناير ٢٠٢٧ (RULE-MONEY-MODEL-FINAL): وضع الضريبة جوّه على ٦١٬٧٨٥ ⇒ ٦١٬٧٨٥ ÷ ٠٫٨٦ = ٧١٬٨٤٣٫٠٢ وضريبة ١٠٬٠٥٨٫٠٢.
ok(pIncl.vat === 10058.02 && pIncl.total === 71843.02, '(٢) وضع الضريبة جوّه: ٦١٬٧٨٥ ÷ ٠٫٨٦ = ٧١٬٨٤٣٫٠٢ وضريبة ١٠٬٠٥٨٫٠٢', { vat: pIncl.vat, total: pIncl.total });

// ---------------------------------------------------------------------------
// ٣) التأمين كمعامل: سطر صريح بدل مدفون
// ---------------------------------------------------------------------------
const p2 = CP.buildPrice(REF, { operation: 'OP-REF', client: 'CL-REF', insurance_mode: 'line' });
// ١ يناير ٢٠٢٧ (RULE-MONEY-MODEL-FINAL): التأمين (١٣٪ أو القسط المكتوب) بيتخصم من نصيب ديزل، مش بيعمل gross-up لسعر العميل ⇒ ٦٠٬٠٠٠ في الحالتين.
ok(p2.client_price === 60000, '(٣) التأمين سطر صريح: سعر العميل ما بيتغيّرش — ٦٠٬٠٠٠', p2.client_price);
ok(p2.components.find((c) => c.key === 'insurance').mode === 'line', '(٣) وضع التأمين ظاهر في المكوّن', p2.components.find((c) => c.key === 'insurance'));

// ---------------------------------------------------------------------------
// ٤) نصيب المالك كمعامل (الافتراضي بقى سعر المورد، والقديم لسه موجود)
// ---------------------------------------------------------------------------
const p3 = CP.buildPrice(REF, { operation: 'OP-REF', client: 'CL-REF', owner_share: 'price_minus_commission' });
// ١ يناير ٢٠٢٧: بالوضع القديم نصيب المالك = سعر النقل − العمولة (الباقي) = ٦٠٬٠٠٠ − ٣٬٠٠٠ = ٥٧٬٠٠٠.
ok(p3.owner_take === 57000, '(٤) بالوضع القديم نصيب المالك = ٦٠٬٠٠٠ − عمولة ٣٬٠٠٠ = ٥٧٬٠٠٠', p3.owner_take);
ok(p3.total === p1.total, '(٤) تغيير نصيب المالك مابيغيّرش سعر العميل', { a: p3.total, b: p1.total });

// ---------------------------------------------------------------------------
// ٥) الأربع مكوّنات بمتحمّل — كل «على مين» بتيست لوحده
// ---------------------------------------------------------------------------
const BEAR = Object.assign({}, REF, { loading_fee: 300, unloading_fee: 200, loading_detention: 100, unloading_detention: 50 });
const pClient = CP.buildPrice(BEAR, { operation: 'OP-B1', client: 'CL-1', bearers: { loading_fee: 'client', unloading_fee: 'client', loading_detention: 'client', unloading_detention: 'client' } });
// ١ يناير ٢٠٢٧ (RULE-MONEY-MODEL-FINAL + فصل المارّة في invoice-admin-not-twice-1229): المكوّنات على العميل
//   بقت مارّة على الفاتورة، مش داخلة في سعر العميل ⇒ ٦٠٬٠٠٠ زي ما هو.
ok(pClient.client_price === 60000, '(٥) كلها على العميل: سعر العميل ٦٠٬٠٠٠ والمكوّنات مارّة على الفاتورة', pClient.client_price);
ok(pClient.owner_take === 48000 && pClient.client_borne === 650, '(٥) المالك لسه ٤٨٬٠٠٠ والعميل متحمّل ٦٥٠', { o: pClient.owner_take, c: pClient.client_borne });

const pOwner = CP.buildPrice(BEAR, { operation: 'OP-B2', client: 'CL-2', bearers: { loading_fee: 'owner', unloading_fee: 'owner', loading_detention: 'owner', unloading_detention: 'owner' } });
ok(pOwner.client_price === 60000, '(٥) كلها على المالك: سعر العميل مابيتغيّرش (٦٠٬٠٠٠)', pOwner.client_price);
ok(pOwner.owner_take === 47350, '(٥) نصيب المالك ٤٨٬٠٠٠ − ٦٥٠ = ٤٧٬٣٥٠', pOwner.owner_take);
ok(pOwner.dizel_and_agent === p1.dizel_and_agent, '(٥) ديزل مابيتأثرش بمكوّن على المالك', pOwner.dizel_and_agent);

const pDizel = CP.buildPrice(BEAR, { operation: 'OP-B3', client: 'CL-3', bearers: { loading_fee: 'dizel', unloading_fee: 'dizel', loading_detention: 'dizel', unloading_detention: 'dizel' } });
ok(pDizel.client_price === 60000 && pDizel.owner_take === 48000, '(٥) كلها على ديزل: سعر العميل والمالك زي ما هما', { c: pDizel.client_price, o: pDizel.owner_take });
ok(pDizel.dizel_and_agent === r2(p1.dizel_and_agent - 650), '(٥) ديزل اتحمّلت ٦٥٠: نصيبها ١٠٬٣٤٣ − ٦٥٠ = ٩٬٦٩٣', pDizel.dizel_and_agent);

const pMix = CP.buildPrice(BEAR, { operation: 'OP-B4', client: 'CL-4', bearers: { loading_fee: 'client', unloading_fee: 'owner', loading_detention: 'dizel', unloading_detention: 'owner' } });
ok(pMix.client_borne === 300 && pMix.owner_borne === 250 && pMix.dizel_borne === 100, '(٥) مخلوط: عميل ٣٠٠ · مالك ٢٥٠ · ديزل ١٠٠', { c: pMix.client_borne, o: pMix.owner_borne, d: pMix.dizel_borne });
ok(pMix.client_price === 60000 && pMix.owner_take === 47750, '(٥) سعر العميل ٦٠٬٠٠٠ ونصيب المالك ٤٧٬٧٥٠', { c: pMix.client_price, o: pMix.owner_take });

// ---------------------------------------------------------------------------
// ٦) المستوى الأول: افتراضي في الإعدادات
//    ١ يناير ٢٠٢٧ (قرار محمد): commission_pct اتشال من الإعدادات والتجاوزات — العمولة بقت الباقي، والهامش
//    مش بيتعرف من غير التكلفة. الأولوية التلاتية لسه بتتّختبر، بس على admin_pct (اللي لسه إعداد حقيقي).
// ---------------------------------------------------------------------------
CP.setDefaults({ commission_pct: 0.15, admin_pct: 0.03 }, { username: 'owner' });
const p4 = CP.buildPrice({ qty: 30, s_rate: 1600, road: 500, insurance: 1500, vat_rate: 0.14 }, { operation: 'OP-REF', client: 'CL-REF' });
ok(p4.commission === 3000, '(٦) نسبة العمولة في الإعدادات (١٥٪) مابقتش تأثر — الباقي ٣٬٠٠٠ زي p1', p4.commission);
ok(p4.components.find((c) => c.key === 'admin').pct === 0.03, '(٦) الإداري من الإعدادات (٣٪) — الأولوية لسه شغالة على مكوّن حقيقي', p4.components.find((c) => c.key === 'admin').pct);

// ---------------------------------------------------------------------------
// ٧) المستوى التاني: تجاوز لكل عميل
// ---------------------------------------------------------------------------
let pctRejected = null;
try { CP.setOverride('client', 'CL-REF', 'commission_pct', 0.10, 'سياسة سعر العميل', { username: 'owner' }); }
catch (e) { pctRejected = e.message; }
ok(!!pctRejected, '(٧) commission_pct مرفوض كتجاوز — مفيش نسبة بتحسب العمولة', pctRejected);
CP.setOverride('client', 'CL-REF', 'admin_pct', 0.02, 'سياسة سعر العميل', { username: 'owner' });
const p5 = CP.buildPrice({ qty: 30, s_rate: 1600, road: 500, insurance: 1500, vat_rate: 0.14 }, { operation: 'OP-REF', client: 'CL-REF' });
ok(p5.components.find((c) => c.key === 'admin').pct === 0.02, '(٧) تجاوز العميل بيتنفّذ على الإداري (٢٪) فوق الإعدادات', p5.components.find((c) => c.key === 'admin').pct);
ok(p5.commission > 0 && p5.commission !== 5550.56, '(٧) والعمولة مش نسبة — الباقي على سعر النقلة الجديد', p5.commission);
const p5b = CP.buildPrice({ qty: 30, s_rate: 1600, road: 500, insurance: 1500, vat_rate: 0.14 }, { operation: 'OP-OTHER', client: 'CL-OTHER' });
ok(p5b.components.find((c) => c.key === 'admin').pct === 0.03, '(٧) عميل تاني مابيتأثرش بتجاوز العميل ده (٣٪ من الإعدادات)', p5b.components.find((c) => c.key === 'admin').pct);

// ---------------------------------------------------------------------------
// ٨) المستوى التالت: تجاوز لكل نقلة (فوق العميل وفوق الإعدادات)
// ---------------------------------------------------------------------------
CP.setOverride('trip', 'OP-REF', 'admin_pct', 0.04, 'اتفاق خاص على النقلة', { username: 'owner' });
CP.setOverride('trip', 'OP-REF', 'road', 900, 'رسوم طريق فعلية', { username: 'owner' });
const p6 = CP.buildPrice({ qty: 30, s_rate: 1600, road: 500, insurance: 1500, vat_rate: 0.14 }, { operation: 'OP-REF', client: 'CL-REF' });
// العمولة الباقي على أرقام السيناريو نفسه: ٥٩٬٤٠٠ − ٤٨٬٠٠٠ − وكيل ١٬١٨٨ − تأمين ٧٬٨٠٠ = ٢٬٤١٢.
ok(p6.commission === 2412, '(٨) تجاوز النقلة: العمولة = الباقي على سعر النقلة ٢٬٤١٢', p6.commission);
ok(p6.components.find((c) => c.key === 'admin').pct === 0.04, '(٨) تجاوز النقلة بيتنفّذ على الإداري (٤٪) فوق العميل والإعدادات', p6.components.find((c) => c.key === 'admin').pct);
ok(p6.components.find((c) => c.key === 'road').value === 900, '(٨) تجاوز الطريق على النقلة = ٩٠٠ فوق مدخل النقلة ٥٠٠', p6.components.find((c) => c.key === 'road'));
// ١ يناير ٢٠٢٧: رسوم الطريق مارّة على الفاتورة، مش بترفع سعر العميل ⇒ ٦٠٬٠٠٠.
// الطريق مارّ على الفاتورة مش على سعر النقل، وسعر النقل نفسه بيتحدد من القاعدة بالنسبة اللي في الإعدادات ⇒ ٥٩٬٤٠٠.
ok(p6.client_price === 59400, '(٨) سعر النقل مع طريق ٩٠٠: ٥٩٬٤٠٠ (الطريق مارّ)', p6.client_price);
const p6b = CP.buildPrice({ qty: 30, s_rate: 1600, road: 500, insurance: 1500, vat_rate: 0.14 }, { operation: 'OP-OTHER', client: 'CL-REF' });
ok(p6b.components.find((c) => c.key === 'admin').pct === 0.02, '(٨) نقلة تانية لنفس العميل لسه على تجاوز العميل (٢٪)', p6b.components.find((c) => c.key === 'admin').pct);
CP.clearOverride('trip', 'OP-REF', 'admin_pct', { username: 'owner' });
const p7 = CP.buildPrice({ qty: 30, s_rate: 1600, road: 500, insurance: 1500, vat_rate: 0.14 }, { operation: 'OP-REF', client: 'CL-REF' });
ok(p7.components.find((c) => c.key === 'admin').pct === 0.02, '(٨) بعد شيل تجاوز النقلة رجع لتجاوز العميل (٢٪)', p7.components.find((c) => c.key === 'admin').pct);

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
ok(!!aud && aud.user === 'owner' && /admin_pct|road/.test(String(aud.detail)), '(١٠) تعديل المكوّن في سجل التدقيق باسم صاحبه', aud && { u: aud.user });

// ---------------------------------------------------------------------------
// ١١) المحوّل من نقلة محسوبة — قياس الفرق مع المسار الحالي قبل أي ربط
// ---------------------------------------------------------------------------
const EQOP2 = 'CP-ADAPT-1';
try { D.db.prepare('INSERT OR REPLACE INTO operations(code,status,start_date,c_rate,s_rate,tons,c_cur,s_cur,calc,qty_plan,c_overnight,c_road,commission_pct,ins_price,c_vat,c_class,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)').run(EQOP2, 'تم التسليم', '2026-12-28', 2000, 1600, 30, 'جنيه', 'جنيه', 'بالطن', 30, 1000, 500, 0.08, 1500, 'نعم', 'مقاول'); } catch (e) { console.log('  (إدخال نقلة المحوّل: ' + e.message + ')'); }
try { D.bump(); } catch (e) { /* لا */ }
const C2 = require(path.join(ROOT, 'compute')).computeAll(); const ao = C2.maps.ops.get(EQOP2);
ok(!!ao, '(١١) نقلة المحوّل اتحسبت');
if (ao) {
  // ٢٨ ديسمبر ٢٠٢٦ (قرار main ٤:٣٧): النقلة دي سعرها مكتوب بإيد ⇒ مسار hand_price، والعمولة على السعر المكتوب.
  // بنمرّر نفس اللي compute بيمرّره (hand_price = نولون العميل) عشان نقارن نفس المسار.
  const built = CP.fromOperation(Object.assign({}, ao, { hand_price: r2(30 * 2000) }), {});
  // ١ يناير ٢٠٢٧ (قرار main: `commission_amt` = الباقي): ٦١٬٥٠٠ − مورد ٤٨٬٠٠٠ − وكيل ٢٪ ١٬٢٣٠ − تأمين ٠ = ١٢٬٢٧٠.
// الباقي على أرقام السيناريو: ٦١٬٥٠٠ − ٤٨٬٠٠٠ − وكيل ١٬٢٣٠ − تأمين ١٣٪ ٧٬٨٠٠ = ٤٬٤٧٠.
  ok(built.supplier_price === 48000 && built.commission === 4470, '(١١) المحوّل: مورد ٤٨٬٠٠٠ والعمولة الباقي ٤٬٤٧٠', { s: built.supplier_price, c: built.commission });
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
  .run(BEAROP, 'تم التسليم', '2026-12-28', 2000, 1600, 30, 'جنيه', 'جنيه', 'بالطن', 30, 500, 0.08, 1500, 'نعم', 'مقاول', 0, 300, 200, 100, 50, JSON.stringify({ loading_fee: 'client', unloading_fee: 'owner', loading_detention: 'dizel', unloading_detention: 'owner' })); } catch (e) { console.log('  (إدخال نقلة المكوّنات: ' + e.message + ')'); }
try { D.bump(); } catch (e) { /* لا */ }   // الإدخال مباشر في القاعدة — لازم نبلّغ الكومبيوت إن في تغيير
const C3 = require(path.join(ROOT, 'compute')).computeAll(); const bo = C3.maps.ops.get(BEAROP);
ok(!!bo, '(١٢) نقلة المكوّنات اتحسبت');
if (bo) {
  ok(bo.loading_fee === 300 && bo.unloading_fee === 200 && bo.loading_detention === 100 && bo.unloading_detention === 50, '(١٢) الأربع خانات موجودة على النقلة بقيمها', { l: bo.loading_fee, u: bo.unloading_fee, ld: bo.loading_detention, ud: bo.unloading_detention });
  const bb = CP.fromOperation(bo, {});
  ok(bb.client_borne === 300 && bb.owner_borne === 250 && bb.dizel_borne === 100, '(١٢) المحوّل بيقرا المتحمّل من النقلة: عميل ٣٠٠ · مالك ٢٥٠ · ديزل ١٠٠', { c: bb.client_borne, o: bb.owner_borne, d: bb.dizel_borne });
  ok(bb.client_price === 60000, '(١٢) سعر العميل = ٦٠٬٠٠٠ (اللي على العميل مارّ على الفاتورة)', bb.client_price);
  ok(bb.owner_take === 47750, '(١٢) نصيب المالك = ٤٨٬٠٠٠ − ٢٥٠ = ٤٧٬٧٥٠', bb.owner_take);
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
  // ١ يناير ٢٠٢٧ (قرار main): مفيش سعر مورد ⇒ العمولة **null** مش الباقي (كانت بتطلع ٦٠٬٢٧٠ = كل سعر العميل).
ok(fo.commission_amt === null, '(١٤) مفيش سعر مورد ⇒ commission_amt = null (مش ٦٠٬٢٧٠)', fo.commission_amt);
}

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
