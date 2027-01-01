'use strict';
// ============================================================================
// test/TRIP-06-TRIP-10-DRIVER-MOVE-STAGES.test.js — ٢ يناير ٢٠٢٧
//   قرار محمد: «في الطريق للتحميل» (٦) و«في الطريق للتسليم» (١١/١٠) كانوا في موديل المكتب ومالهمش
//   حدث للسواق ⇒ الفلو يقف عند «وصلت للتحميل»، و«اتحركت — في الطريق» بيرجع ٤٠٩ STAGE_EVENTS_ACTIVE.
//   الحارس ده بيثبّت: المرحلتين بقوا أزرار سواق · الحدث بيتسجل على نفس الـendpoint والجدول ·
//   و«في الطريق» القديم مبقاش ٤٠٩.
//   التشغيل: node test/TRIP-06-TRIP-10-DRIVER-MOVE-STAGES.test.js
// ============================================================================
const H = require('./_evharness').boot('drvmove');

// (أ) الموديل: المرحلتين في أزرار السواق بأسمائهم
const SG = require('../stages');
H.ok('TRIP-06 · «في الطريق للتحميل» (٦) بقى زرار سواق', SG.DRIVER_STAGES.includes(6), JSON.stringify(SG.DRIVER_STAGES));
H.ok('TRIP-06 · اسمه على الشاشة «في الطريق للتحميل»', /في الطريق للتحميل/.test(String(SG.DRIVER_LABELS[6] || '')), SG.DRIVER_LABELS[6]);
H.ok('TRIP-10 · «في الطريق للتسليم» (١١) بقى زرار سواق', SG.DRIVER_STAGES.includes(11), JSON.stringify(SG.DRIVER_STAGES));
H.ok('TRIP-10 · اسمه على الشاشة «في الطريق للتسليم»', /في الطريق للتسليم/.test(String(SG.DRIVER_LABELS[11] || '')), SG.DRIVER_LABELS[11]);
// DRIVER-FIRST-STAGE-LOCKED-CIRCULAR (٢ يناير ٢٠٢٧، قرار محمد): «في الطريق للتحميل» (٦) بقى بعد **القبول (٣)**
//   مش بعد «تحرك للتحميل» (٥) — ٥ علامة مكتبية مالهاش زرار سواق، فكان ٦ مقفول للأبد. و٧ بقى بعد ٦.
H.ok('TRIP-06 · الترتيب في الموديل: ٦ بعد القبول (٣) · ١١ بعد ١٠', SG.PREV[6] === 3 && SG.PREV[11] === 10, { p6: SG.PREV[6], p11: SG.PREV[11] });

const DSE = require('../driver-stage-events');
H.ok('TRIP-06 · المرحلة موجودة في موديل أحداث السواق', DSE.STAGES.includes('depart_load'), DSE.STAGES);
H.ok('TRIP-10 · مرحلة التحرك للتسليم موجودة', DSE.STAGES.includes('depart_drop'), DSE.STAGES);
H.ok('TRIP-06 · مربوطة بمرحلة المكتب ٦', DSE.OFFICE_STAGE_OF.depart_load === 6, DSE.OFFICE_STAGE_OF.depart_load);
H.ok('TRIP-10 · مربوطة بمرحلة المكتب ١٠', DSE.OFFICE_STAGE_OF.depart_drop === 10, DSE.OFFICE_STAGE_OF.depart_drop);

// (ب) السلوك على السيرفر الحقيقي
H.ins('users', { id: 801, username: 'qa.drvmove', name: 'سواق', role: 'driver', salt: 's', hash: 'h', active: 1, must_change: 0, phone_verified: 1, email_verified: 1, party: 'DRV-M1' });
H.ins('drivers', { code: 'DRV-M1', name: 'سواق', user_id: 801, status: 'نشط', approval: 'معتمد' });
H.ins('operations', { code: 'OP-MOVE-1', driver: 'DRV-M1', status: 'جاري التنفيذ', start_date: '2027-01-02', driver_ok: 'نعم', owner_ok: 'نعم', client_ok: 'موافق', stage_events_on: 1, approval: 'معتمد' });
const c = H.sess(801);

(async () => {
  // «في الطريق للتحميل» على نفس الـendpoint والجدول
  const r1 = await H.call('POST', '/api/driver/stage-event', { cookie: c, body: { trip_code: 'OP-MOVE-1', stage: 'depart_load', kind: 'stage', action: 'ok', client_event_id: 'web-t1', captured_at: new Date().toISOString() } });
  H.ok('TRIP-06 · تسجيل «في الطريق للتحميل» ⇒ ٢٠٠', r1.status === 200, 'status ' + r1.status + ' ' + String(r1.body).slice(0, 160));
  const ev = H.db.prepare("SELECT stage, kind FROM driver_stage_events WHERE trip_code=? AND stage='depart_load'").all('OP-MOVE-1');
  H.ok('TRIP-06 · الحدث اتكتب في driver_stage_events (نفس الجدول)', ev.length === 1, ev);

  // القديم «اتحركت — في الطريق» مبقاش ٤٠٩: النقلة على «تم التحميل» ⇒ التالي «في الطريق»
  H.db.prepare("UPDATE operations SET status='تم التحميل' WHERE code='OP-MOVE-1'").run();
  const r2 = await H.call('POST', '/api/driver/status', { cookie: c, body: { to: 'في الطريق', code: 'OP-MOVE-1' } });
  H.ok('TRIP-10 · «في الطريق» مبقاش ٤٠٩ STAGE_EVENTS_ACTIVE', !(r2.status === 409 && /STAGE_EVENTS_ACTIVE/.test(String(r2.body))), 'status ' + r2.status + ' ' + String(r2.body).slice(0, 200));
  const ev2 = H.db.prepare("SELECT stage FROM driver_stage_events WHERE trip_code=? AND stage='depart_drop'").all('OP-MOVE-1');
  H.ok('TRIP-10 · اتحول لحدث مرحلة «في الطريق للتسليم» على نفس الجدول', ev2.length === 1, ev2);
  H.ok('TRIP-10 · والمرحلة اتقدمت فعليًا (الحالة بقت «في الطريق»)', String((H.db.prepare('SELECT status FROM operations WHERE code=?').get('OP-MOVE-1') || {}).status) === 'في الطريق', (H.db.prepare('SELECT status FROM operations WHERE code=?').get('OP-MOVE-1') || {}).status);

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
