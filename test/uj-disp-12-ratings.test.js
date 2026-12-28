'use strict';
// ============================================================================
// test/uj-disp-12-ratings.test.js — UJ-DISP-12-1 · UJ-DISP-12-2 · UJ-DISP-12-3
//
//   UJ-DISP-12-1 نافذة التقييم: يفتح بعد التسليم، ١٤ يوم، مرة واحدة لكل طرف.
//   UJ-DISP-12-2 إخفاء التقييم: الطرف التاني مايشوفش النجوم ولا الكلام لحد ما يقيّم هو أو تنتهي المدة.
//   UJ-DISP-12-3 التقييم السالب: نجمتين أو أقل ⇒ سجل في «النزاعات والحوادث» على طول ويفضل مفتوح.
//
// الاختبار بيشغّل الدوال الحقيقية (twoway.state / twoway.submit) على قاعدة حقيقية —
// مفيش قراءة كود: كل فحص بيتنفّذ ويقيس النتيجة.
//
//   node test/uj-disp-12-ratings.test.js
// ============================================================================
const H = require('./_evharness').boot('disp12');
const D = H.D;
const TW = require('../twoway');

const iso = (daysAgo) => new Date(Date.now() - daysAgo * 864e5).toISOString().slice(0, 10);
const REQ = { headers: { 'user-agent': 'uj-disp-12' }, socket: { remoteAddress: '10.1.1.1' } };

