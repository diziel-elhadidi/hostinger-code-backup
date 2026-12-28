'use strict';
// ============================================================================
// LOADING-FEES-OUTSIDE-ADMIN-BASE — التحميل والتفريغ لما يكونوا على العميل: بند مارّ
// **برّه** وعاء الإداري ٣٪.
//   مصدر القرار: محمد ٢٨ ديسمبر ٧:٤٧م — «الفرق ٦٠ ج على نقلة ٦١٥٠٠ (١٨٤٥ مقابل ١٩٠٥)».
//   المقيس: الإداري = ٣٪ من ٦١٥٠٠ = ١٨٤٥، مش ٣٪ من ٦٣٥٠٠ = ١٩٠٥ — يعني التحميل والتفريغ
//   مش داخلين الوعاء، وظاهرين كبنود مارّة بقيمهم.
//   node test/loading-fees-outside-admin-base.test.js
// ============================================================================
const H = require('./_evharness').boot('loadfees');
const _ok0 = H.ok.bind(H); H.ok = (c, l, x) => _ok0(c, 'LOADING-FEES-OUTSIDE-ADMIN-BASE: ' + l, x);
const D = H.D, ins = H.ins;
ins('parties', { code: 'CL-LF', type: 'عميل مباشر', name: 'عميل التحميل', status: 'نشط', approval: 'معتمد', credit_limit: 0, credit_days: 0 });
const mk = (n, extra) => { const off = 'OF-LF' + n, op = 'OP-LF' + n;
  ins('offers', { code: off, date: '2026-12-20', client: 'CL-LF', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', tons: 20, trucks_needed: 1, price: 61500, unit_price: null, currency: 'جنيه', s_currency: 'جنيه', is_test: 0 });
  ins('operations', Object.assign({ code: op, offer: off, status: 'منفذة', start_date: '2026-12-21', tons: 20, c_rate: 61500, c_cur: 'جنيه', s_rate: 45000, s_cur: 'جنيه' }, extra || {}));
  return op; };
const WITH = mk(1, { loading_fee: 1200, unloading_fee: 800 });
const WITHOUT = mk(2, {});
D.bump();
const R = require('../compute').computeAll();
const op = (c) => (R.R.operations || []).find((x) => x.code === c) || {};
const comps = (o) => (o.cp_components || []).reduce((a, c) => (a[c.key] = c.value, a), {});
const a = op(WITH), b = op(WITHOUT);
const ca = comps(a), cb = comps(b);

// ١) الإداري على ٦١٥٠٠ مش على ٦٣٥٠٠
H.ok(Number(a.cp_admin) === 1845, 'الإداري = ١٨٤٥ (٣٪ من ٦١٥٠٠)', a.cp_admin);
H.ok(Number(a.cp_admin) !== 1905, 'الإداري مش ١٩٠٥ (٣٪ من ٦١٥٠٠+٢٠٠٠)', a.cp_admin);
H.ok(Number(a.cp_admin) === Number(b.cp_admin), 'الإداري زي ما هو سواء التحميل والتفريغ على العميل أو لأ (مش داخل الوعاء)', { with: a.cp_admin, without: b.cp_admin });

// ٢) البنود المارّة ظاهرة بقيمتها وبرّه الإداري
H.ok(Number(ca.loading_fee) === 1200 && Number(ca.unloading_fee) === 800, 'التحميل والتفريغ ظاهرين كبنود بقيمتهم', { l: ca.loading_fee, u: ca.unloading_fee });
H.ok(Number(cb.loading_fee || 0) === 0 && Number(cb.unloading_fee || 0) === 0, 'من غير تحميل/تفريغ: صفر (مفيش بند وهمي)', { l: cb.loading_fee, u: cb.unloading_fee });

// ٣) سعر العميل متساوي في الحالتين (البنود مارّة مش مضافة على سعره)
H.ok(Number(a.client_price) === 61500 && Number(b.client_price) === 61500, 'سعر العميل ٦١٥٠٠ في الحالتين — البنود مارّة', { with: a.client_price, without: b.client_price });

const f = H.T.fail.length;
console.log('\n' + (f ? 'FAILED — ' : 'OK — ') + '✓' + H.T.pass + ' ✗' + f);
process.exit(f ? 1 : 0);
