const H = require('./_wallet');
H.setup('paystart');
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
  const U = people(D, [['a', 'CD-014', 'portal', 'cd014'], ['b', 'CD-015', 'portal', 'cd015']]);
  const call = caller(PO);
  fixture(call, D, 'CD-014', U.a);
  fixture(call, D, 'CD-015', U.b);
  D.setSetting('client_pay_enabled', true, 'admin');

  console.log('== ١) المبلغ بيتحسب على السيرفر ==');
  const zero = await call(['portal', 'pay', 'start'], 'POST', U.a, { bol_no: 'BOL-CD-014', milestone: 'deposit', amount: 0 });
  ok('مبلغ صفر ⇒ ٤٠٠', zero.status === 400, JSON.stringify(zero.error));
  const over = await call(['portal', 'pay', 'start'], 'POST', U.a, { bol_no: 'BOL-CD-014', milestone: 'deposit', amount: 999999 });
  ok('مبلغ أكبر من المتبقي ⇒ ٤٠٠', over.status === 400 && /المتبقي/.test(over.error || ''), JSON.stringify(over.error));
  const other = await call(['portal', 'pay', 'start'], 'POST', U.a, { bol_no: 'BOL-CD-015', milestone: 'deposit', amount: 1000 });
  ok('بوليصة عميل تاني ⇒ ٤٠٠ BOL_NOT_FOUND', other.status === 400, JSON.stringify({ s: other.status, e: other.error }));

  console.log('== ٢) الفلاج مقفول ⇒ مفيش لينك ولا حركة ==');
  D.setSetting('client_pay_enabled', false, 'admin');
  const before = D.db.prepare('SELECT COUNT(*) c FROM bol_pay_links').get().c;
  const blocked = await call(['portal', 'pay', 'start'], 'POST', U.a, { bol_no: 'BOL-CD-014', milestone: 'deposit', amount: 1000 });
  ok('مرفوض ٤٠٩ ONLINE_PAY_DISABLED', blocked.status === 409 && blocked.code === 'ONLINE_PAY_DISABLED', JSON.stringify({ s: blocked.status, c: blocked.code }));
  ok('مفيش لينك اتضاف', D.db.prepare('SELECT COUNT(*) c FROM bol_pay_links').get().c === before);
  ok('مفيش دفعة اتسجلت على البوليصة', D.db.prepare("SELECT COUNT(*) c FROM bol_payments WHERE bol_id IS NOT NULL").get().c === 0);

  console.log('== ٣) حساب فحص بس: الحساب التاني مش بيتأثر ==');
  const otherDues = await call(['portal', 'dues'], 'GET', U.b);
  ok('حساب ب شايف بوليصة نفسه بس', otherDues.status === 200 && (otherDues.payload.dues || []).every((x) => x.bol_no === 'BOL-CD-015'), JSON.stringify((otherDues.payload.dues || []).map((x) => x.bol_no)));
  D.setSetting('client_pay_enabled', false, 'admin');

  done('CLIENT-APP-PAY-START');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
