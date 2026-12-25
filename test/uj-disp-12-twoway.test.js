'use strict';
// ============================================================================
// UJ-DISP-12-1 / 12-2 / 12-3 — التقييم في الاتجاهين (twoway.js):
//   ١) نافذة التقييم: ١٤ يوم من التسليم، وبعدها مقفول.
//   ٢) التقييم مخفي: الطرف التاني ما يشوفش النجوم قبل ما يقيّم هو كمان أو تنتهي المدة.
//   ٣) التقييم السالب (نجمتين أو أقل): سجل في النزاعات والحوادث على طول.
//   node test/uj-disp-12-twoway.test.js
// ============================================================================
const H = require('./_evharness').boot('disp12');
const D = H.D, ins = H.ins, now = D.now();
const TW = require('../twoway');

const day = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toISOString().slice(0, 10); };

ins('parties', { code: 'CL-TW', type: 'عميل مباشر', name: 'عميل التقييم', status: 'نشط', approval: 'معتمد', created_at: now, is_test: 0 });
ins('drivers', { code: 'DR-TW', name: 'سواق التقييم', status: 'نشط', approval: 'معتمد', created_at: now, is_test: 0 });
ins('offers', { code: 'OF-TW', date: '2026-12-10', client: 'CL-TW', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', price: 1000, tons: 10, approval: 'معتمد', created_at: now, is_test: 0 });
ins('operations', { code: 'OP-TW1', offer: 'OF-TW', client: 'CL-TW', driver: 'DR-TW', status: 'تم التسليم', start_date: day(-2), delivery_date: day(-2), truck: 'TR-TW', tons: 10, c_rate: 1000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0 });
ins('operations', { code: 'OP-TW2', offer: 'OF-TW', client: 'CL-TW', driver: 'DR-TW', status: 'تم التسليم', start_date: day(-30), delivery_date: day(-30), truck: 'TR-TW', tons: 10, c_rate: 1000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0 });
try { D.bump(); } catch (e) { }

const uClient = { id: 901, username: 'cl-tw', role: 'portal', party: 'CL-TW', name: 'عميل' };
const uDriver = { id: 902, username: 'dr-tw', role: 'driver', party: 'DR-TW', name: 'سواق' };
const req = { headers: { 'user-agent': 'test' }, socket: { remoteAddress: '10.0.0.9' } };

(async () => {
  // ---------- ١) النافذة ----------
  const st1 = TW.state(uClient, 'OP-TW1');
  H.ok(st1 && st1.can_rate === true && st1.closed === false, 'UJ-DISP-12-1: التقييم مفتوح للعميل بعد التسليم (داخل الـ١٤ يوم)', JSON.stringify({ can: st1 && st1.can_rate, dl: st1 && st1.deadline }));
  H.ok(st1 && st1.deadline === day(12), 'UJ-DISP-12-1: آخر يوم للتقييم = التسليم + ١٤ يوم', st1 && st1.deadline);

  const stOld = TW.state(uClient, 'OP-TW2');
  H.ok(stOld && stOld.closed === true && stOld.can_rate === false, 'UJ-DISP-12-1: بعد ٣٠ يوم النافذة مقفولة', JSON.stringify({ closed: stOld && stOld.closed, can: stOld && stOld.can_rate }));
  let err = null; try { TW.submit(uClient, { code: 'OP-TW2', stars: 5 }, req); } catch (e) { err = e; }
  H.ok(err && /انتهت مدة التقييم/.test(err.message), 'UJ-DISP-12-1: تقييم بعد النافذة بيترفض', err && err.message);

  // ---------- ٢) الإخفاء ----------
  const a = TW.submit(uClient, { code: 'OP-TW1', stars: 5, note: 'تمام' }, req);
  H.ok(a && a.ok === true, 'UJ-DISP-12-2: العميل قيّم', JSON.stringify(a && a.stars));
  const driverView = TW.state(uDriver, 'OP-TW1');
  H.ok(driverView && driverView.theirs === null && driverView.theirs_pending === true, 'UJ-DISP-12-2: السواق مش شايف تقييم العميل قبل ما يقيّم', JSON.stringify({ theirs: driverView && driverView.theirs, pending: driverView && driverView.theirs_pending }));
  const b = TW.submit(uDriver, { code: 'OP-TW1', stars: 4 }, req);
  H.ok(b && b.ok === true, 'UJ-DISP-12-2: السواق قيّم', JSON.stringify(b && b.stars));
  const clientAfter = TW.state(uClient, 'OP-TW1');
  H.ok(clientAfter && clientAfter.theirs && clientAfter.theirs.stars === 4, 'UJ-DISP-12-2: بعد ما الطرفين قيّموا، تقييم التاني بقى ظاهر', JSON.stringify(clientAfter && clientAfter.theirs));

  // ---------- ٣) السالب ----------
  ins('operations', { code: 'OP-TW3', offer: 'OF-TW', client: 'CL-TW', driver: 'DR-TW', status: 'تم التسليم', start_date: day(-1), delivery_date: day(-1), truck: 'TR-TW', tons: 10, c_rate: 1000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0 });
  try { D.bump(); } catch (e) { }
  const neg = TW.submit(uClient, { code: 'OP-TW3', stars: 2, note: 'العربية اتأخرت' }, req);
  H.ok(neg && neg.case_code, 'UJ-DISP-12-3: تقييم بنجمتين بيفتح سجل نزاع على طول', JSON.stringify(neg && neg.case_code));
  const inc = D.db.prepare('SELECT code,type,status,operation FROM incidents WHERE code=?').get(String(neg.case_code));
  H.ok(inc && inc.type === 'تقييم سلبي' && inc.status === 'مفتوح' && inc.operation === 'OP-TW3', 'UJ-DISP-12-3: السجل في «النزاعات والحوادث» مفتوح ومربوط بالنقلة', JSON.stringify(inc));

  ins('operations', { code: 'OP-TW4', offer: 'OF-TW', client: 'CL-TW', driver: 'DR-TW', status: 'تم التسليم', start_date: day(-1), delivery_date: day(-1), truck: 'TR-TW', tons: 10, c_rate: 1000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0 });
  try { D.bump(); } catch (e) { }
  const pos = TW.submit(uClient, { code: 'OP-TW4', stars: 4 }, req);
  H.ok(pos && !pos.case_code, 'UJ-DISP-12-3: تقييم ٤ نجوم مش بيفتح نزاع', JSON.stringify(pos && pos.case_code));

  H.done('التقييم في الاتجاهين — نافذة ١٤ يوم · مخفي لحد ما الطرفين يقيّموا · السالب بيفتح نزاع');
})().catch((e) => { console.error(e); process.exit(1); });
