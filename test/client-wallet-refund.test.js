'use strict';
// ============================================================================
// CLIENT-WALLET-REFUND — استرجاع من المحفظة
//
//   - العميل بيطلب استرجاع من المتاح بس — مش أكتر.
//   - الطلب معلّق لحد اعتماد مالي (نفس أدوار اعتماد الفلوس) — العميل مايعتمدش لنفسه.
//   - الاعتماد بيخصم من الرصيد بنفس ترتيب الصرف (الأقدم الأول) وبيسجل حركة خروج.
//   - الرفض مايغيّرش الرصيد.
//   - لو المتاح نقص بين الطلب والاعتماد ⇒ ٤٠٠ ومفيش خصم جزء من المبلغ.
//
// التشغيل: node test/client-wallet-refund.test.js
// ============================================================================
const H = require('./_wallet');
H.setup('refund');
const D = require('../db');
const PO = require('../portal');
const { ok, done, caller, people } = H;

(async () => {
  const U = people(D, [
    ['a', 'PT-REF-A', 'portal', 'ref-a'],
    ['fin', null, 'admin', 'ref-admin'],       // محمد/الأدمن: اعتماد الاسترجاع
    ['mgr', null, 'fin_mgr', 'ref-finmgr'],    // مدير مالي: مش من أدوار اعتماد الاسترجاع
    ['acc', null, 'acc_mgr', 'ref-accmgr'],    // مدير حسابات: مش من أدوار اعتماد الاسترجاع
    ['exec', null, 'executive', 'ref-exec'],
  ]);
  const call = caller(PO);
  const t = D.now();
  const credit = (amount) => D.db.prepare('INSERT INTO client_credits(party_code,currency,amount,remaining,refund_state,source,at,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run('PT-REF-A', 'جنيه', amount, amount, 'رصيد', 'شحن محفظة', t, t);
  const bal = async () => (await call(['portal', 'wallet'], 'GET', U.a)).payload.available;

  credit(1000);
  credit(500);

  console.log('== ١) الطلب ==');
  ok('مبلغ صفر ⇒ ٤٠٠', (await call(['portal', 'wallet', 'refund'], 'POST', U.a, { amount: 0 })).status === 400);
  const over = await call(['portal', 'wallet', 'refund'], 'POST', U.a, { amount: 2000, reason: 'كل الفلوس' });
  ok('أكتر من المتاح ⇒ ٤٠٠', over.status === 400, JSON.stringify(over.error));
  const rq = await call(['portal', 'wallet', 'refund'], 'POST', U.a, { amount: 1200, reason: 'مش محتاج الرصيد', idem: 'rf1' });
  ok('طلب ١٢٠٠ اتسجل معلّق', rq.status === 200 && rq.payload.refund.status === 'بانتظار الاعتماد', JSON.stringify(rq.payload && rq.payload.refund));
  ok('الرصيد ما اتغيّرش', (await bal()) === 1500);
  const dup = await call(['portal', 'wallet', 'refund'], 'POST', U.a, { amount: 1200, idem: 'rf1' });
  ok('نفس المفتاح ⇒ نفس الطلب', dup.status === 200 && dup.payload.duplicate === true, JSON.stringify(dup.payload));

  console.log('== ٢) العميل مش بيعتمد لنفسه ==');
  ok('العميل على مسار الاعتماد ⇒ ٤٠٣', (await call(['fin', 'wallet', 'refund', String(rq.payload.refund.id), 'approve'], 'POST', U.a, {})).status === 403);
  ok('التنفيذي (executive) مش من أدوار الاعتماد ⇒ ٤٠٣', (await call(['fin', 'wallet', 'refund', String(rq.payload.refund.id), 'approve'], 'POST', U.exec, {})).status === 403);
  ok('مدير مالي ⇒ ٤٠٣ (الاسترجاع لمحمد/الأدمن)', (await call(['fin', 'wallet', 'refund', String(rq.payload.refund.id), 'approve'], 'POST', U.mgr, {})).status === 403);
  ok('مدير حسابات ⇒ ٤٠٣', (await call(['fin', 'wallet', 'refund', String(rq.payload.refund.id), 'approve'], 'POST', U.acc, {})).status === 403);

  console.log('== ٣) الاعتماد بيخصم ==');
  const ap = await call(['fin', 'wallet', 'refund', String(rq.payload.refund.id), 'approve'], 'POST', U.fin, { note: 'اتحول على حسابه' });
  ok('الاعتماد رد ٢٠٠', ap.status === 200 && ap.payload.status === 'تم الاسترجاع', JSON.stringify(ap.payload || ap.error));
  ok('الرصيد بقى ٣٠٠', (await bal()) === 300, await bal());
  const rows = D.db.prepare('SELECT amount,remaining,refund_state FROM client_credits WHERE party_code=? ORDER BY id').all('PT-REF-A');
  ok('الخصم من الأقدم الأول (١٠٠٠ اتصفّر، ٥٠٠ فضل ٣٠٠)', rows[0].remaining === 0 && rows[1].remaining === 300, JSON.stringify(rows));
  const mv = D.db.prepare("SELECT amount,direction FROM wallet_moves WHERE party_code=? AND kind='استرجاع من المحفظة'").all('PT-REF-A');
  ok('حركة خروج واحدة ١٢٠٠', mv.length === 1 && mv[0].amount === 1200 && mv[0].direction === 'out', JSON.stringify(mv));
  ok('اعتماد تاني ⇒ ٤٠٠', (await call(['fin', 'wallet', 'refund', String(rq.payload.refund.id), 'approve'], 'POST', U.fin, {})).status === 400);

  console.log('== ٤) الرفض ==');
  const rq2 = await call(['portal', 'wallet', 'refund'], 'POST', U.a, { amount: 200, reason: 'تجربة' });
  const rj = await call(['fin', 'wallet', 'refund', String(rq2.payload.refund.id), 'reject'], 'POST', U.fin, { reason: 'الرصيد محتاج تأكيد' });
  ok('الرفض رد ٢٠٠', rj.status === 200 && rj.payload.status === 'مرفوض', JSON.stringify(rj.payload || rj.error));
  ok('الرصيد ما اتغيّرش', (await bal()) === 300);

  console.log('== ٥) المتاح نقص قبل الاعتماد ==');
  const rq3 = await call(['portal', 'wallet', 'refund'], 'POST', U.a, { amount: 300 });
  // العميل صرف ٢٠٠ من المحفظة في نفس الوقت
  const t2 = D.now();
  D.db.prepare('UPDATE client_credits SET remaining=100 WHERE party_code=? AND remaining=300').run('PT-REF-A');
  const late = await call(['fin', 'wallet', 'refund', String(rq3.payload.refund.id), 'approve'], 'POST', U.fin, {});
  ok('اعتماد أكبر من المتاح ⇒ ٤٠٠', late.status === 400, JSON.stringify(late.error));
  const left = D.db.prepare('SELECT COALESCE(SUM(remaining),0) s FROM client_credits WHERE party_code=?').get('PT-REF-A').s;
  ok('ومفيش خصم جزء (الرصيد فضل ١٠٠)', left === 100, left);

  console.log('== ٦) قايمة الحسابات ==');
  const pend = await call(['fin', 'wallet'], 'GET', U.fin);
  ok('قايمة المعلّق بترد ٢٠٠', pend.status === 200 && Array.isArray(pend.payload.topups) && Array.isArray(pend.payload.refunds), JSON.stringify(pend.payload || pend.error));
  ok('العميل على قايمة الحسابات ⇒ ٤٠٣', (await call(['fin', 'wallet'], 'GET', U.a)).status === 403);

  done('CLIENT-WALLET-REFUND');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
