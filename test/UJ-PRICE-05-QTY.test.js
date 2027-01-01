'use strict';
// UJ-PRICE-05 — تثبيت الحمولة والعدد: الكمية المتفق عليها بتتثبت والسعر بيتحسب عليها
// الكود: meta.js:536 qty_plan · meta.js:307 billableQty · meta.js:296 qtyInUnit · offer-cost.js:15 pricePerTruck
const path = require('node:path'); const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('price05');
let pass = 0, fail = 0; const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
const M = require(path.join(ROOT, 'meta.js'));
const OC = require(path.join(ROOT, 'offer-cost.js'));
const fld = (k) => (M.entities.offers.fields || []).find((f) => f.k === k) || {};

// ١) حقل الكمية المتفق عليها موجود على الطلب
{ const q = fld('qty_plan');
  ok(q.t === 'number', '١) الكمية المتفق عليها حقل رقمي', q.t);
  ok(/الكمية/.test(String(q.l || '')), '٢) اسمه بيقول «الكمية المتفق عليها»', q.l); }

// ٢) الكمية المثبتة بتغلب الكمية الخام
{ ok(M.qtyInUnit({ qty_plan: 30, tons: 5 }, 'طن') === 30, '٣) المتفق عليه (٣٠) بيغلب tons (٥)', M.qtyInUnit({ qty_plan: 30, tons: 5 }, 'طن')); }

// ٣) لو مفيش كمية متفقة، بيرجع للحمولة
{ ok(M.qtyInUnit({ qty_plan: null, tons: 7 }, 'طن') === 7, '٤) بلا كمية متفقة: الحمولة ٧', M.qtyInUnit({ qty_plan: null, tons: 7 }, 'طن'));
  ok(M.qtyInUnit({ qty_plan: '', tons: 7 }, 'طن') === 7, '٥) كمية فاضية = زي ما هي مش صفر', M.qtyInUnit({ qty_plan: '', tons: 7 }, 'طن')); }

// ٤) الحساب بالوزن بيرفع الكمية لحد أدنى حمولة للعربية، وغيره لأ
{ const S = {};
  const w = M.billableQty({ qty_plan: 5, calc: M.CALCS[0], truck_type: 'تريلا' }, S);
  const lump = M.billableQty({ qty_plan: 5, calc: M.CALCS[4], truck_type: 'تريلا' }, S);
  ok(w >= 5, '٦) بالوزن: الكمية مش أقل من المتفق عليها', w);
  ok(lump === 5, '٧) مبلغ مقطوع: الكمية زي ما اتفقنا بالظبط', lump);
  ok(M.billableQty({ qty_plan: 0, calc: M.CALCS[0], truck_type: 'تريلا' }, S) === 0, '٨) كمية صفر تفضل صفر (مش بتتحول لحمولة كاملة)', M.billableQty({ qty_plan: 0, calc: M.CALCS[0], truck_type: 'تريلا' }, S)); }

// ٥) السعر بيتحسب على الكمية المثبتة
{ const f = { price: 0, unit: 'طن', unit_price: 400, tons: 10, qty_plan: 25, trucks_needed: 1 };
  const p = OC.pricePerTruck(f);
  ok(p === 4000, '٩) السعر = سعر الطن × الحمولة (٤٠٠ × ١٠)', p);
  const g = Object.assign({}, f, { tons: 25 });
  ok(OC.pricePerTruck(g) === 10000, '١٠) لو الحمولة ٢٥: ٤٠٠ × ٢٥ = ١٠٠٠٠', OC.pricePerTruck(g)); }

// ٦) بلا سعر خالص: مفيش سعر مخترع
{ ok(OC.pricePerTruck({ price: null, unit: 'طن', unit_price: 400, tons: 20 }) === null, '١١) بلا سعر: مفيش سعر مخترع', OC.pricePerTruck({ price: null, unit: 'طن', unit_price: 400, tons: 20 })); }

console.log('RESULT UJ-PRICE-05-QTY pass=' + pass + ' fail=' + fail);
try { H.done(null, { pass: pass, fail: fail }); } catch (e) {}
process.exit(fail ? 1 : 0);
