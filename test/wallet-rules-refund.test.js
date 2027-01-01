'use strict';
// ============================================================================
// WALLET-RULES-REFUND — قواعد الاسترجاع (قرار محمد ٢٩ ديسمبر ٢٠٢٦ عبر main)
//
//   - الاسترجاع بيرجع على **نفس القناة** اللي دخل منها الرصيد.
//   - اللي دخل من أكتر من قناة مايتسحبش في طلب واحد — يتقسم.
//   - يعتمده محمد أو الأدمن بس.
//   - حد الـ٥٠٠٠ («رد مطلوب») مش حد للمحفظة: ٧٠٠٠ دخلت شحن تخرج استرجاع عادي.
//
// التشغيل: node test/wallet-rules-refund.test.js
// ============================================================================
const H = require('./_wallet');
H.setup('rules-refund');
const D = require('../db');
const PO = require('../portal');
const CW = require('../clientwallet');
const RULES = require('../walletrules');
const { ok, done, caller, people } = H;

(async () => {
  const U = people(D, [
    ['a', 'PT-RR-A', 'portal', 'rr-a'],
    ['acc', null, 'acc_mgr', 'rr-acc'],
    ['admin', null, 'admin', 'rr-admin'],
    ['fin', null, 'fin_mgr', 'rr-fin'],
  ]);
  const call = caller(PO);
  const bal = async () => (await call(['portal', 'wallet'], 'GET', U.a)).payload.available;
  // شحن + تأكيد الحسابات
  const top = async (amount, method, ref) => {
    const r = await call(['portal', 'wallet', 'topup'], 'POST', U.a, { amount, method, ref_no: ref });
    await call(['fin', 'wallet', 'topup', String(r.payload.topup.id), 'confirm'], 'POST', U.acc, {});
    return r.payload.topup.id;
  };

  console.log('== ١) القاعدة ==');
  ok('نفس القناة مفعّلة', RULES.refundSameChannel() === true);
  ok('الاعتماد لمحمد/الأدمن بس', JSON.stringify(RULES.refundRoles()) === JSON.stringify(['admin']), JSON.stringify(RULES.refundRoles()));

  console.log('== ٢) شحنتين من قناتين ==');
  await top(3000, 'إنستاباي', 'IN-1');
  await top(2000, 'كاش');
  ok('الرصيد ٥٠٠٠', (await bal()) === 5000, await bal());

  console.log('== ٣) طلب على أكتر من قناة ⇒ مرفوض ==');
  const mixed = await call(['portal', 'wallet', 'refund'], 'POST', U.a, { amount: 4000, reason: 'مختلط' });
  const mixedAp = await call(['fin', 'wallet', 'refund', String(mixed.payload.refund.id), 'approve'], 'POST', U.admin, {});
  ok('اعتماد مبلغ من قناتين ⇒ ٤٠٠ برسالة القناة', mixedAp.status === 400 && /قناة/.test(mixedAp.error || ''), JSON.stringify(mixedAp.error));
  ok('والرصيد ما اتغيّرش', (await bal()) === 5000);

  console.log('== ٤) طلب بقناة غلط ⇒ مرفوض ==');
  const wrong = await call(['portal', 'wallet', 'refund'], 'POST', U.a, { amount: 1000, channel: 'تحويل بنكي' });
  const wrongAp = await call(['fin', 'wallet', 'refund', String(wrong.payload.refund.id), 'approve'], 'POST', U.admin, {});
  ok('قناة مش مطابقة لأول رصيد ⇒ ٤٠٠', wrongAp.status === 400 && /نفس القناة/.test(wrongAp.error || ''), JSON.stringify(wrongAp.error));

  console.log('== ٥) الاسترجاع على نفس القناة ==');
  const okr = await call(['portal', 'wallet', 'refund'], 'POST', U.a, { amount: 3000, channel: 'إنستاباي' });
  ok('اعتماد مدير مالي ⇒ ٤٠٣', (await call(['fin', 'wallet', 'refund', String(okr.payload.refund.id), 'approve'], 'POST', U.fin, {})).status === 403);
  const ap = await call(['fin', 'wallet', 'refund', String(okr.payload.refund.id), 'approve'], 'POST', U.admin, {});
  ok('الأدمن يعتمد', ap.status === 200 && ap.payload.status === 'تم الاسترجاع', JSON.stringify(ap.payload || ap.error));
  ok('القناة مسجلة على الطلب = إنستاباي', ap.payload.channel === 'إنستاباي', JSON.stringify(ap.payload.channel));
  ok('الرصيد بقى ٢٠٠٠', (await bal()) === 2000, await bal());

  console.log('== ٦) الـ٥٠٠٠ مش حد للمحفظة ==');
  // الـ٢٠٠٠ الباقيين دخلوا كاش — نستردهم على قناتهم الأول، وبعدها ٧٠٠٠ تحويل بنكي في طلب واحد
  const c2 = await call(['portal', 'wallet', 'refund'], 'POST', U.a, { amount: 2000, channel: 'كاش' });
  const c2ap = await call(['fin', 'wallet', 'refund', String(c2.payload.refund.id), 'approve'], 'POST', U.admin, {});
  ok('استرجاع الكاش عدّى', c2ap.status === 200, JSON.stringify(c2ap.payload || c2ap.error));
  ok('الرصيد صفر', (await bal()) === 0, await bal());
  await top(7000, 'تحويل بنكي', 'BN-9');
  ok('دخل ٧٠٠٠ شحن ⇒ المتاح ٧٠٠٠ كله (مش «رد مطلوب»)', (await bal()) === 7000, await bal());
  const big = await call(['portal', 'wallet', 'refund'], 'POST', U.a, { amount: 7000, channel: 'تحويل بنكي' });
  const bigAp = await call(['fin', 'wallet', 'refund', String(big.payload.refund.id), 'approve'], 'POST', U.admin, {});
  ok('استرجاع ٧٠٠٠ عدّى عادي', bigAp.status === 200 && bigAp.payload.status === 'تم الاسترجاع', JSON.stringify(bigAp.payload || bigAp.error));
  ok('الرصيد فضل صفر', (await bal()) === 0, await bal());

  console.log('== ٧) الحركة ==');
  const mv = D.db.prepare("SELECT amount,refund_id FROM wallet_moves WHERE party_code=? AND kind='استرجاع من المحفظة'").all('PT-RR-A');
  ok('٣ حركات استرجاع بس (المرفوضين ما سجلوش حركة)', mv.length === 3, JSON.stringify(mv));

  done('WALLET-RULES-REFUND');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
