'use strict';
// ============================================================================
// UJ-DISP-03 — بلاغ الوكيل من تطبيقه (نص الوكيل كان ناقص في الكود).
//   نفس شكل بلاغ العميل: راوت agent/reports · ربط بالنقلة وبالمرحلة المسجّلة ·
//   يروح لنفس جدول النزاعات والحوادث · وبيوصل لفريق التشغيل.
//   node test/uj-disp-03-agent-report.test.js
// ============================================================================
const H = require('./_evharness').boot('disp03');
const D = H.D, ins = H.ins, now = D.now();
const SG = require('../stages');

ins('parties', { code: 'AG-P1', type: 'وكيل', name: 'وكيل البلاغات', status: 'نشط', approval: 'معتمد', created_at: now, is_test: 0 });
ins('parties', { code: 'SUP-D3', type: 'مورد', name: 'مورد الوكيل', status: 'نشط', approval: 'معتمد', created_at: now, is_test: 0 });
ins('parties', { code: 'CL-D3', type: 'عميل مباشر', name: 'عميل', status: 'نشط', approval: 'معتمد', created_at: now, is_test: 0 });
ins('agents', { code: 'AG-1', name: 'وكيل البلاغات', own_party: 'AG-P1', status: 'نشط', created_at: now, is_test: 0 });
ins('trucks', { code: 'TR-D3', supplier: 'SUP-D3', head_plate: 'D3-123', status: 'نشط', approval: 'معتمد', created_at: now, is_test: 0 });
// العربية مربوطة بالوكيل — الربط هو اللي بيخلي النقلة «بتاعته» (links.agentTruckSet)
ins('truck_agent_links', { truck: 'TR-D3', agent_party: 'AG-1', kind: 'ملك غيره', status: 'نشط', created_at: now, created_by: 'test', is_test: 0 });
ins('offers', { code: 'OF-D3', date: '2026-12-18', client: 'CL-D3', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', price: 1000, tons: 10, approval: 'معتمد', created_at: now, is_test: 0 });
ins('operations', { code: 'OP-D3', offer: 'OF-D3', client: 'CL-D3', truck: 'TR-D3', status: 'جاري التنفيذ', start_date: '2026-12-20', tons: 10, c_rate: 1000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0 });
ins('operations', { code: 'OP-D3X', offer: 'OF-D3', client: 'CL-D3', truck: 'TR-D3', status: 'جاري التنفيذ', start_date: '2026-12-20', tons: 10, c_rate: 1000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 1 });
try { D.bump(); } catch (e) { }

const uid = H.user('ag-d3', 'agent', { party: 'AG-1', name: 'وكيل' });
const ck = H.sess(uid);
const post = (body) => H.call('POST', '/api/agent/reports', { cookie: ck, body });
const incidents = () => D.db.prepare("SELECT * FROM incidents WHERE party='AG-1' ORDER BY id DESC").all();

(async () => {
  // ١) بلاغ عام (من غير نقلة) — مسموح
  let r = await post({ type: 'أخرى', details: 'العميل مش بيرد على التليفون من الصبح' });
  H.ok(r.status === 200 && r.json && r.json.code, 'UJ-DISP-03: الوكيل بيرفع بلاغ من تطبيقه', r.status + ' ' + String(r.body).slice(0, 160));
  let rows = incidents();
  H.ok(rows.length === 1 && rows[0].reported_by && /من التطبيق/.test(rows[0].reported_by), 'UJ-DISP-03: البلاغ اتسجل في النزاعات والحوادث باسم التطبيق', JSON.stringify(rows[0] && rows[0].reported_by));

  // ٢) تفاصيل قصيرة مرفوضة
  r = await post({ type: 'أخرى', details: 'خطأ' });
  H.ok(r.status === 400, 'UJ-DISP-03: بلاغ بتفاصيل أقل من ٥ حروف مرفوض', r.status + ' ' + String(r.body).slice(0, 140));

  // ٣) ربط بمرحلة مش مسجلة مرفوض
  r = await post({ type: 'تأخير', details: 'العربية اتأخرت في التحميل', shipment: 'OP-D3', stage: SG.CLIENT_STAGES[0] });
  H.ok(r.status === 400 && /ما اتسجلتش/.test(String(r.body)), 'UJ-DISP-03: بلاغ على مرحلة لسه ما اتسجلتش مرفوض', r.status + ' ' + String(r.body).slice(0, 160));

  // ٤) بعد ما المرحلة تتسجل، البلاغ بيتربط بيها
  D.db.prepare('INSERT INTO op_stage_events(op,stage,event_at,recorded_at,by_user,by_role,reason,approx) VALUES(?,?,?,?,?,?,?,1)').run('OP-D3', 8, now, now, 'drv-d3', 'driver', 'اختبار');
  const has = SG.has('OP-D3', 8);
  r = await post({ type: 'تأخير', details: 'التحميل اتأخر ساعتين', shipment: 'OP-D3', stage: 8 });
  if (has) {
    H.ok(r.status === 200 && r.json && +r.json.stage === 8, 'UJ-DISP-03: بلاغ الوكيل بيتربط بالنقلة والمرحلة المسجّلة', r.status + ' ' + String(r.body).slice(0, 160));
    const one = D.db.prepare("SELECT operation,op_stage FROM incidents WHERE code=?").get(String(r.json.code));
    H.ok(one && one.operation === 'OP-D3' && Number(one.op_stage) === 8, 'UJ-DISP-03: النقلة والمرحلة متسجلين على البلاغ', JSON.stringify(one));
    const ev = D.db.prepare("SELECT 1 FROM op_stage_events WHERE op='OP-D3' AND stage=8").get();
    H.ok(!!ev, 'UJ-DISP-03: المرحلة موجودة في سجل النقلة', 'ok');
  } else {
    H.ok(false, 'UJ-DISP-03: تعذّر تسجيل المرحلة ٨ في البيئة', 'skip');
  }

  // ٥) نقلة مش بتاعة الوكيل مرفوضة
  r = await post({ type: 'أخرى', details: 'بلاغ على نقلة مش بتاعتي', shipment: 'OP-NOT-MINE' });
  H.ok(r.status === 404 || r.status === 403, 'UJ-DISP-03: الوكيل ما يبلّغش على نقلة مش بتاعته', r.status + ' ' + String(r.body).slice(0, 140));

  // ٦) من غير حساب: مرفوض
  r = await H.call('POST', '/api/agent/reports', { body: { type: 'أخرى', details: 'محاولة من غير تسجيل دخول' } });
  H.ok(r.status === 401 || r.status === 403, 'UJ-DISP-03: من غير تسجيل دخول مفيش بلاغ', String(r.status));

  H.done('بلاغ الوكيل من التطبيق — راوت · ربط بالنقلة والمرحلة · نفس سجل النزاعات');
})().catch((e) => { console.error(e); process.exit(1); });
