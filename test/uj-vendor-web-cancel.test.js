'use strict';
// ============================================================================
// ٧ بنود كانت «بلا دليل» — UJ-WEB-7 · UJ-VENDOR-10 · 11 · 12 · 14 · UJ-CLIENT-15 · UJ-LOAD-34
//   node test/uj-vendor-web-cancel.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-vwc-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require(path.join(ROOT, 'db'));
const bad = (m) => Object.assign(new Error(m), { status: 400 });
const forbid = (m) => Object.assign(new Error(m), { status: 403 });
const nf = (m) => Object.assign(new Error(m), { status: 404 });
const now = D.now();

// ================= UJ-WEB-7: نموذج عرض سعر الموقع → فرصة (ليد) =================
(async () => {
  let salesErr = null;
  try { D.db.prepare("INSERT INTO users(username,name,role,employee,active,salt,hash,created_at) VALUES(?,?,?,?,1,?,?,?)").run('sales1', 'سيلز', 'sales', 'سيلز واحد', 's', 'h', now); } catch (e) { salesErr = e.message; }
  try { require(path.join(ROOT, 'salesflag')).set(true, 'test'); } catch (e) { salesErr = (salesErr || '') + ' flag:' + e.message; }
  const LR = require(path.join(ROOT, 'landing-rfq'));
  const call = async (body, ip) => {
    let out = null;
    const ctx = {
      p: ['public', 'rfq'], method: 'POST', req: { headers: { 'x-requested-with': 'app' } }, res: {},
      send: (res, code, obj) => { out = { code, obj }; return true; },
      readBody: async () => body, bad, ip: ip || '41.0.0.' + Math.floor(Math.random() * 250),
    };
    const handled = await LR.route(ctx);
    return { handled, out };
  };
  const r1 = await call({ name: 'مصنع النور', phone: '01000000777', from: 'القاهرة', to: 'الإسكندرية', cargo: 'حديد', trucks: '2' });
  ok(r1.handled === true && r1.out && r1.out.code === 200 && r1.out.obj.ok === true, 'UJ-WEB-7 · الطلب اتحوّل لليد بنجاح', JSON.stringify(r1.out));
  const lead = D.db.prepare("SELECT * FROM leads WHERE phone='01000000777' ORDER BY id DESC LIMIT 1").get();
  ok(!!lead, 'UJ-WEB-7 · صف الليد اتكتب في جدول العملاء المحتملين');
  ok(lead && lead.source === 'الموقع', 'UJ-WEB-7 · مصدر الليد = الموقع', lead && lead.source);
  ok(lead && lead.stage === 'جديدة', 'UJ-WEB-7 · الليد بيبدأ مرحلة «جديدة» في المسار', lead && lead.stage);
  ok(lead && /مصنع النور/.test(String(lead.notes || '')), 'UJ-WEB-7 · تفاصيل الطلب (الاسم والخط والبضاعة) مكتوبة على الليد');
  ok(lead && !!lead.sales_emp, 'UJ-WEB-7 · الليد ليه صاحب من المبيعات', (lead && lead.sales_emp) || ('insert: ' + salesErr));
  const r2 = await call({ name: 'مصنع النور', phone: '01000000777', from: 'القاهرة', to: 'طنطا' });
  const dup = D.db.prepare("SELECT * FROM leads WHERE phone='01000000777' ORDER BY id DESC LIMIT 1").get();
  ok(r2.out && r2.out.obj.ok === true && dup && +dup.is_dup === 1, 'UJ-WEB-7 · نفس الموبايل خلال ٢٤ ساعة بيتسجل «مكرر» مش بيتمسح', dup && String(dup.is_dup));
  ok(dup && String(dup.dup_of || '').length > 0, 'UJ-WEB-7 · المكرر بيشاور على الطلب الأصلي', dup && dup.dup_of);
  const before = D.db.prepare('SELECT COUNT(*) c FROM leads').get().c;
  const r3 = await call({ name: 'روبوت', phone: '01000000888', website: 'http://spam.example' });
  const after = D.db.prepare('SELECT COUNT(*) c FROM leads').get().c;
  ok(r3.out && r3.out.obj.ok === true && after === before, 'UJ-WEB-7 · فخ الروبوتات بيرد نجاح من غير ما يسجل ليد', before + '→' + after);

  // ================= UJ-VENDOR-10: المورد بيستلم الطلب ويرد =================
  const Q = require(path.join(ROOT, 'quotes'));
  D.db.exec("CREATE TABLE IF NOT EXISTS supplier_quotes (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, offer TEXT, supplier TEXT, status TEXT, price REAL, basis TEXT, trucks REAL, take REAL, requested_at TEXT, deadline TEXT, replied_at TEXT, seen_at TEXT, note TEXT, agreed INTEGER, confirm_at TEXT, updated_at TEXT)");
  D.db.exec("CREATE TABLE IF NOT EXISTS offers (code TEXT PRIMARY KEY, client TEXT, status TEXT, from_place TEXT, to_place TEXT, trucks_needed REAL, s_currency TEXT, date TEXT, created_at TEXT)");
  D.db.prepare("INSERT OR REPLACE INTO offers(code,client,status,from_place,to_place,trucks_needed,s_currency,date,created_at) VALUES(?,?,?,?,?,?,?,?,?)").run('OF-1', 'C-1', 'قيد التسعير', 'القاهرة', 'أسوان', 2, 'EGP', '2026-12-20', now);
  D.db.prepare("INSERT INTO supplier_quotes(code,offer,supplier,status,requested_at,deadline) VALUES(?,?,?,?,?,?)").run('SQ-1', 'OF-1', 'SUP-1', 'بانتظار الرد', now, new Date(Date.now() + 864e5).toISOString());   // محدّث 22/12: كان تاريخ ثابت عدّى، بقى +٢٤ ساعة من وقت التشغيل
  const _off = new Map([['OF-1', { code: 'OF-1', status: 'قيد التسعير', s_currency: 'EGP', client: 'C-1', trucks_needed: 2 }]]);
  const fakeC = { maps: new Proxy({ off: _off, ops: new Map(), par: new Map(), trk: new Map(), sup: new Map() }, { get: (t, k) => (k in t ? t[k] : new Map()) }),
    R: { operations: [], offers: [], trucks: [], parties: [], drivers: [], shortages: [], incidents: [] }, today: '2026-12-21', S: D.getSettings() };
  const list = Q.forSupplier(fakeC, 'SUP-1', false);
  ok(Array.isArray(list) && list.length === 1 && list[0].status === 'بانتظار الرد', 'UJ-VENDOR-10 · طلب عرض السعر بيظهر للمورد في بوابته', JSON.stringify(list && list[0] && list[0].status));
  ok(list[0].open === true, 'UJ-VENDOR-10 · الطلب مفتوح للرد');
  let replied = null;
  try {
    replied = Q.portalReply({ u: { username: 'sup_user' }, bad, forbid, nf, x: { perms: { quote: true }, p: { code: 'SUP-1' }, c: fakeC } }, { perms: { quote: true }, p: { code: 'SUP-1' }, c: fakeC }, 'SQ-1', { price: 12000, basis: 'للنقلة' });
  } catch (e) { replied = { err: e.message }; }
  const q1 = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='SQ-1'").get();
  ok(q1 && q1.price === 12000 && q1.status !== 'بانتظار الرد', 'UJ-VENDOR-10 · رد المورد بيتسجل على الطلب', (replied && (replied.err || JSON.stringify(replied))) || (q1 && (q1.status + ' · ' + q1.price)));

  // ================= UJ-VENDOR-11: تنفيذ الخدمة وإثباتها =================
  const PP = require(path.join(ROOT, 'podpolicy'));
  D.db.exec("CREATE TABLE IF NOT EXISTS attachments (id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT, ref_code TEXT, kind TEXT, name TEXT, mime TEXT, size INTEGER, stored TEXT, note TEXT)");
  PP.ensure();
  ok(PP.hasProof({ code: 'OP-POD-1' }) === false, 'UJ-VENDOR-11 · من غير إثبات تسليم مفيش اعتماد');
  try { D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,stored) VALUES('operations',?,?,?,?)").run('OP-POD-1', PP.ALT_SIGN, 'توقيع العميل', 'x'); } catch (e) { }
  ok(PP.hasProof({ code: 'OP-POD-1' }) === true, 'UJ-VENDOR-11 · إثبات التسليم (توقيع/كود/صورة) بيفتح الاعتماد');
  try { D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,stored) VALUES('operations',?,?,?,?)").run('OP-POD-1', require(path.join(ROOT, 'compute')).POD_KIND, 'pod.jpg', 'x'); } catch (e) { }
  ok(PP.hasProof({ code: 'OP-POD-1' }) === true, 'UJ-VENDOR-11 · صورة POD كمان بتتحسب إثبات');
  let blocked = null;
  try { PP.guardClose({ code: 'OP-POD-2', status: 'تم التسليم' }, bad); } catch (e) { blocked = e; }
  ok(!!blocked, 'UJ-VENDOR-11 · الإقفال من غير إثبات بيترفض', blocked && blocked.message);

  // ================= UJ-VENDOR-12: تسجيل التكلفة على العربية =================
  const CA = require(path.join(ROOT, 'caracct'));
  try { D.db.prepare("INSERT OR REPLACE INTO parties(code,name,type,phone,status) VALUES(?,?,?,?,?)").run('SUP-1', 'مورد النقل', 'مورد', '01000000001', 'نشط'); } catch (e) { }
  try { D.db.prepare("INSERT OR REPLACE INTO trucks(code,head_plate,supplier,type,status) VALUES(?,?,?,?,?)").run('TRK-1', 'أ ب ج 123', 'SUP-1', 'قلاب', 'شغالة'); } catch (e) { }
  D.db.exec("CREATE TABLE IF NOT EXISTS car_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL, kind TEXT NOT NULL, category TEXT, amount REAL, date TEXT, note TEXT, by_kind TEXT, by_code TEXT, created_at TEXT, void INTEGER DEFAULT 0, void_reason TEXT, void_by TEXT, void_at TEXT)");
  D.bump();
  let added = null;
  try { added = CA.add({ side: 'supplier', code: 'SUP-1', body: { truck: 'TRK-1', kind: 'expense', category: 'وقود', amount: 850, date: '2026-12-20', note: 'تعبئة' }, bad, nf }); } catch (e) { added = { err: e.message }; }
  const ce = added && added.id ? D.db.prepare('SELECT * FROM car_entries WHERE id=?').get(added.id) : null;
  ok(!!ce && ce.truck === 'TRK-1' && ce.amount === 850, 'UJ-VENDOR-12 · التكلفة بتتسجل على العربية نفسها', (added && (added.err || JSON.stringify(added))) || (ce && (ce.truck + ' · ' + ce.amount)));
  ok(!!ce && ce.by_code === 'SUP-1' && ce.by_kind === 'supplier', 'UJ-VENDOR-12 · القيد باسم المورد صاحب العربية');
  let notMine = null;
  try { CA.add({ side: 'supplier', code: 'SUP-1', body: { truck: 'TRK-OTHER', kind: 'expense', category: 'وقود', amount: 100, date: '2026-12-20' }, bad, nf }); } catch (e) { notMine = e; }
  ok(!!notMine && notMine.status === 404, 'UJ-VENDOR-12 · مفيش تسجيل تكلفة على عربية مش على حسابه', notMine && notMine.status);

  // ================= UJ-VENDOR-14: التقييم والتجديد =================
  const RT = require(path.join(ROOT, 'rating'));
  D.db.prepare("INSERT INTO supplier_quotes(code,offer,supplier,status,requested_at,replied_at) VALUES(?,?,?,?,?,?)").run('SQ-2', 'OF-1', 'SUP-1', 'تم الرد', now, now);
  D.db.prepare("INSERT INTO supplier_quotes(code,offer,supplier,status,requested_at,replied_at) VALUES(?,?,?,?,?,?)").run('SQ-3', 'OF-1', 'SUP-1', 'تم الرد', now, now);
  const supRow = { code: 'SUP-1', name: 'مورد النقل', type: 'مورد', transport_license_exp: '2026-12-01' };
  const rc = { R: { parties: [supRow], operations: [], offers: [], trucks: [], drivers: [], shortages: [], incidents: [] }, maps: new Proxy({ ops: new Map(), par: new Map() }, { get: (t, k) => (k in t ? t[k] : new Map()) }), today: '2026-12-21', S: D.getSettings() };
  RT.fill(rc, { dayDiff: (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000), N: (v) => +v || 0 });
  const v = RT.viewOf(supRow, false);
  ok(!!v && typeof v.score === 'number', 'UJ-VENDOR-14 · للمورد تقييم قوة والتزام محسوب من حركة النظام', v && (v.score + ' · ' + v.label));
  ok(!!v && Array.isArray(v.factors) && v.factors.length > 0, 'UJ-VENDOR-14 · التقييم بيشرح عواملُه مش رقم أعمى', v && v.factors.length);
  const src = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
  ok(/out\.rating = /.test(src) && /out\.renewals = /.test(src), 'UJ-VENDOR-14 · بوابة المورد بتعرض التقييم والتجديدات');

  // ================= UJ-CLIENT-15: إلغاء الطلب =================
  const P = require(path.join(ROOT, 'portal'));
  const fresh = { status: 'قيد التسعير', created_at: new Date().toISOString(), now: Date.now() };
  const rFresh = P.cancelRule(fresh);
  ok(rFresh.ok === true && rFresh.minutes_left >= 0, 'UJ-CLIENT-15 · الطلب الجديد بيتلغي ذاتيًا خلال فترة السماح', JSON.stringify(rFresh));
  const old = P.cancelRule({ status: 'قيد التسعير', created_at: new Date(Date.now() - 11 * 60000).toISOString() });
  ok(old.ok === false && old.reason === 'window' && /واتساب/.test(old.error), 'UJ-CLIENT-15 · بعد ١٠ دقايق مفيش إلغاء ذاتي — بيحوّله للواتساب', old.reason);
  const trip = P.cancelRule({ status: 'قيد التسعير', created_at: new Date().toISOString(), has_open_trip: true });
  ok(trip.ok === false && trip.reason === 'trip_open', 'UJ-CLIENT-15 · بعد ما تتفتح رحلة الإدارة بتحدد المستحق', trip.reason);
  // ٢٨ ديسمبر ٢٠٢٦: بوابة `gates.clientCanCancel` بترجّع «طلب مراجعة» على «تم الاتفاق» **لما يكون فيه عرض مقبول**
  // (الشرط الموثّق في gates.js: accepted_quotes>0 أو agreed=true). الفيكستشر كان ناقصه العرض المقبول فالطلب عدّى كأنه مش متفق عليه.
  const agreed = P.cancelRule({ status: 'تم الاتفاق', created_at: new Date().toISOString(), accepted_quotes: 1 });
  ok(agreed.ok === false && agreed.cancel_requested === true, 'UJ-CLIENT-15 · بعد الاتفاق: يتسجل طلب إلغاء ويتحوّل للتشغيل', agreed.reason);
  const closed = P.cancelRule({ status: 'ملغي', created_at: new Date().toISOString() });
  ok(closed.ok === false && closed.reason === 'closed' && closed.code === 400, 'UJ-CLIENT-15 · طلب مقفول مايتلغيش تاني');

  // ================= UJ-LOAD-34: إلغاء النقلة في الطريق =================
  const OC = require(path.join(ROOT, 'opcancel'));
  ok(OC.check({ status: 'ملغاة' }, null).code === 'reason', 'UJ-LOAD-34 · الإلغاء بلا سبب مرفوض');
  ok(OC.check({ status: 'ملغاة', cancel_reason: 'العميل طلب' }, null).ok === true, 'UJ-LOAD-34 · بسبب مكتوب الإلغاء بيمشي');
  ok(OC.check({ cancel_reason: 'x' }, { _clinked: 5000 }).code === 'payments', 'UJ-LOAD-34 · على النقلة دفعات مسجلة = مفيش إلغاء');
  ok(OC.check({ cancel_reason: 'x' }, { _settled: true }).code === 'settled', 'UJ-LOAD-34 · تسوية معتمدة للمورد = مفيش إلغاء');
  ok(OC.check({ cancel_reason: 'x' }, { _rent_all: [{ _on: true }] }).code === 'rent', 'UJ-LOAD-34 · فواتير إيجار مفتوحة = مفيش إلغاء');
  ok(OC.check({ cancel_reason: 'x' }, { c_custody: 300 }).code === 'custody', 'UJ-LOAD-34 · عُهد سارية على النقلة = مفيش إلغاء');
  ok(OC.check({ cancel_reason: 'x' }, { _clinked: 0, _slinked: 0, _rent_all: [], c_custody: 0 }).ok === true, 'UJ-LOAD-34 · نقلة نضيفة بسبب مكتوب بتتلغي');

  console.log('\n' + (fail ? 'FAILED — ' : 'OK — ') + '✓' + pass + ' ✗' + fail);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('ERR ' + (e && e.stack || e)); process.exit(1); });
