'use strict';
// TEST-FIXTURE-FILTER-OFF-1227 (قرار محمد ٢٧ ديسمبر، عبر main): التيست بيعمل صفوف is_test كفيكستشر،
// والفلتر شغال افتراضيًا زي برود — فلازم يتقفل جوه الملف ده بس عشان يقدر يقرا اللي عمله.
// الران كله بيفضل بفلتر شغال (run-all.js زي الأصل) — الإطفاء محلي على مستوى الملف.
process.env.FORCE_TEST_FILTER = '0';
// ============================================================================
// إثبات بنود «شغال» على الكوميت 03875307 — ٢١ ديسمبر ٢٠٢٦
//   node test/uj-shaghal-20261221.test.js
//
// كل سطر هنا بيثبت بند من تاب «بنود الكود» بالكود اللي على 03875307 نفسه،
// مش بوصف الشاشة. اللي بيفشل معناه إن البند مش على الكوميت ده.
// ============================================================================
const path = require('node:path'); const fs = require('node:fs');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, '.testdata-ujshaghal');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';

try {
  const ep = require.resolve(path.join(ROOT, 'envguard'));
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: {
    ROOTS: {}, assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test',
    stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  } };
} catch (e) {}
try {
  const pp = require.resolve(path.join(ROOT, 'procsafe'));
  require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } };
} catch (e) {}

const D = require(path.join(ROOT, 'db'));
const M = require(path.join(ROOT, 'meta'));
const K = require(path.join(ROOT, 'compute'));
const FUEL = require(path.join(ROOT, 'fuel'));
const FA = require(path.join(ROOT, 'fueladmin'));
const INS = require(path.join(ROOT, 'insure'));
const DG = require(path.join(ROOT, 'disputeguide'));

let pass = 0, fail = 0; const failed = [];
const ok = (id, label, cond, extra) => {
  if (cond) { pass++; console.log('✓ ' + id + ' · ' + label); }
  else { fail++; failed.push(id); console.log('✗ ' + id + ' · ' + label + (extra !== undefined ? ' — ' + extra : '')); }
};

const today = new Date().toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const cols = (t) => { try { return new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name)); } catch (e) { return new Set(); } };
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); if (!k.length) return null; return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };

