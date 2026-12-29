"use strict";
// CLIENT-WALLET على حساب الفحص CD-014 — الشحن المعلّق والحركة والاسترجاع
//   (الشحن التجريبي المعلّق مش رصيد · الاسترجاع مايزيدش عن المتاح · حركة واحدة لكل تغيير ·
//    الإلغاء والرفض مايسيبوش أثر · الاعتماد بيخصم من الأقدم)
const H = require('./_wallet');
H.setup('cd014');
const D = require('../db');
const PO = require('../portal');
const { ok, done, caller, people } = H;

(async () => {
  const U = people(D, [['a', 'CD-014', 'portal', 'cd014'], ['acc', null, 'acc_mgr', 'cd014-acc'], ['admin', null, 'admin', 'cd014-admin']]);
  const call = caller(PO);
  const bal = async () => (await call(['portal', 'wallet'], 'GET', U.a)).payload.available;

  console.log('== ١) شحن تجريبي معلّق: مش رصيد ==');
  const top = await call(['portal', 'wallet', 'topup'], 'POST', U.a, { amount: 2500, method: 'إنستاباي', ref_no: 'TEST-CD014-1', idem: 'cd14-1' });
  ok('الطلب معلّق', top.status === 200 && top.payload.topup.status === 'بانتظار التأكيد', JSON.stringify(top.payload && top.payload.topup));
  ok('المتاح صفر', (await bal()) === 0, await bal());
  const v1 = await call(['portal', 'wallet'], 'GET', U.a);
  ok('المعلّق معروض للمعلومة', v1.payload.pending_topup === 2500, JSON.stringify(v1.payload.pending_topup));
  ok('مفيش حركة', (v1.payload.moves || []).length === 0);

  console.log('== ٢) إلغاء الطلب المعلّق مايسيبش أثر ==');
  const cx = await call(['portal', 'wallet', 'topup', String(top.payload.topup.id), 'cancel'], 'POST', U.a, {});
  ok('الإلغاء ٢٠٠', cx.status === 200 && cx.payload.status === 'ملغي', JSON.stringify(cx.payload || cx.error));
  ok('المتاح لسه صفر', (await bal()) === 0);
  ok('ولا حركة اتسجلت', D.db.prepare('SELECT COUNT(*) c FROM wallet_moves WHERE party_code=?').get('CD-014').c === 0);

  console.log('== ٣) شحن مؤكد + استرجاع ==');
  const t2 = await call(['portal', 'wallet', 'topup'], 'POST', U.a, { amount: 3000, method: 'كاش' });
  await call(['fin', 'wallet', 'topup', String(t2.payload.topup.id), 'confirm'], 'POST', U.acc, {});
  ok('المتاح ٣٠٠٠', (await bal()) === 3000, await bal());
  const over = await call(['portal', 'wallet', 'refund'], 'POST', U.a, { amount: 4000 });
  ok('استرجاع أكبر من المتاح ⇒ ٤٠٠', over.status === 400, JSON.stringify(over.error));
  const rf = await call(['portal', 'wallet', 'refund'], 'POST', U.a, { amount: 1200, reason: 'تجربة', channel: 'كاش' });
  ok('طلب الاسترجاع معلّق', rf.status === 200 && rf.payload.refund.status === 'بانتظار الاعتماد', JSON.stringify(rf.payload && rf.payload.refund));
  ok('المتاح ما اتغيّرش قبل الاعتماد', (await bal()) === 3000);
  const ap = await call(['fin', 'wallet', 'refund', String(rf.payload.refund.id), 'approve'], 'POST', U.admin, {});
  ok('الاعتماد ٢٠٠', ap.status === 200 && ap.payload.status === 'تم الاسترجاع', JSON.stringify(ap.payload || ap.error));
  ok('المتاح ١٨٠٠', (await bal()) === 1800, await bal());

  console.log('== ٤) الحركة: صف واحد لكل تغيير ==');
  const mv = D.db.prepare('SELECT kind,direction,amount FROM wallet_moves WHERE party_code=? ORDER BY id').all('CD-014');
  ok('حركتين بس (شحن + استرجاع)', mv.length === 2, JSON.stringify(mv));
  ok('الشحن دخول ٣٠٠٠', mv[0].direction === 'in' && mv[0].amount === 3000, JSON.stringify(mv[0]));
  ok('الاسترجاع خروج ١٢٠٠', mv[1].direction === 'out' && mv[1].amount === 1200, JSON.stringify(mv[1]));
  ok('الرصيد مطابق للحركة (٣٠٠٠ − ١٢٠٠)', (await bal()) === 1800);

  done('CLIENT-WALLET (CD-014)');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
