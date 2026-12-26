'use strict';
// ============================================================================
// test/bol-vat-switch.test.js
// قرار محمد 222380752 (عبر main، ٢٢ ديسمبر ٢٠٢٦): الضريبة مقفولة لحد التسجيل.
// القاعدة: يا سطر الضريبة موجود والمبلغ مضاف على الإجمالي، يا الاتنين مش موجودين.
// ممنوع: السطر يتشال والمبلغ يفضل مضاف (ضريبة مخفية على ورقة بتتسلّم للعميل).
// التشغيل: node test/bol-vat-switch.test.js   (من جذر المستودع، من أي ووركتري)
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('bolvats-');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('PASS ' + l); } };

const B = require('../bol');
const D = require('../db');

const p2 = (n) => String(n).padStart(2, '0');
const d = new Date();
const TODAY = d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const BASE = { code: 'OP-2026-0001', status: 'تم التسليم', start_date: TODAY, delivery_date: TODAY, on_time: 'نعم', client: 'CL-1', supplier: 'SUP-1', truck: 'TR-1', driver: 'DR-1', qty_plan: 20, tons: 20, c_rate: 1000, s_rate: 800, c_cur: 'EGP', s_cur: 'EGP', c_calc: 'بالطن', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'بضائع عامة', client_name: 'عميل تجريبي', supplier_name: 'مورد تجريبي' };
const EXTRA = { trucks: { code: 'TR-1', type: 'تريلا', head_plate: 'س ن ص 555', head_exp: '2027-06-01' }, drivers: { code: 'DR-1', name: 'سواق تجريبي' }, parties: { code: 'CL-1', name: 'عميل تجريبي' } };

// السويتش في قاعدة الدريل نفسها اللي bol.js فتحها
// 2026-12-26: التفعيل بقى بوابة (vatgate) — المفتاح لوحده مش دليل. التيست بيكتب نفس شكل السجل
// اللي البوابة بتكتبه (تاريخ تسجيل + رقم ضريبي مسجل + مين + نص التأكيد) عشان يختبر العرض مش البوابة.
const setSwitch = (v) => {
  // 2026-12-27: التفعيل بقى بوابة vatgate (b777a7ab) — المفتاح المكتوب مباشرة على settings
  // بيتعامل كـ«مش مفعّل». التيست بيفعّل من البوابة بنفس شروطها (رقم ضريبي مسجل مؤكد + تأكيد مكتوب + تاريخ تسجيل).
  // الأمر: محمد 268643274 · 268655394.
  const VG = require('../vatgate');
  const U = { username: 'bol-vat-switch-test', role: 'acc_mgr' };
  const on = String(v) === 'true' || String(v) === '1';
  if (v == null || !on) {
    D.db.prepare("DELETE FROM settings WHERE k='vat_registered'").run();
    D.db.prepare("DELETE FROM settings WHERE k='vat_registration'").run();
  } else {
    D.db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('company_tax_id',?)").run(JSON.stringify('762692901'));
    D.db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('tax_no_confirmed',?)").run(JSON.stringify(true));
    VG.activate({ user: U, confirm: VG.CONFIRM_PHRASE, registered_at: '2026-12-14' });
  }
};
const render = (trip) => {
  const snap = B.buildSnapshot(trip, EXTRA);
  const html = B.printHtml({ snapshot: JSON.stringify(snap), verify_code: 'CCCC-0001', bol_no: 'DZL-2026-0091', signatures: [] }, 'client', {});
  return { money: snap.money || {}, html };
};

// ---------- ١) السويتش مقفول (غايب) + ضريبة مسجّلة على النقلة ----------
setSwitch(null);
let r = render(Object.assign({}, BASE, { c_vat_amt: 2800 }));
ok(r.money.client_prevat === 20000, 'الأساس قبل الضريبة ٢٠٬٠٠٠', r.money.client_prevat);
ok(r.money.client_total === 20000, 'السويتش مقفول + ضريبة مسجّلة ⇒ الإجمالي ٢٠٬٠٠٠ (الضريبة مش مضافة)', r.money.client_total);
ok(!/ضريبة القيمة المضافة/.test(r.html), 'ومفيش سطر ضريبة في الـHTML خالص');
ok(!/تُحتسب على الفاتورة/.test(r.html), 'ومفيش ملاحظة ضريبة');

