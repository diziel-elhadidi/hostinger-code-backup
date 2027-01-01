'use strict';
// ============================================================================
// test/TRIP-13-RECEIVER-ACK.test.js — ٢ يناير ٢٠٢٧ (قرار محمد: «١» — التوقيع كمرفق)
//   إقرار استلام المستلم: الاسم في operations.recv_name، والتوقيع **مرفق** في نفس جدول attachments
//   بنوع «توقيع المستلم» (نفس حماية أدلة التسليم). الاتنين شرط لإتمام «تم التسليم»، ومابيتعدلوش بعد الحفظ.
//   التشغيل: node test/TRIP-13-RECEIVER-ACK.test.js
// ============================================================================
const H = require('./_evharness').boot('recvack');
H.ins('users', { id: 901, username: 'qa.recv', name: 'سواق', role: 'driver', salt: 's', hash: 'h', active: 1, must_change: 0, phone_verified: 1, email_verified: 1, party: 'DRV-R1' });
H.ins('drivers', { code: 'DRV-R1', name: 'سواق', user_id: 901, status: 'نشط', approval: 'معتمد' });
H.ins('operations', { code: 'OP-RECV-1', driver: 'DRV-R1', status: 'في الطريق', start_date: '2027-01-02', driver_ok: 'نعم', owner_ok: 'نعم', client_ok: 'موافق', stage_events_on: 0, approval: 'معتمد' });
const c = H.sess(901);
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

(async () => {
  // ١) التسليم من غير إقرار ⇒ رفض بيسمّي المطلوب
  const r1 = await H.call('POST', '/api/driver/status', { cookie: c, body: { to: 'تم التسليم', code: 'OP-RECV-1' } });
  H.ok('١) «تم التسليم» من غير إقرار استلام ⇒ مرفوض', r1.status === 400 || r1.status === 409, 'status ' + r1.status + ' ' + String(r1.body).slice(0, 160));
  H.ok('٢) والرسالة بتسمّي «اسم المستلم»', /اسم المستلم/.test(String(r1.body || '')), String(r1.body).slice(0, 200));
  H.ok('٣) والنقلة ماتغيرتش', String((H.db.prepare('SELECT status FROM operations WHERE code=?').get('OP-RECV-1') || {}).status) === 'في الطريق');

  // ٢) إقرار ناقص (من غير توقيع) ⇒ رفض
  const r2 = await H.call('POST', '/api/driver/receiver', { cookie: c, body: { code: 'OP-RECV-1', name: 'أحمد المستلم' } });
  H.ok('٤) إقرار من غير توقيع ⇒ رفض', r2.status === 400, 'status ' + r2.status + ' ' + String(r2.body).slice(0, 160));
  H.ok('٥) والرسالة بتطلب التوقيع', /توقيع/.test(String(r2.body || '')), String(r2.body).slice(0, 160));

  // ٣) إقرار كامل ⇒ ٢٠٠ + الاسم على النقلة + التوقيع مرفق
  const r3 = await H.call('POST', '/api/driver/receiver', { cookie: c, body: { code: 'OP-RECV-1', name: 'أحمد المستلم', data: PNG, sign_name: 'recv-sign-OP-RECV-1.png' } });
  H.ok('٦) إقرار كامل ⇒ ٢٠٠', r3.status === 200, 'status ' + r3.status + ' ' + String(r3.body).slice(0, 200));
  const op = H.db.prepare('SELECT recv_name, recv_sign FROM operations WHERE code=?').get('OP-RECV-1') || {};
  H.ok('٧) الاسم متسجل في operations.recv_name', String(op.recv_name || '') === 'أحمد المستلم', op.recv_name);
  H.ok('٨) والتوقيع متسجل في operations.recv_sign', !!String(op.recv_sign || '').trim(), op.recv_sign);
  const att = H.db.prepare("SELECT kind, name FROM attachments WHERE entity='operations' AND ref_code=? AND kind='توقيع المستلم'").all('OP-RECV-1');
  H.ok('٩) التوقيع مرفق في جدول attachments بنوع «توقيع المستلم»', att.length === 1, att);
  H.ok('١٠) وفي سطر تدقيق للإقرار', (H.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='receiver_ack'").get() || {}).c >= 1);

  // ٤) التعديل ممنوع
  const r4 = await H.call('POST', '/api/driver/receiver', { cookie: c, body: { code: 'OP-RECV-1', name: 'حد تاني', data: PNG } });
  H.ok('١١) محاولة تعديل الإقرار ⇒ رفض (مش قابل للتعديل)', r4.status === 400 && /بالفعل/.test(String(r4.body || '')), 'status ' + r4.status + ' ' + String(r4.body).slice(0, 160));
  H.ok('١٢) والاسم القديم زي ما هو', String((H.db.prepare('SELECT recv_name FROM operations WHERE code=?').get('OP-RECV-1') || {}).recv_name) === 'أحمد المستلم');

  // ٥) بعد الإقرار: البوابة اتفتحت (الرفض بقى لأي سبب تاني مش الإقرار)
  const r5 = await H.call('POST', '/api/driver/status', { cookie: c, body: { to: 'تم التسليم', code: 'OP-RECV-1' } });
  H.ok('١٣) بعد الإقرار مفيش رفض بسبب «اسم المستلم/التوقيع»', !/اسم المستلم|توقيع المستلم/.test(String(r5.body || '')), 'status ' + r5.status + ' ' + String(r5.body).slice(0, 200));

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
