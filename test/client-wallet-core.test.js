'use strict';
// ============================================================================
// CLIENT-WALLET-CORE — محفظة العميل: الرصيد والحركة
//
//   - الرصيد من مصدر واحد بس: client_credits (نفس اللي الفواتير بتستخدمه). مفيش رصيد تاني.
//   - اللي مش «رصيد» (رد مطلوب / مستخدم) مش داخل في المتاح.
//   - رصيد عميل تاني ما يظهرش.
//   - طلبات الشحن المعلّقة بتتعرض للمعلومة ومش بتتحسب رصيد.
//   - الائتمان معلومة بس: حد الطرف ما بيدخلش في المتاح (ديزل مش بتموّل).
//   - كل حركة لها صف واحد في wallet_moves — مفيش رقم بيتحسب من مكان تاني.
//
// التشغيل: node test/client-wallet-core.test.js
// ============================================================================
const H = require('./_wallet');
H.setup('core');
const D = require('../db');
const PO = require('../portal');
const CW = require('../clientwallet');
const { ok, done, caller, people } = H;

(async () => {
  const U = people(D, [
    ['a', 'PT-WAL-A', 'portal', 'wal-a'],
    ['b', 'PT-WAL-B', 'portal', 'wal-b'],
    ['fin', null, 'acc_mgr', 'wal-fin'],
  ]);
  const call = caller(PO);

  console.log('== ١) محفظة فاضية ==');
  const w0 = await call(['portal', 'wallet'], 'GET', U.a);
  ok('المسار بيرد ٢٠٠', w0.status === 200, JSON.stringify(w0));
  ok('العملة جنيه', w0.payload && w0.payload.currency === 'جنيه', w0.payload && w0.payload.currency);
  ok('الرصيد صفر والحركة فاضية', w0.payload && w0.payload.available === 0 && Array.isArray(w0.payload.moves) && w0.payload.moves.length === 0, JSON.stringify(w0.payload));

  console.log('== ٢) الرصيد من client_credits ==');
  const t = D.now();
  D.db.prepare('INSERT INTO client_credits(party_code,currency,amount,remaining,refund_state,source,at,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run('PT-WAL-A', 'جنيه', 1200, 1200, 'رصيد', 'شحن محفظة', t, t);
  const w1 = await call(['portal', 'wallet'], 'GET', U.a);
  ok('المتاح ١٢٠٠', w1.payload && w1.payload.available === 1200, JSON.stringify(w1.payload && w1.payload.available));

  console.log('== ٣) «رد مطلوب» مش رصيد متاح ==');
  D.db.prepare('INSERT INTO client_credits(party_code,currency,amount,remaining,refund_state,source,at,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run('PT-WAL-A', 'جنيه', 7000, 0, 'رد مطلوب', 'دفعة زيادة', t, t);
  const w2 = await call(['portal', 'wallet'], 'GET', U.a);
  ok('المتاح فضل ١٢٠٠ (الـ٧٠٠٠ رد مطلوب مش متاح)', w2.payload && w2.payload.available === 1200, JSON.stringify(w2.payload && w2.payload.available));

  console.log('== ٤) رصيد عميل تاني ما يظهرش ==');
  D.db.prepare('INSERT INTO client_credits(party_code,currency,amount,remaining,refund_state,source,at,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run('PT-WAL-B', 'جنيه', 500, 500, 'رصيد', 'شحن محفظة', t, t);
  const wb = await call(['portal', 'wallet'], 'GET', U.b);
  ok('عميل ب يشوف ٥٠٠ بس', wb.payload && wb.payload.available === 500, JSON.stringify(wb.payload && wb.payload.available));
  const wa = await call(['portal', 'wallet'], 'GET', U.a);
  ok('عميل أ لسه ١٢٠٠ (مش متأثر برصيد ب)', wa.payload && wa.payload.available === 1200, JSON.stringify(wa.payload && wa.payload.available));

  console.log('== ٥) الشحن المعلّق معلومة مش رصيد ==');
  const req = await call(['portal', 'wallet', 'topup'], 'POST', U.a, { amount: 800, method: 'إنستاباي', ref_no: 'TRX-1' });
  ok('طلب الشحن اتقبل', req.status === 200 && req.payload && req.payload.ok === true, JSON.stringify(req));
  const w3 = await call(['portal', 'wallet'], 'GET', U.a);
  ok('المتاح لسه ١٢٠٠', w3.payload && w3.payload.available === 1200, JSON.stringify(w3.payload && w3.payload.available));
  ok('والمعلّق ٨٠٠', w3.payload && w3.payload.pending_topup === 800, JSON.stringify(w3.payload && w3.payload.pending_topup));

  console.log('== ٦) الائتمان معلومة بس ==');
  D.db.prepare('UPDATE parties SET credit_limit=? WHERE code=?').run(50000, 'PT-WAL-A');
  const w4 = await call(['portal', 'wallet'], 'GET', U.a);
  ok('الحد بيظهر ٥٠٠٠٠', w4.payload && w4.payload.credit_limit === 50000, JSON.stringify(w4.payload && w4.payload.credit_limit));
  ok('والمتاح ما زادش بيه', w4.payload && w4.payload.available === 1200, JSON.stringify(w4.payload && w4.payload.available));

  console.log('== ٧) الحركة: صف واحد لكل تغيير ==');
  const mv = CW.moves('PT-WAL-A');
  ok('مفيش حركة قبل أي تنفيذ', mv.length === 0, JSON.stringify(mv));
  CW.topupDecide(U.fin, req.payload.topup.id, true, 'وصلت');
  const w5 = await call(['portal', 'wallet'], 'GET', U.a);
  ok('المتاح بقى ٢٠٠٠', w5.payload && w5.payload.available === 2000, JSON.stringify(w5.payload && w5.payload.available));
  const mv2 = w5.payload && w5.payload.moves || [];
  ok('حركة واحدة للشحن', mv2.length === 1 && mv2[0].kind === 'شحن محفظة' && mv2[0].amount === 800 && mv2[0].direction === 'in', JSON.stringify(mv2));

  console.log('== ٨) علامة المحفظة في الرئيسية ==');
  const tab = CW.tab('PT-WAL-A');
  ok('التاب متاح وبيعرض الرصيد', tab.available === true && tab.balance === 2000, JSON.stringify(tab));

  console.log('== ٩) حساب مش مربوط بطرف ==');
  D.db.prepare('INSERT INTO users(id,username,role,party,active,created_at) VALUES(?,?,?,?,?,?)').run(9999, 'wal-noparty', 'portal', null, 1, D.now());
  const np = await call(['portal', 'wallet'], 'GET', { id: 9999, username: 'wal-noparty', role: 'portal', party: null });
  ok('حساب بلا طرف ⇒ ٤٠٩ مش ٥٠٠', np.status === 409, JSON.stringify(np));

  done('CLIENT-WALLET-CORE');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
