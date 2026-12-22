'use strict';
// ============================================================================
// test/move-pay-gate-switch.test.js — MOVE-PAY-GATE-SWITCH (٢٢ ديسمبر ٢٠٢٦)
//   البوابة كانت مبنية ومقفولة: paygate.js:14 DEF_MODE='warn'، ومفتاح move_pay_gate_mode
//   مش في إعدادات النظام (meta.js) ولا في الشاشة. يعني على برود العربية بتتحرك من غير عربون
//   والبوابة بتسجّل بس — عكس سيناريو ٣ اللي محمد طلبه: «فرد مادفعش المقدم: العربية ماتتحركش».
//   الإصلاح: الافتراضي block من meta.js، والتحويل لـwarn/off قرار صريح من شاشة الإعدادات.
//   البوابة نفسها (paygate.js) متلمستش — وضعها بيتقرا من الإعدادات.
//   node test/move-pay-gate-switch.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const DBSRC = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
const M = require(path.join(ROOT, 'meta'));

// stubs — نفس نمط test/uj-dep-26-move-gate.test.js: بنقيس وضع البوابة، مش حساب المبلغ
let SET = {}; const AUDITS = [];
const D = { getSettings: () => SET, audit: (who, act, ent, id, meta) => AUDITS.push({ who, act, meta }), db: { prepare: () => ({ all: () => [] }) } };
const op1 = { code: 'OP-1', status: 'تحت التشغيل', client_price: 1000, c_cur: 'جنيه', offer: 'OF-1', c_class: 'فرد' };
const COMP = { maps: { ops: new Map([['OP-1', op1]]) }, R: { operations: [op1] } };
const stub = (rel, ex) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; };
stub(path.join(ROOT, 'db'), D);
stub(path.join(ROOT, 'compute'), { computeAll: () => COMP, curOf: (c) => c || 'جنيه' });
stub(path.join(ROOT, 'paysched'), { pcts: () => [10, 15] });
stub(path.join(ROOT, 'scope'), { moneyBoss: (u) => !!u && ['acc_mgr', 'admin'].includes(u.role) });   // paygate: admin + moneyBoss
const PG = require(path.join(ROOT, 'paygate'));
const U = { username: 'u1', role: 'operations' };

// ---- ١) الافتراضي المنشور = منع (مش warn) ----
ok(M.DEFAULT_SETTINGS.move_pay_gate_mode === 'block', '١) الافتراضي في meta.js = block', M.DEFAULT_SETTINGS.move_pay_gate_mode);
ok(/Object\.assign\(\{\}, M\.DEFAULT_SETTINGS/.test(DBSRC), '١) getSettings بيدمج الافتراضيات — يعني المفتاح دايمًا موجود', null);

// ---- ٢) الافتراضي بيمنع فعلًا: فرد مادفعش = ٤٠٠ ----
SET = Object.assign({}, M.DEFAULT_SETTINGS);
{ let thrown = null, r = null;
  try { r = PG.guardMove('OP-1', U, {}, COMP); } catch (e) { thrown = e; }
  ok(!!thrown && thrown.code === 'MOVE_PAY_GATE', '٢) الافتراضي بيمنع التحرك (400 MOVE_PAY_GATE)', thrown ? thrown.code : JSON.stringify(r));
  ok(!!thrown && /العربون/.test(thrown.message), '٢) الرسالة بتقول العربون والناقص', thrown && thrown.message.slice(0, 60)); }

// ---- ٣) warn: بيعدي وبيسجل ----
SET = { move_pay_gate_mode: 'warn' }; AUDITS.length = 0;
{ let thrown = null, r = null;
  try { r = PG.guardMove('OP-1', U, {}, COMP); } catch (e) { thrown = e; }
  ok(!thrown && r && r.warn === true, '٣) warn بيعدي بتحذير', thrown ? thrown.code : JSON.stringify(r));
  ok(AUDITS.some((a) => a.act === 'move_pay_gate_warn'), '٣) التحذير متسجل في التدقيق'); }

// ---- ٤) off: بيعدي من غير تسجيل ----
SET = { move_pay_gate_mode: 'off' }; AUDITS.length = 0;
{ let thrown = null, r = null;
  try { r = PG.guardMove('OP-1', U, {}, COMP); } catch (e) { thrown = e; }
  ok(!thrown && r && r.why === 'OFF', '٤) off بيعدي', thrown ? thrown.code : JSON.stringify(r));
  ok(AUDITS.length === 0, '٤) off مابيسجلش تحذير', AUDITS.length); }

// ---- ٥) الاستثناء لسه لمدير النظام بسبب مكتوب ----
SET = Object.assign({}, M.DEFAULT_SETTINGS); AUDITS.length = 0;
{ let thrown = null, r = null;
  try { r = PG.guardMove('OP-1', { username: 'boss', role: 'admin' }, { move_override: 'العميل وعد بالسداد بكرة' }, COMP); } catch (e) { thrown = e; }
  ok(!thrown && r && r.override === true, '٥) الاستثناء بسبب مكتوب لسه شغال', thrown ? thrown.code : JSON.stringify(r));
  ok(AUDITS.some((a) => a.act === 'move_pay_gate_override'), '٥) الاستثناء متسجل'); }

// ---- ٦) الشاشة: القايمة بنفس شكل بوابات الحمولة، وموصولة في الإعدادات ----
ok(/function moveGateCard\(s\)/.test(APP), '٦) كارت وضع بوابة التحرك موجود في app.js');
ok(/\{ move_pay_gate_mode: sel\.value \}/.test(APP), '٦) الكارت بيحفظ move_pay_gate_mode من نفس المسار (PUT settings)');
ok(/\['block', 'منع/.test(APP) && /\['warn', 'تحذير/.test(APP) && /\['off', 'مقفولة'\]/.test(APP), '٦) التلات خيارات: منع / تحذير / مقفولة');
ok(/if \(isAdmin\) main\.appendChild\(moveGateCard\(s\)\)/.test(APP), '٦) الكارت مركّب في شاشة الإعدادات للأدمن');
ok(/const cur = String\(\(s && s\.move_pay_gate_mode\) \|\| 'block'\)/.test(APP), '٦) الشاشة بتقرا القيمة الحالية والافتراضي اللي بتعرضه منع');

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail === 0 ? 0 : 1);
