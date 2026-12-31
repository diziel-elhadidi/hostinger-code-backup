// DEF-087 — تحويل المناقصة كان بيعدّي بوابة الائتمان لأن شرط الدفع ماكانش بيوصلها (كل بند بيتحسب كاش).
// القاعدة ما اتغيّرتش («الافتراضي صفر ائتمان»): اللي اتصلح إن شرط الدفع بقى يتقرا زي خطط النقل
// (client_contracts ← وإلا أيام الائتمان) قبل نداء createguard.
const H = require('./_evharness').boot('def087');
const D = H.D;
const T = require('../tenders');

(async () => {
  let pass = 0, fail = 0;
  const ok = (n, c, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
  const u = { username: 'sales_d087', role: 'sales', name: 'سيلز' };
  const bad = (m) => { const e = new Error(m); e.status = 400; return e; };

  // عميل آجل: حد ٥٬٠٠٠ · أيام آجل ٣٠ · عقد شرط دفعه «credit» · تصنيف وأوراق معتمدة (عشان نوصل بوابة الائتمان)
  H.ins('parties', { code: 'GP-CR', name: 'عميل آجل', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', credit_limit: 5000, credit_days: 30, is_test: 0 });
  H.ins('client_contracts', { party_code: 'GP-CR', kind: 'عقد توريد', pay_terms: 'credit', status: 'ساري', created_at: new Date().toISOString() });
  // عميل كاش: حد صفر وأيام صفر ومفيش عقد
  H.ins('parties', { code: 'GP-CASH', name: 'عميل كاش', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', credit_limit: 0, credit_days: 0, is_test: 0 });
  for (const pc of ['GP-CR', 'GP-CASH']) for (const k of ['السجل التجاري', 'البطاقة الضريبية']) H.ins('attachments', { entity: 'parties', ref_code: pc, name: k + '.pdf', kind: k, review: 'معتمد', stored: 'seed', is_test: 0 });

  H.ins('tenders', { code: 'TN-CR', title: 'مناقصة آجل', issuer_party: 'GP-CR', status: 'فايزة' });
  H.ins('tender_items', { tender: 'TN-CR', seq: 1, from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, trips: 1, unit_price: 6000, awarded: 1, awarded_price: 6000 });
  H.ins('tenders', { code: 'TN-CASH', title: 'مناقصة كاش', issuer_party: 'GP-CASH', status: 'فايزة' });
  H.ins('tender_items', { tender: 'TN-CASH', seq: 1, from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, trips: 1, unit_price: 6000, awarded: 1, awarded_price: 6000 });
  D.bump();

  // ١) بند آجل فوق الحد ⇒ ٤٠٩ (الثقب القديم: كان بيعدّي)
  let e1 = null;
  try { T.convert(H.db.prepare('SELECT * FROM tenders WHERE code=?').get('TN-CR'), {}, u, bad); } catch (e) { e1 = e; }
  ok('بند آجل فوق الحد ⇒ مرفوض ٤٠٩', !!e1 && e1.status === 409, e1 && { status: e1.status, message: String(e1.message).slice(0, 120) });
  ok('سبب الرفض ائتماني (CREDIT_LIMIT أو نص الجدارة)', !!e1 && (/ائتمان|الجدارة|الحد/.test(String(e1.message)) || e1.code === 'CREDIT_LIMIT'), e1 && e1.code);
  const made1 = D.db.prepare("SELECT COUNT(*) AS c FROM offers WHERE client='GP-CR'").get().c;
  ok('مفيش عرض اتفتح للعميل الآجل بعد الرفض', Number(made1) === 0, made1);

  // ٢) عميل كاش (حد صفر وأيام صفر) ⇒ التحويل بيكمل عادي
  let e2 = null, out2 = null;
  try { out2 = T.convert(H.db.prepare('SELECT * FROM tenders WHERE code=?').get('TN-CASH'), {}, u, bad); } catch (e) { e2 = e; }
  ok('بند كاش ⇒ التحويل بيكمل (مفيش رمي)', e2 === null, e2 && String(e2.message).slice(0, 120));
  ok('وطلب اتعمل للعميل الكاش', !!(out2 && out2.offers && out2.offers.length), out2 && out2.offers);

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  H.done(null, { pass, fail });
})().catch((e) => { console.log('✗ الفحص وقع — ' + String((e && e.stack) || e)); H.done(null, { pass: 0, fail: 1 }); });
