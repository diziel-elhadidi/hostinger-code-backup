'use strict';
// ============================================================================
// test/uj-dep-26-move-gate.test.js — UJ-DEP-26 بوابة الديبوزيت قبل التحرك
//   كان في paygate.js تعريفين لـcheckMove/guardMove والتاني بيغطي على الأول، والنسخة الشغالة
//   كانت بتقرا وضع بوابة التحميل (load_pay_gate_mode) بدل وضع بوابة التحرك (move_pay_gate_mode)
//   → إعداد بوابة الديبوزيت كان مالوش أي أثر.
//   الدليل: على release 5cb92cf480 الحالتين (١) و(٢) بيفشلوا.
//   node test/uj-dep-26-move-gate.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

let SET = {}; let LEDGER = []; const AUDITS = [];
const D = {
  getSettings: () => SET, audit: (who, act, ent, id, meta) => AUDITS.push({ who, act, meta }),
  db: { prepare: () => ({ all: () => LEDGER }) },
};
const op1 = { code: 'OP-1', status: 'تحت التشغيل', client_price: 1000, c_cur: 'جنيه', offer: 'OF-1' };
const COMP = { maps: { ops: new Map([['OP-1', op1]]) }, R: { operations: [op1] } };
const K = { computeAll: () => COMP, curOf: (c) => c || 'جنيه' };
const PS = { pcts: () => [10, 15] };   // عربون ١٠٪ + عند الوصول ١٥٪
const stub = (rel, ex) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; };
stub('../db', D); stub('../compute', K); stub('../paysched', PS); // moneyBoss = صلاحية الفلوس العليا. مدير النظام بيمرّ منها (قرار ٢٢ ديسمبر: التجاوز لمدير النظام بس)،
// ومسؤول مالي لوحده مش كفاية — والتوقع ده متقاس تحت في البند ٤.
stub('../scope', { moneyBoss: (u) => !!u && (u.role === 'acc_mgr' || u.role === 'admin') });

let PG;
try { PG = require(process.env.PAYGATE_JS || '../paygate'); } catch (e) { console.log('✗ تحميل paygate فشل: ' + e.message); process.exit(1); }

