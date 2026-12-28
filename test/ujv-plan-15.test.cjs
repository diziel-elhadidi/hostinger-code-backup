'use strict';
// UJ-PLAN-15 — تحويل الخطة لعقد سعر ثابت
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PLAN-15');
const { boot, PLAN } = require('./ujplan-harness.cjs');
const { p, db } = boot();
const a = p.create('CL01', PLAN, 'c');
const r = p.toContract('CL01', a.id, {}, 'c');
N.ok(r.ok === true && r.contract > 0, 'العقد اتعمل', r && r.contract);
const c = db.prepare('SELECT * FROM client_contracts WHERE id=?').get(r.contract);
N.ok(c && c.kind === 'fixed', 'نوع العقد «سعر ثابت»', c && c.kind);
N.ok(c && c.price === 2000 && c.price_cur === 'EGP', 'السعر الثابت من تقدير الخطة', c && [c.price, c.price_cur]);
N.ok(c && c.party_code === 'CL01' && c.from_place === PLAN.from_place, 'العقد على نفس العميل والمسار', c && c.party_code);
const u = db.prepare('SELECT * FROM transport_plan_uses WHERE plan_id=?').all(a.id);
N.ok(u.length === 1 && u[0].contract === r.contract, 'الاستخدام مسجل على الخطة', u.length);
const draft = p.create('CL01', Object.assign({}, PLAN, { tons: null }), 'c');
let t = null; try { p.toContract('CL01', draft.id, {}, 'c'); } catch (e) { t = e; }
N.ok(!!t && t.status === 400, 'خطة من غير سعر مينفعش تبقى عقد', t && t.message);
N.done();
