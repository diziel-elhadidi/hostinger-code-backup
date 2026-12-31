// قاعدة (قرار main ٣١ ديسمبر ٢٠٢٦): أي تيست بيستخدم الموديل القديم بيتحوّل للموديل الحالي —
//   مفيش تيست بيتشال عشان «بقى قديم». الفحص بيفضل، الأرقام بس اللي بتتغيّر.
// UJ-SPLIT-BELOW-SUPPLIER — النقلة اللي سعرها مايغطيش التكلفة.
// ٣١ ديسمبر ٢٠٢٦ (REJECT-WITH-AUDIT): القديم — تحذير SPLIT-BELOW-SUPPLIER + صف تدقيق، والقسمة بترجع ok.
//   الجديد — رفض DIESEL_NEGATIVE **و** صف تدقيق فيه المبلغ الناقص. السبب: قرار محمد 322895746
//   («لو الأرقام هتخليها سالبة ⇒ رفض برسالة واضحة»)، والصف بيسجّل مين حاول وامتى — الرفض بيمنع
//   الغلطة والصف بيسجّل المحاولة، والاتنين مطلوبين مع بعض.
const H = require('./_evharness').boot('ujv-split-below-supplier');
const D = H.D, PL = require('../pricelayer'), assert = require('assert');
const r2 = (x) => Math.round(x * 100) / 100;
const RD = require('../ratedefaults');
const TRUCK_PCT = +RD.DEFAULT_TRUCK_PCT;
const PRICE = 61500;
// السعر اللي مايغطيش: المورد أعلى من اللي القاعدة بتسمح بيه على السعر ده
const SUPPLIER = 60000;

// ١) السعر اللي تحت التكلفة ⇒ رفض صريح
const sp = PL.splitPrice(PRICE, 'single', SUPPLIER, 0, null, { operation: 'OP-BELOW' });
assert.strictEqual(sp.ok, false, 'سعر مايغطيش المالك + التأمين + الوكيل + الإداري ⇒ مرفوض — الفعلي ' + JSON.stringify(sp).slice(0, 180));
assert.strictEqual(sp.code, 'DIESEL_NEGATIVE', 'كود الرفض DIESEL_NEGATIVE — الفعلي ' + sp.code);
assert.ok(+sp.shortfall > 0, 'الرفض بيقول المبلغ الناقص — الفعلي ' + sp.shortfall);
assert.ok(typeof sp.message === 'string' && sp.message.length > 10, 'فيه رسالة واضحة للمستخدم');

// ٢) وصف التدقيق بيتكتب مع الرفض: مين حاول · على أنهي نقلة · بكام
const aud = D.db.prepare("SELECT * FROM audit WHERE action='split_rejected' ORDER BY id DESC LIMIT 1").get();
assert.ok(aud, 'الرفض اتسجل في سجل التدقيق');
assert.strictEqual(String(aud.code), 'OP-BELOW', 'التدقيق على كود النقلة — الفعلي ' + (aud && aud.code));
const det = (() => { try { return JSON.parse(aud.detail || '{}'); } catch (e) { return {}; } })();
assert.strictEqual(String(det.code), 'DIESEL_NEGATIVE', 'نوع الرفض مسجّل في التدقيق — الفعلي ' + String(det.code));
assert.strictEqual(r2(det.shortfall), r2(sp.shortfall), 'المبلغ الناقص مسجّل في التدقيق — ' + JSON.stringify(det).slice(0, 160));
assert.strictEqual(r2(det.supplier), SUPPLIER, 'سعر المورد مسجّل في التدقيق');
assert.strictEqual(r2(det.price), PRICE, 'سعر العميل مسجّل في التدقيق');

// ٣) سعر بيغطي التكلفة ⇒ مفيش رفض ومفيش صف جديد
const before = D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='split_rejected'").get().n;
const fine = PL.splitPrice(PRICE, 'single', 49500, 0, null, { operation: 'OP-FINE' });
assert.strictEqual(fine.ok, true, 'السعر اللي بيغطي التكلفة بيعدي — الفعلي ' + JSON.stringify(fine).slice(0, 160));
const after = D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='split_rejected'").get().n;
assert.strictEqual(Number(after), Number(before), 'ومفيش صف تدقيق جديد — ' + before + '⇒' + after);

// ٤) الرقم واحد: الناقص اللي في الرفض = اللي ناقص من الحساب
const owner = 60000;
const B = r2(owner / TRUCK_PCT);
const ins = r2(B * (+RD.DEFAULT_INSURANCE_RESERVE_PCT));
const agent = r2(B * (+RD.DEFAULT_AGENT_PCT));
const admin = r2(B * (+RD.DEFAULT_ADMIN_ON_TOP_PCT));
const short = r2(owner + ins + agent + admin - PRICE);
assert.strictEqual(r2(sp.shortfall), short, 'الناقص = (مالك + تأمين + وكيل + إداري) − سعر العميل = ' + short + ' — الفعلي ' + sp.shortfall);

console.log('UJ-SPLIT-BELOW-SUPPLIER PASS ' + JSON.stringify({ price: PRICE, supplier: SUPPLIER, shortfall: r2(sp.shortfall), code: sp.code }));
H.done(null, { pass: 12 });
