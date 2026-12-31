'use strict';
// ============================================================================
// HEALTH-ORPHANS-OK — الحالة السليمة اسمها ok، مش up
//   health.js:197 بيحوّل كل فحص حالته مش حرفيًا 'ok' لسبب في reasons.
//   orphansCheck كانت بترجّع 'up' لما مفيش أيتام — فبرود كان بيعلن degraded
//   بسبب «orphans:up» وهو أنضف فحص في المنظومة.
//   التيست بيثبت: مفيش أيتام ⇒ الحالة 'ok' (و'up' مش موجودة خالص في أي فحص).
//   قبل الإصلاح: 'up' ⇒ التيست بيفشل.
//   node test/health-orphans-status-ok.test.js
// ============================================================================
const H = require('./_evharness').boot('hlthok');
const HL = require('../health');

(async () => {
  const today = new Date().toISOString().slice(0, 10);
  // قاعدة نضيفة: طرف وعرض مربوطين صح، ومستخدم مربوط بطرف موجود
  H.ins('parties', { code: 'CL-H', name: 'عميل صحة', type: 'عميل مباشر', kind: 'client', status: 'نشط', approval: 'معتمد', phone: '01000000901' });
  H.ins('offers', { code: 'OF-H', client: 'CL-H', status: 'جديد', approval: 'معتمد', date: today, price: 1000, currency: 'EGP' });
  H.ins('users', { username: 'qa-h', name: 'مستخدم صحة', role: 'operations', active: 1, party: 'CL-H', email: 'qa-h@example.test', email_verified: 1 });
  try { H.D.bump(); } catch (e) { }

  const o = HL._checks.orphansCheck(H.D);
  H.ok(o.status === 'ok', '١) مفيش أيتام ⇒ حالة الفحص ok', o.status);
  H.ok(o.orphan_party_codes === 0 && o.orphan_offer_clients === 0, '٢) الأرقام صفر فعلاً', JSON.stringify({ p: o.orphan_party_codes, c: o.orphan_offer_clients }));

  const c = HL.collect({ D: H.D, PUB: process.cwd(), appDir: process.cwd() });
  const up = Object.entries(c.checks || {}).filter(([, x]) => x && x.status === 'up').map(([k]) => k);
  H.ok(up.length === 0, '٣) مفيش فحص حالته up (الحالة السليمة اسمها ok)', up.join(','));
  H.done();
})().catch((e) => { console.error((e && e.stack) || e); process.exit(1); });
