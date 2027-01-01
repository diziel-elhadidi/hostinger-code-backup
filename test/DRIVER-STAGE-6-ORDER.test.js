'use strict';
// ============================================================================
// test/DRIVER-STAGE-6-ORDER.test.js — ٢ يناير ٢٠٢٧
//   DRIVER-FIRST-STAGE-LOCKED-CIRCULAR + STAGE-EVENTS-NEVER-ADVANCE-STATUS (قرار محمد: البديل ب)
//   (أ) الموديل: ٣ قبول ← ٦ في الطريق للتحميل ← ٧ وصول للتحميل، و٥ تفضل علامة مكتبية.
//   (ب) المرآة: حدث السواق بيتكتب في driver_stage_events **و** op_stage_events (موديل المكتب مرجع).
//   (ج) البوابة: ٧ مقفول قبل ٦ ومفتوح بعده.
//   التشغيل: node test/DRIVER-STAGE-6-ORDER.test.js
// ============================================================================
const H = require('./_evharness').boot('stage6order');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : ''))); };
const SG = require('../stages');

H.ins('users', { id: 861, username: 'qa.s6', name: 'سواق', role: 'driver', salt: 's', hash: 'h', active: 1, must_change: 0, phone_verified: 1, email_verified: 1, party: 'DRV-S6' });
H.ins('drivers', { code: 'DRV-S6', name: 'سواق', user_id: 861, status: 'نشط', approval: 'معتمد' });
H.ins('operations', { code: 'OP-S6-1', driver: 'DRV-S6', status: 'جاري التنفيذ', start_date: '2027-01-02', driver_ok: 'نعم', owner_ok: 'نعم', client_ok: 'موافق', stage_events_on: 1, approval: 'معتمد' });
const CK = H.sess(861);
const gates = async () => (await H.call('GET', '/api/driver/stages/gates', { cookie: CK })).json || {};
const st = (g, n) => ((g.stages || []).find((x) => x.stage === n) || {});
const ev = (code, stage) => H.call('POST', '/api/driver/stage-event', { cookie: CK, body: { trip_code: code, stage, kind: 'stage', action: 'ok', client_event_id: 'web-' + stage + '-' + Math.random().toString(36).slice(2, 7), captured_at: new Date().toISOString() } });
const officeStages = (code) => H.db.prepare('SELECT stage FROM op_stage_events WHERE op=? ORDER BY id').all(code).map((r) => Number(r.stage));
const drvStages = (code) => H.db.prepare('SELECT stage FROM driver_stage_events WHERE trip_code=?').all(code).map((r) => String(r.stage));

