'use strict';
// test/docscore-approve-id.test.js — ٢٢ ديسمبر ٢٠٢٦
// POST /api/docscore/approve من غير attachment_id كان بيرد ٢٠٠ «معتمد» ويتخزن بـNULL،
// وstateOf بيطابق بالمرفق بالرقم — فالصف يفضل معلّق للأبد بعد ما الشاشة قالت خلصت.
const H = require('./_evharness').boot('dsap');
const DS = require('../docscore');

(async () => {
  const u = H.user('qa-dsap', 'admin', { email_verified: 1 });
  const ck = H.sess(u);
  H.ins('trucks', { code: 'TRK-AP', plate: 'AP-1', status: 'نشط' });
  const aid = H.ins('attachments', { entity: 'trucks', ref_code: 'TRK-AP', kind: 'توكيل', name: 'a.pdf', stored: 'x', created_at: new Date().toISOString() });
  const before = DS.compute('trucks', 'TRK-AP');
  const post = (body) => H.call('POST', '/api/docscore/approve', { cookie: ck, body });

  const r0 = await post({ entity: 'trucks', code: 'TRK-AP', kind: 'توكيل' });
  H.ok('من غير attachment_id → ٤٠٠', r0.status === 400, 'status ' + r0.status + ' ' + String(r0.body).slice(0, 110));
  H.ok('والرسالة بتقول المطلوب', /attachment_id|المرفق/.test(String(r0.body)), String(r0.body).slice(0, 110));

  const r1 = await post({ entity: 'trucks', code: 'TRK-AP', kind: 'توكيل', attachment_id: 999999 });
  H.ok('attachment_id مش موجود → ٤٠٤', r1.status === 404, 'status ' + r1.status);

  const r2 = await post({ entity: 'trucks', code: 'TRK-AP', kind: 'توكيل', attachment_id: aid });
  H.ok('attachment_id صحيح → ٢٠٠', r2.status === 200, 'status ' + r2.status + ' ' + String(r2.body).slice(0, 110));
  const after = DS.compute('trucks', 'TRK-AP');
  const own = (after.items || []).find((i) => i.k === 'ownership') || {};
  H.ok('والبند بقى ok (مش معلّق)', own.state === 'ok', JSON.stringify(own).slice(0, 110));
  H.ok('والنسبة زادت', Number(after.score) > Number(before.score), before.score + ' → ' + after.score);
  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
