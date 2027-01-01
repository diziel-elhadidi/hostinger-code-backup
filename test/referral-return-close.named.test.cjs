'use strict';
// REFERRAL-RETURN-CLOSE — العائد بيتولد من مسار الإقفال المالي الحقيقي.
// البند: ٥٪ من صافي ديزل على كل نقلة منفذة للعميل اللي جابه المُحيل (قرار محمد ٣١/١٢).
// الفحص بيمشي على نفس مسار finclose-warn-block: PUT /api/operations/<code> {status:'مقفلة مالياً'}
// وبعدها بيقرا wallet_entries وgl_lines — يعني الحلقة كاملة: قفل → عائد → محفظة → قيد.
const H = require('./_evharness').boot('refclose');
const N = require('./_named')('REFERRAL-RETURN-CLOSE');
const W = require('../wallet');
const TS = require('../tripsplit');

(async () => {
  const today = new Date().toISOString().slice(0, 10);
  H.ins('parties', { code: 'CL-RR', name: 'عميل إحالة', type: 'عميل مباشر', kind: 'client', status: 'نشط', approval: 'معتمد', pay_terms: 'كاش', credit_days: 0, phone: '01000000551' });
  H.ins('trucks', { code: 'TR-RR', plate: 'RR-1', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-RR', client: 'CL-RR', status: 'تم الاتفاق', approval: 'معتمد', from_place: 'القاهرة', to_place: 'الإسكندرية', date: today, tons: 5, qty_plan: 5, cargo: 'حديد' });
  H.ins('operations', { code: 'OP-RR', offer: 'OF-RR', truck: 'TR-RR', status: 'مؤكدة', approval: 'معتمد', start_date: today, date: today, tons: 5, c_rate: 20000, s_rate: 16000, c_cur: 'جنيه', s_cur: 'جنيه' });
  H.ins('attachments', { entity: 'operations', ref_code: 'OP-RR', kind: 'إثبات تسليم (POD)', name: 'pod.jpg', stored: 'pod.jpg', review: 'معتمد', created_at: new Date().toISOString() });
  H.ins('invoices', { invoice_no: 'INV-RR', op_code: 'OP-RR', party_code: 'CL-RR', party_name: 'عميل إحالة', issue_date: today, due_date: today, currency: 'EGP', subtotal: 1000, vat_rate: 0, vat_amount: 0, total: 1000, status: 'صادرة', is_test: 0, created_at: new Date().toISOString(), created_by: 'qa' });
  // بوابات مش موضوع الفحص — نقفلها صراحة زي التيست المرجعي
  for (const k of ['docs_gate_enforce', 'owner_gate_enforce']) { try { H.D.setSetting(k, false); } catch (e) { } }
  try { H.D.setSetting('closeguard_gate_mode', 'off'); H.D.setSetting('closedocs_gate_mode', 'off'); H.D.setSetting('finclose_gate_mode', 'warn'); H.D.bump(); } catch (e) { }
  try { const ds = JSON.parse(JSON.stringify((H.D.getSettings() || {}).docscore || {})); ds.gates = { trucks: { min: 0 }, drivers: { min: 0 } }; ds.project = { min: 0 }; H.D.setSetting('docscore', ds); H.D.bump(); } catch (e) { }

  // الربط: المُحيل ← العميل، ومستفيد بالاسم على محفظة مالك
  H.db.prepare('INSERT INTO users(username,name,role,active,party,referrer_user) VALUES(?,?,?,?,?,?)').run('rr-ref', 'صاحب الإحالة', 'agent', 1, null, null);
  const refId = Number(H.db.prepare("SELECT id FROM users WHERE username='rr-ref'").get().id);
  H.db.prepare('INSERT INTO users(username,name,role,active,party,referrer_user) VALUES(?,?,?,?,?,?)').run('rr-cli', 'عميل محال', 'client', 1, 'CL-RR', refId);
  const PR = require('../partnerreturn');
  PR.setBeneficiary(refId, { kind: 'named', name: 'المستفيد بالاسم', share_pct: 100, wallet_owner_type: 'owner', wallet_owner_code: 'OW-RR', by: 'qa' });

  // الأساس من التوزيع الحقيقي قبل القفل
  const sp = TS.splitOf(TS.computedOp('OP-RR'));
  const DIESEL = Math.round((Number(sp.dizel_take) + Number.EPSILON) * 100) / 100;
  const EXPECT = Math.round((DIESEL * 5 / 100 + Number.EPSILON) * 100) / 100;
  N.ok(EXPECT > 0, 'النقلة ليها صافي ديزل موجب قبل القفل (' + DIESEL + ')', DIESEL);

  const ck = H.sess(H.user('qa-rr', 'admin', { email_verified: 1 }));
  const OVR = { fin_close_override: 'اختبار عائد الإحالة — تجاوز بوابة الفاتورة' };
  const r = await H.call('PUT', '/api/operations/OP-RR', { cookie: ck, body: Object.assign({ status: 'مقفلة مالياً' }, OVR) });
  const st = (H.db.prepare('SELECT status FROM operations WHERE code=?').get('OP-RR') || {}).status;
  N.ok(r.status === 200 && String(st) === 'مقفلة مالياً', 'النقلة اتقفلت ماليًا من المسار الحقيقي', r.status + '/' + st + ' ' + String((r.json && r.json.error) || '').slice(0, 160));

  // الأساس النهائي بعد الإقفال: القفل بيجمّد النسب ويثبت الكميات، فالرقم الصحيح هو اللي بعد القفل
  const spAfter = TS.splitOf(TS.computedOp('OP-RR'));
  const DIESEL2 = Math.round((Number(spAfter.dizel_take) + Number.EPSILON) * 100) / 100;
  const EXPECT2 = Math.round((DIESEL2 * 5 / 100 + Number.EPSILON) * 100) / 100;
  const ens = H.db.prepare("SELECT * FROM wallet_entries WHERE ref_type='عائد إحالة' AND ref_code='OP-RR'").all();
  N.ok(ens.length === 1, 'القفل ولّد حركة عائد إحالة واحدة على النقلة', JSON.stringify(ens.map((e) => [e.id, e.amount])));
  N.ok(ens.length === 1 && Number(ens[0].amount) === EXPECT2, 'المبلغ = ٥٪ من صافي ديزل بعد الإقفال (' + DIESEL2 + ' × ٥٪ = ' + EXPECT2 + ')', ens.length ? ens[0].amount : null);
  const ow = H.db.prepare("SELECT * FROM wallet_accounts WHERE owner_type='owner' AND owner_code='OW-RR'").get();
  N.ok(!!ow && W.balance(ow.id) === EXPECT2, 'رصيد محفظة المستفيد = العائد (' + EXPECT2 + ')', ow && W.balance(ow.id));
  const gl = ens.length ? H.db.prepare("SELECT l.account_code, l.debit, l.credit, l.party_code FROM gl_lines l JOIN gl_entries e ON e.id=l.entry_id WHERE e.ref=?").all('WALLET-' + ens[0].id) : [];
  const dr = gl.find((l) => Number(l.debit) > 0), cr = gl.find((l) => Number(l.credit) > 0);
  N.ok(dr && dr.account_code === '4040' && cr && cr.account_code === '1170' && cr.party_code === 'OW-RR', 'القيد: مدين 4040 / دائن 1170 على الطرف', JSON.stringify(gl));

  // إعادة القفل (نفس الحالة) مش بتضاعف
  const r2 = await H.call('PUT', '/api/operations/OP-RR', { cookie: ck, body: Object.assign({ status: 'مقفلة مالياً' }, OVR) });
  const ens2 = H.db.prepare("SELECT COUNT(*) c FROM wallet_entries WHERE ref_type='عائد إحالة' AND ref_code='OP-RR'").get().c;
  N.ok(ens2 === 1 && W.balance(ow.id) === EXPECT2, 'إعادة القفل مش بتضاعف الحركة', JSON.stringify({ r2: r2.status, count: ens2, bal: W.balance(ow.id) }));

  N.done();
})().catch((e) => { console.error((e && e.stack) || e); process.exit(1); });
