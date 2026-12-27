'use strict';
// ============================================================================
// test/move-gate.behavior.test.js — MOVE-GATE
//   بوابة التحرك للتحميل (UJ-DEP-26): مفيش تحرك قبل ديبوزيت الحجز، والوضع من
//   move_pay_gate_mode. البند: نقلة **ملغاة** لازم تفضل مقفولة في الفحص
//   (checkMove ⇒ ok:false · why:CANCELED) وبتعدي من الحارس برسالتها هي —
//   مش برسالة «ناقص ديبوزيت» (اتساق مع payoutgate).
//   اللي بيتقاس (قيمة): ok · why · required/collected/missing · وضع البوابة.
//   الهارنس: test/_api-fixture.js
//   node test/move-gate.behavior.test.js
// ============================================================================
const F = require('./_api-fixture').boot('movegate', { noServer: true });
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };

const PG = require('../paygate');
// الحالة بتتقرا من statuses.js لو موجود (مصدر واحد)، وإلا النص الحرفي — عشان التيست يشتغل على
// شجرة الأب القديمة اللي كان الملف لسه ما اتولدش فيها (فشل «موديول مش موجود» مش دليل على بند).
const ST = (() => { try { return require('../statuses').ST; } catch (e) { return {}; } })();
const CANCELED = ST.OP_CANCELED || 'ملغاة';

// نقلة مصطنعة: نفس الحقول اللي البوابة بتقراها (مفيش قاعدة بيانات مطلوبة للقراءة)
const op = (over) => Object.assign({ code: 'OP-1', status: 'جارية', client_price: 10000, c_cur: 'EGP', c_class: 'فرد', offer: '' }, over || {});
const comp = (o) => ({ maps: { ops: new Map([[o.code, o]]) } });
const cancel = () => comp(op({ status: CANCELED }));

// ١) نقلة ملغاة: الفحص مقفول بسببها، والحارس بيعديها برسالتها
const c1 = PG.checkMove('OP-1', cancel());
ok(c1.ok === false && c1.why === 'CANCELED', 'checkMove: النقلة الملغاة مقفولة بسبب CANCELED', c1);
const g1 = PG.guardMove('OP-1', { username: 'x', role: 'admin' }, {}, cancel());
ok(g1.ok === true && g1.why === 'CANCELED', 'guardMove: الملغاة بتعدي بسببها هي (مش «ناقص ديبوزيت»)', g1);
ok(!/ديبوزيت|عربون/.test(String(g1.note || '')), 'رسالة الحارس للملغاة مش رسالة عربون', g1.note);

// ٢) نقلة شغالة من غير تحصيل: ممنوعة، والناقص = عربون الحجز
const live = comp(op());
const c2 = PG.checkMove('OP-1', live);
ok(c2.ok === false && c2.missing > 0, 'checkMove: نقلة شغالة من غير تحصيل مقفولة والناقص موجب', c2);
ok(c2.required > 0 && c2.missing === c2.required, 'الناقص = العربون كامل (مفيش تحصيل)', { required: c2.required, missing: c2.missing });
const g2 = (() => { try { return PG.guardMove('OP-1', { username: 'x', role: 'admin' }, {}, live); } catch (e) { return { thrown: e.code || e.status, msg: String(e.message || '') }; } })();
ok(g2.ok === false || g2.thrown, 'guardMove: في وضع block بتمنع (بترمي PAY_GATE/MOVE_PAY_GATE)', g2);

// ٣) إعفاء العميل «شركة/مصنع» (قرار محمد ١٩ ديسمبر) — مفيش ديبوزيت
const ex = PG.checkMove('OP-1', comp(op({ c_class: 'شركة' })));
ok(ex.ok === true && ex.why === 'CLIENT_EXEMPT', 'عميل «شركة» معفي من العربون', ex);
const con = PG.checkMove('OP-1', comp(op({ c_class: 'مقاول' })));
ok(con.ok === false, 'عميل «مقاول» بيدفع (مش في قايمة الإعفاء)', { ok: con.ok, why: con.why });

// ٤) نقلة من غير سعر: مقفولة على البوابتين (بند ١٠٤)
const np = PG.checkMove('OP-1', comp(op({ client_price: 0 })));
ok(np.ok === false && np.why === 'NO_PRICE', 'نقلة من غير سعر مقفولة بسبب NO_PRICE', np);

// ٥) نقلة مش موجودة = مقفولة (fail-closed)
const no = PG.checkMove('OP-X', comp(op()));
ok(no.ok === false && no.why === 'NO_OP', 'نقلة مش موجودة مقفولة بسبب NO_OP', no);

// ٦) الوضع من الإعداد: off بتفتح، وwarn بتسجل وتعدي
F.setting('move_pay_gate_mode', 'off');
const off = PG.checkMove('OP-1', live);
ok(off.ok === true && off.mode === 'off', 'move_pay_gate_mode=off: البوابة مطفية', off);
F.setting('move_pay_gate_mode', 'warn');
const w = PG.guardMove('OP-1', { username: 'x', role: 'admin' }, {}, live);
ok(w.mode === 'warn' && w.warn === true, 'move_pay_gate_mode=warn: بترجّع تحذير مسجّل بدل ما ترمي', { ok: w.ok, mode: w.mode, warn: w.warn });
const warnRow = F.all("SELECT action FROM audit WHERE action='move_pay_gate_warn' LIMIT 3");
ok(warnRow.length >= 1, 'warn: الحالة اتسجلت في التدقيق (move_pay_gate_warn)', warnRow.length);
F.setting('move_pay_gate_mode', 'block');

console.log('\n' + (fail ? 'FAILED: ' + fail + ' فشل · ' + pass + ' نجح' : 'PASSED: ' + pass + ' فحص'));
F.done();
process.exit(fail ? 1 : 0);