(async () => {
  // ---------- الفيكستشر: عميل + سواق + رحلة مسلَّمة ----------
  H.ins('parties', { code: 'CL-R1', name: 'شركة العميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000701', client_class: 'شركة' });
  H.ins('drivers', { code: 'DR-R1', name: 'سواق التقييم', status: 'نشط', approval: 'معتمد', phone: '01000000702', license_no: 'L-1', license_exp: '2029-12-31', national_id: '29001011234567' });
  const offer = D.insert('offers', { date: iso(2), client: 'CL-R1', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضاعة جافة', tons: 10, trucks_needed: 1, status: 'تم الاتفاق', source: 'تطبيق' }, 'admin');
  const mkOp = (status, delivery) => D.insert('operations', { offer, client: 'CL-R1', driver: 'DR-R1', status, from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضاعة جافة', tons: 10, start_date: delivery, delivery_date: delivery, created_by: 'admin' }, 'admin');
  const op = mkOp('تم التسليم', iso(1));       // مسلَّمة أمس ⇒ التقييم مفتوح
  const opOld = mkOp('تم التسليم', iso(40));   // مسلَّمة من ٤٠ يوم ⇒ النافذة قفلت
  const opNew = mkOp('جاري التنفيذ', iso(0));  // لسه مااتسلّمتش

  const cuid = H.user('cl-r1', 'portal', { party: 'CL-R1' });
  const duid = H.user('dr-r1', 'driver', { party: 'DR-R1' });
  const CLIENT = { id: cuid, username: 'cl-r1', name: 'عميل', role: 'portal', party: 'CL-R1' };
  const DRIVER = { id: duid, username: 'dr-r1', name: 'سواق', role: 'driver', party: 'DR-R1' };

  // ---------- UJ-DISP-12-1: النافذة ----------
  const s0 = TW.state(CLIENT, op);
  H.ok('12-1) العميل شايف الرحلة المسلَّمة وقادر يقيّم', !!s0 && s0.delivered === true && s0.can_rate === true, JSON.stringify(s0 && { d: s0.delivered, r: s0.can_rate }));
  H.ok('12-1) آخر ميعاد للتقييم = التسليم + ١٤ يوم', !!s0 && String(s0.deadline || '') === new Date(Date.parse(iso(1) + 'T00:00:00Z') + 14 * 864e5).toISOString().slice(0, 10), s0 && s0.deadline);
  const sOld = TW.state(CLIENT, opOld);
  H.ok('12-1) رحلة مسلَّمة من ٤٠ يوم ⇒ النافذة مقفولة ومفيش تقييم', !!sOld && sOld.closed === true && sOld.can_rate === false, JSON.stringify(sOld && { c: sOld.closed, r: sOld.can_rate }));
  const sNew = TW.state(CLIENT, opNew);
  H.ok('12-1) رحلة لسه مااتسلّمتش ⇒ التقييم مقفول', !!sNew && sNew.can_rate === false && sNew.delivered === false, JSON.stringify(sNew && { d: sNew.delivered, r: sNew.can_rate }));
  let e1 = null; try { TW.submit(CLIENT, { code: opOld, stars: 5 }, REQ); } catch (e) { e1 = e; }
  H.ok('12-1) إرسال بعد انتهاء النافذة مرفوض برسالة', !!e1 && e1.status === 400 && /انتهت مدة التقييم/.test(e1.message), e1 && e1.message);
  let e2 = null; try { TW.submit(CLIENT, { code: opNew, stars: 5 }, REQ); } catch (e) { e2 = e; }
  H.ok('12-1) إرسال قبل التسليم مرفوض', !!e2 && e2.status === 400 && /بعد تسليم الرحلة/.test(e2.message), e2 && e2.message);

  // ---------- UJ-DISP-12-2: الإخفاء لحد ما الطرف التاني يقيّم ----------
  const cRate = TW.submit(CLIENT, { code: op, stars: 4, tags: ['في الميعاد'], note: 'كويس' }, REQ);
  H.ok('12-2) تقييم العميل اتسجل', !!cRate && cRate.state.mine && Number(cRate.state.mine.stars) === 4, JSON.stringify(cRate && cRate.state && cRate.state.mine));
  const dView = TW.state(DRIVER, op);
  H.ok('12-2) السواق مايشوفش نجوم العميل قبل ما يقيّم', !!dView && dView.theirs === null && dView.theirs_pending === true, JSON.stringify(dView && { t: dView.theirs, p: dView.theirs_pending }));
  const dViewAll = JSON.stringify(dView || {});
  H.ok('12-2) الكلام والملاحظات مش ظاهرين للسواق', !/كويس/.test(dViewAll) && !/في الميعاد/.test(dViewAll), dViewAll.slice(0, 200));
  let e3 = null; try { TW.submit(CLIENT, { code: op, stars: 1 }, REQ); } catch (e) { e3 = e; }
  H.ok('12-2) التقييم نهائي — التعديل مرفوض (409)', !!e3 && e3.status === 409 && e3.code === 'RATING_FINAL', e3 && (e3.status + ' ' + e3.code));
  const dRate = TW.submit(DRIVER, { code: op, stars: 5 }, REQ);
  H.ok('12-2) تقييم السواق اتسجل', !!dRate && dRate.state.mine && Number(dRate.state.mine.stars) === 5, JSON.stringify(dRate && dRate.state.mine));
  const cAfter = TW.state(CLIENT, op);
  H.ok('12-2) بعد ما الطرفين قيّموا ⇒ نجوم الطرف التاني بانت', !!cAfter && !!cAfter.theirs && Number(cAfter.theirs.stars) === 5, JSON.stringify(cAfter && cAfter.theirs));

  // ---------- UJ-DISP-12-3: التقييم السالب ----------
  const opNeg = mkOp('تم التسليم', iso(2));
  const neg = TW.submit(CLIENT, { code: opNeg, stars: 2, note: 'العربية وصلت متأخرة ساعتين' }, REQ);
  H.ok('12-3) تقييم بنجمتين اتسجل', !!neg && neg.state.mine && Number(neg.state.mine.stars) === 2, JSON.stringify(neg && neg.state.mine));
  const caseCode = neg && neg.state.mine && neg.state.mine.case_code;
  H.ok('12-3) اتفتح سجل نزاع مرتبط بالتقييم', !!caseCode, caseCode);
  const inc = caseCode ? (D.db.prepare('SELECT * FROM incidents WHERE code=?').get(caseCode) || null) : null;
  H.ok('12-3) السجل نوعه «تقييم سلبي» وحالته مفتوح', !!inc && String(inc.type) === 'تقييم سلبي' && String(inc.status) === 'مفتوح', inc && JSON.stringify({ t: inc.type, s: inc.status }));
  H.ok('12-3) السجل مربوط بالرحلة والطرف اللي اتقيّم', !!inc && String(inc.operation || '') === String(opNeg), inc && inc.operation);
  H.ok('12-3) السجل فيه سبب التقييم', !!inc && /متأخرة/.test(String(inc.details || '')), inc && String(inc.details).slice(0, 120));
  const opNeg2 = mkOp('تم التسليم', iso(2));
  const neg3 = TW.submit(CLIENT, { code: opNeg2, stars: 4 }, REQ);
  H.ok('12-3) تقييم إيجابي مايفتحش نزاع', !!neg3 && !(neg3.state.mine && neg3.state.mine.case_code), JSON.stringify(neg3 && neg3.state.mine));

  process.exit(H.done('uj-disp-12-ratings'));
})().catch((e) => { console.log('SETUP_FAIL ' + (e && e.stack || e)); process.exit(1); });
