'use strict';
// ============================================================================
// test/OFFER-NEEDS-SALES-ASSIGN.test.js — ٢ يناير ٢٠٢٧
//   العيب: التسعير بيرفض ٤٠٩ «الطلب لسه مش موزّع على مبيعات»، والتوزيع على حد مش موجود مستحيل
//   ⇒ أي عميل من غير موظف مبيعات = عرض مايتسعّرش أبدًا.
//   القرار (main): مفيش موظف مبيعات ⇒ الأدمن/مدير التشغيل يسعّر من غير توزيع (وبيتسجل) ·
//   فيه موظف مبيعات ⇒ التوزيع اليدوي منهم · أي دور تاني مرفوض.
//   التشغيل: node test/OFFER-NEEDS-SALES-ASSIGN.test.js
// ============================================================================
const H = require('./_evharness').boot('salessassign');
const D = H.D;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ok OFFER-NEEDS-SALES-ASSIGN: ' + l); } else { fail++; console.log('✗ x OFFER-NEEDS-SALES-ASSIGN: ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };
setTimeout(() => { console.log('✗ x OFFER-NEEDS-SALES-ASSIGN: HARD TIMEOUT'); process.exit(3); }, 90000);

const sess = (role) => H.sess(H.user('sa_' + role + '_' + Math.random().toString(36).slice(2, 6), role));
const ADMIN = sess('admin'), OPSMGR = sess('ops_mgr'), CLERK = sess('operations'), SALES = sess('sales');

const cols = D.db.prepare('PRAGMA table_info(attachments)').all();
const extra = cols.filter(c => c.notnull && c.dflt_value === null && !['entity', 'ref_code', 'kind', 'review'].includes(c.name));
const addDoc = (party, kind) => {
  const names = ['entity', 'ref_code', 'kind', 'review'].concat(extra.map(c => c.name));
  const vals = ['parties', party, kind, 'معتمد'].concat(extra.map(c => (/INT|REAL|NUM/i.test(c.type) ? 1 : 'x')));
  D.db.prepare('INSERT INTO attachments(' + names.join(',') + ') VALUES(' + names.map(() => '?').join(',') + ')').run(...vals);
};
const mkClient = (code) => {
  H.ins('parties', { code, name: 'عميل ' + code, type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', created_at: D.now() });
  for (const k of ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي']) addDoc(code, k);
};
const mkOffer = (code, client, price) => D.db.prepare("INSERT INTO offers(code,client,status,price,unit_price,calc,unit,qty_plan,tons,currency,date,from_place,to_place,approval,approval_by,approval_at) VALUES(?,?,'جديد',?,?,'بالوزن (طن)','طن',20,20,'EGP','2027-01-02','القاهرة','أسيوط','معتمد','adm',?)").run(code, client, price, Math.round((+price / 20) * 100) / 100, D.now());
const price = (ck, code, p) => H.call('POST', '/api/orderflow/price/' + code, { cookie: ck, body: { price: p, reason: 'تسعير فحص' } });
const auditCount = (action) => { try { return D.db.prepare('SELECT count(*) n FROM audit WHERE action=?').get(action).n; } catch (e) { return -1; } };

(async () => {
  try {
    // ١) مفيش موظف مبيعات خالص ⇒ الأدمن بيسعّر
    ok((() => { try { return D.db.prepare("SELECT count(*) n FROM employees WHERE role IN ('سيلز','sales')").get().n === 0; } catch (e) { return false; } })(), '٠) الفيكستشر: مفيش موظف مبيعات في القاعدة');
    mkClient('CL-SA'); mkOffer('OF-SA1', 'CL-SA', 12000);
    try { D.bump(); } catch (e) { }
    const r1 = await price(ADMIN, 'OF-SA1', 12000);
    ok(r1.status === 200, '١) الأدمن بيسعّر من غير توزيع (كان ٤٠٩)', r1.status + ' ' + String(r1.body).slice(0, 200));
    ok(auditCount('offer_price_without_sales_assign') >= 1, '٢) والتسعير من غير توزيع اتسجل في التدقيق', auditCount('offer_price_without_sales_assign'));

    // ٢) مدير التشغيل برضه
    mkOffer('OF-SA2', 'CL-SA', 9000);
    try { D.bump(); } catch (e) { }
    const r2 = await price(OPSMGR, 'OF-SA2', 9000);
    ok(r2.status === 200, '٣) مدير التشغيل بيسعّر من غير توزيع', r2.status + ' ' + String(r2.body).slice(0, 200));

    // ٣) أي دور تاني يترفض
    mkOffer('OF-SA3', 'CL-SA', 7000);
    try { D.bump(); } catch (e) { }
    const r3 = await price(CLERK, 'OF-SA3', 7000);
    ok(r3.status === 403, '٤) موظف عادي (operations) مش بيسعّر', r3.status + ' ' + String(r3.body).slice(0, 200));

    // ٤) فيه موظف مبيعات ⇒ التوزيع اليدوي شغال من الأدمن
    H.ins('employees', { code: 'EMP-SA', name: 'موظف مبيعات', role: 'سيلز', status: 'نشط', created_at: D.now() });
    mkOffer('OF-SA4', 'CL-SA', 5000);
    try { D.bump(); } catch (e) { }
    const asg = await H.call('POST', '/api/orderflow/assign/OF-SA4', { cookie: ADMIN, body: { to: 'EMP-SA' } });
    ok(asg.status === 200 && (asg.json || {}).sales_emp === 'EMP-SA', '٥) الأدمن بيوزّع على موظف مبيعات موجود', asg.status + ' ' + String(asg.body).slice(0, 200));
    const row4 = D.db.prepare('SELECT sales_emp, sales_assigned_by FROM offers WHERE code=?').get('OF-SA4') || {};
    ok(row4.sales_emp === 'EMP-SA' && !!row4.sales_assigned_by, '٦) والتوزيع متسجل: مين وزّع وعلى مين', JSON.stringify(row4));
    ok(auditCount('offer_sales_assign') >= 1, '٧) والتوزيع في التدقيق', auditCount('offer_sales_assign'));

    // ٥) التوزيع برضه من مدير التشغيل
    mkOffer('OF-SA5', 'CL-SA', 5000);
    try { D.bump(); } catch (e) { }
    const asg2 = await H.call('POST', '/api/orderflow/assign/OF-SA5', { cookie: OPSMGR, body: { to: 'EMP-SA' } });
    ok(asg2.status === 200, '٨) مدير التشغيل بيوزّع برضه', asg2.status + ' ' + String(asg2.body).slice(0, 160));

    // ٦) لما يبقى فيه موظفين، الأدمن لسه يقدر يسعّر عرض غير موزّع؟ — لأ: التوزيع بقى ممكن فلازم يتوزّع
    mkOffer('OF-SA6', 'CL-SA', 6000);
    try { D.bump(); } catch (e) { }
    const r6 = await price(ADMIN, 'OF-SA6', 6000);
    ok(r6.status === 409, '٩) فيه موظفين ⇒ العرض لازم يتوزّع الأول (٤٠٩)', r6.status + ' ' + String(r6.body).slice(0, 160));
  } catch (e) { fail++; console.log('✗ x OFFER-NEEDS-SALES-ASSIGN: استثناء — ' + (e && e.message)); }
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  try { H.done && H.done(null, { pass: pass, fail: fail }); } catch (e) { }
  process.exit(fail || !pass ? 1 : 0);
})();
