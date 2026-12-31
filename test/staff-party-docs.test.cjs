'use strict';
// ============================================================================
// STAFF-PARTY-DOCS — التشغيل يرفع ويعتمد أوراق الطرف من المكتب (٣١ ديسمبر ٢٠٢٦)
//
// العيب: POST /api/party-docs كان بيرفض الستاف ٤٠٣ «الرفع متاح للعميل والمالك والسواق بس»
//   (partydocs.js:59 — الهدف من الحساب وu.party فاضي للستاف)، وGET الطابور كان بيرفض أدوار مش في
//   REVIEW_ROLES. النتيجة: عميل اتعمل من المكتب مستحيل ترفع أوراقه ⇒ أي عرض عليه ٤٠٩ «وثائق العميل
//   ما عدّتش» ⇒ مفيش نقلة.
//   وكمان اعتماد المستند من الطابور كان بيكتب على attachments بس، وdocscore_approvals يفضل فاضي.
//
// التشغيل: node test/staff-party-docs.test.cjs
// ============================================================================
const H = require('./_evharness').boot('staffdocs');
const D = H.D;
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n').toString('base64');

(async () => {
  const t = D.now();
  D.db.prepare('INSERT INTO employees(code,name,role,status,created_at) VALUES(?,?,?,?,?)').run('EM-002', 'مسؤول العميل', 'سيلز', 'نشط', t);
  D.bump();
  const ckAdm = H.sess(H.user('sd_admin', 'admin'));
  const ckOps = H.sess(H.user('sd_ops', 'operations'));
  const ckAcc = H.sess(H.user('sd_acc', 'accountant'));
  const ckSales = H.sess(H.user('sd_sales', 'sales'));

  // ١) عميل جديد من المكتب
  const cr = await H.call('POST', '/api/parties', { cookie: ckSales, body: { name: 'عميل أوراق', type: 'عميل مباشر', client_class: 'شركة', phone: '2990101000022', national_id: '29901011234569', status: 'نشط', owner_id: 'EM-002', sales_emp: 'EM-002', tax_no: '299010108', address: 'القاهرة', contact: 'مسؤول' } });
  let cb = {}; try { cb = JSON.parse(cr.body); } catch (e) {}
  const PC = cb.code || (cb.row && cb.row.code);
  ok('عميل جديد اتفتح من المكتب', cr.status === 200 && !!PC, cr.status + ' ' + String(cr.body).slice(0, 160));
  ok('الزرع نزل الجدول فعلًا', !!D.db.prepare('SELECT code FROM parties WHERE code=?').get(PC), PC);

  // ٢) دور غير مسموح مايقدرش يرفع على الطرف
  const bad = await H.call('POST', '/api/party-docs', { cookie: ckSales, body: { party: PC, name: 'nid.pdf', kind: 'بطاقة الرقم القومي', data: PDF } });
  ok('sales: رفع على طرف = ٤٠٣', bad.status === 403, bad.status + ' ' + String(bad.body).slice(0, 140));

  // ٣) الأوبريشن بيرفع ورقة العميل
  const up = await H.call('POST', '/api/party-docs', { cookie: ckOps, body: { party: PC, name: 'nid.pdf', kind: 'بطاقة الرقم القومي', data: PDF } });
  let ub = {}; try { ub = JSON.parse(up.body); } catch (e) {}
  ok('operations: رفع ورقة للعميل = ٢٠٠', up.status === 200 && !!ub.id, up.status + ' ' + String(up.body).slice(0, 180));
  const att = ub.id ? D.db.prepare('SELECT id, entity, ref_code, kind, review, created_by, source FROM attachments WHERE id=?').get(ub.id) : null;
  ok('المرفق على الطرف ومكتوب مين رفعه', !!(att && att.entity === 'parties' && att.ref_code === PC && att.created_by === 'sd_ops' && att.source === 'staff_upload'), att);

  // ٤) طابور المراجعة للمحاسب
  const q = await H.call('GET', '/api/party-docs/queue?review=1', { cookie: ckAcc });
  let qb = {}; try { qb = JSON.parse(q.body); } catch (e) {}
  ok('accountant: طابور المراجعة = ٢٠٠ وفيه الورقة', q.status === 200 && !!(qb.docs || []).some((d) => Number(d.id) === Number(ub.id)), q.status + ' ' + String(q.body).slice(0, 140));

  // ٥) الاعتماد من الطابور — لازم يوصل docscore_approvals كمان
  const dec = await H.call('POST', '/api/party-docs/decide/' + ub.id, { cookie: ckOps, body: { ok: true } });
  ok('operations: اعتماد الورقة = ٢٠٠', dec.status === 200, dec.status + ' ' + String(dec.body).slice(0, 160));
  const att2 = D.db.prepare('SELECT review FROM attachments WHERE id=?').get(ub.id);
  ok('المرفق بقى «معتمد»', !!(att2 && att2.review === 'معتمد'), att2);
  const dsa = D.db.prepare('SELECT * FROM docscore_approvals WHERE entity=? AND ref_code=? AND attachment_id=?').get('parties', PC, ub.id);
  ok('الاعتماد اتكتب في docscore_approvals (بوابة الوثائق بتقرا منه)', !!dsa && dsa.state === 'معتمد', dsa);

  // ٦) بوابة وثائق الطرف بقت شايفة الورقة المعتمدة (مش معلّقة)
  const DS = require('../docscore');
  const g = DS.gate('parties', PC);
  ok('بوابة الوثائق: الورقة مش «معلّقة» بعد الاعتماد', !(g.pending || []).includes('بطاقة الرقم القومي'), { pending: g.pending, missing: g.missing, score: g.score });

  // ٧) شرط القبول: بعد ما أوراق العميل ترفع وتتعتمد ⇒ تسعير الطلب ٢٠٠ مش ٤٠٩
  {
    // الأوراق المطلوبة للعميل (شركة) من مصدر واحد: reqquote.clientDocs ← idverify.requirements
    const RQ = require('../reqquote');
    const need = (() => { const d = RQ.clientDocs(PC); return (d.missing || []).concat(d.unapproved || []); })();
    for (const k of need) {
      const u1 = await H.call('POST', '/api/party-docs', { cookie: ckOps, body: { party: PC, name: 'doc.pdf', kind: k, data: PDF } });
      let u1b = {}; try { u1b = JSON.parse(u1.body); } catch (e) {}
      if (u1b.id) await H.call('POST', '/api/party-docs/decide/' + u1b.id, { cookie: ckOps, body: { ok: true } });
    }
    D.db.prepare('INSERT INTO offers(code,date,client,from_place,to_place,status,approval,price,currency,unit,calc,trucks_needed,deliver_by,sales_emp,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run('OF-SD1', t.slice(0, 10), PC, 'القاهرة', 'أسيوط', 'جديد', 'بانتظار الموافقة', null, 'جنيه', 'عربية', 'بالنقلة (مبلغ مقطوع)', 1, '2027-12-30', 'EM-002', t);
    D.bump();
    const pr = await H.call('POST', '/api/orderflow/price/OF-SD1', { cookie: ckSales, body: { price: 50000, reason: 'تسعير بعد اعتماد أوراق العميل' } });
    ok('تسعير طلب عميل جديد بعد اعتماد أوراقه = ٢٠٠ مش ٤٠٩', pr.status === 200, pr.status + ' ' + String(pr.body).slice(0, 200));
  }

  console.log('\n' + (fail ? ('FAIL ' + fail + ' من ' + (pass + fail)) : ('كلّه نجح (' + pass + ')')));
  H.done(null, { pass });
})().catch((e) => { console.log('✗ الفحص وقع — ' + String((e && e.stack) || e)); H.done(null, { pass: 0, fail: 1 }); });
