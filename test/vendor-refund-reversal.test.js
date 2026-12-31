'use strict';
// ============================================================================
// test/vendor-refund-reversal.test.js (٣١ ديسمبر ٢٠٢٦ — عمى «الفلوس وهي راجعة»)
//   vendorrefund.js كان **صفر تيستات**. اللي هنا بيقيس السلوك الحالي على الراوت
//   الحقيقي (POST /api/vendor-admin/refunds/reverse · /refund · GET /refunds):
//   عكس قيد · رد كامل · رد جزئي · رد أكتر من المستحق · رد مرتين · رد بعد العكس
//   والدفتر لازم يقفل في كل حالة (مدين = دائن بالقرش).
//   التيست بيسجّل العيب ومبيصلحوش. node test/vendor-refund-reversal.test.js
// ============================================================================
const H = require('./_evharness').boot('vendor-refund');
const D = require('../db');
const GL = require('../gl');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 260) : '')); } else console.log('✓ ' + l); };

const sumDr = (id) => D.db.prepare('SELECT COALESCE(SUM(debit),0) v FROM gl_lines WHERE entry_id=?').get(id).v;
const sumCr = (id) => D.db.prepare('SELECT COALESCE(SUM(credit),0) v FROM gl_lines WHERE entry_id=?').get(id).v;
const bal = (acc, party) => {
  const r = D.db.prepare('SELECT COALESCE(SUM(debit),0) d, COALESCE(SUM(credit),0) c FROM gl_lines l JOIN gl_entries e ON e.id=l.entry_id WHERE l.account_code=? AND l.party_code=? AND e.status IN (\'posted\',\'reversed\')').get(acc, party);
  return Math.round((r.d - r.c) * 100) / 100;
};
const trial = () => {
  const r = D.db.prepare('SELECT COALESCE(SUM(debit),0) d, COALESCE(SUM(credit),0) c FROM gl_lines').get();
  return Math.round((r.d - r.c) * 100) / 100;
};

