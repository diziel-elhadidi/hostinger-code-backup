'use strict';
// test/credit-gate-removed-unlogged.test.cjs — CREDIT-GATE-REMOVED-UNLOGGED.
// الحادثة الأصلية: كوميت على فرع الدمج شال بوابة الائتمان (invoices.js) وبيستشهد بقرار محمد.
// قرار محمد ٢٦ ديسمبر ٢٠٢٦ (تليجرام 264432840): الفحص يقيس القاعدة الحالية مش نص قديم:
//   الائتمان صفر + آجل ⇒ مرفوض · الكاش/عند التسليم ⇒ بيعدي · فوق الحد ⇒ منع · داخل الحد ⇒ بيعدي.
//   وتعطيل البوابة مسجّل في التدقيق — مش تجاوز صامت.
// مقاس على ٦٤f7cf41: offers-accept بيرمي **402** CREDIT_OVER_LIMIT على المنع،
//   و**409** CREDIT_UNEVALUABLE لما الحساب مش قادر يتقيّم (مش المنع نفسه).
const H = require('./_ujops');
const { D } = H.boot('crgate');
const t = H.harness();

// compute مزيّف: عملاء بحدود مختلفة بدل بناء نقلات كاملة — نفس أسلوب test/credit-gate-offer-accept-402.test.js
const cmpPath = require.resolve('../compute');
const realCmp = require.cache[cmpPath];
const parties = [
  { code: 'CG-ZERO', name: 'عميل ائتمانه صفر', type: 'عميل', credit_limit: 0, balance: 0, open_wo_value: 0 },
  { code: 'CG-LIM', name: 'عميل بحد ١٠٬٠٠٠', type: 'عميل', credit_limit: 10000, balance: 0, open_wo_value: 0 },
  { code: 'CG-FULL', name: 'عميل وصل حده', type: 'عميل', credit_limit: 5000, balance: 5000, open_wo_value: 0 },
];
require.cache[cmpPath] = { id: cmpPath, filename: cmpPath, loaded: true, exports: { computeAll: () => ({ R: { parties, offers: [], operations: [] } }) } };
const CG = require('../credit-gate');

const ins = D.db.prepare('INSERT OR REPLACE INTO offers(code,client,price,trucks_needed,pay_terms,status,currency) VALUES(?,?,?,?,?,?,?)');
ins.run('CG-OF-ZERO-CREDIT', 'CG-ZERO', 5000, 1, 'آجل ٣٠ يوم', 'جديد', 'EGP');
ins.run('CG-OF-ZERO-CASH', 'CG-ZERO', 5000, 1, 'عند التسليم', 'جديد', 'EGP');
ins.run('CG-OF-FULL', 'CG-FULL', 1000, 1, 'آجل ٣٠ يوم', 'جديد', 'EGP');
ins.run('CG-OF-IN', 'CG-LIM', 8000, 1, 'آجل ٣٠ يوم', 'جديد', 'EGP');

// ---------- الوضع الافتراضي: منع ----------
t.ok(CG.mode() === 'block', 'وضع البوابة الافتراضي = منع (block) — قرار محمد ٢٥ ديسمبر ٥:١٢ م', CG.mode());

// ---------- ائتمان صفر + آجل ⇒ مرفوض ----------
const z = CG.check('CG-OF-ZERO-CREDIT');
t.ok(!!z && z.blocked === true && z.ok === false, 'الائتمان صفر + آجل = مرفوض (blocked)', JSON.stringify({ blocked: z && z.blocked, ok: z && z.ok }));
t.ok(!!z && z.code === 'CREDIT_OVER_LIMIT' && z.over === true, 'كود المنع CREDIT_OVER_LIMIT والتجاوز محسوب', JSON.stringify({ code: z && z.code, over: z && z.over }));
t.ok(!!z && /صفر/.test(String(z.msg || '')), 'السبب مكتوب في الرسالة: حده صفر', String(z && z.msg).slice(0, 90));

// ---------- نفس العميل بالكاش ⇒ بيعدي ----------
const c = CG.check('CG-OF-ZERO-CASH');
t.ok(!!c && c.ok === true && c.blocked === false && c.over === false, 'الكاش/عند التسليم بيعدي على نفس العميل', JSON.stringify({ ok: c && c.ok, blocked: c && c.blocked }));
t.ok(!!c && c.terms === 'cash', 'الشروط مصنّفة كاش', String(c && c.terms));

