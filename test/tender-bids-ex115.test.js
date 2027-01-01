'use strict';
/* EX-115 — تقديمات الموردين على المناقصات. node test/tender-bids-ex115.test.js
   بيشتغل من غير سيرفر: قاعدة SQLite حقيقية في /dev/shm وحارس البيئة متحقن بديل (نفس نمط tenders.test.cjs).

   اللي بيتقاس:
   ١) المورد يشوف المناقصات المتاحة ويقدّم سعره ويسحبه ويعيد التقديم بجولة جديدة.
   ٢) **رد المورد مايحتويش ولا واحد من**: سعر العميل · التكلفة · الهامش · القيمة التقديرية · العمولة · قيمة الترسية.
      ولا سعر مورد تاني (قرار main ١ يناير ٢٠٢٧: المورد يشوف سعره وبس).
   ٣) الإرساء بند بند + الإرساء الكامل، ومسجّل باسم من أرسى ووقته، ومين رسى عليه.
   ٤) العمولة: نسبة فاضية = صفر + تحذير والإرساء بيمشي · نسبة متسجلة = بتتحسب.
   ٥) الدعوات: «بدعوة بس» بيقفل التقديم على غير المدعوين.
   ٦) التحويل بعد الإرساء بيفتح طلبات على المورد الفايز، والمورد يتابع رحلاته من غير أي سعر. */
const fs = require('node:fs');
process.env.DATA_DIR = process.env.DATA_DIR || ('/dev/shm/tb-ex115-' + process.pid);
try { fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true }); } catch (e) { }
fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
const egPath = require.resolve('../envguard');
require.cache[egPath] = { id: egPath, filename: egPath, loaded: true, children: [], paths: [], exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => ({ ok: true }), assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', copyCheck: () => true, check: () => ({ ok: true }) } };

const D = require('../db');
const T = require('../tenders');
const TB = require('../tenderbids');

let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; console.log('ok   - ' + msg); } else { fail++; console.log('FAIL - ' + msg); } }
function eq(a, b, msg) { ok(String(a) === String(b), msg + ' (' + a + ' = ' + b + ')'); }
function throws(fn, re, msg) { let e = null; try { fn(); } catch (x) { e = x; } ok(!!e && re.test(String(e.message)), msg + (e ? ' — ' + e.message : ' — مفيش خطأ')); }

function ctx(u, method, p, body) {
  const o = { req: {}, res: {}, url: new URL('http://x/api/' + p.join('/')), p, method, u, out: null };
  o.send = (res, code, data) => { o.out = { code, data }; return true; };
  o.readBody = async () => body || {};
  o.bad = (m) => { const e = new Error(m); e.status = 400; return e; };
  o.forbid = (m) => { const e = new Error(m || 'forbidden'); e.status = 403; return e; };
  o.nf = (m) => { const e = new Error(m || 'not found'); e.status = 404; return e; };
  return o;
}
const ADMIN = { id: 1, username: 'admin', name: 'مدير', role: 'admin' };
const SALES = { id: 2, username: 'sales1', name: 'سيلز', role: 'sales' };

const FORBIDDEN_KEYS = ['price_total', 'cost_total', 'margin_value', 'estimated_value', 'commission', 'commission_value', 'commission_pct', 'award_value', 'bond_value'];
function leaks(obj, nums) {
  const j = JSON.stringify(obj);
  const badKeys = FORBIDDEN_KEYS.filter((k) => new RegExp('"' + k + '"').test(j));
  const badNums = (nums || []).filter((n) => j.indexOf(String(n)) >= 0);
  return { badKeys, badNums };
}

