'use strict';
// DEF-062 (STAGE-NO-BACKFILL · ٣١ ديسمبر ٢٠٢٦): مفيش مسار لتسجيل مرحلة متقدمة على نقلة قديمة —
// المسار العادي بيرفض التخطي حتى لو فيه سبب. الراوت الجديد POST /api/op-stages/backfill بيسجّل
// بأثر رجعي: سبب ≥ ١٠ حروف · وقت في الماضي · approx=1 · أثر في action_log · بوابات الفلوس شغالة.
const N = require('./_named')('DEF-062');
const H = require('./_evharness').boot('def062');
(async () => {
  const t = H.D.now();
  H.ins('parties', { code: 'CD-B62', name: 'عميل بأثر رجعي', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', created_at: t });
  H.ins('trucks', { code: 'TR-B62', head_plate: 'TRK-B62', status: 'متاحة', approval: 'معتمد', created_at: t });
  H.ins('drivers', { code: 'DR-B62', name: 'سواق بأثر رجعي', phone: '01000000800', status: 'نشط', approval: 'معتمد', created_at: t });
  H.ins('offers', { code: 'OF-B62', client: 'CD-B62', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', approval: 'معتمد', cargo: 'بضاعة', created_at: t });
  H.ins('operations', { code: 'OP-B62', offer: 'OF-B62', client: 'CD-B62', truck: 'TR-B62', driver: 'DR-B62', status: 'في الطريق', start_date: '2026-12-20', approval: 'معتمد', created_at: t });
  H.db.prepare('DELETE FROM op_stage_events WHERE op=?').run('OP-B62');
  const SG = N.req('stages');
  N.ok(SG.view('OP-B62').length === 0, 'الرحلة من غير أي حدث مرحلة قبل التسجيل', JSON.stringify(SG.view('OP-B62')));

  const admin = H.user('b62_admin', 'admin'); const ck = H.sess(admin);
  const ops = H.user('b62_ops', 'operations'); const co = H.sess(ops);
  const body = (x) => Object.assign({ code: 'OP-B62', stage: 10, event_at: '2026-12-20T09:00:00.000Z', reason: 'السواق نسي يسجّل التحرك وهو اتحرك فعلاً' }, x || {});

  // المسار العادي بيرفض التخطي (ده العيب الأصلي)
  const plain = await H.call('POST', '/api/op-stages', { cookie: co, body: { code: 'OP-B62', stage: 10 } });
  N.ok(plain.status === 400 && /تتسجل الأول/.test(String(plain.body)), 'المسار العادي لسه بيرفض التخطي (مش بقى باب خلفي)', plain.status + ' ' + String(plain.body).slice(0, 120));

  // سبب قصير
  const short = await H.call('POST', '/api/op-stages/backfill', { cookie: ck, body: body({ reason: 'نسي' }) });
  N.ok(short.status === 400 && /١٠ حروف|10/.test(String(short.body)), 'سبب أقل من ١٠ حروف مرفوض', short.status + ' ' + String(short.body).slice(0, 120));
  // وقت في المستقبل
  const future = await H.call('POST', '/api/op-stages/backfill', { cookie: ck, body: body({ event_at: '2030-01-01T09:00:00.000Z' }) });
  N.ok(future.status === 400, 'وقت في المستقبل مرفوض', future.status + ' ' + String(future.body).slice(0, 120));
  // مش إدارة
  const forb = await H.call('POST', '/api/op-stages/backfill', { cookie: co, body: body() });
  N.ok(forb.status === 403, 'التشغيل لوحده مايقدرش يسجّل بأثر رجعي', forb.status);
  N.ok(SG.view('OP-B62').length === 0, 'ولا محاولة منهم كتبت حدث', JSON.stringify(SG.view('OP-B62')));

  // الحالة الصح
  const okr = await H.call('POST', '/api/op-stages/backfill', { cookie: ck, body: body() });
  N.ok(okr.status === 200, 'الإدارة سجّلت المرحلة بأثر رجعي', okr.status + ' ' + String(okr.body).slice(0, 200));
  const ev = SG.view('OP-B62').find((x) => +x.stage === 10) || {};
  N.ok(!!ev.stage, 'الحدث اتسجل فعلًا في السجل', JSON.stringify(SG.view('OP-B62')));
  N.ok(Number(ev.approx) === 1, 'الحدث معلّم approx=1 (مش وقت حقيقي لحظة الحدث)', ev.approx);
  N.ok(String(ev.event_at).slice(0, 10) === '2026-12-20', 'والوقت هو اللي اتكتب في الطلب', ev.event_at);
  const al = H.db.prepare("SELECT * FROM action_log WHERE action='stage_backfill' AND entity_id=?").get('OP-B62');
  N.ok(!!al, 'أثر في action_log (مين/إمتى/ليه)', JSON.stringify(al && [al.username, al.action]));
  N.ok(al && String(al.detail || '').includes('السواق نسي'), 'والسبب مكتوب في الأثر', al && al.detail);
  const dup = await H.call('POST', '/api/op-stages/backfill', { cookie: ck, body: body() });
  N.ok(dup.status === 400, 'نفس المرحلة ما تتسجلش مرتين', dup.status);
  N.done();
})();
