'use strict';
// ============================================================================
// test/OPS-CANNOT-CONFIRM-OFFER.test.js — ٢ يناير ٢٠٢٧
//   العيب: دور `operations` كان بياخد ٤٠٣ «غير مسموح لك بالكتابة على هذا الكيان» عند تحويل العرض
//   لـ«تم الاتفاق» — يعني المكتب مش قادر يشغّل طلب من غير أدمن.
//   الإصلاح: استثناء **ضيّق** (عروض + تشغيل + PUT + حالة «تم الاتفاق») — وكل البوابات التانية زي ما هي.
//   الفحص بالـHTTP الحقيقي على السيرفر: العميل ووثائقه والعرض واعتماد سعره كلهم في القاعدة، والطلب بيعدّي البوابة.
//   التشغيل: node test/OPS-CANNOT-CONFIRM-OFFER.test.js
// ============================================================================
const H = require('./_evharness').boot('opsconfirm');
const D = H.D;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ok OPS-CANNOT-CONFIRM-OFFER: ' + l); } else { fail++; console.log('✗ x OPS-CANNOT-CONFIRM-OFFER: ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };
setTimeout(() => { console.log('✗ x OPS-CANNOT-CONFIRM-OFFER: HARD TIMEOUT'); process.exit(3); }, 90000);

const sess = (role) => H.sess(H.user('oc_' + role + '_' + Math.random().toString(36).slice(2, 6), role));
const OPS = sess('operations'), ADMIN = sess('admin');

