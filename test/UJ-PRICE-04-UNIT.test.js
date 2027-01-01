'use strict';
// UJ-PRICE-04 — تحديد وحدة الحساب: الوحدة بتتحدد على الطلب والسعر بيتحسب بيها
// الكود: meta.js:536 (حقل unit إجباري + calc) · meta.js:296 qtyInUnit · offer-cost.js:15 pricePerTruck
const path = require('node:path'); const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('price04');
let pass = 0, fail = 0; const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
const M = require(path.join(ROOT, 'meta.js'));
const OC = require(path.join(ROOT, 'offer-cost.js'));
const fld = (k) => (M.entities.offers.fields || []).find((f) => f.k === k) || {};

// ١) الوحدة حقل إجباري على الطلب، بلا قيمة افتراضية
{ const u = fld('unit');
  ok(u.t === 'select', '١) وحدة الحساب قايمة اختيار مش نص حر', u.t);
  ok(u.reqNew === true, '٢) الوحدة مطلوبة على الطلب الجديد (reqNew)', u.reqNew);
  ok(u.dflt === undefined && u.default === undefined, '٣) مفيش قيمة افتراضية — لازم تختار', { d: u.dflt, df: u.default });
  ok(Array.isArray(u.opts) && u.opts.includes('طن') && u.opts.includes('عربية'), '٤) القايمة فيها طن وعربية', u.opts); }

// ٢) طريقة الحساب موجودة كقايمة والوحدات مربوطة بيها
{ const c = fld('calc');
  ok(Array.isArray(c.opts) && c.opts.length >= 5, '٥) طريقة الحساب ٥ أنواع', c.opts);
  ok(Array.isArray(M.CALCS) && M.CALCS.includes('بالوزن (طن)'), '٦) CALCS فيها «بالوزن (طن)»', M.CALCS); }

// ٣) الحساب بيمشي على الوحدة المختارة
{ ok(M.qtyInUnit({ qty_plan: 20, tons: 5 }, 'طن') === 20, '٧) طن: الكمية المتفق عليها', M.qtyInUnit({ qty_plan: 20, tons: 5 }, 'طن'));
  ok(M.qtyInUnit({ qty_plan: 20, tons: 5 }, 'عربية') === 1, '٨) عربية: نقلة واحدة', M.qtyInUnit({ qty_plan: 20, tons: 5 }, 'عربية'));
  ok(M.qtyInUnit({ qty_plan: 20, tons: 5 }, 'كيلو') === 20000, '٩) كيلو: الأطنان × ١٠٠٠', M.qtyInUnit({ qty_plan: 20, tons: 5 }, 'كيلو'));
  ok(M.qtyInUnit({ qty_plan: 20, tons: 5, pallets: 12 }, 'بالتة') === 12, '١٠) بالتة: عدد البالتات', M.qtyInUnit({ qty_plan: 20, tons: 5, pallets: 12 }, 'بالتة'));
  ok(M.qtyInUnit({ qty_plan: 20, tons: 5 }, 'م3') == null, '١١) م3 بلا أبعاد = مفيش كمية (مش صفر مخترع)', M.qtyInUnit({ qty_plan: 20, tons: 5 }, 'م3')); }

// ٤) سعر النقلة بيتحسب بالوحدة: طن × كمية، أو سعر النقلة زي ما هو
{ const perTon = OC.pricePerTruck({ price: 900, unit: 'طن', unit_price: 500, tons: 20, trucks_needed: 1 });
  ok(perTon === 10000, '١٢) وحدة طن: سعر الشاحنة = سعر الطن × ٢٠', perTon);
  const perTrip = OC.pricePerTruck({ price: 900, unit: 'نقلة', unit_price: 500, tons: 20, trucks_needed: 1 });
  ok(perTrip === 900, '١٣) وحدة نقلة: السعر المقطوع زي ما هو', perTrip);
  const twoTrucks = OC.pricePerTruck({ price: 900, unit: 'طن', unit_price: 500, tons: 20, trucks_needed: 2 });
  ok(twoTrucks === 5000, '١٤) عربيتين: نصيب الشاحنة = السعر × الكمية ÷ العربيات', twoTrucks); }

console.log('RESULT UJ-PRICE-04-UNIT pass=' + pass + ' fail=' + fail);
try { H.done(null, { pass: pass, fail: fail }); } catch (e) {}
process.exit(fail ? 1 : 0);