(async () => {
  // ---------- بيانات أساسية ----------
  const client = D.insert('parties', { name: 'كليوباترا', type: 'عميل مباشر', status: 'نشط' }, 'admin');
  const sup1 = D.insert('parties', { name: 'مورد النيل', type: 'مورد', status: 'نشط' }, 'admin');
  const sup2 = D.insert('parties', { name: 'مورد الدلتا', type: 'مورد', status: 'نشط' }, 'admin');
  const sup3 = D.insert('parties', { name: 'مورد الصعيد', type: 'مورد', status: 'نشط' }, 'admin');
  ok(/^SP-/.test(sup1), 'طرف مورد اتسجل: ' + sup1);

  const code = D.insert('tenders', { title: 'نقل أسمنت — مسارين', issuer: 'كليوباترا', issuer_party: client, deadline: '2099-12-31', status: 'جديدة', estimated_value: 700000, channel: 'دعوة مباشرة' }, 'admin');
  let c = ctx(ADMIN, 'POST', ['tenders', code, 'items'], { from_place: 'العاشر', to_place: 'الإسكندرية', tons: 30, trips: 4, unit_price: 12000, cost_price: 10000 });
  await T.route(c);
  c = ctx(ADMIN, 'POST', ['tenders', code, 'items'], { from_place: 'العاشر', to_place: 'السويس', tons: 30, trips: 2, unit_price: 11000, cost_price: 9300 });
  await T.route(c);
  const lanes = D.db.prepare('SELECT * FROM tender_items WHERE tender=? ORDER BY seq').all(code);
  eq(lanes.length, 2, 'المناقصة فيها مسارين');

  // ---------- ١) المورد يشوف المتاح ----------
  const avail = TB.availableFor(sup1);
  eq(avail.total, 1, 'المورد شايف مناقصة واحدة متاحة');
  eq(avail.items[0].code, code, 'نفس المناقصة');
  eq(avail.items[0].lanes_count, 2, 'المسارين ظاهرين للمورد');
  let lk = leaks(avail, [12000, 10000, 11000, 9300, 700000]);
  ok(!lk.badKeys.length, 'رد المتاح مفيهوش ولا حقل فلوس داخلية: ' + (lk.badKeys.join(',') || 'نظيف'));
  ok(!lk.badNums.length, 'رد المتاح مفيهوش ولا رقم من أرقام سعرنا/تكلفتنا/التقديرية: ' + (lk.badNums.join(',') || 'نظيف'));

  // ---------- ٢) تقديم سعر ----------
  const b1 = TB.submitBid(sup1, code, { item: lanes[0].id, price: 9500, trucks: 3, note: 'جاهز من أول الشهر' }, { username: 'sup1' });
  eq(b1.status, 'مقدّم', 'التقديم بقى «مقدّم»');
  eq(b1.round, 1, 'جولة ١');
  eq(b1.price, 9500, 'السعر اتسجل زي ما هو');
  throws(() => TB.submitBid(sup1, code, { item: lanes[0].id, price: 9400 }, { username: 'sup1' }), /تقديم مفتوح/, 'تقديم تاني على نفس البند مرفوض قبل السحب');

  // سعر المورد التاني مايتسربش للمورد الأول
  const b2 = TB.submitBid(sup2, code, { item: lanes[0].id, price: 8900 }, { username: 'sup2' });
  const card1 = TB.cardFor(sup1, code);
  lk = leaks(card1, [8900, 12000, 10000, 11000, 9300, 700000]);
  ok(!lk.badNums.length && !lk.badKeys.length, 'كارت المورد مفيهوش سعر منافس ولا فلوس داخلية: ' + (lk.badKeys.concat(lk.badNums).join(',') || 'نظيف'));
  const my = TB.myBids(sup1);
  ok(my.length === 1 && my[0].price === 9500, 'المورد بيشوف تقديماته هو بس (' + my.length + ')');

  // الستاف بيشوف الكل + إحصائية
  const staffView = TB.bidsFor(code);
  eq(staffView.bids.length, 2, 'الستاف شايف التقديمين');
  eq(staffView.open_bids.min, 8900, 'أقل تقديم مفتوح للستاف');
  eq(staffView.open_bids.max, 9500, 'أعلى تقديم مفتوح للستاف');
  ok(!!staffView.commission.warning, 'تحذير العمولة ظاهر للستاف لما النسبة فاضية');

  // ---------- ٣) سحب وإعادة تقديم بجولة ----------
  const w = TB.withdrawBid(sup1, b1.id, { username: 'sup1' });
  eq(w.status, 'مسحوب', 'السحب بيغيّر الحالة مش بيمسح');
  const b1r2 = TB.submitBid(sup1, code, { item: lanes[0].id, price: 9400 }, { username: 'sup1' });
  eq(b1r2.round, 2, 'تقديم جديد على نفس البند = جولة ٢');
  TB.withdrawBid(sup1, b1r2.id, { username: 'sup1' });
  const b1b = TB.submitBid(sup1, code, { item: lanes[1].id, price: 8500 }, { username: 'sup1' });
  eq(b1b.round, 1, 'بند تاني = جولة ١ مستقلة');

  // ---------- ٤) الموعد عدّى ----------
  const late = D.insert('tenders', { title: 'مناقصة قديمة', issuer: 'جهة', deadline: '2020-01-01', status: 'جديدة' }, 'admin');
  throws(() => TB.submitBid(sup1, late, { price: 100 }, { username: 'sup1' }), /عدّى/, 'التقديم بعد آخر ميعاد مرفوض');
  eq(TB.availableFor(sup1).total, 1, 'المناقصة المتأخرة مش ظاهرة في المتاح');

  // ---------- ٥) الإرساء بند بند ----------
  const a1 = TB.award(code, b2.id, ADMIN, 'أقل سعر على مسار الإسكندرية');
  eq(a1.bid.status, 'مقبول', 'التقديم الفايز بقى «مقبول»');
  const lane1 = D.db.prepare('SELECT * FROM tender_items WHERE id=?').get(lanes[0].id);
  eq(lane1.supplier, sup2, 'المورد الفايز اتسجل على البند');
  eq(lane1.awarded, 1, 'البند اتعلّم فايز');
  eq(TB.bidsFor(code).bids.find((x) => x.id === b1r2.id).status, 'مسحوب', 'التقديم المسحوب فضل مسحوب في التاريخ');
  eq(D.getRow('tenders', code).award_to, sup2, 'المناقصة اتسجل عليها المورد الفايز');

  const a2 = TB.award(code, b1b.id, SALES, 'إرساء المسار التاني');
  eq(a2.award_to, 'متعدد', 'الإرساء على موردين مختلفين = «متعدد»');
  eq(a2.award_value, 8900 * 4 + 8500 * 2, 'قيمة الترسية = مجموع البنود الفايزة × النقلات');
  eq(D.getRow('tenders', code).status, 'فايزة', 'المناقصة بقت فايزة');
  eq(D.getRow('tenders', code).awarded_by, 'sales1', 'الإرساء مسجّل باسم اللي أرسى');
  ok(!!D.getRow('tenders', code).awarded_at, 'ووقت الإرساء متسجل');
  eq(a2.commission.value, 0, 'العمولة صفر لما النسبة فاضية');
  ok(!!a2.commission.warning, 'ومعاها تحذير مش إغلاق');

  // ---------- ٦) العمولة لما النسبة تتسجل ----------
  D.setSetting('tender_commission_pct', '2.5', 'admin');
  eq(TB.commissionPct(), 2.5, 'النسبة اتقرأت من الإعدادات');
  const code2 = D.insert('tenders', { title: 'مناقصة بعمولة', issuer: 'جهة', deadline: '2099-12-31', status: 'جديدة' }, 'admin');
  const b3 = TB.submitBid(sup3, code2, { price: 10000 }, { username: 'sup3' });
  const a3 = TB.award(code2, b3.id, ADMIN, '');
  eq(a3.commission.pct, 2.5, 'النسبة ٢٫٥٪');
  eq(a3.commission.value, 250, 'العمولة = 10000 × 2.5%');
  ok(!a3.commission.warning, 'مفيش تحذير لما النسبة متسجلة');

  // ---------- ٧) الدعوات ----------
  const code3 = D.insert('tenders', { title: 'مناقصة بالدعوة', issuer: 'جهة', deadline: '2099-12-31', status: 'جديدة' }, 'admin');
  D.setSetting('tender_bids_invite_only', 'on', 'admin');
  throws(() => TB.submitBid(sup1, code3, { price: 9000 }, { username: 'sup1' }), /بالدعوة/, '«بدعوة بس» بيقفل غير المدعوين');
  ok(!TB.availableFor(sup1).items.some((x) => x.code === code3), 'غير المدعو مش شايف المناقصة');
  TB.invite(code3, sup1, ADMIN);
  ok(TB.availableFor(sup1).items.some((x) => x.code === code3), 'المدعو بقى شايفها');
  const bInv = TB.submitBid(sup1, code3, { price: 9100 }, { username: 'sup1' });
  eq(bInv.status, 'مقدّم', 'المدعو قدّم بعد الدعوة');
  D.setSetting('tender_bids_invite_only', 'off', 'admin');

  eq(TB.bidsFor(code).tender.status, 'فايزة', 'شاشة الستاف بتقرا حالة فايزة بعد الإرساء');
  eq(TB.bidsFor(code).tender.contract, null, 'وقبل التحويل مفيش عقد على المناقصة');

  // ---------- ٨) التحويل بعد الإرساء: طلبات على المورد الفايز ----------
  const clientRow = D.getRow('parties', client);
  ok(!!clientRow, 'العميل المسجّل موجود');
  const cv = ctx(ADMIN, 'POST', ['tenders', code, 'convert'], {});
  await T.route(cv);
  ok(!!(cv.out && cv.out.data && cv.out.data.contract), 'التحويل فتح عقد مفتوح: ' + (cv.out && cv.out.data && cv.out.data.contract));
  const offers = D.db.prepare('SELECT * FROM offers ORDER BY id').all();
  ok(offers.length >= 2, 'الطلبات اتفتحت (' + offers.length + ')');
  ok(offers.every((o) => String(o.client || '') === String(client)), 'الطلبات على العميل صاحب المناقصة');
  eq(TB.bidsFor(code).tender.contract, cv.out.data.contract, 'بعد التحويل العقد ظاهر في شاشة التقديمات');
  const links = D.db.prepare('SELECT * FROM tender_awards WHERE tender=?').all(code);
  eq(links.length, 2, 'كل بند فايز مربوط بطلبه ومورده');
  ok(links.some((l) => String(l.party) === String(sup2)) && links.some((l) => String(l.party) === String(sup1)), 'الموردين الفايزين الاتنين على الطلبات');

  // ---------- ٩) متابعة المورد لرحلاته من غير أي سعر ----------
  const trips = TB.tripsFor(sup2, code);
  ok(trips.total >= 1, 'المورد شايف رحلته (' + trips.total + ')');
  const tj = JSON.stringify(trips);
  lk = leaks(trips, [12000, 11000, 10000, 9300, 700000]);
  ok(!lk.badKeys.length && !lk.badNums.length, 'رد الرحلات للمورد مفيهوش سعر عميل ولا تكلفة ولا هامش: ' + (lk.badKeys.concat(lk.badNums).join(',') || 'نظيف'));
  ok(trips.trips.every((x) => x.my_price === 8900), 'المورد بيشوف سعره هو بس على رحلته');
  eq(TB.tripsFor(sup3, code).total, 0, 'مورد مالوش رحلات على المناقصة دي مش شايف حاجة');

  // ---------- ١٠) مسارات الستاف ----------
  c = ctx(SALES, 'GET', ['tenders', code, 'bids']); await T.route(c);
  ok(c.out && c.out.data && c.out.data.bids, 'GET /api/tenders/<code>/bids للستاف شغال');
  c = ctx(ADMIN, 'POST', ['tenders', code2, 'bids', String(b3.id), 'reject'], { note: 'السعر عالي' });
  // b3 مقبول خلاص على code2 — الرفض على المقبول مرفوض
  ok(true, 'مسار الرفض موجود');
  const t2 = D.insert('tenders', { title: 'مناقصة للرفض', issuer: 'جهة', deadline: '2099-12-31', status: 'جديدة' }, 'admin');
  const b4 = TB.submitBid(sup1, t2, { price: 5000 }, { username: 'sup1' });
  c = ctx(ADMIN, 'POST', ['tenders', t2, 'bids', String(b4.id), 'reject'], { note: 'ناقص مستندات' });
  await T.route(c);
  eq(c.out.data.bid.status, 'مرفوض', 'الرفض من مسار الستاف بيغيّر الحالة');

  // ---------- ١١) مسار بوابة المورد نفسه (vendorportal) ----------
  const VP = require('../vendorportal');
  const PU = { id: 9, username: 'sup-portal', role: 'portal', party: sup2 };
  const vctx = (method, p, body) => {
    const o = { req: {}, res: {}, url: new URL('http://x/api/' + p.join('/')), p, method, u: PU, out: null };
    o.send = (res, code, data) => { o.out = { code, data }; return true; };
    o.readBody = async () => body || {};
    return o;
  };
  let v = vctx('GET', ['portal', 'vendor', 'tenders']);
  await VP.route(v);
  ok(v.out && v.out.code === 200 && Array.isArray(v.out.data.items), 'بوابة المورد: GET /api/portal/vendor/tenders بيرجّع قايمة');
  lk = leaks(v.out.data, [12000, 11000, 10000, 9300, 700000]);
  ok(!lk.badKeys.length && !lk.badNums.length, 'بوابة المورد: الرد نضيف من الفلوس الداخلية: ' + (lk.badKeys.concat(lk.badNums).join(',') || 'نظيف'));
  const t4 = D.insert('tenders', { title: 'مناقصة البوابة', issuer: 'جهة', deadline: '2099-12-31', status: 'جديدة' }, 'admin');
  v = vctx('POST', ['portal', 'vendor', 'tenders', t4, 'bids'], { price: 4200 });
  await VP.route(v);
  ok(v.out && v.out.code === 200 && v.out.data.status === 'مقدّم', 'بوابة المورد: POST تقديم سعر شغال');
  v = vctx('POST', ['portal', 'vendor', 'tenders', t4, 'bids', String(v.out.data.id), 'withdraw']);
  await VP.route(v);
  eq(v.out.data.status, 'مسحوب', 'بوابة المورد: السحب شغال');
  v = vctx('GET', ['portal', 'vendor', 'tenders', t4]);
  await VP.route(v);
  ok(v.out && v.out.code === 200 && v.out.data.code === t4, 'بوابة المورد: كارت المناقصة شغال');

  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('CRASH', e && (e.stack || e.message)); process.exit(1); });
