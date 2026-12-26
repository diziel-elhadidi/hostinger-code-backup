'use strict';
// ============================================================================
// WITHDRAW-NOT-MARKED-NOTIFIED — لما المورد ينسحب يتسجل إن العميل اتبلّغ
//   العيب: السحب بيبلّغ العميل فعلًا، بس client_notified_at مكانش بيتكتب،
//   فعدّاد الشاشة يفضل مفتوح للأبد والصف يقول «لم يُبلَّغ» بعد ما بلّغنا.
//   التيست: عرض مقبول داخل المهلة ← المورد ينسحب من مساره ← status = انسحب والعميل متسجل إنه اتبلّغ.
//   الأب: 19e454a2^ · الإصلاح: 19e454a2
// ============================================================================
const H = require('./_evharness').boot('withdraw-notified');
const CODE = 'WITHDRAW-NOT-MARKED-NOTIFIED';
let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};

(async () => {
  const D = require('../db');
  H.ins('parties', { code: 'CL-W1', name: 'عميل السحب', type: 'عميل مباشر', tax_class: 'شركة', approval: 'معتمد', status: 'نشط' });
  H.ins('parties', { code: 'SP-W1', name: 'مورد السحب', type: 'مورد', approval: 'معتمد', status: 'نشط' });
  H.ins('offers', { code: 'OF-W1', client: 'CL-W1', status: 'معروض', market: 'نعم', approval: 'معتمد', currency: 'جنيه', s_currency: 'جنيه', tons: 30, trucks_needed: 2, from_place: 'القاهرة', to_place: 'أسيوط' });
  const now = new Date().toISOString();
  const until = new Date(Date.now() + 30 * 60000).toISOString();
  H.ins('supplier_quotes', { code: 'SQ-W1', offer: 'OF-W1', supplier: 'SP-W1', status: 'مقبول', price: 1200, basis: 'للنقلة', trucks: 2, take: 2, accepted_at: now, accepted_via: 'العميل', cancel_until: until, client_price: 1300, requested_at: now, deadline: '2026-12-30' });
  H.user('w1_client', 'portal', { party: 'CL-W1', perms: JSON.stringify({ owner: true, offers: true }) });
  const sp = H.user('w1_supplier', 'portal', { party: 'SP-W1', perms: JSON.stringify({ owner: true, quote: true }) });
  const cookie = H.sess(sp);

  const r = await H.call('POST', '/api/portal/quotes/SQ-W1/reply', { cookie, body: { cancel: true, note: 'العربية عطلت' } });
  ok(r.status === 200, 'انسحاب المورد بيرد 200', r.status + ' ' + String(r.body).slice(0, 200));
  const q = D.db.prepare("SELECT status, client_notified_at, withdraw_note FROM supplier_quotes WHERE code='SQ-W1'").get();
  ok(!!q && q.status === 'انسحب المورد', 'حالة العرض بقت «انسحب المورد»', q && q.status);
  ok(!!q && !!q.client_notified_at, 'client_notified_at اتكتب (العميل اتبلّغ)', q && q.client_notified_at);
  const aud = D.db.prepare("SELECT count(*) c FROM audit WHERE action='quote_withdraw'").get();
  ok(Number(aud.c) >= 1, 'الانسحاب متسجل في التدقيق', aud && aud.c);

  H.done(null, { pass, fail });
})();
