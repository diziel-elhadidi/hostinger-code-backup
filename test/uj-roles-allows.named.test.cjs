'use strict';
// ============================================================================
// UJ-ROLES-ALLOWS — قرار الموظف في الأقساط مايرجعش 500
//   العيب: server.js (بند ٤١٤) بينادي roles.allows وهي ما كانتش موجودة في roles.js
//   ⇒ أي قرار أقساط من الستاف كان بيرمي 500 بدل ما ينفّذ.
//   التيست: عرض عليه طلب أقساط ← موظف تشغيل يوافق من نفس الراوت اللي الشاشة بتناديه.
//   الأب: 65c87cab^ · الإصلاح: 65c87cab
// ============================================================================
const H = require('./_evharness').boot('uj-roles-allows');
const CODE = 'UJ-ROLES-ALLOWS';
let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};

(async () => {
  const D = require('../db');
  // سكيما التيست مابنيتش العمود ده (موجود في schema.sql:1729 وموجود على برود) — الفيكستشر بيضيفه
  try { D.db.exec('ALTER TABLE offers ADD COLUMN installment_decision TEXT'); } catch (e) {}
  try { D.db.exec('ALTER TABLE offers ADD COLUMN installment_decided_by TEXT'); } catch (e) {}
  try { D.db.exec('ALTER TABLE offers ADD COLUMN installment_decided_at TEXT'); } catch (e) {}
  try { D.db.exec('ALTER TABLE offers ADD COLUMN installment_count INTEGER'); } catch (e) {}
  H.ins('parties', { code: 'CL-RA', name: 'عميل الأقساط', type: 'عميل مباشر', tax_class: 'شركة' });
  H.ins('offers', { code: 'OF-RA', client: 'CL-RA', status: 'معروض', installment_request: 3, currency: 'جنيه', s_currency: 'جنيه' });
  const u = H.user('roles_ops', 'admin');
  const cookie = H.sess(u);

  const r = await H.call('POST', '/api/offers/OF-RA/installment-decision', { cookie, body: { decision: 'approve' } });
  ok(r.status === 200, 'قرار الأقساط من الأدمن بيرد 200 (مش 500)', r.status + ' ' + String(r.body).slice(0, 200));
  ok(!!(r.json && r.json.ok === true && r.json.installment_decision === 'موافق'), 'الرد يقول «موافق» والعدد المطلوب', r.json && JSON.stringify(r.json).slice(0, 200));
  const row = D.db.prepare('SELECT installment_decision, installment_count FROM offers WHERE code=?').get('OF-RA');
  ok(!!row && row.installment_decision === 'موافق' && Number(row.installment_count) === 3, 'القرار اتسجل على العرض بـ٣ أقساط', row && JSON.stringify(row));
  const aud = D.db.prepare("SELECT count(*) c FROM audit WHERE action='installment_decision' AND code='OF-RA'").get();
  ok(Number(aud.c) === 1, 'القرار مسجّل في التدقيق مرة واحدة', aud && aud.c);

  const r2 = await H.call('POST', '/api/offers/OF-RA/installment-decision', { cookie, body: { decision: 'reject' } });
  ok(r2.status === 400, 'قرار تاني على نفس الطلب = 400 مفهوم مش 500', r2.status + ' ' + String(r2.body).slice(0, 160));

  H.done(null, { pass, fail });
})();