// ---------- فوق الحد ⇒ منع · داخل الحد ⇒ بيعدي ----------
const f = CG.check('CG-OF-FULL');
t.ok(!!f && f.blocked === true && f.ok === false && f.after > f.limit, 'فوق الحد = منع', JSON.stringify({ after: f && f.after, limit: f && f.limit }));
const i = CG.check('CG-OF-IN');
t.ok(!!i && i.ok === true && i.blocked === false && i.over === false, 'داخل الحد = بيعدي', JSON.stringify({ after: i && i.after, limit: i && i.limit }));

// ---------- البوابة مش وثيقة: evaluate() نفسها بتمنع ----------
const ev = CG.evaluate('CG-ZERO', 5000, { payTerms: 'آجل ٣٠ يوم' });
t.ok(!!ev && ev.ok === false && ev.over === true && ev.code === 'CREDIT_LIMIT_ZERO', 'evaluate() بتمنع صفر ائتمان (CREDIT_LIMIT_ZERO)', JSON.stringify({ ok: ev && ev.ok, over: ev && ev.over, code: ev && ev.code }));

// ---------- مفيش قبول في السكوت ----------
const nf = CG.check('CG-NO-SUCH-OFFER');
t.ok(!!nf && nf.ok === false && nf.code === 'OFFER_NOT_FOUND', 'عرض مش موجود = مفيش قبول في السكوت', String(nf && nf.code));

// ---------- التوصيل على المسار: 402 للمنع · 409 للمش قادرين نحسب ----------
const OA = H.read('offers-accept.js');
t.ok(/e402\.status = 402/.test(OA) && /CREDIT_OVER_LIMIT/.test(OA), 'offers-accept: منع الائتمان = 402 CREDIT_OVER_LIMIT', '');
t.ok(/e409\.status = 409/.test(OA) && /CREDIT_UNEVALUABLE/.test(OA), 'offers-accept: «مش قادرين نحسب» = 409 CREDIT_UNEVALUABLE (مش المنع)', '');

// ---------- تعطيل البوابة مسجّل — ومفيش تعدية صامتة ----------
const off = CG.setGateOff(true, 'qa-gate');
t.ok(!!off && off.credit_gate_off === 'on' && CG.gateOff() === true, 'تعطيل البوابة من الإعدادات بيتحفظ (credit_gate_off=on)', JSON.stringify(off));
const dis = (() => { try { return D.db.prepare("SELECT action FROM audit WHERE action='credit_gate_disabled' ORDER BY id DESC LIMIT 1").get(); } catch (e) { return null; } })();
t.ok(!!dis, 'تحويل الإعداد نفسه متسجل في التدقيق (credit_gate_disabled)', dis && dis.action);
// ٢٦ ديسمبر ٢٠٢٦ (كوميت 191fa9ea — سدّ فراغ البوابة المطفية): check() بقت بتقرا علامة التعطيل.
// على ٦٤f7cf41 كانت العلامة مابتعملش حاجة على مسار القبول (فراغ). دلوقتي: العلامة مطفية ⇒ العرض
// بيعدّي (blocked=false · mode=off) — بس التخطي مسجّل في التدقيق، فمفيش تعدية صامتة.
const zOff = CG.check('CG-OF-ZERO-CREDIT');
t.ok(!!zOff && zOff.blocked === false && zOff.ok === true && zOff.mode === 'off', 'علامة التعطيل بتعدّي العرض (blocked=false · mode=off)', JSON.stringify({ blocked: zOff && zOff.blocked, mode: zOff && zOff.mode }));
const zSkip = (() => { try { return D.db.prepare("SELECT action FROM audit WHERE action='credit_gate_skip' ORDER BY id DESC LIMIT 1").get(); } catch (e) { return null; } })();
t.ok(!!zSkip, 'التخطي مسجّل في التدقيق (credit_gate_skip) — مفيش تعدية صامتة', zSkip && zSkip.action);
CG.setGateOff(false, 'qa-gate');
t.ok(CG.gateOff() === false, 'الرجوع للافتراضي: البوابة شغالة تاني', '');

if (realCmp) require.cache[cmpPath] = realCmp;
t.done();
