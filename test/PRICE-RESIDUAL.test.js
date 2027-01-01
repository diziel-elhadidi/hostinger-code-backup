'use strict';
// PRICE-RESIDUAL — معادلة التوزيع: صافي ديزل = سعر العميل − المالك − التأمين − الوكيل (قرار محمد)
//   node test/PRICE-RESIDUAL.test.js
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('priceres');
const MR = require(path.join(ROOT, 'moneyrule.js'));
const PL = require(path.join(ROOT, 'pricelayer.js'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
const cfg = { owner: 0.80, admin: PL.settingsAdminPct(), diesel: PL.settingsCommissionPct(), agent: 0.02, ins_reserve: PL.insuranceReservePct(), ins_mode: PL.insuranceMode() };
const r = MR.split(10300, 8000, { cfg, settings: H.D.getSettings() || {}, hasAgent: true, extras: 0 });
const expect = Math.round((10300 - r.owner - r.insurance_reserve - r.agent) * 100) / 100;
ok(r.ok, '١) التوزيع بيرجع نجاح', r.ok);
ok(r.commission_net === Math.round((10300 * cfg.diesel - r.admin) * 100) / 100, '٢) صافي ديزل = ٨٪ × المدفوع ١٠٬٣٠٠ − الإداري = ٥١٥ (قاعدة المدفوع)', { got: r.commission_net, want: Math.round((10300 * cfg.diesel - r.admin) * 100) / 100 });
ok(r.diesel_net === r.commission_net, '٣) diesel_net = commission_net (نفس الرقم مش رقمين)', { a: r.diesel_net, b: r.commission_net });
ok(r.diesel === Math.round((r.commission_net + r.admin) * 100) / 100, '٤) إجمالي ديزل = صافي + الإداري', { d: r.diesel, c: r.commission_net, a: r.admin });
ok(r.admin === Math.round(r.admin_base * cfg.admin * 100) / 100, '٥) الإداري = نسبته × أساسه', { a: r.admin, base: r.admin_base });
ok(r.owner === 7931, '٦) نصيب المالك = الباقي ١٠٬٣٠٠ − ديزل ٨٢٤ − تأمين ١٬٣٣٩ − وكيل ٢٠٦ = ٧٬٩٣١', r.owner);
console.log('RESULT PRICE-RESIDUAL pass=' + pass + ' fail=' + fail);
try { H.done(null, { pass: pass, fail: fail }); } catch (e) { }
process.exit(fail ? 1 : 0);
