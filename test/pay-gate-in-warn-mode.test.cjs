'use strict';
// ============================================================================
// test/pay-gate-in-warn-mode.test.cjs — PAY-GATE-IN-WARN-MODE (مسار الفلوس، بند 300)
//   القاعدة: من غير أي إعداد، بوابتا التحميل والتحرك **بتمنع** (block) — مش بتسجل وتعدّي (warn).
//   الإصلاح: cfde48ea (أمر-٢٦٨) — DEF_MODE كان 'warn' فالبوابة بتسجل وتفتح، بقى 'block'.
//   الدليل: على cfde48ea^ الاختبار بيفشل، وعلى cfde48ea بيعدي.
//   node test/pay-gate-in-warn-mode.test.cjs
// ============================================================================
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };
const stub = (rel, exports) => { let p = null; try { p = require.resolve(rel); } catch (e) { return false; } require.cache[p] = { id: p, filename: p, loaded: true, exports }; return true; };

let SET = {};
stub('../db', {
  db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }), exec: () => {} },
  getSettings: () => SET, setSetting: () => {}, audit: () => {}, noTest: () => '', now: () => '2026-12-25T09:00:00Z',
});
stub('../paysched', { pcts: () => [10, 50, 40] });
stub('../setaudit', { noteSet: () => {}, noteFallback: () => {} });
stub('../statuses', { ST: { OP_CANCELED: 'ملغاة', OP_UNDER: 'تحت التشغيل' } });
stub('../scope', { moneyBoss: () => false });
stub('../gateoverride', { decide: () => ({ ok: false, allowed: false }) });
stub('../compute', { computeAll: () => ({}), curOf: (c) => String(c || 'جنيه') });
delete process.env.LOAD_PAY_GATE_MODE;
delete process.env.MOVE_PAY_GATE_MODE;

const fresh = () => { delete require.cache[require.resolve('../paygate')]; return require('../paygate'); };
const comp = { maps: { ops: new Map([['OP-1', { code: 'OP-1', status: 'تحت التشغيل', client_price: 10000, c_cur: 'جنيه', c_class: 'فرد', offer: 'OF-1' }]]) }, R: { operations: [] } };

// ١) الافتراضي: من غير أي إعداد = block على البوابتين
SET = {};
let PG = fresh();
ok(PG.mode() === 'block', 'PAY-GATE-IN-WARN-MODE: من غير إعداد، بوابة التحميل = block', PG.mode());
ok(PG.moveMode() === 'block', 'PAY-GATE-IN-WARN-MODE: من غير إعداد، بوابة التحرك = block', PG.moveMode());

// ٢) السلوك: تحميل بلا تحصيل ⇒ مرفوض، مش «تسجيل وتعدية»
let t1 = null, r1 = null;
try { r1 = PG.guard('OP-1', { username: 'ops1', role: 'operations' }, {}, comp); } catch (e) { t1 = e; }
ok(!(r1 && r1.warn === true), 'PAY-GATE-IN-WARN-MODE: تحميل بلا تحصيل ⇒ مفيش تعدية بوضع warn', r1);
ok(t1 && t1.code === 'PAY_GATE', 'PAY-GATE-IN-WARN-MODE: الرفض بكود PAY_GATE', t1 && t1.code);

// ٣) نفس القاعدة على بوابة التحرك
let t2 = null, r2 = null;
try { r2 = PG.guardMove('OP-1', { username: 'ops1', role: 'operations' }, {}, comp); } catch (e) { t2 = e; }
ok(!(r2 && r2.warn === true), 'PAY-GATE-IN-WARN-MODE: تحرك بلا عربون ⇒ مفيش تعدية بوضع warn', r2);
ok(t2 && t2.code === 'MOVE_PAY_GATE', 'PAY-GATE-IN-WARN-MODE: الرفض بكود MOVE_PAY_GATE', t2 && t2.code);

// ٤) الإعداد المكتوب بيتحترم: warn صريح = تسجيل وتعدية
SET = { load_pay_gate_mode: 'warn' };
PG = fresh();
let r3 = null, t3 = null;
try { r3 = PG.guard('OP-1', { username: 'ops1', role: 'operations' }, {}, comp); } catch (e) { t3 = e; }
ok(r3 && r3.warn === true, 'PAY-GATE-IN-WARN-MODE: warn مكتوب صريح ⇒ بيسجل ويعدّي', r3 || (t3 && t3.message));

// ٥) ومتغير البيئة لسه مخرج طوارئ صريح
SET = {}; process.env.LOAD_PAY_GATE_MODE = 'off';
PG = fresh();
let r4 = null, t4 = null;
try { r4 = PG.guard('OP-1', { username: 'ops1', role: 'operations' }, {}, comp); } catch (e) { t4 = e; }
ok(r4 && r4.ok === true && r4.why === 'OFF', 'PAY-GATE-IN-WARN-MODE: off من البيئة ⇒ مفتوحة (مخرج طوارئ)', r4 || (t4 && t4.message));
delete process.env.LOAD_PAY_GATE_MODE;

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
