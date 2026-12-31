'use strict';
// ============================================================================
// ADMIN-FEE-SETTINGS-276 — قرار محمد ٢٣ ديسمبر (أمر-276، عبر main):
// كل نسبة من الإعدادات، وتجاوز لكل نقلة. نسبة الرسوم الإدارية = settings.admin_fee_pct
// (أو 0.03 لو مش متظبطة)، وأي تجاوز جوه pricing.sales_layer.cases[..].admin_pct
// أو pricing.sales_layer.admin_pct **مابيدخلش في الحساب خالص**.
//
//   node test/admin-fee-settings-276.test.js
//
// الدليل: بنزرع تجاوز حالة = 0.12 في الإعدادات، وبنغيّر settings.admin_fee_pct لـ0.04.
//   الفرع  → النسبة 0.04 (الإعداد هو اللي بيحكم)
//   6466f44b → النسبة 0.12 (تجاوز الحالة بيسبق الإعداد — العيب)
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('adminfee-');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('PASS ' + l); } };

const D = require('../db');
const PL = require('../pricelayer');

const setPricing = (patch) => {
  let p = {};
  try { p = JSON.parse((D.db.prepare("SELECT v FROM settings WHERE k='pricing'").get() || {}).v || '{}'); } catch (e) { p = {}; }
  p.sales_layer = Object.assign({}, p.sales_layer || {}, patch);
  D.db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('pricing',?)").run(JSON.stringify(p));
};
const setAdminFee = (v) => {
  if (v == null) D.db.prepare("DELETE FROM settings WHERE k='admin_fee_pct'").run();
  else D.db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('admin_fee_pct',?)").run(JSON.stringify(v));
  D.bump();
};

// تجاوز حالة = 0.12 (الشكل اللي الترحيل بيزرعه) — مالوش أي أثر بعد الإصلاح
setPricing({ cases: { single: { admin_pct: 0.12, comm_pct: 0.2, agent_pct: 0.02 }, consolidated: { admin_pct: 0.12, comm_pct: 0.2, agent_pct: 0.02 } }, admin_pct: 0.12 });

// ١) الإعداد = 0.04 لازم يحكم
setAdminFee(0.04);
let r = PL.ratesFor('single');
ok(Math.abs(r.admin_pct - 0.04) < 1e-9, 'settings.admin_fee_pct=0.04 هو اللي بيحكم على الحالة «فردية»', r.admin_pct);
ok(PL.adminPct() === 0.04, 'adminPct() بياخد من الإعداد', PL.adminPct());

// ٢) الإعداد مش موجود → الافتراضي 0.03 (مش 0.12)
setAdminFee(null);
r = PL.ratesFor('single');
ok(Math.abs(r.admin_pct - 0.03) < 1e-9, 'من غير إعداد = الافتراضي 0.03 مش تجاوز الحالة 0.12', r.admin_pct);

// ٣) تجاوز الحالة لوحده (من غير إعداد) مابيغيّرش حاجة
setAdminFee(0.03);
r = PL.ratesFor('consolidated');
ok(Math.abs(r.admin_pct - 0.03) < 1e-9, 'حالة «مجمّعة» كمان بتاخد الإعداد مش تجاوزها', r.admin_pct);

// ٤) الحالة اللي افتراضها مختلف (عقد = ٠٪) مابتتأثرش بالإعداد العام
const DEF = PL.DEFAULT_CASES || {};
const zeroKey = Object.keys(DEF).find((k) => DEF[k] && Math.abs(+DEF[k].admin_pct) < 1e-9);
if (zeroKey) {
  setAdminFee(0.04);
  const rz = PL.ratesFor(zeroKey);
  ok(Math.abs(rz.admin_pct) < 1e-9, 'حالة افتراضها ٠٪ (' + zeroKey + ') فضلت ٠٪ مش 0.04', rz.admin_pct);
} else { console.log('SKIP:', 'مفيش حالة افتراضها ٠٪ في القايمة — اتخطّى'); }

console.log('\n' + (fail ? 'FAILED ' : 'OK ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
