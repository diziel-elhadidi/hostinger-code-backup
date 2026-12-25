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
t.ok(!!ev && ev.over === true, 'حد ائتمان صفر + بيع بالأجل = تجاوز الحد (المنطق سليم)', JSON.stringify(ev && { over: ev.over, limit: ev.limit, after: ev.after }));
const cash = CG.evaluate(s.client, 5000, { payTerms: 'عند التسليم' });
t.ok(!!cash && cash.over === false, 'الدفع عند التسليم مش بيع بالأجل — مش بيتقفل', JSON.stringify(cash && { over: cash.over }));
t.ok(CG.mode() === 'block', 'وضع البوابة الافتراضي = إيقاف', CG.mode());
const chk = CG.check();
t.ok(!!chk && chk.ok === true, 'البوابة بترجّع «مسموح» (الحالة الحالية)', JSON.stringify(chk));
const audited = (() => { try { return D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action LIKE '%credit%'").get().c; } catch (e) { return 0; } })();
const flagged = (() => { try { const x = D.getSettings() || {}; return !!(x.credit_gate_off || x.credit_gate_disabled || x.no_customer_credit); } catch (e) { return false; } })();
t.ok(audited > 0 || flagged, 'تعطيل بوابة الائتمان مسجّل (تدقيق أو إعداد صريح) — مش تجاوز صامت', JSON.stringify({ audit_rows: audited, settings_flag: flagged }));
t.ok(/credit_gate_off|credit_gate_disabled|no_customer_credit/.test(H.read('credit-gate.js')), 'الموديول نفسه بيعرّف علامة التعطيل (مصدر واحد يقراه الفحص)', '');
t.done();