// ---------- ٢) السويتش مقفول بقيمة صريحة false ----------
setSwitch('false');
r = render(Object.assign({}, BASE, { c_vat_amt: 2800 }));
ok(r.money.client_total === 20000 && !/ضريبة القيمة المضافة/.test(r.html), 'vat_registered=false نفس السلوك بالحرف');

// ---------- ٣) السويتش مفتوح + ضريبة مسجّلة ----------
setSwitch('true');
r = render(Object.assign({}, BASE, { c_vat_amt: 2800 }));
ok(r.money.vat_registered === true, 'السويتش مفتوح اتقرأ صح', r.money.vat_registered);
ok(r.money.client_total === 22800, 'السويتش مفتوح ⇒ الإجمالي ٢٢٬٨٠٠ (الضريبة مضافة)', r.money.client_total);
ok(/ضريبة القيمة المضافة/.test(r.html), 'وسطر الضريبة ظاهر');

// ---------- ٤) السويتش مفتوح + مفيش ضريبة مسجّلة ⇒ ملاحظة بس ----------
r = render(BASE);
ok(r.money.client_total === 20000, 'من غير ضريبة مسجّلة الإجمالي ٢٠٬٠٠٠', r.money.client_total);
ok(/تُحتسب على الفاتورة/.test(r.html), 'والملاحظة ظاهرة (السويتش مفتوح)');

// ---------- ٤ب) المسار التاني: مفيش c_vat_amt ومفيش cinv والسويتش مقفول ----------
setSwitch(null);
r = render(BASE);
ok(r.money.client_prevat === 20000, '٤ب) قبل الضريبة ٢٠٬٠٠٠', r.money.client_prevat);
ok(r.money.client_total === 20000, '٤ب) مقفول + مفيش c_vat_amt + مفيش cinv ⇒ الإجمالي ٢٠٬٠٠٠ بالحرف', r.money.client_total);
ok(/20,000\.00/.test(r.html), '٤ب) والرقم المطبوع في الـHTML 20,000.00');
ok(!/2,800|2800/.test(r.html), '٤ب) والـ14% المحسوبة (٢٬٨٠٠) مش مطبوعة في أي مكان');
ok(!/ضريبة القيمة المضافة/.test(r.html), '٤ب) ومفيش سطر ضريبة');

// ---------- ٥) الحالة اللي بتمنع الرجوع ----------
setSwitch(null);
r = render(Object.assign({}, BASE, { c_vat_amt: 5000 }));
ok(r.money.client_total === r.money.client_prevat, 'مستحيل: إجمالي فيه ضريبة وسطر مش موجود — الإجمالي = قبل الضريبة دايمًا لما السويتش مقفول', { total: r.money.client_total, prevat: r.money.client_prevat });

// ---------- ٦) السويتش مقفول + الإجمالي المحسوب (cinv) فيه الضريبة ----------
// ده العيب اللي الفيكس ده بيمسكه: cinv (compute.js) = السعر + c_vat_amt، والسطر مش بيتطبع لأن
// السويتش مقفول → العميل بياخد ورقة الإجمالي فيها ضريبة والسطر مش موجود (ضريبة مخفية).
setSwitch(null);
r = render(Object.assign({}, BASE, { c_vat_amt: 2800, cinv: 22800 }));
ok(r.money.client_total === 20000, '٦) مقفول + cinv فيه ضريبة ⇒ الإجمالي المطبوع ٢٠٬٠٠٠ (الضريبة اتشالت من الإجمالي)', r.money.client_total);
ok(!/ضريبة القيمة المضافة/.test(r.html), '٦) ومفيش سطر ضريبة');
ok(!/22,800|22800/.test(r.html), '٦) والـ٢٢٬٨٠٠ مش مطبوع في أي مكان');

// ---------- ٧) السويتش مفتوح + نفس الـcinv ⇒ الاتنين مع بعض ----------
setSwitch('true');
r = render(Object.assign({}, BASE, { c_vat_amt: 2800, cinv: 22800 }));
ok(r.money.client_total === 22800, '٧) مفتوح ⇒ الإجمالي ٢٢٬٨٠٠', r.money.client_total);
ok(/ضريبة القيمة المضافة/.test(r.html) && /2,800\.00/.test(r.html), '٧) والسطر ظاهر بمبلغه ٢٬٨٠٠ — يا الاتنين مع بعض');

console.log('\nBOL-VAT-SWITCH: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
