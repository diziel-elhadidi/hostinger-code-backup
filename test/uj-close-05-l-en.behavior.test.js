'use strict';
// ============================================================================
// test/uj-close-05-l-en.behavior.test.js — UJ-CLOSE-05 / UJ-CLOSE-05-1
//   العيب: بنود فاتورة العميل في البوابة كانت عربية بس (`l`) — الواجهة الإنجليزية
//   بتعرض عربي في كل بند. الإصلاح `348dd98b`: كل بند بياخد `l_en` جانب `l`.
//   القياس على اللي الشاشة بتقراه فعلاً: `portal.oneShipment` ⇒ `breakdown[].l_en`.
// ============================================================================
const H = require('./_evharness').boot('close05');
const D = H.D;
const P = require('../portal');

H.ins('parties', { code: 'C1', type: 'عميل مباشر', name: 'عميل تجريبي', phone: '01001112223', status: 'نشط', approval: 'معتمد' });
H.ins('offers', { code: 'OF-1', client: 'C1', date: '2026-12-01', from_place: 'القاهرة', to_place: 'الإسكندرية', status: 'مقبول', state: 'مقبول' });
H.ins('operations', { code: 'OP-1', offer: 'OF-1', client: 'C1', date: '2026-12-02', status: 'تم التسليم', approval: 'معتمد', c_rate: 1000, c_vat: 140, c_custody: 0, c_office: 0, c_short: 0, c_overnight: 0, c_det: 0, c_road: 0, tons: 10, price: 1000 });
const h = D.hashPw('pw1');
const uid = H.ins('users', { username: 'portal1', name: 'عميل', role: 'portal', salt: h.salt, hash: h.hash, active: 1, must_change: 0, party: 'C1', email: 'p@e.com', email_verified: 1, perms: JSON.stringify({ accounts: true, owner: true }) });
const u = D.db.prepare('SELECT * FROM users WHERE id=?').get(uid);

const s = P.oneShipment(u, 'OP-1');
H.ok(!!s, 'UJ-CLOSE-05: بيانات النقلة رجعت للعميل', !!s);
const rows = (s && s.breakdown) || [];
H.ok(rows.length >= 4, 'UJ-CLOSE-05: فيه بنود فاتورة على النقلة', rows.length);

const byAr = (ar) => rows.find((r) => String(r.l || '') === ar) || null;
const freight = byAr('النولون');
H.ok(!!freight && freight.l_en === 'Freight', 'UJ-CLOSE-05: بند «النولون» معاه l_en = Freight', freight && freight.l_en);

const KNOWN = { 'الوزن / العدد': 'Weight / count', 'النولون': 'Freight', 'ضريبة القيمة المضافة': 'VAT', 'الإجمالي': 'Total', 'القيمة النهائية': 'Net due', 'الدفعات': 'Payments', 'المتبقي': 'Balance', 'بياتات': 'Overnight', 'عطلات': 'Dwell', 'رسوم طريق': 'Road fees' };
const known = rows.filter((r) => KNOWN[String(r.l || '')]);
const missing = known.filter((r) => r.l_en !== KNOWN[String(r.l)]);
H.ok(known.length >= 3 && missing.length === 0, 'UJ-CLOSE-05: كل بند معروف في الفاتورة معاه ترجمته الإنجليزية', { checked: known.length, missing: missing.map((r) => r.l) });

H.done('UJ-CLOSE-05');
