"use strict";
// CLIENT-REQUEST-CHANGES — طلب تعديل مكتوب بعد التسعير/التعاقد
//   إنشاء على طلبه هو · الحقول الغريبة مرفوضة · القراءة بترجّع طلباته بس · طلب عميل تاني مش بيبان.
const H = require('./_wallet');
H.setup('reqchange');
const D = require('../db');
const PO = require('../portal');
const { ok, done, caller, people } = H;

(async () => {
  const U = people(D, [['a', 'PT-RC-A', 'portal', 'rc-a'], ['b', 'PT-RC-B', 'portal', 'rc-b']]);
  const call = caller(PO);
  const t = D.now();
  const mk = (code, client) => D.db.prepare('INSERT INTO offers(code,client,from_place,to_place,status,created_at) VALUES(?,?,?,?,?,?)').run(code, client, 'القاهرة', 'أسيوط', 'تم التسعير', t);
  mk('OF-RC-A', 'PT-RC-A'); mk('OF-RC-B', 'PT-RC-B');

  const made = await call(['portal', 'request-changes'], 'POST', U.a, { code: 'OF-RC-A', changes: { to_place: 'أسوان', tons: 25 }, reason: 'غيّرت الوجهة' });
  ok('الإنشاء رد ٢٠٠', made.status === 200 && made.payload.row && made.payload.row.id, JSON.stringify(made.payload || made.error));
  ok('الحالة بانتظار الموافقة', made.payload.row.status === 'بانتظار الموافقة', JSON.stringify(made.payload.row && made.payload.row.status));
  ok('حقل غريب ⇒ ٤٠٠', (await call(['portal', 'request-changes'], 'POST', U.a, { code: 'OF-RC-A', changes: { price: 1 } })).status === 400);
  ok('طلب مش بتاعه ⇒ ٤٠٣ أو ٤٠٤', [403, 404].includes((await call(['portal', 'request-changes'], 'POST', U.a, { code: 'OF-RC-B', changes: { tons: 10 }, reason: 'محاولة' })).status));
  const mine = await call(['portal', 'request-changes'], 'GET', U.a);
  ok('القراءة بترجّع طلبه', (mine.payload.rows || []).length === 1 && mine.payload.rows[0].code === 'OF-RC-A', JSON.stringify(mine.payload));
  const others = await call(['portal', 'request-changes'], 'GET', U.b);
  ok('عميل تاني مش شايف طلبه', (others.payload.rows || []).length === 0, JSON.stringify(others.payload));
  done('CLIENT-REQUEST-CHANGES');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
