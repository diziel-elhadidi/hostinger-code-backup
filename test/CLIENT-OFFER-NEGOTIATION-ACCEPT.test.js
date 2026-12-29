'use strict';
// CLIENT-OFFER-NEGOTIATION-ACCEPT — العميل يقبل السعر المقترح فالجولة تتسجل في سجل التفاوض
const N = require('./_named')('CLIENT-OFFER-NEGOTIATION-ACCEPT');
const H = require('./_evharness').boot('negotiationaccept');
const PARTY = 'CD-NEGA';
const SUP = 'CD-NEGASUP';
H.ins('parties', { code: PARTY, name: 'شركة العميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
H.ins('parties', { code: SUP, name: 'المورد', type: 'مورد', status: 'نشط', approval: 'معتمد' });
const CK = H.sess(H.user('u_nega_client', 'portal', { party: PARTY, perms: JSON.stringify({ owner: true, offers: true, request: true }) }));
H.ins('offers', { code: 'OFF-NEGA', client: PARTY, market: 'نعم', status: 'مرسل للعميل', trucks_needed: 1, tons: 20, currency: 'EGP', from_place: 'القاهرة', to_place: 'أسيوط', date: H.D.now().slice(0, 10), approval: 'معتمد', price: 9000 });
H.ins('supplier_quotes', { code: 'Q-NEGA', offer: 'OFF-NEGA', supplier: SUP, price: 9000, basis: 'للنقلة', trucks: 1, status: 'تم الرد', rounds: 1, requested_at: H.D.now(), replied_at: H.D.now(), valid_until: '2027-01-30', deadline: '2027-01-30', history: JSON.stringify([{ price: 9000, basis: 'للنقلة', trucks: 1, at: H.D.now(), by: 'المورد', via: 'تطبيق المورد' }]) });
// موافقة مدير الحساب على سعر العميل (بوابة priceapprove) — الفحص بيقيس التفاوض مش بوابة الاعتماد
// سعر معتمد قديم (٩٥٠٠) والعميل بيقبل السعر المعروض عليه (٩٠٠٠) — يعني السعر المقبول مختلف عن المعتمد
H.D.withTest(() => { try { H.db.prepare('INSERT INTO offer_price_approvals(offer, price, unit_price, by, at, note) VALUES(?,?,?,?,?,?)').run('OFF-NEGA', 9500, null, 'test', H.D.now(), 'fixture'); } catch (e) { } });
H.D.bump();
const post = (path, body) => {
  const s = JSON.stringify(body || {});
  return H.call('POST', '/api/portal' + path, { cookie: CK, body, headers: { 'content-length': String(Buffer.byteLength(s)) } });
};

(async () => {
  let r = await H.call('GET', '/api/portal/home', { cookie: CK });
  const req = (((r.json || {}).requests) || []).find((x) => x.code === 'OFF-NEGA') || {};
  const off = (((req.market || {}).offers) || []).find((o) => o.id === 'Q-NEGA') || {};
  N.ok(off.can_choose === true, 'العرض معروض على العميل وقابل للرد', String(off.can_choose));
  const price = Number(off.price) || 9000;
  r = await post('/requests/OFF-NEGA/offers/Q-NEGA', { ok: true, price });
  N.ok(r.status === 200, 'قبول السعر المقترح ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 200));
  const q = H.D.withTest(() => H.db.prepare('SELECT status, history, accepted_at FROM supplier_quotes WHERE code=?').get('Q-NEGA')) || {};
  N.ok(String(q.status) === 'مقبول', 'العرض بقى «مقبول»', JSON.stringify(q).slice(0, 160));
  const hist = (() => { try { return JSON.parse(q.history || '[]'); } catch (e) { return []; } })();
  N.ok(hist.some((x) => Number(x.accept) === price && x.by === 'العميل'), 'وجولة القبول اتسجلت في سجل التفاوض', JSON.stringify(hist).slice(0, 240));
  r = await H.call('GET', '/api/portal/home', { cookie: CK });
  const req2 = (((r.json || {}).requests) || []).find((x) => x.code === 'OFF-NEGA') || {};
  const off2 = (((req2.market || {}).offers) || []).find((o) => o.id === 'Q-NEGA') || {};
  N.ok(off2.accepted === true, 'والعميل شايف العرض مقبول عليه', String(off2.accepted));
  N.ok((off2.history || []).some((x) => x.accept != null), 'والسجل راجع للشاشة بجولة القبول', JSON.stringify(off2.history || {}).slice(0, 220));
  // السعر المقبول مختلف عن المعتمد ⇒ الطلب «محتاج إعادة اعتماد» + تنبيه، من غير ما يمنع العميل
  const au = H.D.withTest(() => H.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='client_accept_price_reapprove'").get()) || {};
  N.ok(Number(au.n) >= 1, 'اتسجل تنبيه «الطلب محتاج إعادة اعتماد السعر»', JSON.stringify(au));
  const ofr = H.D.withTest(() => H.db.prepare('SELECT reapprove_state FROM offers WHERE code=?').get('OFF-NEGA')) || {};
  N.ok(String(ofr.reapprove_state || '') === 'محتاج إعادة اعتماد', 'والطلب معلَّم «محتاج إعادة اعتماد» على نفسه', JSON.stringify(ofr));
  const rnd = (off2.history || []).find((x) => x.accept != null) || {};
  N.ok(!!rnd.at && rnd.by === 'العميل', 'والجولة مسجّلة بمين وامتى', JSON.stringify(rnd).slice(0, 160));
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
