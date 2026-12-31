'use strict';
// ============================================================================
// CLIENT-WALLET-TOPUP — شحن المحفظة
//
//   - العميل بيطلب الشحن (مبلغ + طريقة + مرجع العملية) — **مفيش رصيد بيتحرك**.
//   - الحسابات/الأدمن بس هي اللي تأكد وصول الفلوس، وبعدها بس الرصيد يزيد.
//   - طلب مرفوض أو ملغي ما بيدخلش رصيد.
//   - نفس الطلب بنفس مفتاح التكرار (idem) مايتسجلش مرتين.
//   - كل خطوة ليها صف تدقيق.
//
// التشغيل: node test/client-wallet-topup.test.js
// ============================================================================
const H = require('./_wallet');
H.setup('topup');
const D = require('../db');
const PO = require('../portal');
const CW = require('../clientwallet');
const { ok, done, caller, people } = H;

(async () => {
  const U = people(D, [
    ['a', 'PT-TOP-A', 'portal', 'top-a'],
    ['b', 'PT-TOP-B', 'portal', 'top-b'],
    ['fin', null, 'acc_mgr', 'top-fin'],
    ['ops', null, 'operations', 'top-ops'],
  ]);
  const call = caller(PO);
  const bal = async (who) => (await call(['portal', 'wallet'], 'GET', who)).payload.available;

  console.log('== ١) رفض المدخلات الناقصة ==');
  ok('مبلغ صفر ⇒ ٤٠٠', (await call(['portal', 'wallet', 'topup'], 'POST', U.a, { amount: 0, method: 'كاش' })).status === 400);
  ok('طريقة مش في القايمة ⇒ ٤٠٠', (await call(['portal', 'wallet', 'topup'], 'POST', U.a, { amount: 500, method: 'شيك' })).status === 400);
  const noRef = await call(['portal', 'wallet', 'topup'], 'POST', U.a, { amount: 500, method: 'إنستاباي' });
  ok('إنستاباي بلا مرجع ⇒ ٤٠٠', noRef.status === 400 && /مرجع|رقم العملية/.test(noRef.error || ''), JSON.stringify(noRef));

  console.log('== ٢) طلب سليم: معلّق ومفيش رصيد ==');
  const r1 = await call(['portal', 'wallet', 'topup'], 'POST', U.a, { amount: 1500, method: 'إنستاباي', ref_no: 'TRX-900', idem: 'k1' });
  ok('الطلب اتسجل معلّق', r1.status === 200 && r1.payload.topup.status === 'بانتظار التأكيد', JSON.stringify(r1.payload && r1.payload.topup));
  ok('الرصيد لسه صفر', (await bal(U.a)) === 0);
  const dup = await call(['portal', 'wallet', 'topup'], 'POST', U.a, { amount: 1500, method: 'إنستاباي', ref_no: 'TRX-900', idem: 'k1' });
  ok('نفس المفتاح ⇒ نفس الطلب مش طلب تاني', dup.status === 200 && dup.payload.duplicate === true && dup.payload.topup.id === r1.payload.topup.id, JSON.stringify(dup.payload));
  ok('صف واحد بس في الجدول', D.db.prepare('SELECT COUNT(*) c FROM wallet_topups WHERE party_code=?').get('PT-TOP-A').c === 1);

  console.log('== ٣) العميل مش بيعتمد لنفسه ==');
  const self = await call(['fin', 'wallet', 'topup', String(r1.payload.topup.id), 'confirm'], 'POST', U.a, {});
  ok('العميل على مسار الحسابات ⇒ ٤٠٣', self.status === 403, JSON.stringify(self));
  ok('التشغيل (operations) ⇒ ٤٠٣', (await call(['fin', 'wallet', 'topup', String(r1.payload.topup.id), 'confirm'], 'POST', U.ops, {})).status === 403);

  console.log('== ٤) تأكيد الحسابات ==');
  const cf = await call(['fin', 'wallet', 'topup', String(r1.payload.topup.id), 'confirm'], 'POST', U.fin, { note: 'وصلت على الحساب' });
  ok('التأكيد رد ٢٠٠ ومؤكد', cf.status === 200 && cf.payload.status === 'مؤكد', JSON.stringify(cf.payload || cf.error));
  ok('الرصيد بقى ١٥٠٠', (await bal(U.a)) === 1500, await bal(U.a));
  ok('حركة دخول واحدة', D.db.prepare("SELECT COUNT(*) c FROM wallet_moves WHERE party_code=? AND direction='in'").get('PT-TOP-A').c === 1);
  const again = await call(['fin', 'wallet', 'topup', String(r1.payload.topup.id), 'confirm'], 'POST', U.fin, {});
  ok('تأكيد تاني ⇒ ٤٠٠ (مفيش شحن مرتين)', again.status === 400, JSON.stringify(again));
  ok('والرصيد ما اتضاعفش', (await bal(U.a)) === 1500);

  console.log('== ٥) رفض طلب ==');
  const r2 = await call(['portal', 'wallet', 'topup'], 'POST', U.a, { amount: 900, method: 'تحويل بنكي', ref_no: 'BNK-22' });
  const rj = await call(['fin', 'wallet', 'topup', String(r2.payload.topup.id), 'reject'], 'POST', U.fin, { reason: 'مفيش تحويل بالرقم ده' });
  ok('الرفض رد ٢٠٠ ومرفوض', rj.status === 200 && rj.payload.status === 'مرفوض', JSON.stringify(rj.payload || rj.error));
  ok('الرصيد ما زادش', (await bal(U.a)) === 1500);

  console.log('== ٦) إلغاء العميل لطلبه ==');
  const r3 = await call(['portal', 'wallet', 'topup'], 'POST', U.a, { amount: 300, method: 'كاش' });
  const cx = await call(['portal', 'wallet', 'topup', String(r3.payload.topup.id), 'cancel'], 'POST', U.a, {});
  ok('الإلغاء رد ٢٠٠ وملغي', cx.status === 200 && cx.payload.status === 'ملغي', JSON.stringify(cx.payload || cx.error));
  const other = await call(['portal', 'wallet', 'topup'], 'POST', U.b, { amount: 100, method: 'كاش' });
  const steal = await call(['portal', 'wallet', 'topup', String(other.payload.topup.id), 'cancel'], 'POST', U.a, {});
  ok('إلغاء طلب عميل تاني ⇒ ٤٠٤', steal.status === 404, JSON.stringify(steal));

  console.log('== ٧) كاش بلا مرجع مقبول ==');
  const cash = await call(['portal', 'wallet', 'topup'], 'POST', U.a, { amount: 250, method: 'كاش' });
  ok('كاش اتقبل', cash.status === 200, JSON.stringify(cash.payload || cash.error));

  console.log('== ٨) التدقيق ==');
  const acts = D.db.prepare("SELECT action FROM audit WHERE action LIKE 'wallet_topup%' ORDER BY id").all().map((r) => r.action);
  ok('تدقيق الطلب والتأكيد والرفض والإلغاء موجود', ['wallet_topup_request', 'wallet_topup_confirm', 'wallet_topup_reject', 'wallet_topup_cancel'].every((a) => acts.includes(a)), JSON.stringify(acts));

  done('CLIENT-WALLET-TOPUP');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
