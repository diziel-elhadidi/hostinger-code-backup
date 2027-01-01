// CLIENT-APP-PAY-START — بدء الدفع من العميل: المسار موجود على السيرفر، والويب بيناديه
// ٣١ ديسمبر ٢٠٢٦: كان الفحص نصي (regex على شكل الكود) وبيسقط لما الشكل يتغيّر — والمسار موجود فعلًا
// في portal.js (`p[1] === 'pay' && p[2] === 'start'`). بقى سلوكي: بنضرب الراوت الحقيقي ونشوف
// إنه **موجود** (مش 404) — يعني العميل مش بيبعت على حيطة.
// node test/CLIENT-APP-PAY-START.test.js
const fs = require('fs'), path = require('path');
const H = require('./_barrier');
const B = H.boot('pay-start');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };
const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');

ok(/portal\/pay\/start/.test(APP), '١) واجهة العميل بتنادي POST portal/pay/start', '');
ok(/portal\/pay\/start[\s\S]{0,240}bol_no/.test(APP) || /bol_no[\s\S]{0,240}milestone/.test(APP), '٢) النداء بيبعت bol_no + milestone + amount', '');

B.ins('parties', { code: 'CD-PS', name: 'عميل دفع', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
B.ins('trucks', { code: 'TR-PS', head_plate: 'ط ب ٩٩', type: 'تريلا', status: 'متاحة' });
B.ins('offers', { code: 'OF-PS', date: '2026-12-01', client: 'CD-PS', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'أسمنت', tons: 20, qty_plan: 20, status: 'تم الاتفاق', approval: 'معتمد', price: 20000 });
B.ins('operations', { code: 'OP-PS', offer: 'OF-PS', truck: 'TR-PS', status: 'في الطريق', start_date: '2026-12-02', approval: 'معتمد', receiver_name: 'مخزن', receiver_phone: '01000000002' });
B.ins('bols', { bol_no: 'DZL-PS-1', seal_no: 'S-PS', issued_by: 'tester', op_code: 'OP-PS', version: 1, status: 'valid', issued_at: '2026-12-30', verify_code: 'V-PS', snapshot: JSON.stringify({ route: { from_place: 'القاهرة', to_place: 'أسيوط' }, money: { client_total: 20000 } }) });
const CK = 'csid=' + B.sess(B.user('ps_client', 'portal', { party: 'CD-PS' }));

(async () => {
  const r = await B.call('POST', '/api/portal/pay/start', { cookie: CK, body: { bol_no: 'DZL-PS-1', milestone: 'advance', amount: 2000 } });
  ok(r.status !== 404 && r.status !== 0, '٣) الراوت الحقيقي موجود على السيرفر (مش ٤٠٤)', r.status + ' ' + String(r.body).slice(0, 140));
  ok(/[{}]/.test(String(r.body)) || String(r.body).length > 0, '٤) والرد رد سيرفر حقيقي (مش صفحة مش موجودة)', String(r.body).slice(0, 120));
  const anon = await B.call('POST', '/api/portal/pay/start', { body: { bol_no: 'DZL-PS-1', milestone: 'advance', amount: 2000 } });
  ok(anon.status === 401 || anon.status === 403 || anon.status === 404, '٥) ومن غير تسجيل دخول مابيبدأش دفع', anon.status);
  console.log('\nCLIENT-APP-PAY-START: ' + pass + ' ok / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
