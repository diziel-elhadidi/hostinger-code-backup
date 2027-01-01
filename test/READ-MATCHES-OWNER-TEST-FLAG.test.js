'use strict';
// ============================================================================
// READ-MATCHES-OWNER-TEST-FLAG (١ يناير ٢٠٢٧، قرار main)
//
// العيب اللي وقف أول طلب حقيقي: `db.js` كان بيوسم كل صف جديد بـ`is_test = isTestEnv()` (فلاج البيئة)،
// وفلتر القراءة `CAST(ifnull(is_test,'0') AS INTEGER)=0` كان بيخفي الصف عن صاحبه.
//   offers by is_test على التيست: 0 ⇒ ١٠ صف · 1 ⇒ ٨٩ صف · users 439: is_test=0
//   ⇒ العميل بيكتب طلب is_test=1، بيقراه بفلتر is_test=0 ⇒ ٤٠٤. والإشعار بيوصل (استعلامه على users
//   ومش مفلتر) — ٧٠ إشعار وصفر طلب.
//
// القرار (اتنين مع بعض):
//   (أ) الإدخال: `is_test` بتاع **صاحب العملية**، مش البيئة.
//   (ب) القراءة: المستخدم يشوف صفوفه هو مهما كانت العلامة — «الفلتر بيحمي من بيانات غيره، مش من بياناته».
//
// الفحوص على مسار المنتج (POST/GET حقيقي)، مش على شكل كود.
// ============================================================================
process.env.DIZIEL_CACHE_MIN_MS = '0';
const H = require('./_evharness').boot('ownertest');
const D = H.D;
const ins = (t, o) => { try { H.ins(t, o); return true; } catch (e) { console.log('ERR ' + t + ': ' + e.message); return false; } };

// طرفين حقيقيين على بيئة التيست
for (const c of ['P-OWN', 'P-OTH', 'P-TST']) {
  ins('parties', { code: c, name: 'عميل ' + c, type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
  ins('attachments', { entity: 'parties', ref_code: c, kind: 'بطاقة الرقم القومي', review: 'معتمد', name: 'id.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: Date.now(), created_by: 'test' });
}
const mkUser = (n, party) => H.user(n, 'portal', { party, perms: JSON.stringify({ request: true, accounts: true, owner: true }) });
const uOwn = mkUser('ot.own', 'P-OWN'), uOth = mkUser('ot.oth', 'P-OTH'), uTst = mkUser('ot.tst', 'P-TST');
const ckOwn = H.sess(uOwn), ckOth = H.sess(uOth), ckTst = H.sess(uTst);

const BODY = {
  price_accepted: true, truck_type: 'تريلا ستارة', trip_type: 'محلي', deliver_by: '2027-02-10',
  from_place: 'القاهرة', to_place: 'الإسكندرية', from_lat: 30.04, from_lng: 31.23, to_lat: 31.20, to_lng: 29.91,
  tons: 20, calc: 'بالوزن (طن)', unit: 'طن', cargo: 'حديد',
  pay_terms: 'on_delivery', pay_method: 'كاش', unload_papers: 'تسليم واتساب', ins_type: 'uninsured', cargo_value: 250000,
};

(async () => {
  // ---------- (أ) الصف بيتكتب بعلم صاحبه ----------
  const r = await H.call('POST', '/api/portal/requests', { cookie: ckOwn, body: BODY });
  H.ok('١) حساب is_test=0 على بيئة تيست: إنشاء الطلب ⇒ ٢٠٠', r.status === 200, r.status + ' ' + String(r.body).slice(0, 140));
  let code = ''; try { code = JSON.parse(String(r.body)).code || ''; } catch (e) { }
  H.ok('٢) رجّع كود', !!code, code);
  const row = code ? D.db.prepare('SELECT code, client, is_test, status FROM offers WHERE code=?').get(code) : null;
  H.ok('٣) IS-TEST-FROM-OWNER: الصف اتكتب is_test=0 (بتاع صاحبه) مش ١ (بتاع البيئة)', !!row && Number(row.is_test) === 0, row);

  // ---------- (أ+ب) صاحبه بيقراه ----------
  const g1 = await H.call('GET', '/api/portal/requests/' + encodeURIComponent(code), { cookie: ckOwn });
  H.ok('٤) صاحب الطلب بيقرا طلبه ⇒ ٢٠٠ (مش ٤٠٤)', g1.status === 200, g1.status + ' ' + String(g1.body).slice(0, 120));
  const h1 = await H.call('GET', '/api/portal/home', { cookie: ckOwn });
  let list = null; try { const j = JSON.parse(String(h1.body)); list = j.requests || (j.home && j.home.requests) || null; } catch (e) { }
  H.ok('٥) وطلبه ظاهر في «طلباتي»', Array.isArray(list) && list.some((x) => String(x.code).toUpperCase() === String(code).toUpperCase()), Array.isArray(list) ? list.map((x) => x.code) : h1.status);

  // ---------- الضابط السالب: حساب تاني ميشوفوش ----------
  const g2 = await H.call('GET', '/api/portal/requests/' + encodeURIComponent(code), { cookie: ckOth });
  H.ok('٦) الضابط: حساب تاني على نفس الكود ⇒ مش ٢٠٠', g2.status !== 200, g2.status);

  // ---------- (ب) صف موسوم تجريبي، وصاحبه حساب حقيقي ⇒ بيشوفه ----------
  ins('offers', { code: 'ORD-LEGACY-T1', client: 'P-TST', status: 'جديد', date: '2027-01-01', is_test: 1 });
  D.bump();
  const g3 = await H.call('GET', '/api/portal/requests/ORD-LEGACY-T1', { cookie: ckTst });
  H.ok('٧) READ-MATCHES-OWNER: صف is_test=1 وصاحبه حساب is_test=0 ⇒ بيشوفه (٢٠٠)', g3.status === 200, g3.status + ' ' + String(g3.body).slice(0, 120));
  const g4 = await H.call('GET', '/api/portal/requests/ORD-LEGACY-T1', { cookie: ckOth });
  H.ok('٨) الضابط: حساب تاني على نفس الصف ⇒ مش ٢٠٠', g4.status !== 200, g4.status);

  // ---------- ٩) حقن SQL عبر كود الطرف: النص بيتبني بالسلاسل ⇒ لازم يكون مُهرَّب ----------
  // كود الطرف بييجي من الجلسة (users.party) مش من المستخدم، بس ده مش مبرر: بنحاول نحقن
  // عبر قيمة الطرف نفسها ونشوف لو الفلتر بيسمح بصف مش بتاعه.
  const EVIL = "P-EVIL' OR '1'='1";
  ins('parties', { code: 'P-VICTIM', name: 'ضحية', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
  ins('offers', { code: 'ORD-VICTIM-1', client: 'P-VICTIM', status: 'جديد', date: '2027-01-01', is_test: 1 });
  const uEvil = H.user('ot.evil', 'portal', { party: EVIL, perms: JSON.stringify({ request: true, accounts: true, owner: true }) });
  const ckEvil = H.sess(uEvil);
  D.bump();
  const g5 = await H.call('GET', '/api/portal/requests/ORD-VICTIM-1', { cookie: ckEvil });
  H.ok('٩) حقن عبر كود الطرف: صف مش بتاعه ⇒ مش ٢٠٠ (الفلتر مُهرَّب)', g5.status !== 200, g5.status + ' ' + String(g5.body).slice(0, 100));

  H.done(null, { pass: H.T.pass, fail: H.T.fail.length });
})();
