'use strict';
// test/11b-custody-fail-open.test.js — CUSTODY-FAIL-OPEN (دفعة ١١-ب)
// العيب: شاشة السواق كانت بتقول «تم تأكيد استلام العهدة» بمجرد وجود تأكيد سواق قديم (custody_confirmed)،
// حتى لو السيرفر مابعتش حالة العهدة الحقيقية (custody_state.gate) أو بعت إن البوابة مقفولة. يعني الشاشة
// بتفتح على الفشل: السواق يقرا «متأكدة» ويضغط التحرك والسيرفر يرفض.
// الإصلاح: custConfirmedNow(t) — مفيش «متأكدة» غير لما السيرفر يقول البوابة مفتوحة، والحالة الغايبة = مش متأكدة.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const iA = SRC.indexOf('function custConfirmedNow(t) {');
// MERGE-DROPPED-FUNCTIONS (2026-12-25): drvCustConfirm اتشال (شيت الإقرار drvCustAckSheet حلّ محله)،
// فحدّ القطع بقى أول تعريف دالة بعد custConfirmedNow — مش اسم دالة معيّنة.
const _after = /\n(?:async[ \t]+)?function[ \t]+/g; _after.lastIndex = iA + 1;
const _m = _after.exec(SRC);
const iB = iA > 0 && _m ? _m.index + 1 : -1;
const hasFn = iA > 0 && iB > iA;
ok(hasFn, 'الدالة custConfirmedNow موجودة في public/app.js قبل drvCustConfirm');
const fn = hasFn ? new Function(SRC.slice(iA, iB) + '\nreturn custConfirmedNow;')() : null;

if (fn) {
  // ١) الحالة الغايبة = مش متأكدة (ده كان الفتح على الفشل)
  ok(fn({ custody_confirmed: true }) === false, 'السيرفر مابعتش حالة العهدة + تأكيد قديم → مش متأكدة');
  ok(fn({ custody_confirmed: true, custody_state: null }) === false, 'custody_state = null → مش متأكدة');
  ok(fn({ custody_confirmed: true, custody_state: {} }) === false, 'custody_state من غير gate → مش متأكدة');
  // ٢) البوابة مقفولة = مش متأكدة حتى لو فيه تأكيد سواق
  ok(fn({ custody_confirmed: true, custody_state: { gate: { required: true, ok: false, blocked: ['إقرار العميل'] } } }) === false, 'البوابة مقفولة → مش متأكدة');
  // ٣) البوابة مفتوحة والسواق مقر = متأكدة
  ok(fn({ custody_confirmed: true, custody_state: { gate: { required: true, ok: true } } }) === true, 'البوابة مفتوحة + تأكيد السواق → متأكدة');
  // ٤) مفيش تأكيد سواق = مش متأكدة حتى لو البوابة مفتوحة (مش بنقول متأكدة بالنيابة عنه)
  ok(fn({ custody_confirmed: false, custody_state: { gate: { required: true, ok: true } } }) === false, 'مفيش تأكيد سواق → مش متأكدة');
  // ٥) نقلة مفيش عليها عهدة مطلوبة = مفيش حاجة تتأكد
  ok(fn({ custody_confirmed: true, custody_state: { gate: { required: false, ok: true } } }) === true, 'مفيش عهدة مطلوبة → مفيش تأكيد مطلوب');
  ok(fn(null) === false, 'مفيش رحلة → مش متأكدة');
}

// ٦) الشاشة نفسها بقت بتقرا من الدالة، مش من العلم القديم
ok(!/t\.custody_required && t\.custody_confirmed\)/.test(SRC), 'سطر «تم تأكيد استلام العهدة» مابقاش بيقرا t.custody_confirmed لوحده');
ok(/t\.custody_required && custConfirmedNow\(t\)\)/.test(SRC), 'سطر «تم تأكيد استلام العهدة» بيقرا custConfirmedNow(t)');
ok(/t\.custody_required && !custConfirmedNow\(t\)/.test(SRC), 'سطر التحذير («أكّد استلامها») بيقرا custConfirmedNow(t)');

console.log('\n11b-custody-fail-open: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
