'use strict';
// ============================================================================
// test/uj-client-05.behavior.test.js — UJ-CLIENT-05
//   آخر ميعاد تسليم (deliver_by) بيتحفظ من طلب ما قبل التفعيل وبيعدّي للعرض عند الاعتماد.
//   الإصلاح `3cd4f040`: عمود signup_requests.deliver_by + تمريره في onboard.convert.
//   قبل الإصلاح: العميل بيكتب آخر ميعاد تسليم في طلبه، وبعد التفعيل العرض بيطلع من غير ميعاد
//   (deliver_by = null) — يعني الميعاد اللي اتفق عليه بيضيع.
//   الفحص: العرض اللي بيتولد بالاعتماد — قيمة deliver_by اللي الشاشة بتقراها.
// ============================================================================
const H = require('./_evharness').boot('c05');
const D = H.D;
const ONB = require('../onboard');

const adminId = H.user('c05_admin', 'admin');
const admin = D.db.prepare('SELECT * FROM users WHERE id=?').get(adminId);
const uid = H.user('c05_client', 'portal');
const sid = H.ins('signups', { user_id: uid, kind: 'client', name: 'عميل جديد', phone: '01000000123', status: 'بانتظار المراجعة', created_at: D.now(), client_class: 'فرد' });
H.ins('signup_requests', { signup_id: sid, from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', tons: 10, trucks_needed: 1, status: 'جديد', created_at: D.now(), deliver_by: '2027-01-15' });
D.bump();

const bad = (m) => Object.assign(new Error(m), { status: 400 });
const s = D.db.prepare('SELECT * FROM signups WHERE id=?').get(sid);
let out = null, err = null;
try { out = ONB.convert(s, {}, admin, bad); } catch (e) { err = e; }
H.ok(!err, '١) الاعتماد نجح', err ? String(err.message).slice(0, 120) : 'ok');

const req = D.db.prepare('SELECT * FROM signup_requests WHERE signup_id=?').get(sid) || {};
H.ok(!!req.offer, '٢) العرض اتولد من الطلب', req.offer);
const off = req.offer ? D.db.prepare('SELECT * FROM offers WHERE code=?').get(req.offer) : null;
H.ok(!!off, '٣) العرض موجود في القاعدة', !!off);
H.ok(!!off && String(off.deliver_by || '').slice(0, 10) === '2027-01-15', '٤) ★ آخر ميعاد التسليم في العرض = ٢٠٢٧-٠١-١٥', off && off.deliver_by);

// طلب من غير ميعاد: العرض بيطلع من غير ميعاد (مفيش قيمة مخترعة)
const uid2 = H.user('c05_client2', 'portal');
const sid2 = H.ins('signups', { user_id: uid2, kind: 'client', name: 'عميل تاني', phone: '01000000124', status: 'بانتظار المراجعة', created_at: D.now(), client_class: 'فرد' });
H.ins('signup_requests', { signup_id: sid2, from_place: 'القاهرة', to_place: 'أسوان', cargo: 'رمل', tons: 5, trucks_needed: 1, status: 'جديد', created_at: D.now() });
D.bump();
const s2 = D.db.prepare('SELECT * FROM signups WHERE id=?').get(sid2);
let e2 = null; try { ONB.convert(s2, {}, admin, bad); } catch (e) { e2 = e; }
const req2 = D.db.prepare('SELECT * FROM signup_requests WHERE signup_id=?').get(sid2) || {};
const off2 = req2.offer ? D.db.prepare('SELECT * FROM offers WHERE code=?').get(req2.offer) : null;
H.ok(!e2 && !!off2 && !off2.deliver_by, '٥) طلب من غير ميعاد ⇒ العرض من غير ميعاد (مفيش قيمة مخترعة)', off2 && off2.deliver_by);

H.done('UJ-CLIENT-05');
