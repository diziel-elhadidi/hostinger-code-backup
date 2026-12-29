'use strict';
// CLIENT-OFFER-NEGOTIATION — العميل يفاوض على عرض: جولة مسجّلة، والمورد يشوفها، ويقدر يعرض سعر تاني
const N = require('./_named')('CLIENT-OFFER-NEGOTIATION');
const H = require('./_evharness').boot('negotiation');
const PARTY = 'CD-NEG1';
const SUP = 'CD-NEGSUP';
H.ins('parties', { code: PARTY, name: 'شركة العميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
H.ins('parties', { code: SUP, name: 'المورد', type: 'مورد', status: 'نشط', approval: 'معتمد' });
const CK = H.sess(H.user('u_neg_client', 'portal', { party: PARTY, perms: JSON.stringify({ owner: true, offers: true, request: true }) }));
const CKSUP = H.sess(H.user('u_neg_supplier', 'portal', { party: SUP, perms: JSON.stringify({ owner: true, quote: true }) }));
H.ins('offers', { code: 'OFF-NEG', client: PARTY, market: 'نعم', status: 'مرسل للعميل', trucks_needed: 1, tons: 20, currency: 'EGP', from_place: 'القاهرة', to_place: 'أسيوط', date: H.D.now().slice(0, 10), approval: 'معتمد' });
H.ins('supplier_quotes', { code: 'Q-NEG', offer: 'OFF-NEG', supplier: SUP, price: 9000, basis: 'للنقلة', trucks: 1, status: 'تم الرد', rounds: 1, requested_at: H.D.now(), replied_at: H.D.now(), valid_until: '2027-01-30', deadline: '2027-01-30', history: JSON.stringify([{ price: 9000, basis: 'للنقلة', trucks: 1, at: H.D.now(), by: 'المورد', via: 'تطبيق المورد' }]) });
H.D.bump();
const post = (path, body) => {
  const s = JSON.stringify(body || {});
  return H.call('POST', '/api/portal' + path, { cookie: CK, body, headers: { 'content-length': String(Buffer.byteLength(s)) } });
};

(async () => {
  // ١) العميل شايف العرض وأزرار التفاوض
  let r = await H.call('GET', '/api/portal/home', { cookie: CK });
  N.ok(r.status === 200, 'شاشة العميل ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 140));
  const reqs = ((r.json || {}).requests) || [];
  const req = reqs.find((x) => x.code === 'OFF-NEG') || {};
  const off = ((req.market || {}).offers || []).find((o) => o.id === 'Q-NEG') || {};
  N.ok(!!off.id, 'العرض ظاهر على الطلب', JSON.stringify((req.market || {}).offers || []).slice(0, 200));
  N.ok(off.can_choose === true, 'والعرض قابل للاختيار/التفاوض (can_choose)', String(off.can_choose));
  N.ok(Array.isArray(off.history) && off.history.length === 1, 'وسجل الجولات جاي مع العرض (جولة المورد)', JSON.stringify(off.history || {}).slice(0, 160));

  // ٢) العميل يعرض سعر تاني ⇒ جولة مسجّلة
  const counter = Math.max(1, Math.floor((Number(off.price) || 9000) * 0.9));
  r = await post('/requests/OFF-NEG/offers/Q-NEG', { counter, note: 'السعر عالي شوية' });
  N.ok(r.status === 200, 'اقتراح سعر من العميل ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 200));
  const q = H.D.withTest(() => H.db.prepare('SELECT client_counter, history FROM supplier_quotes WHERE code=?').get('Q-NEG')) || {};
  N.ok(Number(q.client_counter) === counter, 'الاقتراح اتسجل على العرض', JSON.stringify(q).slice(0, 160));
  const hist = (() => { try { return JSON.parse(q.history || '[]'); } catch (e) { return []; } })();
  N.ok(hist.some((x) => Number(x.counter) === counter && x.by === 'العميل'), 'والجولة اتضافت لسجل التفاوض باسم العميل', JSON.stringify(hist).slice(0, 220));
  N.ok(hist.length === 2, 'والسجل فيه جولتين: عرض المورد واقتراح العميل', String(hist.length));

  // ٣) المورد يشوف اقتراح العميل على عرضه
  r = await H.call('GET', '/api/portal/home', { cookie: CKSUP });
  const supRows = (r.json && (r.json.quotes || [])) || [];
  const sq = supRows.find((x) => x.code === 'Q-NEG') || {};
  N.ok(r.status === 200, 'شاشة عروض المورد ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 140));
  N.ok(Number(sq.client_counter) === counter, 'المورد شايف السعر اللي العميل اقترحه', JSON.stringify(sq).slice(0, 200));

  // ٤) وبعد الاقتراح، العميل لسه يقدر يعرض سعر تاني (العرض مفتوح)
  r = await H.call('GET', '/api/portal/home', { cookie: CK });
  const reqs2 = ((r.json || {}).requests) || [];
  const req2 = reqs2.find((x) => x.code === 'OFF-NEG') || {};
  const off2 = ((req2.market || {}).offers) || [];
  const o2 = off2.find((o) => o.id === 'Q-NEG') || {};
  N.ok(o2.can_choose === true, 'العرض لسه مفتوح للتفاوض بعد الاقتراح', String(o2.can_choose));
  N.ok((o2.history || []).length === 2, 'والسجل راجع للعميل بجولتين', JSON.stringify(o2.history || {}).slice(0, 200));
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
