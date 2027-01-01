'use strict';
// ============================================================================
// REQ-SUBMIT-THEN-READ (١ يناير ٢٠٢٧) — طلب بياخد كود ومش موجود بعد كده.
// الفحص على بناء 7ecd8d19d5: POST /api/portal/requests رجّع ORD-2027-000025،
//   و GET /api/portal/requests/<الكود> رجّع ٤٠٤ «الطلب غير موجود»، و«طلباتي» فاضية.
// التيست ده بيعمل نفس الحاجة محليًا بمسار المنتج: إنشاء كامل (مش مسودة) ثم قراءة.
//   لو عدّى هنا ⇒ الكتابة والقراءة متفقين على نفس الجدول، والعيب في مكان تاني.
//   لو وقع هنا ⇒ العيب متكرر عندنا ونقدر نشوفه.
// ============================================================================
const H = require('./_evharness').boot('reqsubmit');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + String(d).slice(0, 300))); } };

H.ins('parties', { code: 'CL-RS1', name: 'عميل الطلب', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
// بوابة أوراق العميل (CLIENT-DOCS-GATE): فرد لازم بطاقة رقم قومي معتمدة قبل أي طلب
H.ins('attachments', { entity: 'parties', ref_code: 'CL-RS1', kind: 'بطاقة الرقم القومي', review: 'معتمد', name: 'id.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: Date.now(), created_by: 'test' });
const uid = H.user('rs.client', 'portal', { party: 'CL-RS1', perms: JSON.stringify({ request: true, accounts: true, owner: true }) });
const ck = H.sess(uid);

const BODY = {
  price_accepted: true,   // PRICE-NOT-MANDATORY-61: السيرفر بقى يرفض من غير قبول السعر
  truck_type: 'تريلا ستارة', trip_type: 'محلي', deliver_by: '2027-02-10',
  from_place: 'القاهرة', to_place: 'الإسكندرية', from_lat: 30.04, from_lng: 31.23, to_lat: 31.20, to_lng: 29.91,
  tons: 20, calc: 'بالوزن (طن)', unit: 'طن', cargo: 'حديد',
  pay_terms: 'on_delivery', pay_method: 'كاش',
  unload_papers: 'تسليم واتساب', ins_type: 'uninsured', cargo_value: 250000,
};

(async () => {
  const r = await H.call('POST', '/api/portal/requests', { cookie: ck, body: BODY });
  ok(r.status === 200, '١) إنشاء الطلب رجّع ٢٠٠', r.status + ' ' + r.body);
  let code = ''; try { code = JSON.parse(String(r.body)).code || ''; } catch (e) { code = ''; }
  ok(!!code, '٢) رجّع كود', code);

  // الصف موجود في القاعدة أصلًا؟
  const row = H.db.prepare('SELECT code, client, status, project FROM offers WHERE code=?').get(code);
  ok(!!row, '٣) الصف مكتوب فعلًا في offers', JSON.stringify(row));
  ok(!!row && String(row.client || '').toUpperCase() === 'CL-RS1', '٤) الصف مربوط بالعميل الصح', row && row.client);

  // القراءة بمسار المنتج (نفس اللي الشاشة بتقرا منه)
  const g = await H.call('GET', '/api/portal/requests/' + encodeURIComponent(code), { cookie: ck });
  ok(g.status === 200, '٥) قراءة الطلب بعد إنشائه ⇒ ٢٠٠ (مش ٤٠٤)', g.status + ' ' + g.body);

  // «طلباتي» — الباي لود
  const home = await H.call('GET', '/api/portal/home', { cookie: ck });
  let list = null;
  try { const j = JSON.parse(String(home.body)); list = j.requests || (j.home && j.home.requests) || null; } catch (e) { list = null; }
  ok(Array.isArray(list), '٦) الباي لود بيرجّع قايمة طلبات', home.status);
  ok(Array.isArray(list) && list.some((x) => String(x.code).toUpperCase() === code.toUpperCase()), '٧) الطلب الجديد ظاهر في «طلباتي»', list && list.map((x) => x.code).slice(0, 5));

  // ---------- ٨) نفس المسار بحساب وكيل: الإنشاء يقبل — والقراءة؟ ----------
  // الوكيل عند النظام = طرف نوعه مورد + صف في agents بـown_party (partyroles.partyRoleOf)
  H.ins('parties', { code: 'AG-RS1', name: 'وكيل الطلب', type: 'مورد', status: 'نشط', approval: 'معتمد' });
  H.ins('agents', { code: 'AG-RS1', own_party: 'AG-RS1', name: 'وكيل الطلب', status: 'نشط' });
  const auid = H.user('rs.agent', 'portal', { party: 'AG-RS1', perms: JSON.stringify({ request: true, accounts: true, owner: true }) });
  const ack = H.sess(auid);
  const ar = await H.call('POST', '/api/portal/requests', { cookie: ack, body: BODY });
  ok(ar.status === 200, '٨) الوكيل يقدر ينشئ طلب ⇒ ٢٠٠', ar.status + ' ' + ar.body);
  let acode = ''; try { acode = JSON.parse(String(ar.body)).code || ''; } catch (e) { acode = ''; }
  if (acode) {
    const arow = H.db.prepare('SELECT code, client FROM offers WHERE code=?').get(acode);
    ok(!!arow, '٩) طلب الوكيل مكتوب', JSON.stringify(arow));
    ok(!!arow && String(arow.client).toUpperCase() === 'AG-RS1', '١٠) الوكيل بيكتب نفسه client', arow && arow.client);
    const ag = await H.call('GET', '/api/portal/requests/' + encodeURIComponent(acode), { cookie: ack });
    ok(ag.status === 200, '١١) الوكيل يقرا الطلب اللي أنشأه ⇒ ٢٠٠ (لو ٤٠٤ يبقى تناقض: إنشاء بيقبل وقراءة بترفض)', ag.status + ' ' + ag.body);
  }

  // ---------- ١٢) حساب لسه مستني مراجعة (pending_review): صاحب الطلب لازم يقرا طلبه ----------
  // القاعدة: pending_review بتخفي الطلب من قوايم التشغيل/المبيعات، مش من صاحبه.
  H.ins('parties', { code: 'CL-PR1', name: 'عميل مستني مراجعة', type: 'عميل مباشر', status: 'نشط', approval: 'بانتظار الموافقة', client_class: 'فرد' });
  H.ins('attachments', { entity: 'parties', ref_code: 'CL-PR1', kind: 'بطاقة الرقم القومي', review: 'معتمد', name: 'id.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: Date.now(), created_by: 'test' });
  const puid = H.user('rs.pending', 'portal', { party: 'CL-PR1', perms: JSON.stringify({ request: true, accounts: true, owner: true }) });
  const pck = H.sess(puid);
  const pr = await H.call('POST', '/api/portal/requests', { cookie: pck, body: BODY });
  ok(pr.status === 200, '١٢) حساب مستني مراجعة يقدر ينشئ طلب ⇒ ٢٠٠', pr.status + ' ' + pr.body);
  let pcode = ''; try { pcode = JSON.parse(String(pr.body)).code || ''; } catch (e) { pcode = ''; }
  if (pcode) {
    const prow = H.db.prepare('SELECT code, client FROM offers WHERE code=?').get(pcode);
    ok(!!prow, '١٣) طلبه مكتوب', JSON.stringify(prow));
    const pg = await H.call('GET', '/api/portal/requests/' + encodeURIComponent(pcode), { cookie: pck });
    ok(pg.status === 200, '١٤) صاحب الطلب يقرا طلبه مهما كانت حالته ⇒ ٢٠٠ (مش ٤٠٤)', pg.status + ' ' + pg.body);
  }

  // ---------- ١٥) حساب «مستني مراجعة» على مستوى الحساب (perms.pending) ----------
  H.ins('parties', { code: 'CL-PR2', name: 'عميل حساب معلق', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
  H.ins('attachments', { entity: 'parties', ref_code: 'CL-PR2', kind: 'بطاقة الرقم القومي', review: 'معتمد', name: 'id.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: Date.now(), created_by: 'test' });
  const quid = H.user('rs.pending2', 'portal', { party: 'CL-PR2', perms: JSON.stringify({ request: true, accounts: true, owner: true, pending: true }) });
  const qck = H.sess(quid);
  const qr = await H.call('POST', '/api/portal/requests', { cookie: qck, body: BODY });
  ok(qr.status === 200, '١٥) حساب pending:true يقدر ينشئ ⇒ ٢٠٠', qr.status + ' ' + qr.body);
  let qcode = ''; try { qcode = JSON.parse(String(qr.body)).code || ''; } catch (e) { qcode = ''; }
  if (qcode) {
    const qg = await H.call('GET', '/api/portal/requests/' + encodeURIComponent(qcode), { cookie: qck });
    ok(qg.status === 200, '١٦) وبيقرا طلبه ⇒ ٢٠٠ (مش ٤٠٤)', qg.status + ' ' + qg.body);
  }

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  if (fail) process.exitCode = 1;
  H.done(null, { pass: pass, fail: fail });
})().catch((e) => { console.log('✗ التيست وقع: ' + (e && e.stack || e)); process.exitCode = 1; try { H.done(); } catch (x) { } });
