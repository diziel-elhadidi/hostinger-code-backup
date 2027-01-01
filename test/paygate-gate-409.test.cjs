'use strict';
// ============================================================================
// test/paygate-gate-409.test.cjs — أمر-٥٠٩ (١) · أمر-٥١٤
//   بوابة الدفع بترفض لأن **حالة النقلة** مش متوافقة (مفيش سعر، أو الحساب وقع)،
//   مش لأن الطلب نفسه غلط ⇒ الحالة الصحيحة 409 Conflict مش 400 Bad Request.
//   القيمة اللي بتتقاس: `err.status` اللي الواجهة والعميل بيقروا منه (400 كانت بتخلي
//   الشاشة تعرضه كأن المستخدم كتب حاجة غلط، و409 معناها «صلّح حالة النقلة»).
//   node test/paygate-gate-409.test.cjs
// ============================================================================
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };
const stub = (rel, ex) => { let p = null; try { p = require.resolve(rel); } catch (e) { return false; } require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; return true; };

let audited = [];
stub('../db', {
  db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }), exec: () => {} },
  getSettings: () => ({ load_pay_gate_mode: 'block', move_pay_gate_mode: 'block' }),
  setSetting: () => {}, audit: (who, act) => { audited.push([who, act]); }, noTest: () => '',
  now: () => '2026-12-27T09:00:00Z',
});
stub('../paysched', { pcts: () => [10, 50, 40] });
stub('../extras', { isFin: () => false });
stub('../gateoverride', { decide: () => ({ ok: false, allowed: false }) });

delete process.env.LOAD_PAY_GATE_MODE;
delete process.env.MOVE_PAY_GATE_MODE;
const fresh = () => { stub('../scope', { moneyBoss: () => false }); delete require.cache[require.resolve('../paygate')]; return require('../paygate'); };

// ---- ١) الحساب وقع (COMPUTE_FAILED) ⇒ 409 ----
stub('../compute', { computeAll: () => { throw new Error('compute exploded'); }, curOf: (c) => String(c || 'جنيه') });
let PG = fresh(), e1 = null;
try { PG.guard('OP-1', { username: 'ops1', role: 'operations' }, {}, undefined); } catch (e) { e1 = e; }
ok(e1 && e1.code === 'PAY_GATE', 'GATE-409: الحساب وقع ⇒ كود PAY_GATE', e1 && e1.code);
ok(e1 && e1.status === 409, 'GATE-409: الحساب وقع ⇒ الحالة 409 (تعارض حالة) مش 400', e1 && e1.status);

console.log('\n' + (fail ? 'FAILED: ' + fail + ' فشل · ' + pass + ' نجح' : 'PASSED: ' + pass + ' فحص'));
process.exit(fail ? 1 : 0);
