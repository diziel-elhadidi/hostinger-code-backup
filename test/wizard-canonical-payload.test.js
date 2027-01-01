'use strict';
// test/wizard-canonical-payload.test.js — WIZ-CALC-CANON + WIZ-TRUCK-TYPE-BARE + WIZ-CARGO-VALUE-ALWAYS + WIZ-PERMIT-PAYLOAD (٢٩ ديسمبر ٢٠٢٦)
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const slice = (startMark, endMark) => { const a = SRC.indexOf(startMark); if (a < 0) return ''; const b = SRC.indexOf(endMark, a); return b < 0 ? '' : SRC.slice(a, b); };

// ---------- WIZ-CALC-CANON ----------
const calcSrc = slice('const CALC_CANON = (v) => {', '// WIZ-TRUCK-TYPE-BARE');
ok(!!calcSrc, 'WIZ-CALC-CANON: لقيت الدالة');
let CALC = null;
try { CALC = new Function(calcSrc + '\nreturn CALC_CANON;')(); } catch (e) { }
ok(typeof CALC === 'function', 'WIZ-CALC-CANON: الدالة اتبنت');
if (typeof CALC === 'function') {
  const cases = [['شحنه', 'بالنقلة (مبلغ مقطوع)'], ['طن', 'بالوزن (طن)'], ['عدد', 'بالعدد'], ['بالته', 'بالعدد'], ['م3', 'بالعدد'], ['إيجار يومي', 'إيجار يومي'], ['إيجار شهري', 'إيجار شهري'], ['حاوية 20', 'بالعدد'], ['سيارة', 'بالنقلة (مبلغ مقطوع)'], ['', '']];
  cases.forEach(function (c) { ok(CALC(c[0]) === c[1], 'WIZ-CALC-CANON: «' + c[0] + '» → «' + c[1] + '»', CALC(c[0])); });
}
ok(/b\.calc = CALC_CANON\(unitSel\.value\)/.test(SRC), 'WIZ-CALC-CANON: الإرسال بيستخدم الخريطة');
ok(!/b\.calc = String\(unitSel\.value/.test(SRC), 'WIZ-CALC-CANON: مفيش إرسال للنص الخام');

// ---------- WIZ-TRUCK-TYPE-BARE ----------
const aliasSrc = slice('const TRUCK_TYPE_ALIAS =', 'const truckTypeBare = () => {');
const fnSrc = slice('const truckTypeBare = () => {', 'const send = async () => {');
ok(!!aliasSrc && !!fnSrc, 'WIZ-TRUCK-TYPE-BARE: لقيت الدالة');
let bare = null;
try { bare = new Function(aliasSrc + fnSrc + '\nreturn truckTypeBare;')(); } catch (e) { }
ok(typeof bare === 'function', 'WIZ-TRUCK-TYPE-BARE: الدالة اتبنت');
ok(/truck_type: truckTypeBare\(\)/.test(SRC), 'WIZ-TRUCK-TYPE-BARE: الإرسال بيستخدم الاسم لوحده');
ok(!/truck_type: w\.truck_type\.value/.test(SRC), 'WIZ-TRUCK-TYPE-BARE: مفيش إرسال للنص المركّب');

// ---------- WIZ-CARGO-VALUE-ALWAYS ----------
ok(/if \(_cv\) b\.cargo_value = _cv;/.test(SRC), 'WIZ-CARGO-VALUE-ALWAYS: القيمة بتتبعت دايمًا');
const sendSrc = slice('const send = async () => {', 'const b = {');
ok(sendSrc.indexOf("if (b.ins_type === 'insured') b.cargo_value") < 0, 'WIZ-CARGO-VALUE-ALWAYS: مفيش ربط بالتأمين في مسار الإرسال');
ok(!/cvFld\.style\.display = 'none'/.test(SRC), 'WIZ-CARGO-VALUE-ALWAYS: الحقل مش مخفي');

// ---------- WIZ-PERMIT-PAYLOAD ----------
ok(/'permit_req', 'permit_type', 'permit_no', 'permit_exp'/.test(SRC), 'WIZ-PERMIT-PAYLOAD: رقم التصريح وصلاحيته في قايمة الـpayload بتاعة الإرسال');

console.log('\nwizard-canonical-payload: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
