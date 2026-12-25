'use strict';
// ============================================================================
// إثبات سلوك — إصلاحات الأعمدة الوهمية (بند phantom-columns، ٢١ ديسمبر ٢٠٢٦)
//
// كل قسم بيدخل بيانات حقيقية ويقرا الرقم الصح من نفس المسار اللي الشاشة/الموقع بيستخدموه.
//   payoutgate · site (الموقع العام) · csdesk · pubtrack · tripreopen · stages(clientPriceOk + العدّاد) · odo · portal(supplier)
//
//   node test/phantom-columns-evidence.test.js
// ============================================================================
const H = require('./_evharness').boot('phantom');
const { ok, ins, call, db } = H;

const p2 = (n) => String(n).padStart(2, '0');
const now = new Date();
const TODAY = now.getFullYear() + '-' + p2(now.getMonth() + 1) + '-' + p2(now.getDate());
const MONTH = TODAY.slice(0, 7);
const D = (n) => MONTH + '-' + p2(n);

// ---------- بيانات أساسية ----------
ins('parties', { code: 'EV-C1', name: 'شركة أ', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('parties', { code: 'EV-S1', name: 'مورد النقل', type: 'مورد', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('trucks', { code: 'EV-T1', head_plate: 'EV-T1', status: 'في عملية', tons: 40, supplier: 'EV-S1', approval: 'معتمد', is_test: 0 });
ins('offers', { code: 'EV-OF1', date: D(1), client: 'EV-C1', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, status: 'تم الاتفاق', approval: 'معتمد', is_test: 0 });
const mkOp = (code, status, extra) => ins('operations', Object.assign({
  code, offer: 'EV-OF1', truck: 'EV-T1', status, start_date: D(2), delivery_date: D(3), on_time: 'نعم',
  c_rate: 1000, s_rate: 800, qty_plan: 20, c_cur: 'EGP', s_cur: 'EGP', approval: 'معتمد', is_test: '0', settled: 'لا'
}, extra || {}));
mkOp('EV-OP1', 'تم التسليم');
mkOp('EV-OP2', 'تم التسليم');
mkOp('EV-OP3', 'تم التسليم');
mkOp('EV-OPG', 'تم التسليم');   // للنقلة اللي عليها الصرف

const admin = H.user('ev-admin', 'admin');
const C = H.sess(admin);

(async () => {
  // ---------- ١) بوابة الصرف (فلوس) ----------
  H.T.item = 'payoutgate';
  const PG = require('../payoutgate');
  ins('ledger', { code: 'TX-C1', operation: 'EV-OPG', party: 'EV-C1', type: 'تحصيل من عميل', net: 10000, review: 'معتمد', void: 'لا', currency: 'EGP' });
  const chk = PG.check('EV-OPG');
  ok('مستحق المورد على النقلة = ١٦٠٠٠ (٢٠ × ٨٠٠)', chk.payout === 16000, JSON.stringify(chk));
  ok('المحصّل المعتمد = ١٠٠٠٠', chk.collected === 10000, chk.collected);
  ok('الناقص = ٦٠٠٠', chk.missing === 6000, chk.missing);
  ok('الصرف ممنوع (ok=false) قبل تغطية المصروف', chk.ok === false, chk.ok);
  const enf = PG.enforce('EV-OPG', { username: 'ev-admin', role: 'admin' }, {});
  ok('الحارس بيرفض برسالة فيها الأرقام', enf.ok === false && /16,000/.test(enf.message) && /6,000/.test(enf.message), String(enf.message).slice(0, 160));
  ins('ledger', { code: 'TX-C2', operation: 'EV-OPG', party: 'EV-C1', type: 'تحصيل من عميل', net: 6000, review: 'معتمد', void: 'لا', currency: 'EGP' });
  const chk2 = PG.check('EV-OPG');
  ok('بعد تغطية المصروف: الصرف مسموح', chk2.ok === true && chk2.collected === 16000 && chk2.missing === 0, JSON.stringify(chk2));

  // ---------- ٢) الموقع العام: الخطوط اللي بنغطيها ----------
  H.T.item = 'site';
  delete require.cache[require.resolve('../site')];
  const SITE = require('../site');   // نسخة جديدة — الكاش الداخلي ممكن يكون اتملى قبل إدخال البيانات
  const st = SITE.stats();
  const route = (st.routes || []).find((r) => r.a === 'القاهرة' && r.b === 'أسيوط');
  ok('قسم الخطوط في الموقع فيه الخط (٤ نقلات مسلَّمة على نفس الخط)', !!route && route.c === 4 && st.delivered === 4, 'routes=' + JSON.stringify(st.routes) + ' delivered=' + st.delivered);

  // ---------- ٣) دعوة رضا العميل: الطرف بيتسجل ----------
  H.T.item = 'csdesk';
  const CS = require('../csdesk');
  const inv = CS.invite('EV-OP1', { username: 'ev-admin', role: 'admin' });
  ok('دعوة رضا العميل اتسجلت', inv && inv.ok, JSON.stringify(inv));
  const csRow = db.prepare('SELECT party, party_name FROM cs_satisfaction WHERE operation=?').get('EV-OP1');
  ok('الدعوة مربوطة بالعميل (مش فاضية)', csRow && csRow.party === 'EV-C1', JSON.stringify(csRow));
  ok('اسم العميل متسجل', csRow && csRow.party_name === 'شركة أ', csRow && csRow.party_name);

  // ---------- ٤) رقم التتبع على العرض ----------
  H.T.item = 'pubtrack';
  const PB = require('../pubtrack');
  const tno = PB.ensureTrackNo('EV-OP2');
  ok('رقم تتبع اتولّد للنقلة', !!tno && /^DZ[A-Z0-9]{10}$/.test(tno), tno);
  ok('الرقم محفوظ على العرض (مصدر واحد)', db.prepare('SELECT track_no FROM offers WHERE code=?').get('EV-OF1').track_no === tno, db.prepare('SELECT track_no FROM offers WHERE code=?').get('EV-OF1').track_no);
  ok('نفس الرقم بيرجّع نفس النقلة', PB.ensureTrackNo('EV-OP2') === tno, 'ثابت');
  const byT = PB.byTrackNo(tno);
  ok('البحث برقم التتبع بيلاقي نقلة العرض', !!byT && byT.offer === 'EV-OF1', byT && (byT.code + '/' + byT.offer));

  // ---------- ٥) إعادة فتح النقلة: العدد مشتق مش مخزّن ----------
  H.T.item = 'tripreopen';
  const TR = require('../tripreopen');
  const closedOp = 'EV-OP3';
  db.prepare("UPDATE operations SET status='مقفلة مالياً' WHERE code=?").run(closedOp);
  const rp1 = TR.reopen({ opCode: closedOp, reason: 'مراجعة الحساب بعد شكوى العميل', user: { username: 'ev-admin', name: 'ev-admin' } });
  ok('إعادة فتح النقلة المقفولة', rp1 && rp1.ok && rp1.to === 'تم التسليم', JSON.stringify(rp1).slice(0, 160));
  ok('عدد مرات إعادة الفتح = ١', rp1.reopen_count === 1, rp1.reopen_count);
  ok('السبب والمين محفوظين على النقلة', (() => { const r = db.prepare('SELECT reopen_reason, reopened_by FROM operations WHERE code=?').get(closedOp); return !!r.reopen_reason && r.reopened_by === 'ev-admin'; })(), JSON.stringify(db.prepare('SELECT reopen_reason, reopened_by FROM operations WHERE code=?').get(closedOp)));
  db.prepare("UPDATE operations SET status='مقفلة مالياً' WHERE code=?").run(closedOp);
  const rp2 = TR.reopen({ opCode: closedOp, reason: 'تصحيح تاني على نفس النقلة', user: { username: 'ev-admin', name: 'ev-admin' } });
  ok('المرة التانية: العدد = ٢ (مشتق من الأحداث)', rp2.reopen_count === 2, rp2.reopen_count);
  db.prepare("UPDATE operations SET status='مقفلة مالياً' WHERE code=?").run(closedOp);
  ok('state() بيقرا نفس العدد المشتق', TR.state(closedOp).reopen_count === 2, TR.state(closedOp).reopen_count);

  // ---------- ٦) حاجز سعر العميل (compute مش عمود مخزّن) ----------
  H.T.item = 'stages/clientPriceOk';
  const SG = require('../stages');
  const okPrice = SG.clientPriceOk('EV-OP1');
  ok('نقلة مسعّرة: الحاجز بيفتح بالسعر المحسوب ٢٠٠٠٠', okPrice.ok === true && okPrice.price === 20000, JSON.stringify(okPrice));
  mkOp('EV-OPN', 'جاري التنفيذ', { c_rate: null });
  const noPrice = SG.clientPriceOk('EV-OPN');
  ok('نقلة من غير سعر عميل: الحاجز بيقفل بالرسالة الصح', noPrice.ok === false && /سعر العميل/.test(String(noPrice.why)), JSON.stringify(noPrice));

  // ---------- ٧) العدّاد: العمود موجود والمرحلة بتسجله ----------
  H.T.item = 'odo';
  // تجهيز المراحل السابقة (٣ قبول و١٢ وصول التسليم) عشان المسار يقبل ٧ و١٣
  const mkStage = (code, stage) => db.prepare('INSERT INTO op_stage_events(op,stage,event_at,recorded_at,by_user,by_role) VALUES(?,?,?,?,?,?)').run(code, stage, new Date().toISOString(), new Date().toISOString(), 'ev-admin', 'admin');
  // 2026-12-24: بوابة ترتيب المراحل (stageguard.js — كوميت eba2104b، TRIP-01…TRIP-15) بتمنع
  // تخطي مرحلة، فالتسليم (١٣) محتاج «تحرك للتسليم» (١٠) و«وصول للتسليم» (١٢).
  mkStage('EV-OP1', 3); mkStage('EV-OP1', 10); mkStage('EV-OP1', 12);
  ins('attachments', { entity: 'operations', ref_code: 'EV-OP1', kind: 'إثبات تسليم (POD)', name: 'pod.pdf', filename: 'pod.pdf', stored: 1, at: TODAY });
  const s7 = await call('POST', '/api/op-stages', { cookie: C, body: { code: 'EV-OP1', stage: 7, reason: 'وصول للتحميل — قراءة العدّاد', odo: 120500 } });
  ok('تسجيل مرحلة الوصول للتحميل بالعدّاد', s7.status === 200, s7.status + ' ' + s7.body.slice(0, 160));
  ok('قراءة البداية اتخزنت على النقلة (١٢٠٥٠٠)', db.prepare('SELECT odo_start FROM operations WHERE code=?').get('EV-OP1').odo_start === 120500, db.prepare('SELECT odo_start FROM operations WHERE code=?').get('EV-OP1').odo_start);
  // مرحلة التسليم (١٣) بيسجّلها السائق — بنجهّز حساب سائق على النقلة
  ins('drivers', { code: 'EV-D1', name: 'سائق', phone: '01000000021', status: 'نشط', approval: 'معتمد', license_status: 'سارية', is_test: 0 });
  const drv = H.user('ev-drv', 'driver', { party: 'EV-D1', phone_verified: 1, phone: '01000000021' });
  const CD = H.sess(drv);
  db.prepare("UPDATE operations SET driver='EV-D1', status='في الطريق' WHERE code='EV-OP1'").run();
  // سلسلة المراحل المطلوبة قبل التسليم (بوابة stageguard — eba2104b): ٨ تم التحميل · ٩ عهدة
  mkStage('EV-OP1', 8); mkStage('EV-OP1', 9);
  // 2026-12-24: بوابة التسليم (delivergate.js — قرار محمد ٢٢ ديسمبر ٢٠٢٦) بتمنع التسليم والحساب مفتوح.
  // سيناريو ٥ في نفس القرار: الشركة بشروط آجل مابتتقفلش — النقلة هنا آجلة، والبوابة بتعدّي.
  { const _of = db.prepare('SELECT offer FROM operations WHERE code=?').get('EV-OP1');
    if (_of && _of.offer) db.prepare('UPDATE offers SET pay_terms=? WHERE code=?').run('آجل', _of.offer); }
  const s13 = await call('POST', '/api/driver/stage', { cookie: CD, body: { stage: 13, odo: 120900, event_at: new Date().toISOString() } });
  ok('تسجيل مرحلة التسليم بالعدّاد', s13.status === 200, s13.status + ' ' + s13.body.slice(0, 160));
  ok('قراءة النهاية اتخزنت (١٢٠٩٠٠)', db.prepare('SELECT odo_end FROM operations WHERE code=?').get('EV-OP1').odo_end === 120900, db.prepare('SELECT odo_end FROM operations WHERE code=?').get('EV-OP1').odo_end);
  const OD = require('../odo');
  const stl = OD.settle('EV-OP1');
  ok('تسوية الكم: ٤٠٠ كم من قراءتين', stl && stl.km === 400, JSON.stringify(stl));
  // صيانة الشاحنة كانت بتقرا odo_end (عمود مش موجود) فعدادها كان بيرجع null دايمًا
  const TM = require('../truckmaint');
  const tmSt = TM.status('EV-T1');
  ok('عداد العربية في الصيانة = قراءة النهاية (١٢٠٩٠٠)', tmSt && tmSt.odo_km === 120900, JSON.stringify(tmSt && { odo: tmSt.odo_km }));
  const tmLog = TM.log({ truck: 'EV-T1', kind: 'زيت وفلاتر' }, 'EV-ADM');
  const tmNext = db.prepare("SELECT at_km, next_km FROM truck_maint WHERE truck='EV-T1' ORDER BY id DESC LIMIT 1").get();
  ok('صيانة جديدة بتتسجل من العدّاد: ١٢٠٩٠٠ + ١٠٠٠٠ = ١٣٠٩٠٠', tmNext && tmNext.at_km === 120900 && tmNext.next_km === 130900, JSON.stringify(tmNext) + ' ' + JSON.stringify(tmLog && { ok: true }));

  // ---------- ٨) إشعار اعتراض البوليصة: المورد بيتلاقى ----------
  H.T.item = 'portal/supplier';
  ins('bols', { bol_no: 'BOL-1', op_code: 'EV-OP1', version: 1, status: 'valid', seal_no: 'SEAL-1', verify_code: 'VC-1', snapshot: '{}', lawyer_draft: 1, issued_by: 'EV-ADM', issued_at: '2026-12-21T00:00:00Z' });
  const supQ = db.prepare("SELECT o.code, COALESCE(NULLIF(o.supplier_snap,''), (SELECT t.supplier FROM trucks t WHERE t.code=o.truck)) AS supplier FROM operations o WHERE o.code=(SELECT op_code FROM bols WHERE bol_no=?)").get('BOL-1');
  ok('استعلام الاعتراض بيرجّع المورد (مش فاضي)', supQ && supQ.supplier === 'EV-S1', JSON.stringify(supQ));

    H.done('phantom columns');

})().catch((e) => { console.log("CRASH " + (e && e.stack || e)); process.exit(2); });

  // DELIVER-GATE (سيناريو ٤، قرار ٢٢ ديسمبر): التسليم مقفول والحساب مفتوح — بنسجّل تحصيل معتمد بقيمة المستحق (٢٠٫٠٠٠) زي ما المكتب بيعمل في الواقع
  ins('ledger', { code: 'TX-ODO-1', operation: 'EV-OP1', party: 'EV-C1', type: 'تحصيل من عميل', net: 20000, review: 'معتمد', void: 'لا', is_test: 0 });