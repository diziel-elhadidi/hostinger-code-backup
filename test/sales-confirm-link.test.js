'use strict';
// SALES-CONFIRM-LINK — رابط تأكيد العميل على عرض السعر المرقّم (عام بتوكن، مش بجلسة).
const { D, ok, done } = require('./_g3bdb');
const SC = require('../salesconfirmlink');
const quote = { code: 'SQ-G3B-1', client: 'عميل عرض', price: 12000, currency: 'جنيه', status: 'مُسعّر' };
const gate = { stateOf: () => ({ state: 'ready', can_confirm: true }), confirm: () => ({ ok: true }) };
const L = SC.createQuoteConfirmLink({ db: D.db, getQuote: (c) => (c === quote.code ? quote : null), gate: gate, now: () => '2026-12-28T00:00:00Z' });
const a = L.issueLink(quote.code, 'sales1');
ok(a && a.token && String(a.token).length >= 16, 'الرابط بيتعمل بتوكن طويل', a && String(a.token).length);
const b = L.issueLink(quote.code, 'sales1');
ok(b && b.token === a.token && b.reused === true, 'نفس الرابط بيرجع تاني (ثابت مش جديد كل مرة)', b);
const s = L.summaryOf(a.token);
ok(s && s.status === 200, 'الرابط الصالح بيرد ٢٠٠', s && s.status);
ok(s && s.body && (s.body.quote || s.body.code || s.body.price), 'الرد فيه بيانات العرض', s && Object.keys(s.body || {}).join(','));
const bad = L.summaryOf('no-such-token');
ok(bad && bad.status === 404, 'توكن غلط → ٤٠٤', bad && bad.status);
ok(L.revoke(a.token) === true, 'الرابط بيتلغي');
ok(L.summaryOf(a.token).status === 404, 'الرابط الملغي → ٤٠٤', L.summaryOf(a.token).status);
done('sales-confirm-link');