// مستندات العميل: بنكمّل الأعمدة الإجبارية من الجدول نفسه بدل التخمين
const cols = D.db.prepare('PRAGMA table_info(attachments)').all();
const extra = cols.filter(c => c.notnull && c.dflt_value === null && !['entity', 'ref_code', 'kind', 'review'].includes(c.name));
const addDoc = (party, kind) => {
  const names = ['entity', 'ref_code', 'kind', 'review'].concat(extra.map(c => c.name));
  const vals = ['parties', party, kind, 'معتمد'].concat(extra.map(c => (/INT|REAL|NUM/i.test(c.type) ? 1 : 'x')));
  D.db.prepare('INSERT INTO attachments(' + names.join(',') + ') VALUES(' + names.map(() => '?').join(',') + ')').run(...vals);
};
const mkClient = (code, withDocs) => {
  H.ins('parties', { code, name: 'عميل ' + code, type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', created_at: D.now() });
  if (withDocs) for (const k of ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي']) addDoc(code, k);
};
const mkOffer = (code, client, price) => {
  D.db.prepare("INSERT INTO offers(code,client,status,price,unit_price,calc,unit,qty_plan,currency,date,from_place,to_place,sales_emp,pricing_state,price_confirmed_at,price_confirmed_by,approval,approval_by,approval_at) VALUES(?,?,'مرسل للعميل',?,?,'بالوزن (طن)','طن',20,'EGP','2027-01-02','القاهرة','أسيوط','adm',NULL,NULL,NULL,'معتمد','adm',?)").run(code, client, price, Math.round((+price / 20) * 100) / 100, D.now());   // unit_price محسوب مقدماً — عشان مفيش «تعديل مبلغ» في طلب التحويل
};
const approvePrice = (code) => {
  D.db.exec('CREATE TABLE IF NOT EXISTS offer_price_approvals(id INTEGER PRIMARY KEY AUTOINCREMENT, offer TEXT NOT NULL, price REAL, unit_price REAL, by TEXT, at TEXT, note TEXT, revoked_at TEXT)');
  // الاعتماد بيتخزن على نفس القيم اللي المسار بيحسبها (unit_price = السعر ÷ الكمية) — وإلا البوابة تقول «السعر اتغير»
  const r = D.db.prepare('SELECT price, unit_price, qty_plan FROM offers WHERE code=?').get(code) || {};
  const up = r.unit_price == null ? (r.price == null || !(+r.qty_plan > 0) ? null : Math.round((+r.price / +r.qty_plan) * 100) / 100) : +r.unit_price;
  D.db.prepare('INSERT INTO offer_price_approvals(offer,price,unit_price,by,at) VALUES(?,?,?,?,?)').run(code, r.price == null ? null : +r.price, up, 'adm', D.now());
};
const agree = (ck, code) => H.call('PUT', '/api/offers/' + code, { cookie: ck, headers: { 'x-edit-reason': 'confirm-offer' }, body: { status: 'تم الاتفاق' } });   // مفتاح واحد بالظبط — شرط مسار التشغيل الضيق (EX-092)

(async () => {
  try {
    // ١) التشغيل يقدر يحوّل عرض معتمد لوثائق وسعر ⇒ «تم الاتفاق»
    mkClient('CL-OK', true); mkOffer('OF-OK', 'CL-OK', 12000); approvePrice('OF-OK');
    try { D.bump(); } catch (e) { }
    const r1 = await agree(OPS, 'OF-OK');
    ok(r1.status === 200, '١) دور التشغيل بيحوّل العرض لـ«تم الاتفاق» (كان ٤٠٣)', r1.status + ' ' + String(r1.body).slice(0, 200));
    const row1 = D.db.prepare('SELECT status FROM offers WHERE code=?').get('OF-OK') || {};
    ok(row1.status === 'تم الاتفاق', '٢) الحالة اتغيرت فعلًا في القاعدة', row1.status);

    // ٢) نفس الدور على عرض **مش معتمد السعر** ⇒ يترفض
    mkClient('CL-NA', true); mkOffer('OF-NA', 'CL-NA', 9000);
    try { D.bump(); } catch (e) { }
    const r2 = await agree(OPS, 'OF-NA');
    ok(r2.status >= 400, '٣) عرض من غير اعتماد سعر ⇒ مرفوض لدور التشغيل كمان', r2.status + ' ' + String(r2.body).slice(0, 200));
    const row2 = D.db.prepare('SELECT status FROM offers WHERE code=?').get('OF-NA') || {};
    ok(row2.status !== 'تم الاتفاق', '٤) وحالته ماتغيّرتش', row2.status);

    // ٣) عرض لسه ما اعتمدش من الإدارة ⇒ يترفض (نفس شرط مسار التشغيل الضيق EX-092)
    mkClient('CL-NP', true); mkOffer('OF-NP', 'CL-NP', 8000);
    D.db.prepare("UPDATE offers SET approval='قيد المراجعة' WHERE code='OF-NP'").run(); approvePrice('OF-NP');
    try { D.bump(); } catch (e) { }
    const r3 = await agree(OPS, 'OF-NP');
    ok(r3.status >= 400, '٥) عرض مش معتمد من الإدارة ⇒ مرفوض لدور التشغيل', r3.status + ' ' + String(r3.body).slice(0, 200));
    ok(/غير معتمد|اعتماد/.test(String(r3.body)), '٦) والسبب اعتماد الإدارة مش صلاحية', String(r3.body).slice(0, 200));

    // ٤) الأدمن زي ما هو
    mkClient('CL-AD', true); mkOffer('OF-AD', 'CL-AD', 11000); approvePrice('OF-AD');
    try { D.bump(); } catch (e) { }
    const r4 = await agree(ADMIN, 'OF-AD');
    ok(r4.status === 200, '٧) الأدمن لسه بيعدّي زي ما هو', r4.status + ' ' + String(r4.body).slice(0, 160));

    // ٥) الاستثناء ضيّق: التشغيل مش بياخد صلاحية كتابة عامة على العروض
    const other = await H.call('PUT', '/api/offers/OF-OK', { cookie: OPS, body: { price: 1 } });
    ok(other.status >= 400, '٨) التشغيل مش بيعدّل السعر — الاستثناء للحالة بس', other.status + ' ' + String(other.body).slice(0, 160));
  } catch (e) { fail++; console.log('✗ x OPS-CANNOT-CONFIRM-OFFER: استثناء — ' + (e && e.message)); }
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  try { H.done && H.done(null, { pass: pass, fail: fail }); } catch (e) { }
  process.exit(fail || !pass ? 1 : 0);
})();
