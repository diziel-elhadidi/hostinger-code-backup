'use strict';
// ============================================================================
// test/BOL-RECEIVER-LINK.test.js — البند: BOL-RECEIVER-LINK (بعد تصحيح محمد)
//   اللينك العام لنسخة المستلم وظيفته **تسجيل حالة الاستلام** — مش مربوط بصرف المستحقات.
//   التسجيل: اسم المستلم وصفته · الوقت من السيرفر · ملاحظة اختيارية · صورة/توقيع لو متاح،
//   وبيتكتب في نفس مكان إثبات التسليم (POD) اللي النظام بيقراه.
//   node test/BOL-RECEIVER-LINK.test.js
// ============================================================================
const N = require('./_named')('BOL-RECEIVER-LINK');
const D = N.boot();
const B = N.req('bol');
const R = N.req('bolrecv');
const ST = N.req('stages');
const db = D.db;

const REQ = { headers: { 'user-agent': 'test-ua', 'x-forwarded-for': '203.0.113.9' }, socket: {} };

try {
  db.prepare("INSERT INTO operations(code,offer,truck,cargo,status,is_test) VALUES(?,?,?,?,?,?)").run('OP-RL-1', 'OF-RL', 'TRK-RL', 'حديد', 'في الطريق', 0);
  const bol = B.issue({ opCode: 'OP-RL-1', snapshot: { route: { from_place: 'القاهرة', to_place: 'أسوان' }, cargo: { desc: 'حديد', tons: 20 }, truck: { plate: 'TRK-RL' }, parties: { receiver: { name: 'مخازن النيل', phone: '0111' } }, money: { client_total: 52000, supplier_total: 47000, admin3: 1400 } }, isTest: true }, 'mohamed');

  // ١) التوليد
  const link = R.create(bol.bol_no, 'ops.user');
  N.ok(/^[A-Za-z0-9_-]{32,}$/.test(link.token), '١) توكن عشوائي طويل');
  N.ok(link.url === '/r/' + link.token && link.bol_no === bol.bol_no && link.version === 1, '٢) اللينك مربوط بالبوليصة وإصدارها');
  N.ok(Date.parse(link.expires_at) - Date.now() > 88 * 86400000, '٣) سقف ٩٠ يوم');

  // ٢) اللينك مش مربوط بصرف المستحقات خالص
  db.prepare("UPDATE operations SET status='مقفلة مالياً' WHERE code=?").run('OP-RL-1');
  N.ok(R.resolve(link.token).ok === true, '٤) قفل صرف المستحقات مابيوقفش اللينك (اتشال خالص)');
  db.prepare("UPDATE operations SET status='في الطريق' WHERE code=?").run('OP-RL-1');

  // ٣) الصفحة: نسخة المستلم + استمارة الاستلام
  const pg = R.page(link.token, REQ);
  N.ok(pg.status === 200, '٥) الصفحة بتفتح 200');
  N.ok(pg.html.includes('نسخة المستلم') && pg.html.includes('BOL-R-v1'), '٦) نسخة المستلم بكودها');
  N.ok(pg.html.includes('تأكيد الاستلام') && pg.html.includes('اسم المستلم') && pg.html.includes('الصفة'), '٧) استمارة الاستلام موجودة');
  N.ok(!pg.html.includes('إداري ٣٪') && !pg.html.includes('52,000'), '٨) مفيش بيانات داخلية ولا إجمالي العميل');

  // ٤) تسجيل استلام ناجح
  const before = ST.deliveryProofOk('OP-RL-1');
  const rec = R.record(link.token, { name: 'أحمد المستلم', capacity: 'أمين مخزن', note: 'البضاعة سليمة' }, REQ);
  N.ok(rec.ok === true && rec.at, '٩) الاستلام اتسجل والوقت من السيرفر');
  const after = ST.deliveryProofOk('OP-RL-1');
  N.ok(before.ok === false && after.ok === true, '١٠) إثبات التسليم (POD) اللي النظام بيقراه بقى متحقق', JSON.stringify(after));
  const att = db.prepare("SELECT kind,name,note FROM attachments WHERE entity='operations' AND ref_code=? ORDER BY id DESC LIMIT 1").get('OP-RL-1');
  N.ok(att && att.kind === 'إثبات تسليم (POD)' && /أحمد المستلم/.test(att.name), '١١) التسجيل مكتوب في جدول المرفقات بنوع POD', att && att.kind);

  // ٥) منع التكرار
  const dup = R.record(link.token, { name: 'حد تاني' }, REQ);
  N.ok(dup.ok === false && dup.code === 'ALREADY_RECEIVED', '١٢) التسجيل مايتكررش بالغلط');
  const cnt = db.prepare("SELECT COUNT(*) c FROM attachments WHERE entity='operations' AND ref_code=? AND kind=?").get('OP-RL-1', 'إثبات تسليم (POD)').c;
  N.ok(cnt === 1, '١٣) مرفق POD واحد بس على النقلة', 'العدد: ' + cnt);

  // ٦) بعد التسجيل: اللينك للعرض بس
  const pg2 = R.page(link.token, REQ);
  N.ok(pg2.status === 200 && pg2.html.includes('تم تسجيل الاستلام'), '١٤) بعد التسجيل الصفحة بتعرض إقرار التسجيل');
  N.ok(!pg2.html.includes('id="go"'), '١٥) ومفيش استمارة تانية (عرض بس)');
  N.ok(pg2.html.includes('أحمد المستلم') && pg2.html.includes('أمين مخزن'), '١٦) اسم المستلم وصفته ظاهرين');

  // ٦ب) صورة استلام اختيارية بتتحفظ
  const linkP = R.create(bol.bol_no, 'ops.user');
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8AAAwAB/AH3sXpQAAAAAElFTkSuQmCC';
  const recP = R.record(linkP.token, { name: 'سيد المستلم', capacity: 'سواق', photo: png, photo_name: 'sign.png' }, REQ);
  N.ok(recP.ok === true && recP.photo === true, '١٧أ) صورة الاستلام الاختيارية بتتحفظ مع التسجيل');

  // ٧) اسم ناقص ⇒ مرفوض
  const link2 = R.create(bol.bol_no, 'ops.user');
  const noname = R.record(link2.token, { capacity: 'سواق' }, REQ);
  N.ok(noname.ok === false && noname.code === 'NAME_REQUIRED', '١٧) استلام من غير اسم ⇒ مرفوض');

  // ٨) توكن غلط / منتهي / ملغي
  N.ok(R.resolve('wrong-token-000000000000000000').reason === 'not_found', '١٨) توكن غلط ⇒ not_found');
  N.ok(R.page('wrong-token-000000000000000000', { headers: {} }).status === 404, '١٩) توكن غلط ⇒ 404');
  db.prepare('UPDATE bol_recv_links SET expires_at=? WHERE token=?').run(new Date(Date.now() - 1000).toISOString(), link2.token);
  N.ok(R.resolve(link2.token).reason === 'expired', '٢٠) بعد ٩٠ يوم ⇒ expired');
  N.ok(R.page(link2.token, { headers: {} }).status === 404, '٢١) المنتهي ⇒ 404');
  const link3 = R.create(bol.bol_no, 'ops.user');
  R.revoke(link3.token, 'ops.user');
  N.ok(R.resolve(link3.token).reason === 'revoked', '٢٢) الإلغاء اليدوي شغال');

  // ٩) كل فتح وكل تسجيل متسجل
  const opens = R.opensOf(link.token);
  N.ok(opens.length >= 3 && opens.every((o) => o.ip === '203.0.113.9'), '٢٣) الفتحات والتسجيل متسجلين بالـIP', 'عدد: ' + opens.length);
  N.ok(opens.some((o) => o.kind === 'record'), '٢٤) محاولة التسجيل نفسها متسجلة');

  // ١٠) المسارات في السيرفر
  const S = N.read('server.js');
  N.ok(/req\.method === 'POST' && \/\^\\\/r\\\//.test(S), '٢٥) مسار POST /r/<token> للتسجيل موجود');
  N.ok(/p\[2\] === 'receiver-link'/.test(N.read('bol.js')), '٢٦) مسار توليد اللينك موجود');
} catch (e) { N.ok(false, 'الفحص وقع', String((e && e.message) || e)); }
N.done();
