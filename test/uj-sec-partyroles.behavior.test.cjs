'use strict';
// ============================================================================
// UJ-SEC-PARTYROLES — المورد في مصفوفة الصلاحيات مش بيرجع لمصفوفة العميل
//   العيب: دور المورد كان ساقط من المصفوفة، فكان بياخد مصفوفة العميل وfleet=false —
//   يعني المورد مش قادر يضيف عربية ولا سواق، وفي نفس الوقت شايف صلاحيات عميل مش له.
//   القياس سلوكي: بنقرا صلاحيات دور «المورد» ونقارنها بقدرات العميل.
//   الإصلاح: 94affeb7 · الأب: 94affeb7^
//   node test/uj-sec-partyroles.behavior.test.cjs
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('partyroles-');
const D = require('../db');
let pass = 0, fail = 0;
const CODE = 'UJ-SEC-PARTYROLES';
const ok = (l, c, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};
const PR = require('../partyroles');
let supFleet = null, supBase = null, supOffers = null, cliOffers = null, err = null;
try {
  supFleet = PR.permsFor('supplier', { fleet: true });        // منح صريح للأسطول
  supBase = PR.permsFor('supplier', {});                       // المصفوفة الأساسية
  supOffers = PR.permsFor('supplier', { offers: true });       // منح عروض لمورد — لازم يفضل ممنوع
  cliOffers = PR.permsFor('client', { offers: true });         // العميل لسه شغال
} catch (e) { err = e; }
ok('مصفوفة الصلاحيات بتتقرا', !!supFleet && !!cliOffers, err && (err.message || String(err)));
ok('المورد بمنح صريح ياخد الأسطول (يضيف عربية/سواق)', !!supFleet && supFleet.fleet === true, supFleet && { fleet: supFleet.fleet });
ok('المورد على المصفوفة الأساسية (map) — مش ساقط لمصفوفة العميل', !!supBase && supBase.map === true, supBase && { map: supBase.map, request: supBase.request });
ok('المورد مش بياخد عروض حتى بمنح (مصفوفته بتمنعها)', !!supOffers && supOffers.offers === false, supOffers && { offers: supOffers.offers });
ok('المورد مش بيعتمد عربية كعميل', !!supBase && supBase.approve_truck === false, supBase && { approve_truck: supBase.approve_truck });
ok('العميل لسه عنده عروض بمنح صريح (مفيش انحدار)', !!cliOffers && cliOffers.offers === true, cliOffers && { offers: cliOffers.offers });
ok('دور المورد ليه تسمية عربية', !!PR.ROLE_LABELS && !!PR.ROLE_LABELS.supplier && PR.ROLE_LABELS.supplier.ar === 'مورد', PR.ROLE_LABELS && PR.ROLE_LABELS.supplier);
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
