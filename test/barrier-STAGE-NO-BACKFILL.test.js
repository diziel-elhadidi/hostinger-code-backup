'use strict';
// ============================================================================
// test/barrier-STAGE-NO-BACKFILL.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: تسجيل مرحلة على نقلة قديمة (سجلها فاضي) بيرد 400 «لازم «تم التحميل» تتسجل الأول» —
//   يعني النقلات القديمة مستحيل يتسجل عليها أي مرحلة.
//   الفحص نداءات HTTP حقيقية على POST /api/op-stages:
//     (١) مرحلة ١٠ من غير سبب ⇒ ٤٠٠ والرسالة بتقول البديل (backfill + سبب).
//     (٢) نفس النداء بـ backfill=true وسبب مكتوب ⇒ ٢٠٠، والحدث متسجل approx=1/source=backfill.
//     (٣) التاريخ القديم مقبول (التاريخ مش سبب رفض).
//     (٤) بوابة الفلوس لسه شغالة: مرحلة ٨ بأثر رجعي من غير سعر عميل ⇒ مرفوضة.
//   node test/barrier-STAGE-NO-BACKFILL.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('stage-backfill');
const T = H.harness('STAGE-NO-BACKFILL');

B.ins('parties', { code: 'CL-SB', name: 'عميل مراحل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
B.ins('trucks', { code: 'TR-SB', head_plate: 'ط س ٥', type: 'تريلا', status: 'متاحة' });
B.ins('offers', { code: 'OF-SB', client: 'CL-SB', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'أسمنت', tons: 20, qty_plan: 20, status: 'تم الاتفاق', approval: 'معتمد', date: '2026-11-01' });
B.ins('operations', { code: 'OP-SB', offer: 'OF-SB', truck: 'TR-SB', status: 'جاري التنفيذ', start_date: '2026-11-01', c_rate: 600, s_rate: 500, qty_plan: 20, c_cur: 'جنيه', s_cur: 'جنيه', has_custody: 'لا' });
const CK = 'sid=' + B.sess(B.user('ops-sb', 'operations'));

(async () => {
  // (١) من غير سبب: ٤٠٠ + الرسالة بتقول البديل
  const a = await B.call('POST', '/api/op-stages', { cookie: CK, body: { code: 'OP-SB', stage: 10 } });
  T.ok(a.status === 400, 'مرحلة ١٠ على نقلة قديمة من غير سبب: ٤٠٠', a.status + ' ' + String(a.body).slice(0, 160));
  T.ok(/تم التحميل/.test(String(a.body)), 'الرسالة بتقول المرحلة الناقصة', String(a.body).slice(0, 160));
  T.ok(/backfill/.test(String(a.body)), 'والرسالة بتقول البديل (backfill + سبب)', String(a.body).slice(0, 200));

  // (٢+٣) بأثر رجعي بسبب وتاريخ قديم: ٢٠٠
  const old = '2026-11-05T09:30:00';
  const b = await B.call('POST', '/api/op-stages', { cookie: CK, body: { code: 'OP-SB', stage: 10, backfill: true, event_at: old, reason: 'نقلة قديمة اتبنت قبل سجل المراحل — تسجيل التحرك من ملف التشغيل' } });
  T.ok(b.status === 200, 'بأثر رجعي بسبب مكتوب: ٢٠٠', b.status + ' ' + String(b.body).slice(0, 200));
  const ev = B.D.db.prepare('SELECT * FROM op_stage_events WHERE op=? AND stage=?').get('OP-SB', 10);
  T.ok(!!ev, 'الحدث اتسجل في السجل', ev && ev.stage);
  T.ok(ev && Number(ev.approx) === 1, 'متعلّم إنه تقريبي/بأثر رجعي (approx=1)', ev && ev.approx);
  T.ok(ev && String(ev.reason || '').length >= 10, 'السبب متسجل على الحدث نفسه', ev && String(ev.reason || '').slice(0, 60));
  T.ok(ev && String(ev.event_at).slice(0, 10) === '2026-11-05', 'التاريخ القديم اللي اتبعت هو اللي اتسجل', ev && ev.event_at);
  const al = B.D.db.prepare("SELECT * FROM action_log WHERE action='stage_backfill' AND entity_id=?").get('OP-SB');
  T.ok(!!al, 'وفي سجل التدقيق صف stage_backfill', al && al.action);

  // (٤) بوابة الفلوس لسه شغالة: ٨ بأثر رجعي من غير سعر عميل
  const c = await B.call('POST', '/api/op-stages', { cookie: CK, body: { code: 'OP-SB', stage: 8, backfill: true, event_at: '2026-11-04T09:00:00', reason: 'محاولة تسجيل التحميل بأثر رجعي على نقلة قديمة' } });
  T.ok(c.status === 400, 'مرحلة ٨ (تم التحميل) بأثر رجعي من غير سعر عميل: مرفوضة', c.status + ' ' + String(c.body).slice(0, 200));
  const ev8 = B.D.db.prepare('SELECT 1 FROM op_stage_events WHERE op=? AND stage=8').get('OP-SB');
  T.ok(!ev8, 'ومفيش حدث ٨ اتسجل بالتحايل', !!ev8);
  T.done();
})();
