'use strict';
// UI-207 — صفحة المشاركة العامة (public/share.html) بتطلب GET /api/share/<tok>، ومفيش مسار عام كده.
//   الفحص سلوكي: سيرفر حقيقي على منفذ، وطلب مجهول (بدون كوكي) على نفس المسار اللي الصفحة بتناديه.
//   المطلوب: المسار يرد 200 ببيانات المشاركة لزائر مش مسجل — أو على الأقل يرد رد مفهوم مالوش علاقة بالدخول.
const http = require('node:http');
const U = require('./_uiharness.js'); U.makeEnv('ui207');
require('../db'); const { server } = require('../server');
let pass = 0, bad = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n + (x ? '  [' + x + ']' : '')); } else { bad++; console.log('  FAIL ' + n + (x ? '  [' + x + ']' : '')); } };
function get(port, p) {
  return new Promise((resolve) => {
    const rq = http.request({ host: '127.0.0.1', port, path: p, method: 'GET', headers: { 'x-requested-with': 'app' } }, (rs) => {
      const c = []; rs.on('data', x => c.push(x)); rs.on('end', () => resolve({ status: rs.statusCode, body: Buffer.concat(c).toString().slice(0, 200) }));
    });
    rq.on('error', e => resolve({ status: 0, body: String(e.message) })); rq.end();
  });
}
(async () => {
  // ٣١ ديسمبر ٢٠٢٦: الفحص كان بيبعت توكن وهمي قصير (testtoken123) ويستنى ٢٠٠ — والتوكنات
  //   الحقيقية ٤٣ حرف، فالمسار بيرد ٤٠٤ «الرابط غير صالح» وده سلوك صح مش عيب. الفحص بقى
  //   بيعمل توكن حقيقي من نفس الكود (sharelink.create) ويطلب بيه كزائر مش مسجل.
  const D = require('../db'); const SL = require('../sharelink');
  try { D.db.prepare("INSERT INTO operations(code,offer,status,start_date,created_at) VALUES('OP-SHR1','OF-SHR1','تم التسليم','2026-12-01',?)").run(D.now()); } catch (e) {}
  try { D.db.prepare("INSERT INTO offers(code,client,status) VALUES('OF-SHR1','CL-SHR1','تم الاتفاق')").run(); } catch (e) {}
  const made = SL.create('OP-SHR1', { username: 'ui207' });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const r = await get(port, '/api/share/' + made.token);
  ok('GET /api/share/<tok> بيرد لزائر مش مسجل بتوكن حقيقي (مش 401/404)', r.status === 200, 'status=' + r.status + ' body=' + r.body.slice(0, 80));
  ok('مش بيرمي على تسجيل الدخول', !/سجّل الدخول|تسجيل الدخول|unauth/i.test(r.body), r.body.slice(0, 80));
  const badTok = await get(port, '/api/share/' + 'x'.repeat(43));
  ok('توكن مش موجود ⇒ ٤٠٤ برد مفهوم مش دعوة دخول', badTok.status === 404 && !/سجّل الدخول|تسجيل الدخول/i.test(badTok.body), 'status=' + badTok.status);
  try { server.close(); } catch (e) { }
  console.log('\nنجح ' + pass + ' · فشل ' + bad);
  if (pass + bad === 0) { console.log('صفر فحوص = دليل غير صالح'); process.exit(1); }
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL ' + (e && e.message)); process.exit(1); });
