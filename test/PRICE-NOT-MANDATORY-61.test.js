'use strict';
// ============================================================================
// PRICE-NOT-MANDATORY-61 (١ يناير ٢٠٢٧) — طلب بيتبعت من غير قبول السعر.
//   العيب: الفحص مشي خطوة ٤ (التسعير) من غير ما يقبل السعر، والطلب اتبعت.
//   الحكم المطلوب: السيرفر يرفض POST من غير price_accepted، ويقبله معاه.
//   التشغيل: node test/PRICE-NOT-MANDATORY-61.test.js
// ============================================================================
const H = require('./_evharness').boot('priceack');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + String(d).slice(0, 300))); } };

H.ins('parties', { code: 'CL-PA1', name: 'عميل السعر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
H.ins('attachments', { entity: 'parties', ref_code: 'CL-PA1', kind: 'بطاقة الرقم القومي', review: 'معتمد', name: 'id.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: Date.now(), created_by: 'test' });
const uid = H.user('pa.client', 'portal', { party: 'CL-PA1', perms: JSON.stringify({ request: true, accounts: true, owner: true }) });
const ck = H.sess(uid);
// PRICE-TEST-SETUP (١ يناير ٢٠٢٧): التيست كان بيدخل الطرف بـSQL مباشر وبيدخل على البوابة
//   من غير موافقة شروط الدفع، فكان بيسقط على ٤٠٠ «وافق على الشروط» مش على السعر.
//   الحل: نبصم بعد الكتابة المباشرة (قاعدة db.js:1235) ونسجّل موافقة الشروط زي أي مستخدم حقيقي.
try { if (H.D && H.D.bump) H.D.bump(); } catch (e) {}
try {
  const PT = require('../payterms');
  const _u = (H.D.db.prepare('SELECT * FROM users WHERE id=?').get(uid)) || { username: 'pa.client' };
  PT.record(_u, PT.currentVersion());
} catch (e) { console.log('payterms seed:', (e && e.message) || e); }


const BODY = {
  truck_type: 'تريلا ستارة', trip_type: 'محلي', deliver_by: '2027-02-10',
  from_place: 'القاهرة', to_place: 'الإسكندرية', from_lat: 30.04, from_lng: 31.23, to_lat: 31.20, to_lng: 29.91,
  tons: 20, calc: 'بالوزن (طن)', unit: 'طن', cargo: 'حديد',
  pay_terms: 'on_delivery', pay_method: 'كاش',
  unload_papers: 'تسليم واتساب', ins_type: 'uninsured', cargo_value: 250000,
};

(async () => {
  const no = await H.call('POST', '/api/portal/requests', { cookie: ck, body: BODY });
  ok(no.status === 400, '١) من غير price_accepted ⇒ ٤٠٠ (مش ٢٠٠)', no.status + ' ' + String(no.body || '').slice(0, 200));
  ok(/السعر/.test(String((no.body && no.body.error) || no.body || '')), '٢) الرفض بيقول إن السبب السعر', String((no.body && no.body.error) || no.body).slice(0, 160));
  ok(!/حقول غير معروفة/.test(String((no.body && no.body.error) || no.body || '')), '٣) الحقل معروف للسيرفر (مش مرفوض كحقل غريب)');

  const yes = await H.call('POST', '/api/portal/requests', { cookie: ck, body: Object.assign({}, BODY, { price_accepted: true }) });
  ok(yes.status === 200, '٤) مع price_accepted ⇒ ٢٠٠', yes.status + ' ' + String(yes.body || '').slice(0, 200));
  let _code = ''; try { _code = JSON.parse(String(yes.body)).code || ''; } catch (e) { }
  ok(!!_code, '٥) ورجّع كود الطلب', String(yes.body).slice(0, 160));

  const t = await H.call('POST', '/api/portal/requests', { cookie: ck, body: Object.assign({}, BODY, { price_accepted: true, terms_ack: true }) });
  ok(t.status === 200, '٦) terms_ack مقبول كحقل معروف', t.status + ' ' + String(t.body || '').slice(0, 160));

  console.log('\nPRICE-NOT-MANDATORY-61: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
