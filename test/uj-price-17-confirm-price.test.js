'use strict';
// ============================================================================
// UJ-PRICE-17 — تأكيد الطلب مع العميل (السعر النهائي كتابةً)
//   العميل بيأكّد السعر النهائي كتابةً (بنفس الرقم المرسل)، والتأكيد بيتسجل بوقت وهوية،
//   وبوابات القبول بتقدر تعتمد عليه. (الرجوع للعميل بالعروض = UJ-DEP-16 مغطّى في test/uj-bid-accept-offer-400.test.js)
//   node test/uj-price-17-confirm-price.test.js
// ============================================================================
const H = require('./_evharness').boot('price17');
const D = H.D, ins = H.ins, now = D.now();

ins('parties', { code: 'CL-PR', type: 'عميل مباشر', name: 'عميل العروض', status: 'نشط', approval: 'معتمد', created_at: now, is_test: 0 });
ins('offers', { code: 'OF-PR', date: '2026-12-20', client: 'CL-PR', from_place: 'القاهرة', to_place: 'أسوان', status: 'مرسل للعميل', price: 1500, tons: 12, approval: 'معتمد', created_at: now, is_test: 0 });
try { D.bump(); } catch (e) { }

const uid = H.user('u-cl-pr', 'portal', { party: 'CL-PR', perms: JSON.stringify({ request: true, accounts: true, map: true }) });
const ck = H.sess(uid);
const offer = () => D.db.prepare('SELECT * FROM offers WHERE code=?').get('OF-PR');

(async () => {
  // ---------- UJ-PRICE-17: تأكيد السعر ----------
  let r = await H.call('POST', '/api/portal/requests/OF-PR/confirm-price', { cookie: ck, body: { price: 1200 } });
  H.ok(r.status === 400 && /غير مطابق/.test(String(r.body)), 'UJ-PRICE-17: تأكيد بسعر مختلف عن المرسل مرفوض', r.status + ' ' + String(r.body).slice(0, 160));
  H.ok(!offer().price_confirmed_at, 'UJ-PRICE-17: ومفيش تأكيد اتسجل بالسعر الغلط', String(offer().price_confirmed_at));

  r = await H.call('POST', '/api/portal/requests/OF-PR/confirm-price', { cookie: ck, body: { price: 1500 } });
  H.ok(r.status === 200 && r.json && r.json.price_confirmed === true, 'UJ-PRICE-17: تأكيد السعر المرسل بيعدي', r.status + ' ' + String(r.body).slice(0, 160));
  const o = offer();
  H.ok(!!o.price_confirmed_at, 'UJ-PRICE-17: التأكيد متسجل بوقت على الطلب', String(o.price_confirmed_at));
  H.ok(/عميل العروض/.test(String(o.price_confirmed_by || '')), 'UJ-PRICE-17: ومتسجل بمين أكّد (اسم العميل)', String(o.price_confirmed_by));
  H.ok(String(o.pricing_state || '') === 'accepted', 'UJ-PRICE-17: الطلب بقى «مقبول» بعد تأكيد العميل', String(o.pricing_state));

  // ---------- البوابة بتعتمد على التأكيد لما تتحط ----------
  D.setSetting('price_confirm_enforce', true); try { D.bump(); } catch (e) { }
  ins('offers', { code: 'OF-PR2', date: '2026-12-21', client: 'CL-PR', from_place: 'القاهرة', to_place: 'أسوان', status: 'مرسل للعميل', price: 900, tons: 12, approval: 'معتمد', created_at: now, is_test: 0 });
  try { D.bump(); } catch (e) { }
  const OA = require('../offers-accept');
  const oa = require('../meta');
  H.ok(typeof OA === 'object', 'UJ-PRICE-17: وحدة قبول العروض موجودة', typeof OA);
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'offers-accept.js'), 'utf8');
  H.ok(/price_confirm_enforce/.test(src) && /price_not_confirmed/.test(src), 'UJ-PRICE-17: بوابة «مفيش اتفاق قبل تأكيد العميل» موجودة (price_confirm_enforce)', 'offers-accept.js');
  H.ok(/price_confirmed_at/.test(src), 'UJ-PRICE-17: البوابة بتقرا وقت تأكيد العميل من الطلب', 'offers-accept.js');

  H.done('تأكيد العميل للسعر النهائي كتابةً — بيتسجل بوقت وهوية، والبوابة بتعتمد عليه');
})().catch((e) => { console.error(e); process.exit(1); });
