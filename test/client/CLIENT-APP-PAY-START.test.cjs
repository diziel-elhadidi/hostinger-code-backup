'use strict';
// ============================================================================
// بند CLIENT-APP-PAY-START (2680) — تست سلوك على المسار الحقيقي /api/portal/pay/start
//   node test/client/CLIENT-APP-PAY-START.test.cjs
//   البند نفسه متنفذ في portal.js:1813؛ التست ده بيقفل سلوكه عشان محدش يكسره:
//   سقف المبلغ = المتبقي على البوليصة · منع اللينك المزدوج · NOTHING_DUE · الـrate limit
//   · والمبلغ مايتقريش من العميل غير بعد فحص السيرفر.
// ============================================================================
const H = require('../_evharness').boot('paystart');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

// ---- الفيكستشر ----
H.ins('settings', { k: 'client_pay_enabled', v: '1' });
try { H.D.bump && H.D.bump(); } catch (e) { }
H.ins('parties', { code: 'CL-PAY1', name: 'عميل دفع', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد', credit_limit: 1000000, credit_days: 30 });
const uid = H.user('pay.client1', 'portal', { party: 'CL-PAY1', perms: JSON.stringify({ accounts: true, owner: true }) });
const ck = H.sess(uid);
H.ins('offers', { code: 'OF-P1', client: 'CL-PAY1', status: 'في الطريق' });
H.ins('operations', { code: 'OP-P1', offer: 'OF-P1', status: 'في الطريق', client: 'CL-PAY1' });
const bolId = H.ins('bols', { bol_no: 'BOL-P1', seal_no: 'S-1', verify_code: 'V-1', version: 1, op_code: 'OP-P1', status: 'valid', issued_by: 'ops1', issued_at: '2026-12-20T10:00:00Z', snapshot: JSON.stringify({ money: { client_prevat: 10000 } }) });
H.ins('offers', { code: 'OF-P2', client: 'CL-PAY1', status: 'في الطريق' });
H.ins('operations', { code: 'OP-P2', offer: 'OF-P2', status: 'في الطريق', client: 'CL-PAY1' });
const bol2 = H.ins('bols', { bol_no: 'BOL-P2', seal_no: 'S-2', verify_code: 'V-2', version: 1, op_code: 'OP-P2', status: 'valid', issued_by: 'ops1', issued_at: '2026-12-20T10:00:00Z', snapshot: JSON.stringify({ money: { client_prevat: 1000 } }) });

const T = require('../../terms');
H.ins('bol_payments', { bol_id: bol2, operation: 'OP-P2', amount: 1000, cur: 'EGP', status: T.T.BOL_PAID, paid_at: new Date().toISOString(), created_by: 'ops1', created_at: new Date().toISOString() });

const call = (path, body, cookie) => H.call('POST', path, { cookie: cookie || ck, body: body || {} });

(async () => {
  // ---- ٠) المستحقات ظاهرة والمرحلة الجاية معروفة ----
  const dues = await H.call('GET', '/api/portal/dues', { cookie: ck });
  let nextK = null, remaining = null;
  try {
    const j = JSON.parse(dues.body);
    const b1 = (j.dues || []).find((d) => d.bol_no === 'BOL-P1');
    nextK = b1 && b1.next ? b1.next.k : null;
    remaining = b1 ? b1.remaining : null;
  } catch (e) { }
  ok(dues.status === 200, 'قراءة المستحقات شغالة', dues.status + ' ' + String(dues.body).slice(0, 120));
  ok(nextK != null, 'فيه مرحلة مستحقة على BOL-P1', nextK);
  eq(remaining, 10000, 'المتبقي على BOL-P1 = ١٠٠٠٠');

  // ---- ١) بوليصة مش على حسابه ----
  const nf = await call('/api/portal/pay/start', { bol_no: 'BOL-NOPE', amount: 100 });
  eq(nf.status, 400, 'بوليصة غير معروفة ⇒ ٤٠٠');
  ok(/مش موجودة على حسابك|غير موجودة/.test(String(nf.body)), 'رسالة: البوليصة مش على حسابه', String(nf.body).slice(0, 120));

  // ---- ٢) مفيش مستحق (بوليصة مدفوعة بالكامل) ----
  const nd = await call('/api/portal/pay/start', { bol_no: 'BOL-P2', amount: 100 });
  eq(nd.status, 400, 'بوليصة مدفوعة بالكامل ⇒ ٤٠٠');
  ok(/لا يوجد مبلغ مستحق/.test(String(nd.body)), 'رسالة NOTHING_DUE', String(nd.body).slice(0, 120));

  // ---- ٣) سقف المبلغ = المتبقي (السيرفر بيفرضه) ----
  const over = await call('/api/portal/pay/start', { bol_no: 'BOL-P1', amount: 20000 });
  eq(over.status, 400, 'مبلغ أكبر من المتبقي ⇒ ٤٠٠');
  ok(/أكبر من المتبقي/.test(String(over.body)), 'الرسالة بتقول السقف', String(over.body).slice(0, 140));
  ok(/10000/.test(String(over.body)), 'الرسالة فيها المتبقي نفسه (١٠٠٠٠)', String(over.body).slice(0, 140));

  // ---- ٤) منع اللينك المزدوج: لينك شغال لنفس المرحلة بيترجع مش بيتعمل جديد ----
  const at = new Date().toISOString();
  H.ins('bol_pay_links', { bol_id: bolId, bol_no: 'BOL-P1', milestone: nextK, amount: 2000, cur: 'EGP', product_code: 'PROD-1', redirect_url: 'https://pay.example.test/checkout/1', status: 'created', provider: 'easykash', created_by: 'client1', created_at: at, pay_token: 'tok-' + Date.now() });
  const before = H.D.db.prepare('SELECT COUNT(*) c FROM bol_pay_links WHERE bol_id=?').get(bolId).c;
  const reuse = await call('/api/portal/pay/start', { bol_no: 'BOL-P1', amount: 2000 });
  const after = H.D.db.prepare('SELECT COUNT(*) c FROM bol_pay_links WHERE bol_id=?').get(bolId).c;
  eq(reuse.status, 200, 'لينك شغال موجود ⇒ ٢٠٠', reuse.status + ' ' + String(reuse.body).slice(0, 120));
  ok(/"reused":true/.test(String(reuse.body)), 'الرد بيقول reused', String(reuse.body).slice(0, 140));
  ok(/pay\.example\.test/.test(String(reuse.body)), 'بيرجّع نفس اللينك الشغال');
  eq(after, before, 'مااتعملش لينك جديد (العدد زي ما هو)');

  // ---- ٥) rate limit: ١٠ محاولات في الدقيقة ----
  const uid2 = H.user('pay.client2', 'portal', { party: 'CL-PAY1', perms: JSON.stringify({ accounts: true, owner: true }) });
  const ck2 = H.sess(uid2);
  let limited = null;
  for (let i = 0; i < 12; i++) {
    const r = await call('/api/portal/pay/start', { bol_no: 'BOL-P1', amount: 100 }, ck2);
    if (/محاولات كثيرة/.test(String(r.body))) { limited = { at: i + 1, status: r.status }; break; }
  }
  ok(!!limited, 'الـrate limit اشتغل في خلال ١٢ محاولة', limited ? ('المحاولة ' + limited.at) : 'ماشتغلش');
  ok(limited && limited.status === 400, 'الرفض بـ٤٠٠', limited && limited.status);

  H.done();
  process.exit(fails ? 1 : 0);
})();
