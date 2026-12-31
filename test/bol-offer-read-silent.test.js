'use strict';
// test/bol-offer-read-silent.test.js — OFFER-READ-SILENT (٢٥ ديسمبر ٢٠٢٦ — قرار main).
// العيب: buildSnapshot كان بيلف قراءة عرض السعر في catch فاضي. لما القراءة تقع، النقلة تفضل من غير بيانات العرض
// والبوليصة تتطبع بأرقام/شروط ناقصة على مستند بيروح للعميل.
// القرار: الفشل يتسجل سبب منع صريح في snapshot.missing (نفس نمط policyGate/declaredValueGate) — منع طباعة، مش ٥٠٠.
// المدخل الحقيقي: نفس اللي الراوت وautoIssue بينادوه — buildSnapshot(trip محسوب من القاعدة) + gateReasons + autoIssue.
// الفشل بيتحقن على حدود القاعدة (DatabaseSync.prepare) عشان المسار كله يبقى حقيقي: العرض موجود في القاعدة، قراءته بس هي اللي بتقع.
//   node test/bol-offer-read-silent.test.js
const H = require('./_ujops');
const { D } = H.boot('bolofferread');
const t = H.harness();
const s = H.seed(D);
const K = require('../compute');
const B = require('../bol');
const { DatabaseSync } = require('node:sqlite');

const set = (k, v) => D.db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, v);
// أسباب البوابة الثابتة تتقفل، عشان السبب الوحيد اللي يفضل هو سبب قراءة العرض (مفيش تداخل)
set('bol_terms_review', JSON.stringify({ approved: true, by: 'test', at: '2026-12-25T00:00:00Z' }));
set('company_tax_id', '123-456-789');
set('company_cr', 'CR-99');
set('bol_vat_base_ready', 'true');
D.db.prepare('UPDATE offers SET distance_km=?, price=? WHERE code=?').run(220, 3000, s.offer);

const trip = () => Object.assign({}, D.db.prepare('SELECT * FROM operations WHERE code=?').get(s.op), (K.computeAll().maps.ops.get(s.op) || {}));
const GOPTS = { lawyer_draft: false, broker_reg_ready: true, vat_base: true };
const OFFER_REASON = /عرض السعر[\s\S]*فشلت/;

// ---------- ١) الاتجاه السليم: العرض بيتقرا، مسافته على اللقطة، ومفيش سبب قراءة ----------
const good = B.buildSnapshot(trip(), {});
t.ok(good.route && good.route.distance_km === 220, 'العرض بيتقرا: مسافة اللقطة ٢٢٠ من عرض السعر', good.route && good.route.distance_km);
t.ok(!(good.missing || []).some((m) => OFFER_REASON.test(m)), 'قراءة سليمة ⇒ مفيش سبب «فشل قراءة عرض السعر»', JSON.stringify(good.missing));
const goodReasons = B.gateReasons(good, GOPTS);
t.ok(!goodReasons.some((r) => OFFER_REASON.test(r)), 'قراءة سليمة ⇒ مفيش سبب منع بسبب العرض', JSON.stringify(goodReasons));

// ---------- ٢) حقن فشل قراءة العرض على حدود القاعدة ----------
const origPrep = DatabaseSync.prototype.prepare;
let hits = 0;
DatabaseSync.prototype.prepare = function (sql) {
  if (/FROM offers WHERE code=\?/.test(String(sql))) { hits++; throw new Error('SQLITE_IOERR: disk I/O error (محقون في التيست)'); }
  return origPrep.call(this, sql);
};
let bad, badReasons, ai;
try {
  bad = B.buildSnapshot(trip(), {});
  badReasons = B.gateReasons(bad, GOPTS);
  ai = B.autoIssue(s.op, { username: 'test', source: 'test' });
} finally { DatabaseSync.prototype.prepare = origPrep; }

t.ok(hits > 0, 'قراءة عرض السعر اتنفذت فعلًا ووقعت (مش مسار مفترض)', 'hits=' + hits);
t.ok(bad.route && bad.route.distance_km == null, 'فشل القراءة ⇒ المسافة ضاعت من اللقطة (البيانات فعلًا ناقصة)', bad.route && bad.route.distance_km);

// ---------- ٣) الفشل مسجَّل سبب منع صريح في missing ----------
const missHit = (bad.missing || []).filter((m) => OFFER_REASON.test(m));
t.ok(missHit.length === 1, 'فشل القراءة مسجَّل سبب منع واحد صريح في snapshot.missing', JSON.stringify(bad.missing));
t.ok(/ماتتطبعش بأرقام ناقصة/.test(missHit[0] || ''), 'السبب بيقول صريح إن البوليصة ماتتطبعش بأرقام ناقصة', missHit[0]);

// ---------- ٤) السبب داخل بوابة الطباعة (سبب مكتوب، مش ٥٠٠ في نص الطباعة) ----------
const gateHit = (badReasons || []).filter((r) => OFFER_REASON.test(r));
t.ok(gateHit.length === 1, 'السبب ظاهر في أسباب قفل الطباعة (gateReasons)', JSON.stringify(badReasons));

// ---------- ٥) المدخل الحقيقي autoIssue: البوليصة مش بتطلع والسبب ظاهر في الرفض ----------
t.ok(ai && ai.issued === false, 'autoIssue ماأصدرش بوليصة على لقطة ناقصة', JSON.stringify(ai && { issued: ai.issued, why: ai.why }));
t.ok(ai && ai.why === 'GATE', 'الرفض بسبب بوابة الطباعة (GATE) مش استثناء ٥٠٠', ai && ai.why);
t.ok(ai && (ai.reasons || []).some((r) => OFFER_REASON.test(r)), 'ورفض الإصدار بيحمل سبب قراءة العرض بالحرف', JSON.stringify(ai && ai.reasons));

// ---------- ٦) مفيش بوليصة اتسجلت في القاعدة ----------
t.ok(D.db.prepare('SELECT COUNT(*) n FROM bols').get().n === 0, 'مفيش صف بوليصة اتكتب على الفشل', D.db.prepare('SELECT COUNT(*) n FROM bols').get().n);
t.done();