(async () => {
  // (أ) الموديل
  t('١) الترتيب: ٦ بعد القبول (٣) مش بعد ٥', SG.PREV[6] === 3, SG.PREV[6]);
  t('٢) و٧ بعد ٦', SG.PREV[7] === 6, SG.PREV[7]);
  t('٣) و٥ لسه مرحلة مكتبية مالهاش زرار سواق', !SG.DRIVER_STAGES.includes(5), SG.DRIVER_STAGES);

  // القبول (٣) متسجل زي ما بيحصل في الواقع
  H.db.prepare("INSERT INTO op_stage_events(op,stage,event_at,recorded_at,by_user,by_role) VALUES('OP-S6-1',3,?,?,?,'driver')").run(new Date().toISOString(), new Date().toISOString(), 'qa.s6');
  let g = await gates();
  t('٤) بعد القبول: زرار «في الطريق للتحميل» (٦) مفتوح', st(g, 6).ok === true && !st(g, 6).why, st(g, 6));
  t('٥) وزرار «وصلت لموقع التحميل» (٧) مقفول قبل ٦', st(g, 7).ok === false && /في الطريق للتحميل/.test(String(st(g, 7).why || '')), st(g, 7));

  // (ب) تسجيل ٦ ⇒ الجدولين
  const r6 = await ev('OP-S6-1', 'depart_load');
  t('٦) تسجيل «في الطريق للتحميل» (٦) عدّى ٢٠٠', r6.status === 200, r6.json);
  const o6 = officeStages('OP-S6-1'), d6 = drvStages('OP-S6-1');
  t('٧) والحدث اتكتب في driver_stage_events (مصدر السواق)', d6.includes('depart_load'), d6);
  t('٨) واتكتب **كمان** في op_stage_events بالمرحلة المكتبية ٦ (المرآة)', o6.includes(6), o6);

  // (ج) الزرار اللي بعده
  g = await gates();
  t('٩) وبعدها زرار ٧ «وصلت لموقع التحميل» بقى مفتوح', st(g, 7).ok === true && !st(g, 7).why, st(g, 7));
  t('١٠) و٦ اتسجل (done) ومش مطلوب تاني', st(g, 6).done === true, st(g, 6));

  // ٧ كذلك بيمرّ على نفس المرآة
  const r7 = await ev('OP-S6-1', 'arrive_load');
  t('١١) تسجيل «وصلت لموقع التحميل» (٧) عدّى ٢٠٠', r7.status === 200, r7.json);
  t('١٢) واتكتب في الجدولين', officeStages('OP-S6-1').includes(7) && drvStages('OP-S6-1').includes('arrive_load'), { office: officeStages('OP-S6-1'), drv: drvStages('OP-S6-1') });

  // (د) الحالة بتتقدم مع المرحلة المكتبية — ٦ و٧ مالهمش حالة، فبنقيس على ١٠ (تحرك للتسليم) = «في الطريق»
  t('١٣) خريطة الحالة للمراحل المكتبية زي ما هي (٨ تم التحميل · ١٠ في الطريق · ١٣ تم التسليم)',
    SG.STATUS_OF[8] === 'تم التحميل' && SG.STATUS_OF[10] === 'في الطريق' && SG.STATUS_OF[13] === 'تم التسليم', SG.STATUS_OF);

  // (هـ) تقدّم الحالة بالسلوك: نقلة على «تم التحميل» ⇒ حدث «تحرك للتسليم» (١٠) ⇒ الحالة «في الطريق»
  H.ins('users', { id: 871, username: 'qa.st', name: 'سواق', role: 'driver', salt: 's', hash: 'h', active: 1, must_change: 0, phone_verified: 1, email_verified: 1, party: 'DRV-ST' });
  H.ins('drivers', { code: 'DRV-ST', name: 'سواق', user_id: 871, status: 'نشط', approval: 'معتمد' });
  H.ins('operations', { code: 'OP-ST-1', driver: 'DRV-ST', status: 'تم التحميل', start_date: '2027-01-02', driver_ok: 'نعم', owner_ok: 'نعم', client_ok: 'موافق', stage_events_on: 1, approval: 'معتمد' });
  const C2 = H.sess(871);
  const r10 = await H.call('POST', '/api/driver/stage-event', { cookie: C2, body: { trip_code: 'OP-ST-1', stage: 'depart_drop', kind: 'stage', action: 'ok', client_event_id: 'web-st-10', captured_at: new Date().toISOString() } });
  t('١٤) حدث «تحرك للتسليم» (١٠) عدّى ٢٠٠', r10.status === 200, r10.json);
  const st1 = (H.db.prepare('SELECT status FROM operations WHERE code=?').get('OP-ST-1') || {}).status;
  t('١٥) وحالة النقلة اتقدمت لـ«في الطريق» بالمرآة (كانت «تم التحميل» — ده جذر STAGE-EVENTS-NEVER-ADVANCE-STATUS)', st1 === 'في الطريق', st1);
  t('١٦) والمرحلة ١٠ اتكتبت في op_stage_events', officeStages('OP-ST-1').includes(10), officeStages('OP-ST-1'));

  console.log('\nDRIVER-STAGE-6-ORDER: ' + pass + ' ✓ / ' + fail + ' ✗');
  H.done(null, { pass, fail });
})();