// ---------- بيانات ----------
ins('parties', { code: 'OW-1', name: 'مالك العربية', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', phone: '01000000002' });
ins('parties', { code: 'CL-1', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000001' });
ins('trucks', {
  code: 'TK-1', type: 'تريلا', owner1: 'OW-1', status: 'متاحة', approval: 'معتمد',
  head_plate: 'ط ب ج 1234', tons: 40, expense_cap: 1000,
  insurance_exp: addDays(today, 10), insurance_policy_no: 'POL-1', insurance_company: 'الوطنية',
});

const u = { id: 1, username: 'ow1', name: 'مالك', role: 'portal', party: 'OW-1' };
const party = { code: 'OW-1', name: 'مالك العربية' };
const kind = 'owner';
const mkErr = (s) => (m) => Object.assign(new Error(m), { status: s });
const ctx = {
  bad: mkErr(400), forbid: mkErr(403), nf: mkErr(404),
  prepare: (e, input) => ({ out: input, after: null }),   // نفس عقد server.js:prepare — الحفظ نفسه بيتعمل في fuel.js بـD.insert
  perms: { fuel_wallet: true },
};
const c = K.computeAll();

// ============================================================================
// ١) كتلة السولار — UJ-EXP-04 · 04-1 · 04-2 · 04-3 · 05 · 05-1 · 05-2 · 05-3 · 05-4 · 05-5
//                         UJ-FL-01 · FL-02 · FL-04 · FL-05 · FL-06
// ============================================================================
FUEL.ensureTables();
const wallet0 = D.db.prepare('SELECT * FROM fuel_wallets LIMIT 1').get();
ok('UJ-EXP-05', 'محفظة بترو اب كيان مستقل في النظام (fuel_wallets)', !!wallet0 && wallet0.code === 'WALLET', JSON.stringify(wallet0 && wallet0.code));

// UJ-EXP-05-2 — كارت العربية
const card = FUEL.setCard(ctx, u, party, kind, c, { truck: 'TK-1', serial: 'NFC-0001', tank_l: 150, status: 'مفعلة' });
const cardRow = D.db.prepare('SELECT * FROM fuel_cards WHERE truck=?').get('TK-1');
ok('UJ-EXP-05-2', 'كارت العربية (NFC) بيتسجل على العربية بسعة التانك', !!cardRow && cardRow.nfc_serial === 'NFC-0001' && Number(cardRow.tank_l) === 150, JSON.stringify(cardRow || card));

// UJ-EXP-05-3 / UJ-FL-04 — حدود التعبئة
FUEL.setLimit(ctx, u, party, kind, c, { truck: 'TK-1', amount: 1000, period: 'شهري', per_fill: 500, fills_per_day: 2 });
const limRow = D.db.prepare('SELECT * FROM fuel_limits WHERE truck=?').get('TK-1');
ok('UJ-EXP-05-3', 'حد التعبئة الشهري + حد التعبئة الواحدة + عدد التعبئات في اليوم', !!limRow && Number(limRow.amount_limit) === 1000 && Number(limRow.per_fill_limit) === 500 && Number(limRow.fills_per_day) === 2, JSON.stringify(limRow || null));
ok('UJ-FL-04', 'نفس حدود التعبئة محفوظة ومقروءة من نفس الجدول (fuel_limits)', !!limRow && limRow.period === 'شهري');

// ٢٧ ديسمبر ٢٠٢٦ (قرار محمد — fuel.js:167-170): التعبئة مرفوضة لو رصيد محفظة بترو اب مش كفاية.
// التيست كان بيسجّل تعبئة على محفظة صفر فبقى مرفوض؛ بقى بيشحن المحفظة بالمسار الحقيقي (addTopup) الأول.
// رصيد افتتاحي مباشر على المحفظة — مش شحن مسجَّل، عشان تيستات الشحن (UJ-EXP-05-1) تفضل بتقيس مسارها هي.
D.db.prepare("UPDATE fuel_wallets SET balance=10000, total_topup=10000 WHERE code='WALLET'").run();
// UJ-EXP-04 / UJ-FL-01 — تسجيل تعبئة (بصورة إيصال)
const png1x1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8AAAwAB/wD/AL0AAAAASUVORK5CYII=';
let fill1 = null, fillErr = null;
try {
  fill1 = FUEL.addFill(ctx, u, party, kind, c, {
    truck: 'TK-1', date: today, liters: 200, price: 13.5, total: 2700, odometer: 100000,
    station: 'محطة بترو اب - طريق الإسكندرية', name: 'receipt.png', data: png1x1,
  });
} catch (e) { fillErr = e.message; }
ok('UJ-EXP-04', 'تسجيل تعبئة سولار: العربية + اللتر + السعر + الإجمالي + المحطة + العداد', !!fill1 && /^FF-\d{4}$/.test(fill1.code), fillErr || '');
ok('UJ-FL-01', 'التعبئة بتتسجل بكود مسلسل في سجل fuel_fills', !!fill1 && !!D.db.prepare('SELECT * FROM fuel_fills WHERE code=?').get(fill1.code));

// UJ-EXP-04-1 / UJ-FL-02 — المصروف التلقائي على العربية في نفس الحركة
const fillRow1 = fill1 && D.db.prepare('SELECT * FROM fuel_fills WHERE code=?').get(fill1.code);
const expRow = fillRow1 && fillRow1.expense_code ? D.db.prepare('SELECT * FROM expenses WHERE code=?').get(fillRow1.expense_code) : null;
ok('UJ-EXP-04-1', 'كل تعبئة بتحوّل مصروف على العربية تلقائيًا في نفس الحركة (category=وقود)', !!expRow && expRow.category === 'وقود' && expRow.truck === 'TK-1' && Number(expRow.amount) === 2700, JSON.stringify(expRow && { c: expRow.code, cat: expRow.category, amt: expRow.amount }));
ok('UJ-FL-02', 'المصروف مربوط بكود التعبئة (fill.expense_code) ومش سايب', !!fillRow1 && !!fillRow1.expense_code, fillRow1 && fillRow1.expense_code);

// UJ-EXP-04-2 — صورة إيصال التعبئة
const photo = fillRow1 && fillRow1.photo_id ? D.db.prepare('SELECT * FROM attachments WHERE id=?').get(fillRow1.photo_id) : null;
ok('UJ-EXP-04-2', 'صورة إيصال التعبئة محفوظة كمرفق مربوط بالتعبئة', !!photo && photo.entity === 'fuel_fills' && photo.ref_code === fillRow1.code, JSON.stringify(photo && { id: photo.id, kind: photo.kind }));

// UJ-EXP-04-3 — سقف مصروف العربية
ok('UJ-EXP-04-3', 'سقف مصروف العربية بيتحسب والتجاوز مكتوب في تفاصيل المصروف', !!expRow && /تجاوز سقف العربية/.test(String(expRow.details || '')), expRow && expRow.details);

// تعبئة تانية في نفس اليوم (تنبيه «تعبئتين في يوم») + تعبئة أكبر من التانك (200 > 150×1.1=165)
FUEL.addFill(ctx, u, party, kind, c, { truck: 'TK-1', date: today, liters: 100, price: 13.5, total: 1350, odometer: 100150 });

// UJ-EXP-05-5 — اللي بيتسجل أوتوماتيك واللي يدوي
ok('UJ-EXP-05-5', 'كل تعبئة مسجّلة بمصدرها (source=يدوي) وحالة المطابقة مع بترو اب (match_state)', !!fillRow1 && fillRow1.source === 'يدوي' && !!fillRow1.match_state, JSON.stringify(fillRow1 && { s: fillRow1.source, m: fillRow1.match_state }));
const offNet = FUEL.addFill(ctx, u, party, kind, c, { truck: 'TK-1', date: addDays(today, -1), liters: 50, price: 13.5, total: 675, odometer: 100200, off_network: true });
const offRow = D.db.prepare('SELECT * FROM fuel_fills WHERE code=?').get(offNet.code);
ok('UJ-EXP-05-5', 'تعبئة بره شبكة بترو اب بتتسجل بعلامة (off_network)', !!offRow && Number(offRow.off_network) === 1);

// رصيد المحفظة اترجّع لصفر قبل تيستات الشحن: الرصيد الافتتاحي اللي حطّيناه فوق كان للتعبئة بس،
// وUJ-EXP-05-1 بيقيس إن الشحن ما بيحرّكش الرصيد قبل الاعتماد — لازم يبدأ من صفر زي الأصل.
D.db.prepare("UPDATE fuel_wallets SET balance=0, total_topup=0 WHERE code='WALLET'").run();
// UJ-EXP-05-1 — شحن المحفظة (بعد تأكيد بنكي، والرصيد ما بيتحركش قبل اعتماد الإدارة)
let topup = null, topupErr = null;
try { topup = FUEL.addTopup(ctx, u, party, kind, c, { amount: 5000, method: 'تحويل بنكي', bank_confirmed: true, ref: 'TRX-1' }); } catch (e) { topupErr = e.message; }
const balAfterReq = D.db.prepare('SELECT * FROM fuel_wallets LIMIT 1').get();
ok('UJ-EXP-05-1', 'شحن المحفظة بيتسجل «بانتظار اعتماد الإدارة» والرصيد ما بيتحركش قبل الاعتماد', !!topup && topup.pending === true && Number(balAfterReq.balance) === 0, topupErr || '');
let noBank = null; try { FUEL.addTopup(ctx, u, party, kind, c, { amount: 100 }); } catch (e) { noBank = e.message; }
ok('UJ-EXP-05-1', 'شحن من غير تأكيد البيانات البنكية مرفوض', !!noBank && /تأكيد/.test(noBank), noBank || '');
const dec = FA.decideTopup(u, topup.code, true, {});
const balAfterOk = D.db.prepare('SELECT * FROM fuel_wallets LIMIT 1').get();
ok('UJ-EXP-05-1', 'اعتماد الإدارة بيحط المبلغ في رصيد المحفظة', Number(balAfterOk.balance) === 5000, JSON.stringify({ bal: balAfterOk.balance, dec }));

// UJ-EXP-05-4 / UJ-FL-05 — التنبيهات الستة
// ٢٨ ديسمبر ٢٠٢٦: قاعدة تنبيه «رصيد المحفظة قليل» من `fuel.js:109` = التنبيه بيطلع لما
// `الرصيد < استهلاك ٧ أيام` (dayRate = مجموع استهلاك ٧ أيام ÷ ٧، fuel.js:76) — مفيش alert_min في المسار ده.
// الفيكستشر بيحط رصيد أقل من استهلاك ٧ أيام عشان الشرط يتحقق (كان ٥٠٠٠ والاستهلاك ٤٧٢٥ فالتنبيه ماكانش بيطلع).
D.db.prepare("UPDATE fuel_wallets SET balance=3000 WHERE code='WALLET'").run();
D.bump();
const alerts = FUEL.refreshAlerts(c, party, kind, true);
const types = new Set(alerts.map((a) => a.type));
const SIX = ['تجاوز الحد الشهري', 'تعبئتين في يوم', 'تعبئة أكبر من التانك', 'تعبئة غير مرتبطة برحلة', 'رصيد المحفظة قليل', 'رصيد العربية قليل'];
ok('UJ-EXP-05-4', 'التنبيهات بتتولد من الأرقام نفسها: ' + SIX.filter((x) => types.has(x)).join(' · '), SIX.every((x) => types.has(x)), 'اللي ظهر: ' + Array.from(types).join(' | '));
ok('UJ-FL-05', 'نفس محرّك التنبيهات شغال على نفس البيانات (تعبئتين في يوم ظهر)', types.has('تعبئتين في يوم'));
const a0 = alerts[0];
if (a0) { FUEL.seenAlert(ctx, u, a0.id); ok('UJ-FL-05', 'التنبيه بيتقفل لما حد يبص عليه (state=اتحل)', D.db.prepare('SELECT state FROM fuel_alerts WHERE id=?').get(a0.id).state === 'اتحل'); }

// UJ-FL-06 — استهلاك لكل عربية
const st = FUEL.statement(c, party, kind, today.slice(0, 7));
const st1 = st.find((x) => x.code === 'TK-1');
ok('UJ-FL-06', 'كشف استهلاك شهري لكل عربية: لتر · جنيه · كم · لتر/١٠٠كم · مقابل الشهر اللي فات', !!st1 && st1.liters > 0 && st1.egp > 0 && st1.l_per_100 != null, JSON.stringify(st1 || null));

// home() — اللي البوابة بتقرأه
const home = FUEL.home(c, party, kind, { fuel_wallet: true });
const ht = home.trucks.find((t) => t.code === 'TK-1');
ok('UJ-EXP-05', 'البوابة بتقرأ المحفظة والكارت والحد والاستهلاك والتنبيهات في نداء واحد', !!ht && !!home.wallet && ht.card && ht.limit && ht.month && Array.isArray(home.alerts), JSON.stringify({ card: !!ht && !!ht.card, limit: !!ht && !!ht.limit }));

// قاعدة الحساب: الإجمالي = لتر × سعر
let mismatch = null; try { FUEL.addFill(ctx, u, party, kind, c, { truck: 'TK-1', date: today, liters: 100, price: 13.5, total: 9999, odometer: 200000 }); } catch (e) { mismatch = e.message; }
ok('UJ-EXP-04', 'الإجمالي لازم يساوي اللتر × السعر — فرق أكتر من جنيه مرفوض', !!mismatch && /الإجمالي/.test(mismatch), mismatch || '');

// ============================================================================
// ٢) حقول وحدة التشغيل اللي كانت متسجلة «ناقصة على اللايف»
//     UJ-CLIENT-09 · UJ-LOAD-13 · UJ-LOAD-18 · UJ-VENDOR-09 · UJ-DEP-12
// ============================================================================
const fields = (e) => new Set(((M.entities[e] || {}).fields || []).map((f) => f.k));
const opsF = fields('operations'), trkF = fields('trucks'), ofF = fields('offers');
ok('UJ-CLIENT-09', 'عمود موافقة العميل على الإسناد موجود في سكيما operations (client_ok_by + owner_ok + driver_ok) والحقل مقروء في meta (client_ok)', ['client_ok_by', 'owner_ok', 'driver_ok'].every((k) => cols('operations').has(k)) && opsF.has('client_ok'), Array.from(cols('operations')).filter((k) => /_ok/.test(k)).join(','));
ok('UJ-LOAD-13', 'طلب تأكيد الكمية من العميل: weigh_requested_at + weigh_client + weigh_client_by', ['weigh_requested_at', 'weigh_client', 'weigh_client_by'].every((k) => opsF.has(k)));
ok('UJ-LOAD-18', 'تعليم «مش محتاجة ميزان» بسبب: weigh_skip + weigh_skip_at + weigh_skip_by', ['weigh_skip', 'weigh_skip_at', 'weigh_skip_by'].every((k) => opsF.has(k)));
ok('UJ-VENDOR-09', 'عمودا ربط العربية بالمالك والوكيل موجودان في سكيما trucks (owner_name + agent)', ['owner_name', 'agent'].every((k) => cols('trucks').has(k)), Array.from(cols('trucks')).filter((k) => /owner|agent/.test(k)).join(','));
ok('UJ-VENDOR-09', 'كيان طلبات تغيير المورد/المالك supplier_change_requests موجود', !!M.entities.supplier_change_requests);
ok('UJ-DEP-12', 'سعر العميل في النقلة: operations.client_price (حقل مالي مقروء في meta)', opsF.has('client_price'));
ok('UJ-CLOSE-01-1', 'أنواع مرفقات النقلة: بوليصة شحن · POD · إيصال/فاتورة · صورة · رخصة · تأمين · بطاقة رقم قومي', ['بوليصة شحن', 'إثبات تسليم (POD)', 'إيصال / فاتورة', 'صورة', 'رخصة قيادة', 'التأمين', 'بطاقة الرقم القومي'].every((k) => (M.FIXED.attach_kinds || []).includes(k)), (M.FIXED.attach_kinds || []).length + ' نوع');
ok('UJ-LOAD-34', 'إلغاء النقلة في الطريق: أساس رسوم الإلغاء + حالة الرسوم + سبب الإلغاء', ['cancel_fee_basis', 'cancel_fee_state', 'cancel_reason'].every((k) => opsF.has(k)), Array.from(opsF).filter((k) => /cancel/.test(k)).join(','));

// ============================================================================
// ٣) UJ-IN-05 — تجديد التأمين التلقائي (تجهيز + تنبيه، والتأكيد بشري)
// ============================================================================
try { D.setSetting('insure_renew_lead_days', 30); } catch (e) {}
const due = INS.renewalsDue();
const dueTk = due.ok && (due.rows || []).find((r) => r.unit_code === 'TK-1');
ok('UJ-IN-05', 'الوحدة اللي وثيقتها داخلة المهلة بتيجي في قايمة التجديد بأيامها المتبقية', !!dueTk && dueTk.days_left === 10, JSON.stringify(due && { ok: due.ok, lead: due.lead_days, n: (due.rows || []).length }));
const sweep = INS.renewalSweep();
const ren = D.db.prepare("SELECT * FROM insure_renewals WHERE unit_code='TK-1'").get();
ok('UJ-IN-05', 'التجهيز الدوري بيسجّل صف تجديد «pending» — مفيش تجديد بيتنفذ لوحده', !!ren && ren.status === 'pending', JSON.stringify(ren && { st: ren.status, exp: ren.old_exp }));

// ============================================================================
// ٤) UJ-DISP-11-2 · 11-3 · 11-9 · 11-12 — إجراء مكتوب لكل نوع نزاع/حادث
// ============================================================================
DG.ensure();
const mkInc = (code, type) => { ins('incidents', { code, type, status: 'مفتوح', date: today, created_at: D.now(), note: 'اختبار' }); return code; };
const cases = [
  ['UJ-DISP-11-2', 'حادث', 'حادث مروري'],
  ['UJ-DISP-11-3', 'عطل', 'عطل العربية'],
  ['UJ-DISP-11-9', 'تأخير', 'تأخير'],
  ['UJ-DISP-11-12', 'نزاع مالي', 'نزاع مالي مع العميل'],
];
for (const [id, type, label] of cases) {
  const code = mkInc('INC-' + type.replace(/\s/g, ''), type);
  let s = null, err = null;
  try { s = DG.start(code, { username: 'ops1', name: 'تشغيل' }); } catch (e) { err = e.message; }
  const stt = (() => { try { return DG.state(code); } catch (e) { return null; } })();
  const steps = (stt && (stt.steps || (stt.run && stt.run.steps) || [])) || [];
  ok(id, 'إجراء مكتوب لـ«' + label + '»: بيتفتح على الحادث وبيكون له خطوات', !!s && !err && (steps.length > 0 || (s.steps && s.steps.length > 0)), err || JSON.stringify(stt && Object.keys(stt)));
}

// ============================================================================
// ٤ب) UJ-MT-04 — سجل الأعطال لكل عربية · UJ-LOAD-08 — صورة تذكرة الميزان
// ============================================================================
const TD = require(path.join(ROOT, 'truckdefects'));
try { require(path.join(ROOT, 'appapi')).ensureTables(); } catch (e) {}
try { require(path.join(ROOT, 'linking')); } catch (e) {}
try {
  const d1 = TD.add({ side: 'owner', code: 'OW-1', bad: ctx.bad, nf: ctx.nf, body: { truck: 'TK-1', kind: 'عطل فرامل', date: today, workshop: 'ورشة الجيزة', cost: 2500, note: 'تغيير طقم' } });
  const lst = TD.list({ side: 'owner', code: 'OW-1' });
  const cst = TD.costsOf('TK-1', addDays(today, -30), today);
  ok('UJ-MT-04', 'سجل أعطال مستقل لكل عربية: نوع العطل · التاريخ · الورشة · التكلفة', !!d1 && d1.id > 0 && lst.some((x) => x.id === d1.id && x.workshop === 'ورشة الجيزة') && Number(cst.total) === 2500, JSON.stringify({ n: lst.length, total: cst && cst.total }));
} catch (e) { ok('UJ-MT-04', 'سجل أعطال مستقل لكل عربية', false, e.message); }

const WM = require(path.join(ROOT, 'weighmatch'));
try {
  WM.ensure();
  // النقلة بموافقة معتمدة: server.js:390 (refBlocked) بيرفض أي حقل مربوط بكيان لسه معلّق،
  // وعمليات من نوع «عملية» بتتحسب approvable (approve.js:57). الفيكستشر كان بينشئ OP-1 من غير
  // approval فبقى ياخد 400 «ما زال في انتظار موافقة الإدارة» على سجل العهدة.
  // ده حارس صح (مفيش عهدة على نقلة لسه معتمدة) — الفيكستشر هو اللي كان ناقص، مش الحارس.
  ins('operations', { code: 'OP-1', truck: 'TK-1', client: 'CL-1', driver: 'DR-1', status: 'جاري التنفيذ', start_date: today, from_place: 'القاهرة', to_place: 'أسيوط', approval: 'معتمد', c_rate: 20000, qty: 1, unit: 'طن', c_cur: 'جنيه', s_cur: 'جنيه' });
  // client_price لأن سقف العهدة (٦٠٪ من سعر العميل، fcf278e) بيرفض عهدة على نقلة مش مسعّرة:
  // «سقف مش معروف» = مقفول. ٥٠٠٠ من ٢٠٠٠٠ = ٢٥٪ -> تحت السقف.
  ins('drivers', { code: 'DR-1', name: 'سواق النقلة', status: 'نشط', approval: 'معتمد', phone: '01000000003', user_id: 2 });
  const _h = D.hashPw('Drv!pass1234');
  ins('users', { id: 2, username: 'drv1', name: 'سواق', role: 'driver', party: 'DR-1', salt: _h.salt, hash: _h.hash, active: 1, must_change: 0, email_verified: 1, phone_verified: 1, phone: '01000000003', email: 'drv1@diziel.test' });
} catch (e) { console.log('  (fixture weigh: ' + e.message + ')'); }

// ============================================================================
// ٥) مسارات حقيقية على السيرفر (in-process) — UJ-WEB-7 · UJ-CAP-6 · UJ-RT-3 · UJ-RP-10
// ============================================================================
const { Readable } = require('node:stream');
const mkReq = (method, url, body, headers) => {
  const r = Readable.from([]);
  r.method = method; r.url = url; r.headers = Object.assign({ host: '127.0.0.1' }, headers || {});
  r.socket = { remoteAddress: '127.0.0.1', encrypted: false };
  const _buf = Buffer.from(body === undefined ? '' : JSON.stringify(body));
  r.headers['content-type'] = 'application/json';
  r.headers['content-length'] = String(_buf.length);
  r.push(_buf.length ? _buf : null); r.push(null);
  return r;
};
const mkRes = () => {
  const o = { status: 0, text: '', headers: {} };
  const res = { statusCode: 0, headersSent: false, finished: false };
  res.setHeader = (k, v) => { o.headers[String(k).toLowerCase()] = v; };
  res.getHeader = (k) => o.headers[String(k).toLowerCase()];
  res.removeHeader = () => {};
  res.getHeaders = () => o.headers;
  res.writeHead = (c, h) => { o.status = c; res.statusCode = c; res.headersSent = true; if (h) for (const k of Object.keys(h)) o.headers[k.toLowerCase()] = h[k]; return res; };
  res.write = (b) => { o.text += String(b); return true; };
  res.end = (b) => { if (b !== undefined) o.text += String(b); res.finished = true; o.done = true; return res; };
  res.on = () => res; res.once = () => res; res.emit = () => false; res.removeListener = () => res;
  return { res, o };
};

(async () => {
  try {
    const h = D.hashPw('Admin!pass1234');
    ins('users', { username: 'admin', name: 'مدير', role: 'admin', salt: h.salt, hash: h.hash, active: 1, must_change: 0, email_verified: 1, email: 'admin@diziel.test' });
  } catch (e) {}
  process.env.ADMIN_PASSWORD = 'Admin!pass1234';
  process.env.FEATURE_2FA = '0';
  process.env.DIZIEL_BREAKGLASS = '1';
  const jar = {};
  let handle = null;
  const call = async (who, method, p, body, headers) => {
    const req = mkReq(method, '/api/' + p, body, Object.assign({ 'x-requested-with': 'app' }, jar[who] ? { cookie: jar[who] } : {}, headers || {}));
    const { res, o } = mkRes();
    try { await handle(req, res); } catch (e) { o.status = (e && e.status) || 500; o.text = JSON.stringify({ error: e && e.message }); }
    const sc = o.headers['set-cookie'];
    if (sc) jar[who] = (Array.isArray(sc) ? sc : [sc]).map((c) => String(c).split(';')[0]).join('; ');
    let jn = null; try { jn = JSON.parse(o.text); } catch (e) { jn = { raw: String(o.text).slice(0, 200) }; }
    return { status: o.status, body: jn };
  };
  try { const sv = require(path.join(ROOT, 'server')); handle = sv.server._events.request; } catch (e) { console.log('  (server: ' + e.message + ')'); }
  const lg = await call('admin', 'POST', 'login', { username: 'admin', password: 'Admin!pass1234' });
  ok('UJ-RT-3', 'دخول مدير النظام للفحص الحي', lg.status === 200, 'status ' + lg.status + ' ' + JSON.stringify(lg.body).slice(0,200));

  const lgD = await call('drv1', 'POST', 'login', { username: 'drv1', password: 'Drv!pass1234' });
  const wp1 = await call('drv1', 'POST', 'driver/ops/OP-1/weigh', { side: 'load', gross: 30000, tare: 10000, photo: 'weigh-ticket-1.jpg' });
  const wpRow = D.db.prepare("SELECT * FROM weigh_parts WHERE operation='OP-1'").get();
  ok('UJ-LOAD-08', 'السواق بيسجّل الوزن وبيرفع صورة تذكرة الميزان معاه (photo على كل وزن)', lgD.status === 200 && wp1.status === 200 && !!wpRow && wpRow.photo === 'weigh-ticket-1.jpg' && Number(wpRow.net) === 20000, lgD.status + '/' + wp1.status + ' ' + JSON.stringify(wp1.body).slice(0, 120));

  // سقف العهدة = الأقل بين ٦٠٪ من أجرة النقلة والمتحصّل المعتمد (fcf278e). من غير تحصيل السقف صفر،
  // فالفيكستشر لازم يبان فيه التحصيل الأول — ده الترتيب الحقيقي: بنحصّل من العميل وبعدين نسلّم عهدة.
  ins('ledger', { code: 'TX-1', type: 'تحصيل من عميل', party: 'CL-1', operation: 'OP-1', net: 6000, currency: 'جنيه', review: 'معتمد', void: 'لا', date: today, method: 'تحويل بنكي' });
  const cu = await call('admin', 'POST', 'custody', { operation: 'OP-1', side: 'العميل والمورد', amount: 5000, note: 'عهدة اختبار' });
  const cuRow = D.db.prepare("SELECT * FROM custody WHERE operation='OP-1'").get();
  ok('UJ-TRUCK-07', 'العهدة سجل مستقل مربوط بالنقلة (بتتسجل وتتقري بمراجعتها)', cu.status === 200 && !!cuRow && Number(cuRow.amount) === 5000, cu.status + ' ' + JSON.stringify(cu.body).slice(0, 140));

  const pg = await call('admin', 'GET', 'price-gap');
  ok('UJ-RT-3', 'GET /api/price-gap بيرجّع فرق سعر البيع عن المرجعي (200 + الحقول)', pg.status === 200 && !!pg.body && ('count' in pg.body || 'total_agreed' in pg.body), pg.status + ' ' + JSON.stringify(pg.body).slice(0, 120));

  try {
    D.db.exec('CREATE TABLE IF NOT EXISTS registered_devices (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, did TEXT, label TEXT, last_seen TEXT, status TEXT)');
    D.db.exec('CREATE TABLE IF NOT EXISTS device_locs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, did TEXT, lat REAL, lng REAL, acc REAL, ts INTEGER)');
  } catch (e) {}
  const dm = await call('admin', 'GET', 'devicesmap');
  ok('UJ-CAP-6', 'GET /api/devicesmap بيرجّع خريطة مواقع عربيات الطلب', dm.status === 200, dm.status + ' ' + JSON.stringify(dm.body).slice(0, 120));

  const X = require(path.join(ROOT, 'sheet-export'));
  const _k = X.getKey(true);
  const sxNo = await call('admin', 'GET', 'sheet-export');
  const sxOk = await call('admin', 'GET', 'sheet-export', undefined, { 'x-sync-key': _k });
  ok('UJ-RP-10', 'تصدير الشيتات: مفتاح الربط مطلوب (401 من غيره) وبيرجّع البيانات بالمفتاح (200)', sxNo.status === 401 && sxOk.status === 200, sxNo.status + '/' + sxOk.status);

  const lf = await call('admin', 'POST', 'public/rfq', { name: 'شركة اختبار الموقع', phone: '01000000009', from: 'القاهرة', to: 'أسيوط', cargo: 'بضاعة جافة', tons: 20 });
  const lead = D.db.prepare('SELECT * FROM leads ORDER BY id DESC LIMIT 1').get();
  ok('UJ-WEB-7', 'طلب عرض السعر من الموقع بيتسجل عميل محتمل بمصدر «الموقع»', lf.status === 200 && !!lead && String(lead.source || '') === 'الموقع', lf.status + ' ' + JSON.stringify(lead && { s: lead.source }));

  console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail + (failed.length ? ' · ' + Array.from(new Set(failed)).join(' ') : ''));
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  process.exit(fail ? 1 : 0);
})();
