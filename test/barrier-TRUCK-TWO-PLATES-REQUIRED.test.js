'use strict';
// ============================================================================
// test/barrier-TRUCK-TWO-PLATES-REQUIRED.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   قرار محمد ٢٩ ديسمبر ١:١٨ص: الوحدة التشغيلية = قاطرة + مقطورة + سائق.
//   تريلا أو جرار من غير مقطورة مربوطة = مفيش تشغيل (جامبو مش محتاج مقطورة).
//   الفحص على راوت النقلات الحقيقي + وحدة القاعدة الحقيقية.
//   node test/barrier-TRUCK-TWO-PLATES-REQUIRED.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('two-plates');
const T = H.harness('TRUCK-TWO-PLATES-REQUIRED');
const TU = require('../truckunit');

(async () => {
  // بوابة توثيق العربية (٧٠٪) مش موضوع الحاجز ده — بنخليها صفر عشان الفحص يشوف بوابة الوحدة نفسها
  // الإطلاق المرحلي: الوضع «منع» للفحص الأساسي (بيمنع الجديد والقديم)، وبعدين بنفحص مسار التحذير لوحده
  try { B.D.setSetting('truck_unit_mode', 'block', 'qa'); } catch (e) { }
  try { B.D.setSetting('docs_gate_min_trucks', 0, 'qa'); B.D.setSetting('docs_gate_min_drivers', 0, 'qa'); } catch (e) { }
  B.ins('places', { code: 'PL-CAI', name: 'القاهرة', lat: 30.0444, lng: 31.2357, kind: 'مدينة', active: 1 });
  B.ins('places', { code: 'PL-ASY', name: 'أسيوط', lat: 27.1809, lng: 31.1837, kind: 'مدينة', active: 1 });
  B.ins('parties', { code: 'SP-T1', name: 'مورد مقطورات', type: 'مورد', status: 'نشط' });
  B.ins('drivers', { code: 'DRV-T1', name: 'سواق وحدة', phone: '01000007771', national_id: '29001011234567', license_no: '9', license_exp: '2028-12-31', status: 'نشط', approval: 'معتمد', head_exp: '2028-12-31', insurance_exp: '2028-12-31', created_at: '2026-12-31T00:00:00.000Z' });
  // بوابة الإسناد (صورة وجه + سجل تجاري + تأمين) مش موضوع الحاجز ده — بنسجّلها معتمدة عشان الفحص يوصل لبوابة الوحدة
  for (const k of ['صورة', 'بطاقة / سجل تجاري', 'التأمين']) B.ins('attachments', { entity: 'drivers', ref_code: 'DRV-T1', kind: k, name: 'd.jpg', mime: 'image/jpeg', size: 10, stored: 'qa', review: 'معتمد', created_at: new Date().toISOString(), created_by: 'qa' });
  B.ins('trailers', { code: 'TRL-T1', plate: 'م ق ط 1001', type: 'تريلا', status: 'متاحة' });
  B.ins('trailers', { code: 'TRL-T2', plate: 'م ق ط 1002', type: 'تريلا', status: 'متاحة' });
  B.ins('trucks', { code: 'TRK-T1', head_plate: 'ن ق ل 2001', type: 'تريلا', status: 'متاحة', trailer: '', approval: 'معتمد', head_exp: '2028-12-31', insurance_exp: '2028-12-31', created_at: '2026-12-31T00:00:00.000Z' });          // تريلا بلا مقطورة
  B.ins('trucks', { code: 'TRK-T2', head_plate: 'ن ق ل 2002', type: 'تريلا', status: 'متاحة', trailer: 'TRL-T1', approval: 'معتمد', head_exp: '2028-12-31', insurance_exp: '2028-12-31', created_at: '2026-12-31T00:00:00.000Z' });    // تريلا بمقطورة نوعها فاضي
  B.ins('trucks', { code: 'TRK-T3', head_plate: 'ن ق ل 2003', type: 'جامبو', status: 'متاحة', trailer: '', approval: 'معتمد', head_exp: '2028-12-31', insurance_exp: '2028-12-31', created_at: '2026-12-31T00:00:00.000Z' });          // جامبو
  B.ins('trucks', { code: 'TRK-T4', head_plate: 'ن ق ل 2004', type: 'جرار', status: 'متاحة', trailer: 'TRL-T2', approval: 'معتمد', head_exp: '2028-12-31', insurance_exp: '2028-12-31', created_at: '2026-12-31T00:00:00.000Z' });     // جرار بمقطورة
  B.ins('trucks', { code: 'TRK-T7', head_plate: 'ن ق ل 2007', type: 'تريلا', status: 'متاحة', trailer: '', approval: 'معتمد', head_exp: '2028-12-31', insurance_exp: '2028-12-31', created_at: '2020-01-01T00:00:00.000Z' });   // صف قديم قبل التشغيل
  B.ins('trailers', { code: 'TRL-T9', plate: 'م ق ط 1009', type: '', status: 'متاحة' });   // مقطورة بلا نوع
  B.ins('trucks', { code: 'TRK-T9', head_plate: 'ن ق ل 2009', type: 'تريلا', status: 'متاحة', trailer: 'TRL-T9', approval: 'معتمد', head_exp: '2028-12-31', insurance_exp: '2028-12-31', created_at: '2026-12-31T00:00:00.000Z' });
  B.ins('trucks', { code: 'TRK-T5', head_plate: 'ن ق ل 2005', type: 'قلاب', status: 'متاحة', trailer: 'TRL-T2', approval: 'معتمد', head_exp: '2028-12-31', insurance_exp: '2028-12-31', created_at: '2026-12-31T00:00:00.000Z' });     // نوع غير معتمد
  // كل عربيات الفحص «جديدة» (اتسجلت بعد تاريخ التشغيل) ⇒ القاعدة تمنعها. TRK-T7 قديمة عن قصد.
  for (const _t of ['TRK-T1', 'TRK-T2', 'TRK-T3', 'TRK-T4', 'TRK-T5', 'TRK-T6', 'TRK-T8', 'TRK-T9']) { try { B.D.db.prepare("UPDATE trucks SET created_at='2026-12-31T00:00:00.000Z' WHERE code=?").run(_t); } catch (e) { } }
  const uid = B.user('qa.ops.tp', 'operations');
  const CK = 'sid=' + B.sess(uid);

  const mk = (truck, extra) => B.call('POST', '/api/operations', { cookie: CK, body: Object.assign({ truck, driver: 'DRV-T1', from_place: 'القاهرة', to_place: 'أسيوط', from_place_id: 'PL-CAI', to_place_id: 'PL-ASY', cargo: 'أسمنت', status: 'جاري التنفيذ', start_date: '2026-12-31' }, extra || {}) });

  // ٠) TRUCK-UNIT-BLOCK-BY-DEFAULT (قرار محمد ٢٩ ديسمبر ٢٠٢٦): الافتراضي «منع» مش «تحذير»
  {
    try { B.D.db.prepare("DELETE FROM settings WHERE k='truck_unit_mode'").run(); } catch (e) { }
    const TU = require('../truckunit');
    T.ok(TU.cfgMode() === 'block', '٠ · من غير أي إعداد: الوضع = block (منع)', TU.cfgMode());
    const old = B.D.db.prepare("SELECT code,type,trailer FROM trucks WHERE code='TRK-T1'").get();
    T.ok(!!old, '٠ · عربية قديمة موجودة للفحص', old);
  }
  // ١) تريلا بلا مقطورة = مرفوض
  const r1 = await mk('TRK-T1');
  T.ok(r1.status === 400, 'تريلا بلا مقطورة ⇒ ٤٠٠ (مفيش تشغيل)', r1.status + ' ' + String(r1.body).slice(0, 160));
  T.ok(/مقطورة/.test(String((r1.json || {}).error || '')), 'والرسالة بتقول المقطورة ناقصة', (r1.json || {}).error);
  const c1 = B.D.db.prepare('SELECT COUNT(*) c FROM operations WHERE truck=?').get('TRK-T1').c;
  T.ok(c1 === 0, 'ومفيش صف نقلة اتحفظ للعربية دي', c1);

  // ٢) تريلا بمقطورة **ليها نوع** = مقبول
  const r2 = await mk('TRK-T2');
  T.ok(r2.status === 200, 'تريلا بمقطورة بنوع ⇒ ٢٠٠', r2.status + ' ' + String(r2.body).slice(0, 160));

  // ٢ب) TRAILER-TYPE-MANDATORY (قرار محمد ٢٩ ديسمبر): مقطورة بلا نوع ⇒ ٤٠٠ ومفيش حفظ
  const r2b = await mk('TRK-T9');
  T.ok(r2b.status === 400, 'تريلا بمقطورة **بلا نوع** ⇒ ٤٠٠', r2b.status + ' ' + String(r2b.body).slice(0, 160));
  T.ok(/نوع المقطورة/.test(String((r2b.json || {}).error || '')), 'والرسالة بتقول إن نوع المقطورة ناقص', (r2b.json || {}).error);
  T.ok(B.D.db.prepare('SELECT COUNT(*) c FROM operations WHERE truck=?').get('TRK-T9').c === 0, 'ومفيش صف نقلة اتحفظ');
  const ty = (B.D.db.prepare('SELECT type FROM trailers WHERE code=?').get('TRL-T9') || {}).type || '';
  T.ok(String(ty) === '', 'والنوع ما اتعبّاش أوتوماتيك (مفيش تخمين)', ty);

  // ٢ج) عربية **قديمة** (قبل تاريخ البوابة) بلا مقطورة ⇒ منع كمان (قرار محمد: مفيش استثناء)
  {
    B.ins('trucks', { code: 'TRK-OLD', head_plate: 'ق د ي 1000', type: 'تريلا', status: 'متاحة', trailer: '', approval: 'معتمد', head_exp: '2028-12-31', insurance_exp: '2028-12-31', created_at: '2026-01-01T00:00:00.000Z' });
    const rOld = await mk('TRK-OLD');
    T.ok(rOld.status === 400, '٢ج · عربية قديمة بلا مقطورة ⇒ ٤٠٠ (المنع مابيستثنيش القديم)', rOld.status + ' ' + String(rOld.body).slice(0, 140));
    T.ok(B.D.db.prepare('SELECT COUNT(*) c FROM operations WHERE truck=?').get('TRK-OLD').c === 0, '٢ج · ومفيش صف اتحفظ');
  }
  // ٣) جامبو بلا مقطورة = مقبول
  const r3 = await mk('TRK-T3');
  T.ok(r3.status === 200, 'جامبو بلا مقطورة ⇒ ٢٠٠ (مش محتاج مقطورة)', r3.status + ' ' + String(r3.body).slice(0, 160));

  // ٤) جرار بمقطورة = مقبول
  const r4 = await mk('TRK-T4');
  T.ok(r4.status === 200, 'جرار بمقطورة ⇒ ٢٠٠', r4.status + ' ' + String(r4.body).slice(0, 160));

  // ٥) نوع غير معتمد (قلاب) = مرفوض
  const r5 = await mk('TRK-T5');
  T.ok(r5.status === 400, 'نوع شاحنة غير معتمد ⇒ ٤٠٠', r5.status + ' ' + String(r5.body).slice(0, 160));
  T.ok(/جامبو|معتمد/.test(String((r5.json || {}).error || '')), 'والرسالة بتسمّي الأنواع المعتمدة', (r5.json || {}).error);

  // ٦) التعديل كمان: تحويل نقلة لعربية تريلا بلا مقطورة = مرفوض
  const code = (r2.json || {}).code;
  if (code) {
    const p1 = await B.call('PUT', '/api/operations/' + encodeURIComponent(code), { cookie: CK, body: { truck: 'TRK-T1' } });
    T.ok(p1.status === 400, 'تعديل النقلة لعربية بلا مقطورة ⇒ ٤٠٠', p1.status + ' ' + String(p1.body).slice(0, 160));
    const after = B.D.db.prepare('SELECT truck FROM operations WHERE code=?').get(code) || {};
    T.ok(String(after.truck) === 'TRK-T2', 'والعربية في القاعدة ما اتغيّرتش', after.truck);
  } else T.ok(false, 'النقلة اتعملت ولها كود', r2.body);

  // ٧) تعبئة نوع المقطورات بالجملة: بتعبّي اللي له قاطرة، وبتتخطى اللي مالهاش
  B.ins('trailers', { code: 'TRL-T3', plate: 'م ق ط 1003', type: '', status: 'متاحة' });
  B.ins('trailers', { code: 'TRL-T4', plate: 'م ق ط 1004', type: '', status: 'متاحة' });
  B.ins('trucks', { code: 'TRK-T6', head_plate: 'ن ق ل 2006', type: 'جرار', status: 'متاحة', trailer: 'TRL-T4', approval: 'معتمد', head_exp: '2028-12-31', insurance_exp: '2028-12-31', created_at: '2026-12-31T00:00:00.000Z' });
  const bf = TU.backfillTrailerTypes();
  T.ok(bf.filled >= 1, 'التعبئة بالجملة بتعبّي مقطورات ليها قاطرة', bf.filled);
  T.ok(String((B.D.db.prepare('SELECT type FROM trailers WHERE code=?').get('TRL-T4') || {}).type || '') === 'جرار', 'والمقطورة التانية خدت نوع قاطرتها', (B.D.db.prepare('SELECT type FROM trailers WHERE code=?').get('TRL-T4') || {}).type);
  T.ok(String((B.D.db.prepare('SELECT type FROM trailers WHERE code=?').get('TRL-T3') || {}).type || '') === '', 'والمقطورة اللي مالهاش قاطرة فضلت زي ما هي', 'TRL-T3');
  // ٨) الإطلاق المرحلي: الوضع الافتراضي «تحذير» — العربية القديمة تعدّي بتحذير مسجّل
  try { B.D.setSetting('truck_unit_mode', 'warn', 'qa'); } catch (e) { }
  const r6 = await mk('TRK-T7');
  T.ok(r6.status === 200, 'عربية قديمة بلا مقطورة ⇒ ٢٠٠ (تحذير مسجّل مش منع)', r6.status + ' ' + String(r6.body).slice(0, 140));
  const warns = B.D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='truck_unit_warn'").get().c;
  T.ok(warns >= 1, 'والتحذير اتسجل في التدقيق', warns);
  // ٩) المفتاح: تحويل الوضع لمنع يمنع القديم كمان
  B.ins('trucks', { code: 'TRK-T8', head_plate: 'ن ق ل 2008', type: 'تريلا', status: 'متاحة', trailer: '', approval: 'معتمد', head_exp: '2028-12-31', insurance_exp: '2028-12-31', created_at: '2020-01-01T00:00:00.000Z' });
  B.D.setSetting('truck_unit_mode', 'block', 'qa');
  const r7 = await mk('TRK-T8');
  T.ok(r7.status === 400, 'بعد ما الوضع بقى «منع» ⇒ القديمة كمان مرفوضة', r7.status + ' ' + String(r7.body).slice(0, 140));
  // ١٠) منطق المرحلتين من الموديول مباشرة: «تحذير» + عربية جديدة = منع · «تحذير» + عربية قديمة = تحذير
  try { B.D.db.prepare("INSERT INTO settings(k,v) VALUES('truck_unit_since','2025-01-01') ON CONFLICT(k) DO UPDATE SET v='2025-01-01'").run(); B.D.bump(); } catch (e) { }
  try { B.D.setSetting('truck_unit_mode', 'warn', 'qa'); } catch (e) { }
  const dNew = TU.decide('TRK-T1');
  T.ok(dNew.action === 'block', 'وضع «تحذير» + عربية جديدة بعد التشغيل ⇒ منع', dNew.action);
  const dOld = TU.decide('TRK-T7');
  T.ok(dOld.action === 'warn', 'وضع «تحذير» + عربية قديمة ⇒ تحذير مسجّل', dOld.action);
  T.done();
})();