// ٠) تعريف واحد لكل دالة — مفيش نسخة بتغطي على التانية
{ const src = fs.readFileSync(process.env.PAYGATE_JS || path.join(__dirname, '..', 'paygate.js'), 'utf8');
  const n = (re) => (src.match(re) || []).length;
  ok(n(/function checkMove\(/g) === 1, '٠) تعريف واحد لـcheckMove', String(n(/function checkMove\(/g)));
  ok(n(/function guardMove\(/g) === 1, '٠) تعريف واحد لـguardMove', String(n(/function guardMove\(/g)));
  const body = src.slice(src.indexOf('function guardMove('), src.indexOf('function guardMove(') + 900);
  ok(/moveMode\(\)/.test(body), '٠) guardMove بيقرا وضع بوابة التحرك (moveMode)');
  ok(!/[^e]mode\(\)/.test(body.replace(/moveMode\(\)/g, '')), '٠) guardMove مابيقراش وضع بوابة التحميل', body.slice(0, 80)); }

// ١) تحرك block + تحميل off → لازم يمنع (ده اللي كان بايظ)
SET = { load_pay_gate_mode: 'off', move_pay_gate_mode: 'block' };
{ let thrown = null; try { PG.guardMove('OP-1', { username: 'u1', role: 'operations' }, {}, COMP); } catch (e) { thrown = e; }
  ok(!!thrown && thrown.code === 'MOVE_PAY_GATE', '١) وضع التحرك block بيمنع حتى لو بوابة التحميل off', thrown ? thrown.code : 'مفيش منع');
  ok(!!thrown && /ديبوزيت الحجز/.test(thrown.message) && /العربون/.test(thrown.message), '١) الرسالة بتقول ديبوزيت الحجز والعربون', thrown && thrown.message.slice(0, 60)); }

// ٢) تحرك off + تحميل block → لازم يعدّي
SET = { load_pay_gate_mode: 'block', move_pay_gate_mode: 'off' };
{ let thrown = null, r = null; try { r = PG.guardMove('OP-1', { username: 'u1', role: 'operations' }, {}, COMP); } catch (e) { thrown = e; }
  ok(!thrown && r && r.ok === true, '٢) وضع التحرك off مابيتأثرش ببوابة التحميل', thrown ? thrown.code : JSON.stringify(r)); }

// ٣) warn: بيسجل وبيمنعش
SET = { load_pay_gate_mode: 'off', move_pay_gate_mode: 'warn' }; AUDITS.length = 0;
{ const r = PG.guardMove('OP-1', { username: 'u1', role: 'operations' }, {}, COMP);
  ok(r && r.warn === true && r.ok === false, '٣) warn بيرجع تحذير مش منع', JSON.stringify(r));
  ok(AUDITS.some((a) => a.act === 'move_pay_gate_warn'), '٣) التحذير متسجل في الـaudit'); }

// ٤) استثناء مسؤول مالي بسبب مكتوب
SET = { load_pay_gate_mode: 'off', move_pay_gate_mode: 'block' }; AUDITS.length = 0;
// التوقع القديم: «مسؤول مالي» (acc_mgr) بيفتح البوابة. قرار محمد ٢٠٢٦-١٢-٢٢: التجاوز لمدير النظام بس
// (paygate.guardMove: admin = role==='admin' && scope.moneyBoss(u)) — مسؤول مالي عادي مابيفتحش.
// التيست بقى بيستخدم مدير نظام، وبيقيس كمان إن acc_mgr لوحده مابيفتحش.
{ let onlyAcc = null; try { PG.guardMove('OP-1', { username: 'acc', role: 'acc_mgr' }, { move_override: 'العميل وعد بالسداد بكرة' }, COMP); } catch (e) { onlyAcc = e; }
  ok(!!onlyAcc && onlyAcc.code === 'MOVE_PAY_GATE', '٤) مسؤول مالي لوحده مابيفتحش البوابة (قرار ٢٢ ديسمبر)', onlyAcc ? onlyAcc.code : 'فتح'); }
// أمر-٢٧٧ (٢٣ ديسمبر): الاستثناء بقى صلاحية شخصية صريحة — مش حق تلقائي لمدير النظام.
// الأول: أدمن من غير منحة ⇒ مرفوض. بعدين: بعد ما المالك يمنحها بالاسم ⇒ يشتغل.
{ let noGrant = null; try { PG.guardMove('OP-1', { username: 'boss2', role: 'admin' }, { move_override: 'العميل وعد بالسداد بكرة' }, COMP); } catch (e) { noGrant = e; }
  ok(!!noGrant && noGrant.code === 'MOVE_PAY_GATE', '٤ب) أدمن من غير منحة صريحة مابيفتحش البوابة (أمر-٢٧٧)', noGrant ? noGrant.code : 'فتح'); }
{ const gp = require.resolve('../gateoverride'); const orig = require.cache[gp];
  require.cache[gp] = { id: gp, filename: gp, loaded: true, exports: { decide: () => ({ ok: true, allowed: true, log: () => AUDITS.push({ act: 'move_pay_gate_override' }) }) } };
  let r = null; try { r = PG.guardMove('OP-1', { username: 'boss', role: 'admin' }, { move_override: 'العميل وعد بالسداد بكرة' }, COMP); } finally { if (orig) require.cache[gp] = orig; else delete require.cache[gp]; }
  ok(r && r.override === true, '٤) صاحب الصلاحية بيساوي استثناء بسبب', JSON.stringify(r && { o: r.override, m: r.missing }));
  ok(AUDITS.some((a) => a.act === 'move_pay_gate_override'), '٤) الاستثناء متسجل بالسبب'); }

// ٥) المطلوب قبل التحرك = العربون بس (١٠٪) — مش العربون + الوصول
{ SET = { load_pay_gate_mode: 'off', move_pay_gate_mode: 'block' }; LEDGER = [];
  const c = PG.checkMove('OP-1', COMP);
  ok(c.required === 100, '٥) المطلوب قبل التحرك = ١٠٠ (١٠٪ من ١٠٠٠)', String(c.required));
  ok(c.missing === 100 && c.deposit_pct === 10, '٥) الناقص ١٠٠ والنسبة ١٠٪', JSON.stringify({ m: c.missing, p: c.deposit_pct }));
  SET = { load_pay_gate_mode: 'block', move_pay_gate_mode: 'block' };
  const g = PG.check('OP-1', COMP);
  // ١ يناير ٢٠٢٧ (قرار محمد — تأكيد main): قاعدة السداد المثبتة ١٠٪ عربون · ٥٠٪ بعد التحميل · ٤٠٪ قبل التفريغ.
  //   المطلوب قبل التحميل = العربون بس (١٠٠)، والـ٥٠٪ موعدها **بعد** التحميل مش قبله.
  //   الكود بيمشي على القاعدة دي (paygate.js:117 LOAD-GATE-DEPOSIT-ONLY)، والتوقع القديم (٢٥٠) كان قديم.
  ok(g.required === 100, '٥) بوابة التحميل بتطلب العربون بس (١٠٠ = ١٠٪) — قرار محمد ١٠/٥٠/٤٠', String(g.required));
  SET = { load_pay_gate_mode: 'off', move_pay_gate_mode: 'block' };
  ok(PG.check('OP-1', COMP).why === 'OFF', '٥) بوابة التحميل off مابتطلبش حاجة'); }

// ٦) تحصيل معتمد بيقلل الناقص
// ٢٨ ديسمبر ٢٠٢٦: الفيكستشر كان ناقص `type` و`review` — والبوابة بتقرا التحصيل المعتمد بس
// (type = «تحصيل من عميل» + review = «معتمد»، زي ما paymentreceipts بيكتبهم). قبل كده كانت بترجّع ٠.
{ LEDGER = [{ operation: 'OP-1', offer: 'OF-1', net: 60, currency: 'جنيه', type: 'تحصيل من عميل', review: 'معتمد', void: 'لا' }];
  const c = PG.checkMove('OP-1', COMP);
  ok(c.collected === 60 && c.missing === 40 && c.ok === false, '٦) تحصيل ٦٠ → ناقص ٤٠', JSON.stringify({ c: c.collected, m: c.missing }));
  LEDGER = [{ operation: 'OP-1', offer: 'OF-1', net: 100, currency: 'جنيه', type: 'تحصيل من عميل', review: 'معتمد', void: 'لا' }];
  ok(PG.checkMove('OP-1', COMP).ok === true, '٦) تحصيل ١٠٠ → البوابة مفتوحة'); }

// ٧) النقلة الملغاة والسعر الصفر: مفيش منع
{ SET = { load_pay_gate_mode: 'off', move_pay_gate_mode: 'block' };
  const canceled = { code: 'OP-2', status: 'ملغاة', client_price: 1000, c_cur: 'جنيه' };
  const c2 = { maps: { ops: new Map([['OP-2', canceled]]) }, R: { operations: [canceled] } };
  // التوقع القديم: ok === true للنقلة الملغاة. اتغيّر لأن الفحص بقى «مقفول» زي payoutgate
  // (كل حالة مش قابلة للحساب = مقفول)، والفرق بقى في الحارس: guardMove بيرجّع رسالة «ملغاة»
  // مش رسالة «ناقص ديبوزيت». الحارس مابيمنعش التحرك برسالة فلوس على نقلة ملغاة.
  { const cc = PG.checkMove('OP-2', c2);
    ok(cc.ok === false && cc.why === 'CANCELED', '٧) الفحص على نقلة ملغاة مقفول وبيقول CANCELED', JSON.stringify(cc)); }
  { let th = null, rr = null; try { rr = PG.guardMove('OP-2', { username: 'u1', role: 'operations' }, {}, c2); } catch (e) { th = e; }
    ok(!th && rr && rr.why === 'CANCELED', '٧) والحارس بيمرّرها برسالة «ملغاة» مش «ناقص ديبوزيت»', th ? th.code : JSON.stringify(rr)); }
  const noPrice = { code: 'OP-3', status: 'تحت التشغيل', client_price: 0, c_cur: 'جنيه' };
  const c3 = { maps: { ops: new Map([['OP-3', noPrice]]) }, R: { operations: [noPrice] } };
  // قبل ٢٥ ديسمبر: من غير سعر مفيش منع — كان عيبًا مثبتًا في التيست.
  // بعد: من غير سعر = مقفول (بند 104 + أمر-٢٦٨/٢٦٩).
  // 2026-12-25 (بند 104 — TRIP-MOVES-WITH-NO-PRICE، قرار محمد: كل البوابات تمنع):
  // التوقع القديم هنا كان «من غير سعر مفيش منع» — وده كان بيسيب نقلة بلا سعر تتحرك وتتنفّذ بلا فاتورة.
  // التوقع الصحيح بقى: «مش عارف = مقفول». اتغيّر مع الإصلاح في paygate.js، مش عشان التيست يعدّي.
  { const cc3 = PG.checkMove('OP-3', c3);
    ok(cc3.ok === false && cc3.why === 'NO_PRICE', '٧) من غير سعر = البوابة مقفولة (بند 104)', JSON.stringify(cc3)); } }

// ٨) شرط الديبوزيت في move-ready بيشيل المبالغ (طلب وكيل اللوحة) — والحقول القديمة زي ما هي
{ const MG = require('../movegate');
  const base = { stage_no: 4, has_truck: true, has_driver: true, client_ok: 'موافق', accept_state: 'accepted', today: '2026-12-22' };
  const r = MG.readiness(Object.assign({}, base, { deposit: { mode: 'block', ok: false, required: 1000, collected: 600, missing: 400, cur: 'جنيه', deposit_pct: 10 } }));
  const d = r.conditions.find((c) => c.key === 'deposit');
  ok(!!d, '٨) شرط الديبوزيت موجود');
  ok(d && d.required === 1000 && d.collected === 600 && d.missing === 400, '٨) المطلوب/المتحصل/الناقص جوه الشرط', JSON.stringify({ r: d && d.required, c: d && d.collected, m: d && d.missing }));
  ok(d && d.currency === 'جنيه' && d.percent === 10 && d.mode === 'block', '٨) العملة والنسبة والوضع', JSON.stringify({ cur: d && d.currency, p: d && d.percent, m: d && d.mode }));
  ok(d && d.label === 'الديبوزيت متحصل' && d.ok === false && /ناقص 400/.test(String(d.why)), '٨) الحقول القديمة مااتغيّرتش', JSON.stringify({ l: d && d.label, w: d && d.why }));
  ok(r.can_move === false, '٨) التحرك مقفول والناقص ٤٠٠');
  const others = r.conditions.filter((c) => c.key !== 'deposit');
  ok(others.length === 3 && others.every((c) => Object.keys(c).sort().join(',') === 'key,label,ok,why'), '٨) باقي الشروط بشكلها القديم بالحرف', JSON.stringify(others.map((c) => Object.keys(c))));
  const w = MG.readiness(Object.assign({}, base, { deposit: { mode: 'warn', ok: false, required: 1000, collected: 0, missing: 1000, cur: 'جنيه', deposit_pct: 10 } }));
  const dw = w.conditions.find((c) => c.key === 'deposit');
  ok(dw && dw.ok === true && dw.missing === 1000 && w.can_move === true, '٨) warn: الشرط مش مانع والمبالغ باينة', JSON.stringify({ ok: dw && dw.ok, m: dw && dw.missing }));
  const off = MG.readiness(Object.assign({}, base, { deposit: { mode: 'off', ok: true, required: 0, collected: 0, missing: 0, cur: 'جنيه' } }));
  ok(!off.conditions.some((c) => c.key === 'deposit'), '٨) وضع off: مفيش شرط ديبوزيت خالص');
  ok(off.deposit_mode === 'off' && w.deposit_mode === 'warn' && r.deposit_mode === 'block', '٨) deposit_mode فوق بيقول الوضع في الحالات التلاتة (الشاشة تفرّق بين warn و off)', JSON.stringify({ b: r.deposit_mode, w: w.deposit_mode, o: off.deposit_mode })); }


// ٩) PAY-GATE-FAIL-CLOSED: الفحص اللي وقع = مش جاهز (مش شرط غايب)
{ const MG = require('../movegate');
  const base = { stage_no: 4, has_truck: true, has_driver: true, client_ok: 'موافق', accept_state: 'accepted', today: '2026-12-22' };
  const errDep = { ok: false, mode: 'block', error: 'تعذّر فحص الدفع — بوابة التحرك مقفولة لحد ما الحساب يرجع', required: null, collected: null, missing: null, cur: null };
  const r = MG.readiness(Object.assign({}, base, { deposit: errDep }));
  const d = r.conditions.find((c) => c.key === 'deposit');
  ok(!!d, '٩) الحساب واقع = شرط ديبوزيت ظاهر مش غايب');
  ok(d && d.ok === false && /تعذّر فحص الدفع/.test(String(d.why)), '٩) الشرط فاشل وسببه ظاهر', d && d.why);
  ok(r.can_move === false, '٩) زر التحرك مش جاهز والحساب واقع');
  ok(d && d.required === null && d.missing === null && d.collected === null, '٩) مفيش أرقام مزيّفة (صفر) — null', d && JSON.stringify({ q: d.required, m: d.missing, c: d.collected }));
  const w = MG.readiness(Object.assign({}, base, { deposit: Object.assign({}, errDep, { mode: 'warn' }) }));
  const dw = w.conditions.find((c) => c.key === 'deposit');
  ok(dw && dw.ok === true && /تعذّر/.test(String(dw.note)) && w.can_move === true, '٩) وضع warn: بيبان ولا يمنع (الوضع بيحكم)', dw && dw.note);
  const off = MG.readiness(Object.assign({}, base, { deposit: Object.assign({}, errDep, { mode: 'off' }) }));
  ok(!off.conditions.some((c) => c.key === 'deposit'), '٩) وضع off: مفيش شرط — البوابة مقفولة بقرار صريح');
  const SG = fs.readFileSync(path.join(__dirname, '..', 'stages.js'), 'utf8');
  ok(!/catch \(e\) \{ dep = null; \}/.test(SG), '٩) stages.js مابيبلعش خطأ الفحص في null');
  // نسخة وكيل التسعير هي المعتمدة لـstages.js (قرار main ٢٢ ديسمبر).
  ok(/depFailed = \(e && e\.message\)/.test(SG), '٩) stages.js بيسجّل فشل الفحص بدل ما يبلعه');
  ok(/_ready\.can_move = false/.test(SG) && /deposit_check/.test(SG), '٩) الفشل بيتحوّل لبلوكر مقفول بسببه');
}

console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
process.exit(fails ? 1 : 0);
