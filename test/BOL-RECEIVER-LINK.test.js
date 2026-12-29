'use strict';
// ============================================================================
// test/BOL-RECEIVER-LINK.test.js — البند: BOL-RECEIVER-LINK
//   قرار محمد ٢٩ ديسمبر ٢٠٢٦: لينك عام لنسخة المستلم، بينتهي أول ما صرف مستحقات
//   النقلة يتقفل، وسقف ٩٠ يوم، وكل فتح بيتسجل.
//   node test/BOL-RECEIVER-LINK.test.js
// ============================================================================
const N = require('./_named')('BOL-RECEIVER-LINK');
const D = N.boot();
const B = N.req('bol');
const R = N.req('bolrecv');
const db = D.db;

try {
  db.prepare("INSERT INTO operations(code,offer,truck,cargo,status,is_test) VALUES(?,?,?,?,?,?)").run('OP-RL-1', 'OF-RL', 'TRK-RL', 'حديد', 'في الطريق', 0);
  const bol = B.issue({ opCode: 'OP-RL-1', snapshot: { route: { from_place: 'القاهرة', to_place: 'أسوان' }, cargo: { desc: 'حديد', tons: 20 }, truck: { plate: 'TRK-RL' }, parties: { receiver: { name: 'مخازن النيل', phone: '0111' } }, money: { client_total: 52000, supplier_total: 47000, admin3: 1400 } }, isTest: true }, 'mohamed');

  // ١) التوليد: توكن عشوائي مربوط بالبوليصة والإصدار
  const link = R.create(bol.bol_no, 'ops.user');
  N.ok(/^[A-Za-z0-9_-]{32,}$/.test(link.token), '١) التوكن عشوائي طويل (مش قابل للتخمين)', String(link.token).slice(0, 8) + '…');
  N.ok(link.url === '/r/' + link.token, '٢) اللينك المختصر /r/<token>');
  N.ok(link.bol_no === bol.bol_no && link.version === 1, '٣) اللينك مربوط بالبوليصة وإصدارها');
  N.ok(Date.parse(link.expires_at) - Date.now() > 88 * 86400000, '٤) الصلاحية سقفها ٩٠ يوم');

  // ٢) شغال قبل القفل
  const ok = R.resolve(link.token);
  N.ok(ok.ok === true && ok.bol.bol_no === bol.bol_no, '٥) اللينك شغال قبل قفل الصرف');

  // ٣) الصفحة: نسخة المستلم بس، من غير إداري ولا سعر عميل ولا أزرار
  const pg = R.page(link.token, { headers: { 'user-agent': 'test-ua', 'x-forwarded-for': '203.0.113.9' }, socket: {} });
  N.ok(pg.status === 200, '٦) الصفحة بتفتح 200');
  N.ok(pg.html.includes('نسخة المستلم') && pg.html.includes('BOL-R-v1'), '٧) الصفحة فيها نسخة المستلم بكودها');
  N.ok(!pg.html.includes('إداري ٣٪') && !pg.html.includes('1400'), '٨) الإداري ٣٪ مش في الصفحة');
  N.ok(!pg.html.includes('52000') && !pg.html.includes('52,000'), '٩) إجمالي العميل مش في الصفحة');
  N.ok(!/<button/i.test(pg.html.replace(/<script[\s\S]*?<\/script>/g, '')), '١٠) مفيش أزرار تعديل/طباعة في الصفحة');

  // ٤) كل فتح متسجل (IP + جهاز + وقت)
  const opens = R.opensOf(link.token);
  N.ok(opens.length === 1 && opens[0].ip === '203.0.113.9' && opens[0].ua === 'test-ua', '١١) الفتح متسجل بالـIP والجهاز', JSON.stringify(opens[0]));

  // ٥) توكن غلط ⇒ 404
  N.ok(R.resolve('wrong-token-000000000000000000').reason === 'not_found', '١٢) توكن غلط ⇒ not_found');
  N.ok(R.page('wrong-token-000000000000000000', { headers: {} }).status === 404, '١٣) توكن غلط ⇒ صفحة 404');

  // ٦) قفل صرف المستحقات ⇒ اللينك يقع
  db.prepare("UPDATE operations SET status='مقفلة مالياً' WHERE code=?").run('OP-RL-1');
  N.ok(R.settlementLocked('OP-RL-1') === true, '١٤) النقلة بقت «مقفلة مالياً»');
  const locked = R.resolve(link.token);
  N.ok(locked.ok === false && locked.reason === 'settled', '١٥) بعد قفل الصرف اللينك بيقع (settled)', JSON.stringify(locked.reason));
  const lp = R.page(link.token, { headers: {} });
  N.ok(lp.status === 404 && lp.html.includes('انتهت صلاحية الرابط'), '١٦) صفحة «انتهت صلاحية الرابط» بعد القفل');

  // ٧) سقف ٩٠ يوم حتى لو الصرف ما اتقفلش
  db.prepare("UPDATE operations SET status='في الطريق' WHERE code=?").run('OP-RL-1');
  const link2 = R.create(bol.bol_no, 'ops.user');
  db.prepare('UPDATE bol_recv_links SET expires_at=? WHERE token=?').run(new Date(Date.now() - 1000).toISOString(), link2.token);
  const exp = R.resolve(link2.token);
  N.ok(exp.ok === false && exp.reason === 'expired', '١٧) بعد انتهاء المدة ⇒ expired');
  N.ok(R.page(link2.token, { headers: {} }).status === 404, '١٨) اللينك المنتهي ⇒ 404');

  // ٨) الإلغاء اليدوي
  const link3 = R.create(bol.bol_no, 'ops.user');
  R.revoke(link3.token, 'ops.user');
  N.ok(R.resolve(link3.token).reason === 'revoked', '١٩) اللينك الملغي بيقع فورًا');

  // ٩) المسارات: عام في السيرفر + زر للتشغيل بس
  const S = N.read('server.js'), BL = N.read('bol.js');
  N.ok(/\/\^\\\/r\\\/\[A-Za-z0-9_-\]\{20,64\}/.test(S), '٢٠) مسار عام /r/<token> في السيرفر');
  N.ok(/p\[2\] === 'receiver-link'/.test(BL), '٢١) مسار توليد اللينك في البوليصة');
  N.ok(/BOL_READ\.includes\(u\.role\)/.test(BL.slice(BL.indexOf("receiver-link") - 300, BL.indexOf("receiver-link") + 400)), '٢٢) التوليد للتشغيل/الإدارة بس');
} catch (e) { N.ok(false, 'الفحص وقع', String((e && e.message) || e)); }
N.done();
