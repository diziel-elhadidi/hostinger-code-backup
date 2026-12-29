'use strict';
// GATES-KEYED-ON-FREE-TEXT / portal.js:2258 — علامة «موثّق» على الطرف
// القاعدة: العلامة تتحدد من **مفتاح** حالة الموافقة مش من مطابقة نص حر واحد.
// كان: verified = (approval === 'معتمد') بالحرف ⇒ طرف معتمد مكتوب «تمت الموافقة» أو «موافق» كان يظهر غير موثّق.
// ٢٩ ديسمبر ٢٠٢٦ — قرار main: مفردات statuskeys هي المرجع (نفس قرار pricing/sent_to_client).
const N = require('./_named')('GATES-KEYED-ON-FREE-TEXT-2258');
const H = require('./_evharness').boot('gate2258');
const PARTY = 'CD-VERIF1';
H.ins('parties', { code: PARTY, name: 'شركة موثقة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
const CK = H.sess(H.user('u_verif_client', 'portal', { party: PARTY, perms: JSON.stringify({ owner: true, accounts: true }) }));
H.D.bump();

const setA = (v) => { H.D.db.prepare('UPDATE parties SET approval=? WHERE code=?').run(v, PARTY); try { H.D.bump(); } catch (e) {} };
const verified = async () => { const r = await H.call('GET', '/api/portal/me', { cookie: CK }); const o = r.json || {}; return { status: r.status, v: o.party && o.party.verified, approval: o.party && o.party.approval }; };

(async () => {
  setA('معتمد');
  let r = await verified();
  N.ok(r.status === 200 && r.v === true, '«معتمد» ⇒ موثّق', JSON.stringify(r));

  setA('تمت الموافقة');
  r = await verified();
  N.ok(r.v === true, '«تمت الموافقة» ⇒ موثّق (نص تاني، نفس المفتاح)', JSON.stringify(r));

  setA('موافق');
  r = await verified();
  N.ok(r.v === true, '«موافق» ⇒ موثّق', JSON.stringify(r));

  setA('بانتظار الموافقة');
  r = await verified();
  N.ok(r.v === false, '«بانتظار الموافقة» ⇒ مش موثّق', JSON.stringify(r));

  setA('مرفوض');
  r = await verified();
  N.ok(r.v === false, '«مرفوض» ⇒ مش موثّق', JSON.stringify(r));

  setA(null);
  r = await verified();
  N.ok(r.v === false, 'من غير حالة موافقة ⇒ مش موثّق (fail-closed)', JSON.stringify(r));

  setA('حالة مخترعة');
  r = await verified();
  N.ok(r.v === false, 'حالة مش معروفة ⇒ مش موثّق (fail-closed)', JSON.stringify(r));

  setA('معتمد');
  r = await verified();
  N.ok(r.v === true && r.approval === 'معتمد', 'النص الأصلي لسه راجع زي ما هو', JSON.stringify(r));
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
