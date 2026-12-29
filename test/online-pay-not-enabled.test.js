const H = require('./_wallet');
H.setup('payoff');
const D = require('../db');
const PO = require('../portal');
const { ok, done, caller, people } = H;
// عميل فحص + بوليصة صالحة بمستحق — نفس شكل بيانات العميل الحقيقي (من غير أي كتابة على عميل حقيقي)
function fixture(call, D, code, user) {
  const t = D.now();
  D.db.prepare('INSERT INTO offers(code,client,from_place,to_place,status,approval,created_at) VALUES(?,?,?,?,?,?,?)').run('OF-' + code, code, 'القاهرة', 'أسيوط', 'قيد التنفيذ', 'معتمد', t);
  D.db.prepare('INSERT INTO operations(code,offer,truck,status,created_at) VALUES(?,?,?,?,?)').run('OP-' + code, 'OF-' + code, 'T-' + code, 'جاري التنفيذ', t);
  D.db.prepare('INSERT INTO bols(bol_no,seal_no,verify_code,op_code,status,snapshot,issued_by,issued_at,version,is_test) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run('BOL-' + code, 'S-' + code, 'V-' + code, 'OP-' + code, 'valid', JSON.stringify({ money: { client_prevat: 10000, currency: 'جنيه' } }), 'qa', t, 1, 0);
}

(async () => {
  const U = people(D, [['a', 'CD-014', 'portal', 'cd014']]);
  const call = caller(PO);
  fixture(call, D, 'CD-014', U.a);

  console.log('== ١) الفلاج مقفول افتراضيًا ==');
  const st = D.getSettings() || {};
  ok('الإعداد client_pay_enabled مش مفعّل', !(st.client_pay_enabled === true || st.client_pay_enabled === 1 || st.client_pay_enabled === '1'), JSON.stringify(st.client_pay_enabled));

  console.log('== ٢) السيرفر بيرفض بدء الدفع بكود صريح ==');
  const r = await call(['portal', 'pay', 'start'], 'POST', U.a, { bol_no: 'BOL-CD-014', milestone: 'deposit', amount: 1000 });
  ok('بدء الدفع مرفوض ٤٠٩', r.status === 409, JSON.stringify({ s: r.status, e: r.error }));
  ok('وكود ONLINE_PAY_DISABLED', r.code === 'ONLINE_PAY_DISABLED', JSON.stringify(r.code));
  ok('مفيش لينك دفع اتكوّن', D.db.prepare('SELECT COUNT(*) c FROM bol_pay_links').get().c === 0, 'link created');
  ok('مفيش دفعة اتسجلت', D.db.prepare('SELECT COUNT(*) c FROM bol_payments').get().c === 0, 'payment created');

  console.log('== ٣) المستحقات بتقول للواجهة إن الدفع مقفول ==');
  const dues = await call(['portal', 'dues'], 'GET', U.a);
  ok('النداء ٢٠٠', dues.status === 200, JSON.stringify(dues.error));
  ok('enabled = false', dues.payload && dues.payload.enabled === false, JSON.stringify(dues.payload && dues.payload.enabled));
  ok('وفيه مستحق معروض', !!(dues.payload && (dues.payload.dues || []).length >= 1), JSON.stringify((dues.payload && dues.payload.dues || []).length));

  console.log('== ٤) الرئيسية بتعرض نفس الفلاج ==');
  const h = await call(['portal', 'home'], 'GET', U.a);
  ok('home.pay_online.enabled = false', !!(h.payload && h.payload.pay_online && h.payload.pay_online.enabled === false), JSON.stringify(h.payload && h.payload.pay_online));

  console.log('== ٥) لو الفلاج اتفتح من غير مزوّد: يفضل مقفول ==');
  D.setSetting('client_pay_enabled', true, 'admin');
  const r2 = await call(['portal', 'pay', 'start'], 'POST', U.a, { bol_no: 'BOL-CD-014', milestone: 'deposit', amount: 1000 });
  const links = D.db.prepare('SELECT COUNT(*) c FROM bol_pay_links').get().c;
  ok('بلا مزوّد: مفيش لينك دفع اتعمل والطلب مرفوض', links === 0 && r2.status !== 200, JSON.stringify({ s: r2.status, links, e: r2.error }));
  ok('وبلا أي حركة فلوس', D.db.prepare('SELECT COUNT(*) c FROM bol_payments').get().c === 0);
  D.setSetting('client_pay_enabled', false, 'admin');

  done('ONLINE-PAY-NOT-ENABLED');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
