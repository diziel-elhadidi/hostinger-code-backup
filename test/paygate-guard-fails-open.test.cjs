'use strict';
// ============================================================================
// test/paygate-guard-fails-open.test.cjs — PAYGATE-GUARD-FAILS-OPEN (مسار الفلوس)
//   القاعدة: لو حساب النقلة وقع (computeAll بيرمي)، بوابة الدفع **بتقفل** مش بتفتح.
//   الإصلاح: e680e9b2 — paygate.guard كانت بترجع { ok: true, why: 'COMPUTE_FAILED' }
//   على فشل الحساب، يعني أي عطل في الحساب يفتح الصرف. بقت ok:false وترمي PAY_GATE،
//   والاستثناء بس لمسؤول مالي بسبب مكتوب وبيتسجل في التدقيق.
//   الدليل: على e680e9b2^ الاختبار بيفشل، وعلى e680e9b2 بيعدي.
//   node test/paygate-guard-fails-open.test.cjs
// ============================================================================
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };

// stub آمن: بيستبدل الموديول لو موجود، وبيسيب الشجرة القديمة تشتغل لو مش موجود
const stub = (rel, exports) => { let p = null; try { p = require.resolve(rel); } catch (e) { return false; } require.cache[p] = { id: p, filename: p, loaded: true, exports }; return true; };

let audited = [];
stub('../db', {
  db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }), exec: () => {} },
  getSettings: () => ({ load_pay_gate_mode: 'block', move_pay_gate_mode: 'block' }),
  setSetting: () => {}, audit: (who, act) => { audited.push([who, act]); }, noTest: () => '',
  now: () => '2026-12-25T09:00:00Z',
});
stub('../paysched', { pcts: () => [10, 50, 40] });
stub('../extras', { isFin: () => false });
stub('../gateoverride', { decide: () => ({ ok: false, allowed: false }) });
// الحساب وقع: computeAll بيرمي
stub('../compute', { computeAll: () => { throw new Error('compute exploded'); }, curOf: (c) => String(c || 'جنيه') });

delete process.env.LOAD_PAY_GATE_MODE;
delete process.env.MOVE_PAY_GATE_MODE;

const fresh = (boss) => {
  stub('../scope', { moneyBoss: () => !!boss });
  delete require.cache[require.resolve('../paygate')];
  return require('../paygate');
};

// ١) عامل عادي: الحساب واقع ⇒ مفيش تعدية
let PG = fresh(false);
let ret = null, thrown = null;
try { ret = PG.guard('OP-1', { username: 'ops1', role: 'operations' }, {}, undefined); } catch (e) { thrown = e; }
ok(!(ret && ret.ok === true), 'PAYGATE-GUARD-FAILS-OPEN: الحساب وقع ⇒ بوابة التحميل مش بترجع ok:true', ret);
ok(!!thrown, 'PAYGATE-GUARD-FAILS-OPEN: الحساب وقع ⇒ بوابة التحميل بترفض بخطأ مش بتعدّي', ret);
ok(thrown && thrown.code === 'PAY_GATE', 'PAYGATE-GUARD-FAILS-OPEN: كود الرفض PAY_GATE', thrown && thrown.code);
ok(thrown && thrown.status === 409, 'PAYGATE-GUARD-FAILS-OPEN: الرفض 409 (تعارض مع حالة النقلة — مش 400 طلب غلط)', thrown && thrown.status);
ok(thrown && /حساب/.test(String(thrown.message || '')), 'PAYGATE-GUARD-FAILS-OPEN: الرسالة بتقول إن الحساب وقع', thrown && String(thrown.message).slice(0, 90));

// ٢) الاستثناء الوحيد: مسؤول مالي + سبب مكتوب ⇒ تعدية مسجلة باسمه، مش صمت
PG = fresh(true); audited = [];
let ov = null, ovErr = null;
try { ov = PG.guard('OP-1', { username: 'fin1', name: 'المالية' }, { pay_gate_override: 'الحساب واقع — استثناء مالي مكتوب' }, undefined); } catch (e) { ovErr = e; }
ok(ov && ov.override === true, 'PAYGATE-GUARD-FAILS-OPEN: مسؤول مالي بسبب مكتوب ⇒ استثناء صريح (مش تعدية صامتة)', ov || (ovErr && ovErr.message));
ok(audited.some((a) => a[1] === 'load_pay_gate_override'), 'PAYGATE-GUARD-FAILS-OPEN: الاستثناء بيتسجل في التدقيق', audited);

// ٣) المصدر: مفيش أي مسار بيرجّع ok:true على فشل الحساب
const SRC = require('node:fs').readFileSync(path.join(__dirname, '..', 'paygate.js'), 'utf8');
ok(!/ok:\s*true,\s*why:\s*'COMPUTE_FAILED'/.test(SRC), 'PAYGATE-GUARD-FAILS-OPEN: مفيش مسار في paygate.js بيرجّع ok:true على COMPUTE_FAILED');
ok(/ok:\s*false,\s*why:\s*'COMPUTE_FAILED'/.test(SRC), 'PAYGATE-GUARD-FAILS-OPEN: مسار COMPUTE_FAILED بيرجّع ok:false', SRC.match(/COMPUTE_FAILED[^\n]{0,40}/g));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
