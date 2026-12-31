'use strict';
// ============================================================================
// test/DEF-089-order-wizard-draft-persist.test.cjs — DEF-089 (٣١ ديسمبر ٢٠٢٦)
//   العيب (تاب «ملاحظات»): «بيانات الخطوات ٢–٥ ماتحفظتش على السيرفر: ORD-2026-000209
//   رجع from_place_name فاضي · truck_type فاضي · cargo فاضي · tons null · terms_at null،
//   و/api/portal/requests/draft بيرد ٤٠٤».
//   المطلوب إثباته: مسودة المعالج بتتعمل (مش ٤٠٤) وكل حقول الخطوة اللي العميل بيكتبها
//   بتتحفظ على الصف وبترجع مقروءة من GET /api/portal/requests/:code.
// ============================================================================
const H = require('./_evharness').boot('def089-wizard');
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

(async () => {
  H.ins('parties', { code: 'CD-W89', name: 'عميل معالج DEF-089', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 1000000, client_class: 'شركة' });
  H.D.bump && H.D.bump();
  const ck = H.sess(H.user('w89_client', 'portal', { party: 'CD-W89', perms: JSON.stringify({ owner: true }) }));

  // ١) المسودة بتتعمل — مش ٤٠٤
  const step2 = { truck_type: 'تريلا', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, cargo: 'حديد', calc: 'بالوزن (طن)', deliver_by: day(7), pay_terms: 'كاش', special_terms: 'تفريغ على الرصيف' };
  const d1 = await H.call('POST', '/api/portal/requests/draft', { cookie: ck, body: step2 });
  H.ok(d1.status === 200 && !!(d1.json && d1.json.code), '١) POST /api/portal/requests/draft بيرد ٢٠٠ بكود (مش ٤٠٤)', d1.status + ' ' + String(d1.body).slice(0, 220));
  const code = d1.json && d1.json.code;

  // ٢) حقول الخطوة ٢ محفوظة على الصف نفسه
  const row = H.D.db.prepare('SELECT * FROM offers WHERE code=?').get(code) || {};
  H.ok(String(row.from_place || '') === 'القاهرة', '٢) from_place محفوظ على المسودة', String(row.from_place));
  H.ok(String(row.to_place || '') === 'أسيوط', '٣) to_place محفوظ على المسودة', String(row.to_place));
  H.ok(String(row.truck_type || '') === 'تريلا', '٤) truck_type محفوظ على المسودة', String(row.truck_type));
  H.ok(Number(row.tons) === 20, '٥) tons محفوظ على المسودة', String(row.tons));
  H.ok(String(row.cargo || '') === 'حديد', '٦) cargo محفوظ على المسودة', String(row.cargo));
  H.ok(String(row.deliver_by || '') === day(7), '٧) deliver_by محفوظ على المسودة', String(row.deliver_by));
  H.ok(String(row.special_terms || '') === 'تفريغ على الرصيف', '٧ب) special_terms محفوظ على المسودة', String(row.special_terms));

  // ٣) القراءة من نفس الـAPI اللي الشاشة بتنادي عليه
  const g1 = await H.call('GET', '/api/portal/requests/' + encodeURIComponent(code), { cookie: ck });
  const j1 = g1.json || {};
  H.ok(g1.status === 200, '٨) GET /api/portal/requests/:code بيرد ٢٠٠ للمسودة', g1.status + ' ' + String(g1.body).slice(0, 160));
  H.ok(!!(j1.from_place_name || j1.from_place), '٩) الطلب بيرجع from_place_name (مش فاضي)', JSON.stringify({ from_place: j1.from_place, from_place_name: j1.from_place_name }));
  H.ok(!!(j1.to_place_name || j1.to_place), '١٠) الطلب بيرجع to_place_name (مش فاضي)', JSON.stringify({ to_place: j1.to_place, to_place_name: j1.to_place_name }));
  H.ok(String(j1.truck_type || '') === 'تريلا', '١١) الطلب بيرجع truck_type', String(j1.truck_type));
  H.ok(Number(j1.tons) === 20, '١٢) الطلب بيرجع tons', String(j1.tons));

  // ٤) الخطوة ٣–٥ (تعديل المسودة) بتتحفظ كمان
  const put = await H.call('PUT', '/api/portal/requests/' + encodeURIComponent(code), { cookie: ck, body: { cargo: 'أسمنت', tons: 25, special_terms: 'تفريغ على الرصيف' } });
  H.ok(put.status === 200, '١٣) PUT تعديل بيانات الطلب بيرد ٢٠٠', put.status + ' ' + String(put.body).slice(0, 200));
  const row2 = H.D.db.prepare('SELECT * FROM offers WHERE code=?').get(code) || {};
  H.ok(String(row2.cargo || '') === 'أسمنت', '١٤) تعديل cargo اتحفظ', String(row2.cargo));
  H.ok(Number(row2.tons) === 25, '١٥) تعديل tons اتحفظ', String(row2.tons));

  // ٥) مسودة تانية لنفس الحساب بترجع نفس الكود (مش مسودة جديدة كل «التالي»)
  const d2 = await H.call('POST', '/api/portal/requests/draft', { cookie: ck, body: step2 });
  H.ok(d2.status === 200 && String((d2.json || {}).code) === String(code), '١٦) المسودة واحدة لكل حساب — نفس الكود مش مسودة جديدة', String((d2.json || {}).code));

  // ٦) DEF-089-REUSE-DROPS-FIELDS (٣١ ديسمبر ٢٠٢٦): الحالة اللي كانت بتكسر العميل فعلًا —
  //    حساب عنده مسودة مفتوحة، بيكمّل خطوة تانية، والراوت كان بيرجّع المسودة **قبل** الحفظ فالحقول تضيع.
  const step3 = { truck_type: 'جامبو', from_place: 'الجيزة', to_place: 'المنيا', tons: 12, cargo: 'رمل', calc: 'بالوزن (طن)', deliver_by: day(9), pay_terms: 'آجل', special_terms: 'تحميل من الميناء' };
  const d3 = await H.call('POST', '/api/portal/requests/draft', { cookie: ck, body: step3 });
  H.ok(d3.status === 200 && String((d3.json || {}).code) === String(code), '١٧) إعادة الإرسال على مسودة مفتوحة بترجّع نفس الكود', d3.status + ' ' + String(d3.body).slice(0, 200));
  H.ok((d3.json || {}).reused === true, '١٨) ومعلّمة reused:true', JSON.stringify(d3.json || {}));
  const row3 = H.D.db.prepare('SELECT * FROM offers WHERE code=?').get(code) || {};
  H.ok(String(row3.from_place || '') === 'الجيزة', '١٩) from_place الجديد اتحفظ على المسودة المفتوحة', String(row3.from_place));
  H.ok(String(row3.to_place || '') === 'المنيا', '٢٠) to_place الجديد اتحفظ', String(row3.to_place));
  H.ok(String(row3.cargo || '') === 'رمل', '٢١) cargo الجديد اتحفظ', String(row3.cargo));
  H.ok(Number(row3.tons) === 12, '٢٢) tons الجديد اتحفظ', String(row3.tons));
  H.ok(String(row3.special_terms || '') === 'تحميل من الميناء', '٢٣) special_terms الجديد اتحفظ', String(row3.special_terms));

  H.done();
})().catch((e) => { console.error('FAIL', e && e.stack || e); process.exit(1); });
