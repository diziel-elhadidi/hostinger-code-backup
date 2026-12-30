'use strict';
// test/roles-allows.test.js — roles.allows (H12) اللي server.js بيناديها في قرار الأقساط (بند ٤١٤).
// على release/برود النداء موجود والدالة مش موجودة → TypeError = 500 على POST /api/offers/<code>/installment-decision.
// التشغيل: node test/roles-allows.test.js
const H = require('./_evharness').boot('rolesallows');
const R = require('../roles');
const M = require('../meta');

const safe = (fn) => { try { return fn(); } catch (e) { return 'THROW: ' + e.message; } };
H.ok('roles.allows متصدّرة', typeof R.allows === 'function');
H.ok('gateRole و gateOn موجودين (اللي allows بيعتمد عليهم)', typeof R.gateRole === 'function' && typeof R.gateOn === 'function');
H.ok('admin عنده update على offers', safe(() => R.allows({ role: 'admin', id: 1, username: 'a' }, M.entities.offers, 'update')) === true);
H.ok('sales عنده update على offers', safe(() => R.allows({ role: 'sales', id: 2, username: 's' }, M.entities.offers, 'update')) === true);
H.ok('driver مالوش update على offers', safe(() => R.allows({ role: 'driver', id: 3, username: 'd' }, M.entities.offers, 'update')) === false);
H.ok('كيان مش معروف ما يفتحش', safe(() => R.allows({ role: 'admin', id: 1 }, null, 'update')) === false);

(async () => {
  // أعمدة الأقساط موجودة على برود بس مش في schema.sql (انحراف مخطط) — التيست بيضيفها زي أي اختبار تاني
  for (const c of ['installment_request INTEGER', 'installment_request_at TEXT', 'installment_decision TEXT', 'installment_decided_by TEXT', 'installment_decided_at TEXT', 'installment_count INTEGER']) { try { H.db.exec('ALTER TABLE offers ADD COLUMN ' + c); } catch (e) {} }
  H.ins('offers', { code: 'OF-1', date: '2026-12-01', client: 'CL-1', installment_request: 3, status: 'مؤكد' });
  const ck = H.sess(H.user('adm414', 'admin', { email_verified: 1 }));
  const r = await H.call('POST', '/api/offers/OF-1/installment-decision', { cookie: ck, body: { decision: 'approve' } });
  H.ok('قرار الأقساط بيرد ٢٠٠ مش ٥٠٠', r.status === 200, r.status + ' ' + String(r.body).slice(0, 140));
  H.ok('القرار اتسجل على الطلب', r.json && r.json.installment_decision === 'موافق', JSON.stringify(r.json));
  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
