// P02-NOTE-KA-DEAD-ROUTE — مسار قرار مراجعة السقف كان كود ميت (`/* unreachable */`) لأن فرع
// «POST /api/ka/credit-review» اللي فوقه كان بيمسك أي POST (حتى /:id/decide) فبينشئ مراجعة جديدة.
// الفحص بيمشي على المسار الحقيقي: إنشاء مراجعة ⇒ قرار بالمسار ⇒ الحالة اتغيرت ومفيش مراجعة زيادة.
const H = require('./_evharness').boot('ka-decide');
const D = H.D;

(async () => {
  let pass = 0, fail = 0;
  const ok = (n, c, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };

  const adm = H.user('adm_ka', 'admin');
  const ck = H.sess(adm);
  const sales = H.user('sal_ka', 'sales');
  const ckS = H.sess(sales);
  H.ins('parties', { code: 'CD-KA1', name: 'عميل سقف', type: 'عميل مباشر', client_class: 'شركة', approval: 'معتمد', is_test: 0 });

  // ١) إنشاء مراجعة سقف
  const cr = await H.call('POST', '/api/ka/credit-review', { cookie: ckS, body: { party: 'CD-KA1', new_limit: 250000, note: 'زيادة سقف بمبرر مكتوب' } });
  let crb = {}; try { crb = JSON.parse(cr.body); } catch (e) {}
  const rid = crb.id || (D.db.prepare("SELECT id FROM ka_credit_reviews WHERE party='CD-KA1' ORDER BY id DESC").get() || {}).id;
  ok('إنشاء مراجعة سقف = ٢٠٠ وليها معرّف', cr.status === 200 && !!rid, { status: cr.status, body: String(cr.body).slice(0, 160) });
  const before = D.db.prepare('SELECT COUNT(*) AS c FROM ka_credit_reviews').get().c;

  // ٢) القرار من المسار /:id/decide — كان بيروح لفرع الإنشاء (كود ميت)
  const dec = await H.call('POST', '/api/ka/credit-review/' + rid + '/decide', { cookie: ck, body: { approve: true, note: 'مقبول' } });
  let db = {}; try { db = JSON.parse(dec.body); } catch (e) {}
  const row = D.db.prepare('SELECT * FROM ka_credit_reviews WHERE id=?').get(Number(rid));
  ok('القرار على /:id/decide = ٢٠٠', dec.status === 200, { status: dec.status, body: String(dec.body).slice(0, 180) });
  ok('المراجعة اتحسمت (مش «بانتظار الاعتماد»)', row && String(row.status) !== 'بانتظار الاعتماد', row && row.status);
  const after = D.db.prepare('SELECT COUNT(*) AS c FROM ka_credit_reviews').get().c;
  ok('مفيش مراجعة جديدة اتزرعت من نداء القرار', Number(after) === Number(before), { before, after });

  // ٣) دور مش معتمد ⇒ ٤٠٣
  const cr2 = await H.call('POST', '/api/ka/credit-review', { cookie: ckS, body: { party: 'CD-KA1', new_limit: 300000, note: 'زيادة تانية بمبرر مكتوب' } });
  let c2 = {}; try { c2 = JSON.parse(cr2.body); } catch (e) {}
  const rid2 = c2.id || (D.db.prepare("SELECT id FROM ka_credit_reviews WHERE party='CD-KA1' ORDER BY id DESC").get() || {}).id;
  const bad = await H.call('POST', '/api/ka/credit-review/' + rid2 + '/decide', { cookie: ckS, body: { approve: true } });
  ok('المبيعات مش معتمد الشروط ⇒ ٤٠٣', bad.status === 403, { status: bad.status, body: String(bad.body).slice(0, 140) });

  // ٤) نفس المسار بيرفض كمان (approve=false) — مش بيعتمد بالغلط
  const rej = await H.call('POST', '/api/ka/credit-review/' + rid2 + '/decide', { cookie: ck, body: { approve: false, note: 'مرفوض' } });
  const row2 = D.db.prepare('SELECT status FROM ka_credit_reviews WHERE id=?').get(Number(rid2));
  ok('الرفض كمان بيتم من نفس المسار (approve=false)', rej.status === 200 && row2 && String(row2.status) !== 'بانتظار الاعتماد', { status: rej.status, row: row2 });

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  H.done(null, { pass, fail });
})().catch((e) => { console.log('✗ الفحص وقع — ' + String((e && e.stack) || e)); H.done(null, { pass: 0, fail: 1 }); });
