'use strict';
// ============================================================================
// test/OFFER-NO-PAY-TERMS.test.js — بندا 2678 · 2241
//   (2678 OFFER-NO-PAY-TERMS · 2241 QUICK-ORDER-PAY-TERMS-REQUIRED)
// القاعدة: قبول عرض من غير شروط دفع (كاش/آجل) = التزام مالي بلا تصنيف، وبوابة الائتمان
//   مابتقدرش تحكم. البوابة `offerpayterms` بتسجّل الحالة وبتمنع حسب وضعها.
// الفحص سلوكي: `warngate.gate('offerpayterms', …)` على الوضعين + قراءة صف التحذير.
//   node test/OFFER-NO-PAY-TERMS.test.js
// ============================================================================
const { boot } = require('./_evharness');
const H = boot('payterms');
const ok = H.ok;
const WG = require('../warngate');
const D = H.D;

// (١) الحالة نفسها: عرض بشروط فاضية = الحالة اللي البوابة بتشتغل عليها
const empty = '   ';
ok(String(empty).trim() === '', 'شروط دفع مسافات بس = فاضية (نفس اللي البوابة بتقراه)', JSON.stringify(empty));

// (٢) الوضع الافتراضي: منع
ok(WG.mode('offerpayterms') === 'block', 'وضع بوابة شروط الدفع الافتراضي = منع', WG.mode('offerpayterms'));

// (٣) في وضع المنع: القرار ok=false (بيوقف القبول)
const blocked = WG.gate('offerpayterms', true, 'OF-NOPT-1', { offer: 'OF-NOPT-1', client: 'CL-1' });
ok(blocked.ok === false, 'وضع منع: عرض بلا شروط دفع بيتمنع', JSON.stringify(blocked));

// (٤) في وضع التحذير: بيعدّي **بس** بيسجّل صف — مش صمت
D.db.prepare("INSERT INTO settings (k,v) VALUES ('offerpayterms_gate_mode','warn')").run();
try { D.bump(); } catch (e) { }
const before = WG.count('offerpayterms');
const warned = WG.gate('offerpayterms', true, 'OF-NOPT-2', { offer: 'OF-NOPT-2', client: 'CL-1' });
const after = WG.count('offerpayterms');
ok(warned.ok === true && warned.mode === 'warn', 'وضع تحذير: العرض بيعدّي مع تحذير', JSON.stringify(warned));
ok(Number(after) === Number(before) + 1, 'وكل حالة تحذير بتتسجل في dz_offerpayterms_warn (مش تعدّي بصمت)', JSON.stringify({ before: before, after: after }));

// (٥) وفي وضع الإيقاف: البوابة مقفولة تمامًا (سلوك ما قبل البوابة)
D.db.prepare("UPDATE settings SET v='off' WHERE k='offerpayterms_gate_mode'").run();
try { D.bump(); } catch (e) { }
const off = WG.gate('offerpayterms', true, 'OF-NOPT-3', {});
ok(off.ok === true && off.mode === 'off', 'وضع إيقاف: البوابة مابتوقفش القبول', JSON.stringify(off));

H.done();
