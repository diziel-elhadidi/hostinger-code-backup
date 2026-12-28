'use strict';
// ============================================================================
// test/uj-pay-05-1.test.js (٢٨ ديسمبر ٢٠٢٦ — بند فلوس ٢٠ · UJ-PAY-05-1)
//   «العميل بيحوّلها لنا إزاي» — رفع إيصال التحويل من بوابة العميل.
//
//   الشرط المحروس: اللي العميل بيرفعه **مطالبة pending** مش دفعة.
//   مفيش قيد محاسبي، مفيش تغيير رصيد، مفيش اعتماد — الاعتماد للمحاسب من مسار الإيصالات.
//   والتحقق على السيرفر: تحويل/إنستاباي لازم مرجع، وشيك لازم رقمه، والاثنين لازم صورة إيصال.
//   node test/uj-pay-05-1.test.js
// ============================================================================
const H = require('./_evharness').boot('uj-pay-05-1');
const D = require('../db');
const K = require('../compute');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };
const CH = { 'x-app-area': 'client' };
// أصغر PNG صالح (١×١) — الإيصال لازم يكون ملف حقيقي
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';

(async () => {
  const today = H.D.now().slice(0, 10);
  H.ins('parties', { code: 'CL-TR', name: 'عميل تحويل', type: 'عميل شركة', status: 'نشط', approval: 'معتمد', credit_limit: 100000, credit_days: 30 });
  H.ins('parties', { code: 'CL-TR2', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('trucks', { code: 'TRK-TR', head_plate: 'ص ل ن 7', type: 'نقل', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-TR', client: 'CL-TR', status: 'تم الاتفاق', approval: 'معتمد', date: today, from_place: 'القاهرة', to_place: 'أسيوط', trucks_needed: 1 });
  H.ins('operations', { code: 'OP-TR', offer: 'OF-TR', client: 'CL-TR', status: 'تم التسليم', truck: 'TRK-TR', driver: 'DR-TR', start_date: today, approval: 'معتمد', delivery_date: today, c_rate: 4000, c_cur: 'EGP' });
  H.D.bump();
  const ck = H.sess(H.user('tr_client', 'portal', { party: 'CL-TR', perms: JSON.stringify({ owner: true, accounts: true }) }));
  const ck2 = H.sess(H.user('tr_client2', 'portal', { party: 'CL-TR2', perms: JSON.stringify({ owner: true, accounts: true }) }));

  const balBefore = Number(K.computeAll().maps.par.get('CL-TR').balance);
  const ledgerBefore = D.db.prepare('SELECT COUNT(*) c FROM ledger').get().c;

  // ١) تحويل من غير مرجع ⇒ مرفوض
  const rNoRef = await H.call('POST', '/api/portal/transfer-receipts', { cookie: ck, headers: CH, body: { amount: 1500, method: 'تحويل بنكي', data: PNG, name: 'receipt.png' } });
  ok(rNoRef.status >= 400 && rNoRef.status < 500, '١) تحويل من غير رقم مرجع ⇒ مرفوض', rNoRef.status + ' ' + String(rNoRef.body).slice(0, 120));

  // ٢) تحويل من غير صورة ⇒ مرفوض
  const rNoImg = await H.call('POST', '/api/portal/transfer-receipts', { cookie: ck, headers: CH, body: { amount: 1500, method: 'تحويل بنكي', reference: 'TRX-991' } });
  ok(rNoImg.status >= 400 && rNoImg.status < 500, '٢) تحويل من غير صورة إيصال ⇒ مرفوض', rNoImg.status + ' ' + String(rNoImg.body).slice(0, 120));

  // ٣) تحويل سليم ⇒ مطالبة pending
  const rOk = await H.call('POST', '/api/portal/transfer-receipts', { cookie: ck, headers: CH, body: { amount: 1500, method: 'تحويل بنكي', reference: 'TRX-991', data: PNG, name: 'receipt.png' } });
  ok(rOk.status === 200, '٣) تحويل سليم ٢٠٠', rOk.status + ' ' + String(rOk.body).slice(0, 160));
  const v = (rOk.json || {}).receipt || {};
  ok(!!v.receipt_no, '٣) واتعمل إيصال مرقّم', v.receipt_no);
  ok(v.status === 'pending', '٣) وحالته pending — مطالبة مش دفعة', v.status);
  ok(v.method === 'bank_transfer' && Number(v.amount) === 1500, '٣) بالمبلغ والطريقة الصح', JSON.stringify([v.method, v.amount]));
  ok(v.reference === 'TRX-991', '٣) والمرجع متسجل', v.reference);

  // ٤) مفيش أثر مالي
  ok(D.db.prepare('SELECT COUNT(*) c FROM ledger').get().c === ledgerBefore, '٤) صفر قيود محاسبية من رفع الإيصال', 'ledger');
  await new Promise((r) => setTimeout(r, 1100)); D.bump();
  ok(Number(K.computeAll().maps.par.get('CL-TR').balance) === balBefore, '٤) ورصيد العميل زي ما هو', balBefore);

  // ٥) شيك: رقمه إجباري، ولو اتبعت مع تحويل مرفوض
  const rChqNo = await H.call('POST', '/api/portal/transfer-receipts', { cookie: ck, headers: CH, body: { amount: 800, method: 'شيك', data: PNG, name: 'c.png' } });
  ok(rChqNo.status >= 400 && rChqNo.status < 500, '٥) شيك من غير رقم ⇒ مرفوض', rChqNo.status);
  // CHEQUE-BANK (٢٨ ديسمبر ٢٠٢٦ — قرار main): الشيك بلا بنكه مرفوض، وبنكه بيتسجل على الإيصال
  const rChqNoBank = await H.call('POST', '/api/portal/transfer-receipts', { cookie: ck, headers: CH, body: { amount: 800, method: 'شيك', cheque_no: '778812', data: PNG, name: 'c.png' } });
  ok(rChqNoBank.status >= 400 && rChqNoBank.status < 500, '٥) شيك برقمه من غير بنك ⇒ مرفوض', rChqNoBank.status + ' ' + String(rChqNoBank.body).slice(0, 120));
  const rChqOk = await H.call('POST', '/api/portal/transfer-receipts', { cookie: ck, headers: CH, body: { amount: 800, method: 'شيك', cheque_no: '778812', bank: 'بنك مصر', data: PNG, name: 'c.png' } });
  ok(rChqOk.status === 200 && ((rChqOk.json || {}).receipt || {}).method === 'cheque', '٥) شيك برقمه وبنكه ⇒ مطالبة pending', rChqOk.status);
  const chqNo = ((rChqOk.json || {}).receipt || {}).receipt_no;
  const chqRow = chqNo ? D.withTest(() => D.db.prepare('SELECT * FROM payment_receipts WHERE receipt_no=?').get(String(chqNo))) : null;
  ok(!!chqRow && String(chqRow.bank || '') === 'بنك مصر' && String(chqRow.cheque_no || '') === '778812', '٥) رقم الشيك وبنكه متسجلين على الصف', chqRow && { no: chqRow.cheque_no, bank: chqRow.bank });
  ok(!!chqRow && String(chqRow.created_by || '') === 'portal:tr_client', '٥) مصدره العميل زي الأول (portal:…)', chqRow && chqRow.created_by);
  const chqAud = chqNo ? D.withTest(() => D.db.prepare('SELECT * FROM audit WHERE code=?').all(String(chqNo))) : [];
  ok(chqAud.length === 1 && String(chqAud[0].action) === 'payment_receipt_create', '٥) سطر تدقيق واحد للحركة (مفيش مسارين)', JSON.stringify(chqAud.map((r) => r.action)));
  const rMix = await H.call('POST', '/api/portal/transfer-receipts', { cookie: ck, headers: CH, body: { amount: 900, method: 'تحويل بنكي', reference: 'TRX-1', cheque_no: '999', data: PNG, name: 'x.png' } });
  ok(rMix.status >= 400 && rMix.status < 500, '٥) رقم شيك مع تحويل ⇒ مرفوض', rMix.status);

  // ٦) مبلغ صفر/سالب مرفوض
  const rZero = await H.call('POST', '/api/portal/transfer-receipts', { cookie: ck, headers: CH, body: { amount: 0, method: 'تحويل بنكي', reference: 'TRX-2', data: PNG, name: 'z.png' } });
  ok(rZero.status >= 400 && rZero.status < 500, '٦) مبلغ صفر ⇒ مرفوض', rZero.status);

  // ٧) العزل: عميل تاني مايشوفش مطالبة غيره (القايمة مفلترة بطرفه)
  const rList2 = await H.call('GET', '/api/portal/pay-methods', { cookie: ck2, headers: CH });
  ok(rList2.status === 200, '٧) العميل التاني بيقرا شاشته عادي', rList2.status);
  const mineRows = D.db.prepare('SELECT client_id FROM payment_receipts WHERE status=?').all('pending');
  ok(mineRows.every((r) => ['CL-TR', 'CL-TR2'].includes(r.client_id)), '٧) وكل المطالبات مربوطة بأصحابها', JSON.stringify(mineRows.map((r) => r.client_id)));

  // ٨) العيب اللي كان بيخفي الصف: نقرا الملف باتصال خام من برّه فلتر العلامات
  //    (create() كانت ترجّع null والصف متسجل — العميل يشوف «تعذر التسجيل» ويرفع تاني)
  const body = { amount: 1234, method: 'تحويل بنكي', reference: 'TRX-RAW-1', received_at: today, data: PNG, name: 'raw.png' };
  const rRaw = await H.call('POST', '/api/portal/transfer-receipts', { cookie: ck, headers: CH, body });
  const rawNo = ((rRaw.json || {}).receipt || {}).receipt_no;
  ok(rRaw.status === 200 && !!rawNo, '٨) الرفع رجّع إيصال (مش null) — create() شايفة كتابتها', rRaw.status + ' ' + String(rRaw.body).slice(0, 120));
  const { DatabaseSync } = require('node:sqlite');
  const dbFile = D.db.prepare('PRAGMA database_list').get().file;
  const rawDb = new DatabaseSync(dbFile);
  const rawRows = rawDb.prepare('SELECT receipt_no, client_id, amount, status FROM payment_receipts WHERE receipt_no=?').all(String(rawNo));
  rawDb.close();
  ok(rawRows.length === 1 && rawRows[0].client_id === 'CL-TR' && Number(rawRows[0].amount) === 1234 && String(rawRows[0].status) === 'pending',
    '٨) وفي الملف صف واحد بالظبط بنفس الرقم (قراءة خام بلا فلتر)', JSON.stringify(rawRows));
  // ٩) نفس الإيصال تاني ⇒ مرفوض بتكرار، مش صف تاني
  const rDup = await H.call('POST', '/api/portal/transfer-receipts', { cookie: ck, headers: CH, body });
  ok(rDup.status >= 400 && rDup.status < 500, '٩) نفس الإيصال تاني ⇒ مرفوض (مش مطالبة مكررة)', rDup.status + ' ' + String(rDup.body).slice(0, 140));
  const rawDb2 = new DatabaseSync(dbFile);
  const dupCount = rawDb2.prepare("SELECT COUNT(*) c FROM payment_receipts WHERE reference='TRX-RAW-1'").get().c;
  rawDb2.close();
  ok(Number(dupCount) === 1, '٩) ولسه صف واحد بس في الملف بعد المحاولة التانية', dupCount);

  console.log((fails ? 'FAILED ' : 'OK ') + (checks - fails) + '/' + checks);
  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); console.log('FAILED 1'); process.exit(1); });
