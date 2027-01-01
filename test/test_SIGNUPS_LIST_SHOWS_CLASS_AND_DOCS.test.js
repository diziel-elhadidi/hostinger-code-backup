'use strict';
// ============================================================================
// test_SIGNUPS_LIST_SHOWS_CLASS_AND_DOCS.test.js — ١ يناير ٢٠٢٧
// البند: شاشة اعتماد التسجيلات (GET /api/signups) لازم توريّ لكل طلب **نوع العميل**
//   (`client_class`) و**عدد مستنداته** (`docs_total`) — مش بس إن التصنيف بيتحفظ على الطرف.
//   كان فيه تغطية للحفظ، ومفيش تغطية للعرض: لو القايمة رجّعت الحقلين فاضيين، الموظف
//   اللي بيوافق على الطلب مش شايف نوع الحساب ولا مستنداته.
// التسجيل بيتم من مسار المنتج نفسه (POST /api/signup) عشان المستندات تتزرع زي الواقع.
//   node test/test_SIGNUPS_LIST_SHOWS_CLASS_AND_DOCS.test.js
// ============================================================================
const H = require('./_evharness').boot('sglist');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 400) : '')); } else { pass++; console.log('✓ ' + l); } };

(async () => {
  // ١) تسجيل شركة عميل من المسار الحقيقي
  const co = await H.call('POST', '/api/signup', { body: { kind: 'client', client_class: 'شركة', name: 'شركة النيل للنقل', phone: '01000001201', email: 'nile@ex.com', password: 'pass123456', accept_terms: true } });
  ok(co.status === 200, '١) تسجيل شركة عميل', { s: co.status, j: co.json });
  const coSignup = H.db.prepare("SELECT * FROM signups WHERE phone='01000001201' ORDER BY id DESC LIMIT 1").get();
  ok(!!coSignup && coSignup.client_class === 'شركة', '١) التصنيف اتحفظ على طلب التسجيل', coSignup && { c: coSignup.client_class, s: coSignup.status });

  // ٢) تسجيل فرد عميل
  const ind = await H.call('POST', '/api/signup', { body: { kind: 'client', client_class: 'فرد', name: 'عميل فرد', phone: '01000001202', email: 'ind@ex.com', password: 'pass123456', national_id: '29001011234567', accept_terms: true } });
  ok(ind.status === 200, '٢) تسجيل فرد عميل', { s: ind.status, j: ind.json });
  const indSignup = H.db.prepare("SELECT * FROM signups WHERE phone='01000001202' ORDER BY id DESC LIMIT 1").get();

  // ٣) قايمة الاعتماد للأدمن
  const aid = H.user('adm-sg', 'admin'); const ck = H.sess(aid);
  const list = await H.call('GET', '/api/signups', { cookie: ck });
  ok(list.status === 200 && Array.isArray(list.json), '٣) قايمة الاعتماد بتفتح للأدمن وترجّع مصفوفة', { s: list.status, t: typeof list.json });
  const rows = Array.isArray(list.json) ? list.json : [];
  const coRow = rows.find((x) => String(x.phone || '') === '01000001201');
  const indRow = rows.find((x) => String(x.phone || '') === '01000001202');
  ok(!!coRow, '٣) طلب الشركة ظاهر في القايمة', { n: rows.length });
  ok(!!indRow, '٣) طلب الفرد ظاهر في القايمة', { n: rows.length });

  // ٤) نوع العميل ظاهر على كل صف
  ok(coRow && coRow.client_class === 'شركة', '٤) نوع العميل «شركة» ظاهر في القايمة', coRow && { c: coRow.client_class });
  ok(indRow && indRow.client_class === 'فرد', '٤) نوع العميل «فرد» ظاهر في القايمة', indRow && { c: indRow.client_class });

  // ٥) عدد المستندات ظاهر ومطابق للواقع
  const docsOf = (id) => H.db.prepare('SELECT COUNT(*) c FROM signup_docs WHERE signup_id=?').get(id).c;
  const coDocs = coSignup ? docsOf(coSignup.id) : -1;
  ok(coDocs > 0, '٥) الشركة عندها خانات مستندات فعلًا في القاعدة', { n: coDocs });
  ok(coRow && Number(coRow.docs_total) === coDocs, '٥) docs_total في القايمة = عدد مستندات الطلب', coRow && { list: coRow.docs_total, db: coDocs });
  ok(coRow && Number(coRow.docs_uploaded) === 0, '٥) مفيش مستند مرفوع لسه (العدّاد بيفرّق)', coRow && { up: coRow.docs_uploaded });
  ok(indRow && Number(indRow.docs_total) === (indSignup ? docsOf(indSignup.id) : -1), '٥) docs_total للفرد مطابق كمان', indRow && { list: indRow.docs_total });

  // ٦) القايمة للإدارة بس
  const cli = H.user('cli-sg', 'portal', { party: 'CD-SG' });
  const cliCall = await H.call('GET', '/api/signups', { cookie: H.sess(cli) });
  ok(cliCall.status === 403, '٦) حساب طرف مابيفتحش قايمة الاعتماد', { s: cliCall.status });

  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
