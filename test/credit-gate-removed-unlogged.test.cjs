'use strict';
// test/credit-gate-removed-unlogged.test.cjs — CREDIT-GATE-REMOVED-UNLOGGED.
// الحادثة: كوميت على فرع الدمج شال بوابة الائتمان (invoices.js) وبيستشهد بقرار محمد.
// المطلوب: تعطيل بوابة الائتمان يكون مسجّل — يعرف منه مين شالها وليه، ومش يبقى تجاوز صامت.
const H = require('./_ujops');
const { D } = H.boot('crgate');
const t = H.harness();
const CG = require('../credit-gate');

const s = H.seed(D);
D.db.prepare('UPDATE parties SET credit_limit=0 WHERE code=?').run(s.client);

const ev = CG.evaluate(s.client, 5000, { payTerms: 'آجل ٣٠ يوم' });
// ٢٥ ديسمبر ٢٠٢٦ (قرار محمد — عبر main): عميل ائتمانه صفر مبيتعلمش عليه أي تجاوز ومبيطلعش له
// تحذير ولا سطر تدقيق (القاعدة الجديدة: البوابة بتشتغل على عميل ائتمانه > ٠). الفحص القديم كان
// بيثبت العكس (over:true لصفر) — اتغيّر بقرار محمد، والقرار نفسه هو اللي بيقيسه الفحص الجديد في
// test/credit-gate-mode.test.js. الأرقام لسه بترجع للعرض.
t.ok(!!ev && ev.over === false && ev.warn === false && !ev.msg, 'حد ائتمان صفر + بيع بالأجل = مفيش تجاوز ولا تحذير (قرار ٢٥ ديسمبر)', JSON.stringify(ev && { over: ev.over, warn: ev.warn, limit: ev.limit, after: ev.after }));
const cash = CG.evaluate(s.client, 5000, { payTerms: 'عند التسليم' });
t.ok(!!cash && cash.over === false, 'الدفع عند التسليم مش بيع بالأجل — مش بيتقفل', JSON.stringify(cash && { over: cash.over }));
// ٢٥ ديسمبر ٢٠٢٦ (قرار محمد): الوضع الافتراضي بقى warn — block مش مفعّل لحد قرار credit-impact.js.
t.ok(CG.mode() === 'warn', 'وضع البوابة الافتراضي = تحذير (warn) — block مش مفعّل', CG.mode());
const chk = CG.check();
t.ok(!!chk && chk.ok === true, 'البوابة بترجّع «مسموح» (الحالة الحالية)', JSON.stringify(chk));
const audited = (() => { try { return D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action LIKE '%credit%'").get().c; } catch (e) { return 0; } })();
const flagged = (() => { try { const x = D.getSettings() || {}; return !!(x.credit_gate_off || x.credit_gate_disabled || x.no_customer_credit); } catch (e) { return false; } })();
t.ok(audited > 0 || flagged, 'تعطيل بوابة الائتمان مسجّل (تدقيق أو إعداد صريح) — مش تجاوز صامت', JSON.stringify({ audit_rows: audited, settings_flag: flagged }));
t.ok(/credit_gate_off|credit_gate_disabled|no_customer_credit/.test(H.read('credit-gate.js')), 'الموديول نفسه بيعرّف علامة التعطيل (مصدر واحد يقراه الفحص)', '');

// ٢٥ ديسمبر ٢٠٢٦ (أمر main): الحالة الحقيقية مش «الإعداد موجود» — البوابة تتطفي والفحص يتنادى،
// والسطر لازم يطلع في audit بمين وامتى والنقلة والمبلغ والسبب.
const G = require('../credit-gate');
const off = G.setGateOff(true, 'qa-gate');
t.ok(off && off.credit_gate_off === 'on' && G.gateOff() === true, 'تعطيل البوابة من الإعدادات بيتحفظ (credit_gate_off=on)', JSON.stringify(off));
const chk2 = G.check(s.client, 7500, { user: 'qa-gate', operation: s.op, reason: 'تجربة إثبات — البوابة مطفية' });
const row = D.db.prepare("SELECT user,action,code,detail FROM audit WHERE action='credit_gate_skip' ORDER BY id DESC LIMIT 1").get();
let det = {}; try { det = JSON.parse((row && row.detail) || '{}'); } catch (e) { det = {}; }
t.ok(!!row && row.user === 'qa-gate' && row.code === s.client, 'التخطي بيتسجل في audit باسم اللي عمله وعلى العميل', JSON.stringify({ user: row && row.user, code: row && row.code }));
t.ok(det.amount === 7500 && det.operation === s.op && /تجربة إثبات/.test(String(det.reason || '')) && !!det.at, 'السطر فيه المبلغ والنقلة والسبب والوقت', JSON.stringify(det));
t.ok(chk2 && chk2.ok === true && chk2.gate_off === true && chk2.skipped === true, 'الفحص بيرجع مسموح ومعلّم إن البوابة مطفية', JSON.stringify(chk2));
const setRow = D.db.prepare("SELECT action FROM audit WHERE action IN ('credit_gate_disabled','credit_gate_enabled','setting_update') ORDER BY id DESC LIMIT 1").get();
t.ok(!!setRow, 'تحويل الإعداد نفسه متسجل في التدقيق', setRow && setRow.action);
G.setGateOff(false, 'qa-gate');
t.ok(G.gateOff() === false && G.check().gate_off === false, 'الرجوع للافتراضي: البوابة شغالة تاني ومفيش سطر تخطي جديد', '');
t.done();
