'use strict';
// DEF-031 (٣١ ديسمبر ٢٠٢٦) — مربوط ببند UI-017: حدث المرحلة كان بيتسجل من غير مصدر الوقت.
// dwell بيفرّق بين ساعة السواق وساعة المكتب، والوقت كان بيتكتب على النقلة/الحدث بلا مصدر،
// فالسؤال «الوقت ده جه من مين؟» مالوش جواب في السجل. الفحص بينادي المسار الحقيقي
// (POST /api/driver/arrive-load) ويقرا العمود من القاعدة، وبعدها stages.rec بيدّي المصدر مع الحدث.
const N = require('./_named')('UI-017/DEF-031');
const H = require('./_evharness').boot('def031');

(async () => {
  const t = H.D.now();
  const C = 'CD-D031', S = 'SP-D031', TR = 'TR-D031', DR = 'DR-D031', OP = 'OP-D031';
  H.ins('parties', { code: C, name: 'عميل مصدر الوقت', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000300', created_at: t });
  H.ins('parties', { code: S, name: 'مورد مصدر الوقت', type: 'مورد', status: 'نشط', approval: 'معتمد', phone: '01000000301', created_at: t });
  H.ins('trucks', { code: TR, head_plate: 'TRK-D031', supplier: S, status: 'متاحة', created_at: t });
  H.ins('drivers', { code: DR, name: 'سواق مصدر الوقت', phone: '01000000310', status: 'نشط', approval: 'معتمد', created_at: t });
  H.ins('offers', { code: 'OF-D031', client: C, from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', approval: 'معتمد', cargo: 'بضاعة', created_at: t });
  H.ins('operations', { code: OP, offer: 'OF-D031', client: C, supplier: S, truck: TR, driver: DR, status: 'جاري التنفيذ', start_date: '2026-12-30', c_rate: 1000, c_cur: 'جنيه', s_rate: 800, s_cur: 'جنيه', owner_ok: 'نعم', approval: 'معتمد', created_at: t });

  // ١) العمودين موجودين على النقلة (مصدر وقت التحميل والتفريغ)
  const opCols = H.cols('operations');
  N.ok(opCols.has('load_time_source') && opCols.has('unload_time_source'), 'operations فيه load_time_source وunload_time_source', [...opCols].filter((c) => /time_source/.test(c)).join(','));

  // ٢) السواق بيتوثق من المسار الحقيقي (مفيش تحايل على بوابة التوثيق)
  const uid = H.user('d031_drv', 'driver', { party: DR, phone: '01000000310' });
  H.db.prepare('UPDATE drivers SET user_id=? WHERE code=?').run(uid, DR);
  const staff = H.user('d031_ops', 'operations');
  const ck = H.sess(uid), cs = H.sess(staff);
  await H.call('POST', '/api/phone-verify/request', { cookie: ck, body: {} });
  const gen = await H.call('POST', '/api/phone-verify/generate', { cookie: cs, body: { user_id: uid } });
  const code = (gen.json && gen.json.code) || null;
  N.ok(!!code, 'التشغيل ولّد كود التوثيق', gen.status + ' ' + String(gen.body).slice(0, 120));
  await H.call('POST', '/api/phone-verify/sent', { cookie: cs, body: { user_id: uid } });
  const cf = await H.call('POST', '/api/phone-verify/confirm', { cookie: ck, body: { code } });
  N.ok(cf.status === 200, 'السواق أكّد الكود', cf.status + ' ' + String(cf.body).slice(0, 120));
  H.D.bump && H.D.bump();

  // الزرع حقيقي: النقلة في الجدول والوقت لسه فاضي قبل الضغط — فأي وقت بعد كده جه من المسار
  const _pre = H.db.prepare('SELECT load_arrived_at, load_time_source FROM operations WHERE code=?').get(OP);
  N.ok(!!_pre && !_pre.load_arrived_at && !_pre.load_time_source, 'الزرع حقيقي: النقلة موجودة والوقت لسه فاضي', JSON.stringify(_pre));

  // ٣) المسار الحقيقي: «وصلت للتحميل» ⇒ الوقت ومصدره (ساعة السواق على الويب)
  const r = await H.call('POST', '/api/driver/arrive-load', { cookie: ck, body: { code: OP, lat: 30.21, lng: 31.51 } });
  N.ok(r.status === 200, 'تسجيل الوصول عدّى ٢٠٠', r.status + ' ' + String(r.body).slice(0, 200));
  const row = H.db.prepare('SELECT load_arrived_at, load_time_source FROM operations WHERE code=?').get(OP) || {};
  N.ok(!!row.load_arrived_at, 'وقت الوصول متسجل على النقلة', row.load_arrived_at);
  N.ok(String(row.load_time_source) === 'driver_web', 'مصدر الوقت متسجل = driver_web (ساعة السواق)', row.load_time_source);

  // ٤) الضغط تاني مايغيّرش الوقت ولا مصدره
  const again = await H.call('POST', '/api/driver/arrive-load', { cookie: ck, body: { code: OP } });
  const row2 = H.db.prepare('SELECT load_arrived_at, load_time_source FROM operations WHERE code=?').get(OP) || {};
  N.ok(again.status === 200 && String(row2.load_arrived_at) === String(row.load_arrived_at), 'الضغط مرتين مايغيّرش الوقت المسجل', again.status);
  N.ok(String(row2.load_time_source) === 'driver_web', 'والمصدر فضل زي ما هو', row2.load_time_source);

  // ٥) حدث المرحلة نفسه بيحمل مصدره (op_stage_events.time_source)
  const SG = N.req('stages');
  const evCols = H.cols('op_stage_events');
  N.ok(evCols.has('time_source'), 'op_stage_events فيه عمود time_source', [...evCols].join(','));
  SG.rec(OP, 3, { user: 'ops1', role: 'operations', source: 'office' });
  SG.rec(OP, 5, { user: 'd031_drv', role: 'driver', event_at: '2026-12-30T06:15:00.000Z' });
  SG.rec(OP, 6, { user: 'system', role: 'system' });
  const ev = H.db.prepare('SELECT stage, time_source FROM op_stage_events WHERE op=? ORDER BY stage').all(OP);
  const src = (st) => (ev.find((x) => +x.stage === st) || {}).time_source;
  N.ok(src(3) === 'office', 'حدث من المكتب بيتسجل office', JSON.stringify(ev));
  N.ok(src(5) === 'device', 'حدث بوقت جاي من الجهاز بيتسجل device', JSON.stringify(ev));
  N.ok(src(6) === 'server', 'حدث من غير وقت جهاز بيتسجل server', JSON.stringify(ev));
  N.ok(SG.view(OP).every((x) => x.time_source), 'كل حدث في العرض معاه مصدره', JSON.stringify(SG.view(OP)));

  N.done();
})();
