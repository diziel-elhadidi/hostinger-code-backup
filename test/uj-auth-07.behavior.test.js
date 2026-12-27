'use strict';
// ============================================================================
// test/uj-auth-07.behavior.test.js — UJ-AUTH-07
//   العيب: حساب بوابة (portal) كان بيتعمل من غير إيميل — وكود الدخول بيتبعت على الإيميل
//   ⇒ الحساب بيتعمل ومحدش يقدر يدخل بيه (قفل باب بلا مفتاح).
//   الإصلاح `1252c578`: تحويل طلب انضمام لبورتال من غير إيميل صحيح = 400، والإيميل بيتزامن على الحساب.
// ============================================================================
const H = require('./_evharness').boot('auth07');
const D = H.D;
const ON = require('../onboard');

const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
const admin = { username: 'admin', name: 'أدمن', role: 'admin' };

// ١) طلب انضمام من غير حساب ومن غير إيميل ⇒ لازم يترفض برسالة عن الإيميل (مش يتعمل حساب ميت)
let err1 = null, ok1 = null;
try { ok1 = ON.convert({ id: 9001, user_id: 0, no_account: 1, phone: '01009998877', name: 'متقدم بلا إيميل', kind: 'client', email: '' }, {}, admin, bad); } catch (e) { err1 = e; }
H.ok(!!err1 && /إيميل/.test(String(err1.message)) && Number(err1.status) === 400, 'UJ-AUTH-07: طلب بلا إيميل ⇒ 400 «محتاج إيميل صحيح»', err1 ? String(err1.message).slice(0, 120) + ' · status=' + err1.status : 'عدّى من غير رفض');

// ٢) إيميل الطلب موجود والحساب إيميله فاضي ⇒ الإيميل بيتزامن على الحساب (كود الدخول يوصله)
const uid = H.ins('users', { username: 'portal-nomail', name: 'عميل', role: 'portal', salt: 'x', hash: 'y', active: 1, must_change: 0, phone: '01007776655', email: '' });
const before = String((D.db.prepare('SELECT email FROM users WHERE id=?').get(uid) || {}).email || '');
H.ok(before === '', 'UJ-AUTH-07: الفيكستشر — حساب البوابة إيميله فاضي قبل التحويل', before);
try { ON.convert({ id: 9002, user_id: uid, kind: 'client', phone: '01007776655', name: 'عميل', email: 'Client@Example.COM' }, {}, admin, bad); } catch (e) { /* ممكن يقع بعد كده لأسباب فيكستشر — المهم الإيميل */ }
const after = String((D.db.prepare('SELECT email FROM users WHERE id=?').get(uid) || {}).email || '');
H.ok(after === 'client@example.com', 'UJ-AUTH-07: الإيميل بيتزامن على حساب البوابة (بحروف صغيرة)', after);

H.done('UJ-AUTH-07');
