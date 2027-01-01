'use strict';
// ============================================================================
// test/SIGN-RECV-LINKS-CLOSE.test.js — ٢ يناير ٢٠٢٧
//   SIGN-RECV-NOT-LINKED-TO-CLOSE: تسجيل المستلم من اللينك العام كان بيكتب مرفق وتوقيع
//   وخلاص — من غير `proof_doc_id` ولا `closed_at`. فالنقلة تفضل مفتوحة رغم إن المستلم ردّ باسمه.
//   الإصلاح: بيمرّ على نفس مسار القفل (pflow.linkProof) بمصدر «المستلم»، والاسم/الصفة من التوقيع
//   لأن اللينك العام مفيهوش مستخدم مسجل.
//   التشغيل: node test/SIGN-RECV-LINKS-CLOSE.test.js
// ============================================================================
const H = require('./_evharness').boot('recvclose');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 260) : ''))); };
const B = require('../bol'); const R = require('../bolrecv');
const REQ = { headers: { 'user-agent': 'test-ua', 'x-forwarded-for': '203.0.113.9' }, socket: {} };

H.ins('operations', { code: 'OP-RL-2', offer: 'OF-RL2', truck: 'TRK-RL2', cargo: 'حديد', status: 'في الطريق', approval: 'معتمد', is_test: 0 });
const bol = B.issue({ opCode: 'OP-RL-2', snapshot: {
  route: { from_place: 'القاهرة', to_place: 'أسوان' }, cargo: { desc: 'حديد', tons: 20 },
  truck: { plate: 'TRK-RL2', driver: { name: 'سواق', phone: '01000000001', license_no: 'LIC-1' } },
  money: { client_total: 20000, supplier_total: 18000, admin3: 600 },
  parties: { receiver: { name: 'شركة الأسواني', phone: '01000000000' } } }, isTest: false }, 'tester');
const link = R.create(bol.bol_no, 'ops.user');

(async () => {
  const before = H.db.prepare('SELECT closed_at, proof_doc_id FROM operations WHERE code=?').get('OP-RL-2');
  t('٠) قبل التسجيل: النقلة مفتوحة (closed_at فاضي)', !before.closed_at, before);

  const rec = R.record(link.token, { name: 'أحمد المستلم', capacity: 'مدير مخزن' }, REQ);
  t('١) تسجيل الاستلام نجح', rec.ok === true, rec);
  t('٢) والرد بيقول إن النقلة اتقفلت', rec.closed === true && !!rec.closed_at, { closed: rec.closed, closed_at: rec.closed_at });

  const row = H.db.prepare('SELECT closed_at, closed_by, proof_doc_id, proof_by_role, proof_source FROM operations WHERE code=?').get('OP-RL-2');
  t('٣) وفي القاعدة: closed_at اتحدد', !!row.closed_at, row);
  t('٤) وproof_doc_id = مرفق الاستلام نفسه', String(row.proof_doc_id) === String(rec.attachment_id), { proof_doc_id: row.proof_doc_id, att: rec.attachment_id });
  t('٥) وproof_by_role = «recipient»', String(row.proof_by_role || '') === 'recipient', row.proof_by_role);
  t('٦) والاسم والصفة اتاخدوا من التوقيع (مفيش مستخدم مسجل)', String(row.closed_by || '').includes('أحمد المستلم') && String(row.closed_by || '').includes('مدير مخزن'), row.closed_by);

  const pod = require('../gates').hasCompletePod('OP-RL-2');
  t('٧) و«إثبات التسليم مكتمل» بقى true — ده اللي كان مستحيل قبل الإصلاح', pod === true, pod);

  const atts = H.db.prepare("SELECT COUNT(*) n FROM attachments WHERE entity='operations' AND ref_code='OP-RL-2' AND kind IN ('إثبات تسليم (POD)','pod_partner')").get().n;
  t('٨) ومرفق إثبات واحد بس (مفيش تكرار)', atts === 1, atts);

  console.log('\nSIGN-RECV-LINKS-CLOSE: ' + pass + ' ✓ / ' + fail + ' ✗');
  H.done(null, { pass, fail });
})();