(async () => {
  const today = H.D.now().slice(0, 10);
  try { D.setSetting('gl_approve_limit', 100000); } catch (e) { console.log('WARN gl_approve_limit: ' + e.message); }
  H.ins('parties', { code: 'VD-1', name: 'مورد النقل', type: 'مورد', status: 'نشط', approval: 'معتمد' });
  H.ins('parties', { code: 'VD-ZERO', name: 'مورد بلا رصيد', type: 'مورد', status: 'نشط', approval: 'معتمد' });
  H.D.bump();

  const makerId = H.user('vr_maker', 'admin', {});
  const maker = { id: makerId, username: 'vr_maker', role: 'admin' };
  const acc = H.sess(H.user('vr_acc', 'accountant', {}));
  const adm = H.sess(H.user('vr_adm', 'admin', {}));
  const mkSess = H.sess(makerId);
  const cli = H.sess(H.user('vr_cli', 'portal', { party: 'VD-1', perms: JSON.stringify({ owner: true }) }));

  // فكستشر: قيد مرحّل على حساب المورد — ٥٠٠٠ مستحق
  const mk = (amt, memo) => {
    const e = GL.create({ entry_date: today, memo, ref: 'FIX-' + amt, lines: [
      { account_code: '1010', party_code: 'VD-1', debit: amt, credit: 0, note: 'دفعة' },
      { account_code: '1110', party_code: 'VD-1', debit: 0, credit: amt, note: 'مستحق' },
    ] }, maker);
    return GL.post(e.id, maker);
  };
  const e1 = mk(5000, 'مستحق مورد');
  ok(sumDr(e1.id) === sumCr(e1.id), '٠) القيد الافتتاحي متوازن', sumDr(e1.id) + '/' + sumCr(e1.id));
  ok(bal('1110', 'VD-1') === -5000, '٠) رصيد المورد ٥٠٠٠ مستحق', bal('1110', 'VD-1'));

  // ١) غير الستاف ممنوع
  const rCli = await H.call('POST', '/api/vendor-admin/refunds/refund', { cookie: cli, body: { party: 'VD-1', amount: 100, direction: 'out', reason: 'طلب عميل' } });
  ok(rCli.status === 403, '١) العميل ميعملش استرداد — ٤٠٣', rCli.status);
  const rNoAuth = await H.call('POST', '/api/vendor-admin/refunds/reverse', { body: { entry_id: e1.id, reason: 'بدون جلسة' } });
  ok(rNoAuth.status === 401 || rNoAuth.status === 403, '١) بدون جلسة ⇒ مرفوض', rNoAuth.status);

  // ٢) نفس اللي عمل القيد مايعكسوش
  const rSelf = await H.call('POST', '/api/vendor-admin/refunds/reverse', { cookie: mkSess, body: { entry_id: e1.id, reason: 'محاولة عكس ذاتي' } });
  ok(rSelf.status === 403 || rSelf.status === 400, '٢) عكس من نفس كاتب القيد ⇒ مرفوض', rSelf.status + ' ' + String(rSelf.body).slice(0, 120));

  // ٣) سبب قصير مرفوض
  const rShort = await H.call('POST', '/api/vendor-admin/refunds/reverse', { cookie: acc, body: { entry_id: e1.id, reason: 'خطأ' } });
  ok(rShort.status >= 400 && rShort.status < 500, '٣) سبب أقل من ٥ حروف ⇒ مرفوض', rShort.status);

  // ٤) عكس سليم — القيدين بيقفلوا على صفر
  const rRev = await H.call('POST', '/api/vendor-admin/refunds/reverse', { cookie: acc, body: { entry_id: e1.id, reason: 'مستحق مسجل بالغلط' } });
  ok(rRev.status === 200, '٤) العكس ٢٠٠', rRev.status + ' ' + String(rRev.body).slice(0, 200));
  const rv = rRev.json || {};
  ok(!!rv.reversal_no && rv.reversal_no !== e1.no, '٤) اتعمل قيد عكسي مرقّم', rv.reversal_no);
  const orig = D.db.prepare('SELECT status FROM gl_entries WHERE id=?').get(e1.id);
  ok(orig.status === 'reversed', '٤) القيد الأصلي بقى معكوس', orig.status);
  const revRow = D.db.prepare('SELECT * FROM gl_entries WHERE no=?').get(rv.reversal_no) || {};
  ok(Number(revRow.reversal_of) === Number(e1.id), '٤) العكسي مربوط بالأصل', revRow.reversal_of);
  ok(!!revRow.id && sumDr(revRow.id) === sumCr(revRow.id), '٤) القيد العكسي متوازن', sumDr(revRow.id) + '/' + sumCr(revRow.id));
  ok(bal('1110', 'VD-1') === 0 && bal('1010', 'VD-1') === 0, '٤) صافي حساب المورد صفر بعد العكس', bal('1110', 'VD-1') + ' · ' + bal('1010', 'VD-1'));

  // ٥) العكس مرتين ممنوع
  const rTwice = await H.call('POST', '/api/vendor-admin/refunds/reverse', { cookie: acc, body: { entry_id: e1.id, reason: 'محاولة عكس تانية' } });
  ok(rTwice.status >= 400 && rTwice.status < 500, '٥) عكس تاني لنفس القيد ⇒ مرفوض', rTwice.status + ' ' + String(rTwice.body).slice(0, 120));
  ok(trial() === 0, '٥) الدفتر كله بيقفل بعد العكس', trial());

  // ٦) رد جزئي ١٠٠٠ على مستحق جديد ٥٠٠٠
  const e2 = mk(5000, 'مستحق تاني');
  const rP = await H.call('POST', '/api/vendor-admin/refunds/refund', { cookie: acc, body: { party: 'VD-1', amount: 1000, direction: 'out', reason: 'رد جزئي عن نقلة ملغية' } });
  ok(rP.status === 200, '٦) الرد الجزئي ٢٠٠', rP.status + ' ' + String(rP.body).slice(0, 200));
  const pv = rP.json || {};
  const pe = D.db.prepare('SELECT * FROM gl_entries WHERE no=?').get(pv.entry_no) || {};
  ok(!!pe.id, '٦) اتعمل قيد للرد', pv.entry_no);
  ok(pe.status === 'posted', '٦) قيد الرد مرحّل (مش مسودة سايبة)', pe.status);
  ok(sumDr(pe.id) === sumCr(pe.id), '٦) قيد الرد متوازن', sumDr(pe.id) + '/' + sumCr(pe.id));
  ok(bal('1110', 'VD-1') === -4000, '٦) مستحق المورد نقص ١٠٠٠ (باقي ٤٠٠٠)', bal('1110', 'VD-1'));
  const _peLines = D.db.prepare('SELECT account_code,debit,credit FROM gl_lines WHERE entry_id=?').all(pe.id);
  const _cashL = _peLines.find((l) => l.account_code === '1010') || {};
  const _payL = _peLines.find((l) => l.account_code === '1110') || {};
  ok(_cashL.credit === 1000 && _cashL.debit === 0, '٦) اتجاه out: النقدية دائن (فلوس خارجة)', JSON.stringify(_cashL));
  ok(_payL.debit === 1000 && _payL.credit === 0, '٦) اتجاه out: المستحق مدين (بيقل)', JSON.stringify(_payL));
  ok(trial() === 0, '٦) الدفتر بيقفل بعد الرد الجزئي', trial());

  // ٧) رد أكتر من المستحق — المفروض يترفض
  const beforeOver = bal('1110', 'VD-1');
  const rOver = await H.call('POST', '/api/vendor-admin/refunds/refund', { cookie: acc, body: { party: 'VD-1', amount: 9000, direction: 'out', reason: 'رد أكبر من المستحق' } });
  const afterOver = bal('1110', 'VD-1');
  ok(rOver.status >= 400 && rOver.status < 500, '٧) رد ٩٠٠٠ على مستحق ٤٠٠٠ ⇒ مرفوض', rOver.status + ' · رصيد المورد بقى ' + afterOver);
  ok(afterOver >= 0 || rOver.status >= 400, '٧) مستحق المورد مبيقلبش سالب', 'قبل ' + beforeOver + ' · بعد ' + afterOver);

  // ٨) رد لنفس المبلغ مرتين — هل فيه حارس تكرار؟
  const r1 = await H.call('POST', '/api/vendor-admin/refunds/refund', { cookie: acc, body: { party: 'VD-1', amount: 500, direction: 'out', reason: 'رد أول لنفس النقلة' } });
  const r2 = await H.call('POST', '/api/vendor-admin/refunds/refund', { cookie: acc, body: { party: 'VD-1', amount: 500, direction: 'out', reason: 'رد أول لنفس النقلة' } });
  ok(r2.status >= 400 && r2.status < 500, '٨) نفس الرد مرتين ⇒ التاني مرفوض (حارس تكرار)', 'الأول ' + r1.status + ' · التاني ' + r2.status + ' · رصيد ' + bal('1110', 'VD-1'));

  // ٨ب) اتجاه مش محدد ⇒ مرفوض
  const rNoDir = await H.call('POST', '/api/vendor-admin/refunds/refund', { cookie: acc, body: { party: 'VD-1', amount: 100, reason: 'بدون اتجاه محدد' } });
  ok(rNoDir.status >= 400 && rNoDir.status < 500 && /اتجاه/.test(String(rNoDir.body)), '٨ب) رد بلا اتجاه ⇒ مرفوض برسالة الاتجاه', rNoDir.status + ' ' + String(rNoDir.body).slice(0, 140));
  // ٨ج) اتجاه in على مزود إحنا مدينين له ⇒ مرفوض (مفيش فلوس راجعة من حد ليه عندنا)
  const rIn = await H.call('POST', '/api/vendor-admin/refunds/refund', { cookie: acc, body: { party: 'VD-1', amount: 100, direction: 'in', reason: 'استرداد في اتجاه غلط' } });
  ok(rIn.status >= 400 && rIn.status < 500, '٨ج) in على مزود ليه عندنا ⇒ مرفوض', rIn.status + ' ' + String(rIn.body).slice(0, 140));

  // ٩) مورد بلا أي رصيد — استرداد من العدم
  const rZero = await H.call('POST', '/api/vendor-admin/refunds/refund', { cookie: acc, body: { party: 'VD-ZERO', amount: 2000, direction: 'out', reason: 'رد من مورد بلا رصيد' } });
  ok(rZero.status >= 400 && rZero.status < 500, '٩) رد من مورد رصيده صفر ⇒ مرفوض', rZero.status + ' · رصيده بقى ' + bal('1110', 'VD-ZERO'));

  // ١٠) التقرير بيطابق الصفوف
  const rRep = await H.call('GET', '/api/vendor-admin/refunds', { cookie: acc });
  ok(rRep.status === 200, '١٠) التقرير ٢٠٠', rRep.status);
  const rp = rRep.json || {};
  const rows = rp.rows || [];
  const t = rp.totals || {};
  const sumRef = Math.round(rows.filter((x) => x.kind === 'استرداد').reduce((a, x) => a + (Number(x.amount) || 0), 0) * 100) / 100;
  const sumRev = Math.round(rows.filter((x) => x.kind === 'عكس قيد').reduce((a, x) => a + (Number(x.amount) || 0), 0) * 100) / 100;
  ok(t.count === rows.length, '١٠) عدد الصفوف مطابق', t.count + '/' + rows.length);
  ok(t.refund_sum === sumRef, '١٠) مجموع الاستردادات مطابق للصفوف', t.refund_sum + '/' + sumRef);
  ok(t.reversal_sum === sumRev, '١٠) مجموع العكوس مطابق للصفوف', t.reversal_sum + '/' + sumRev);

  // ١١) الدفتر كله بيقفل في الآخر
  ok(trial() === 0, '١١) إجمالي الدفتر مدين = دائن', trial());

  console.log('\n— ' + (checks - fails) + '/' + checks + ' فحص · فشل ' + fails);
  H.done(fails ? 1 : 0, { pass: checks - fails });
})().catch((e) => { console.error('EXC', e && e.stack || e); H.done(1, { pass: 0 }); });
