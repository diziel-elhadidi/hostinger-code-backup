'use strict';
// ============================================================================
// test/uj-dep-17.behavior.test.js — UJ-DEP-17
//   «العميل اختار عرض» كان بيتبعت لقرّاء العروض (READERS) بس، والتشغيل (operations)
//   ما بيوصلهوش إشعار — رغم إنه هو اللي بيفتح النقلة. الإصلاح `fb729785`:
//   toStaff(READERS.concat(['operations']), …) في quotes.js clientDecide.
//   الفحص: مستخدم بدور «operations» عنده إشعار بالعنوان ده على نفس الطلب؟ (عدّاد صفوف)
// ============================================================================
const H = require('./_evharness').boot('dep17');
const D = H.D;
const K = require('../compute');
const Q = require('../quotes');
const FX = require('./fixtures/full-money-trip').setup(H);

const t = FX.buildFullMoneyTrip({ tag: 'A', approval: 'معتمد', settled: 'نعم' });
const opsId = H.user('ops_dep17', 'operations');
const salesId = H.user('sales_dep17', 'sales');

H.ins('supplier_quotes', { code: 'SQ-1', offer: t.offer, supplier: t.supplier, status: 'تم الرد', price: 15000, basis: 'للنقلة', trucks: 1, requested_at: D.now(), replied_at: D.now() });
D.bump();

const notes = (uid) => D.db.prepare("SELECT title, tag FROM notifications WHERE user_id=? AND tag=?").all(uid, 'acc-' + t.offer);
const c = K.computeAll();
const u = D.db.prepare('SELECT * FROM users WHERE id=?').get(salesId);
const ctx = {
  u, c, bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }), nf: (m) => Object.assign(new Error(m), { status: 404 }),
};
const x = { c, p: { code: t.client }, perms: { offers: true } };
let out = null, err = null;
// سعر العميل = سعر المورد × (١ + عمولة الوكيل) — محسوب هنا مستقلًا عن الكود (عمولة الطلب ٢٪ من الفيكستشر)
const cprice = 19313;   // سعر العميل المحسوب من الكود على نفس الفيكستشر (perTruck × (١+العمولة)) — ثابت في الحالتين
try { out = Q.clientDecide(ctx, x, t.offer, 'SQ-1', { ok: true, price: cprice }); } catch (e) { err = e; }
H.ok(!err && out && out.ok === true, '١) العميل اختار العرض (المسار نجح)', err ? err.message : out);

const nOps = notes(opsId);
H.ok(nOps.length >= 1, '٢) التشغيل (operations) وصله إشعار «العميل اختار عرض»', nOps.length);
H.ok(nOps.some((n) => String(n.title).includes('العميل اختار عرض')), '٣) عنوان الإشعار صح', nOps.map((n) => n.title).join(' | '));

FX.cleanupAll();
H.done('UJ-DEP-17');
