'use strict';
// ============================================================================
// PAY-IDEM — مفتاح التكرار على مسار رفع إيصال الدفع في بوابة العميل (merge 26b727a8)
//
//   node test/wp09-trip-assignment.test.js
//
// بيشتغل على قاعدة فاضية في .revdata جوّه الشجرة المستنسخة — مفيش أي لمس لتيست ولا برود.
// بيولّد سيناريو حقيقي كامل من طلب وكيل: عرض → نقلة → إسناد عربية ومالك وسواق → المراحل ١ و٩ و١٥
// في السجل → بلاغ عميل على مرحلة محددة → تحويلة بتسعير واعتماد قبل التنفيذ → عمولة الوكيل محسوبة.
// ============================================================================
const path = require('path'); const fs = require('fs');
const DIR = path.join(__dirname, '..', '.revdata');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.PORT = String(3990 + (process.pid % 9));
process.env.ADMIN_PASSWORD = 'Wp09!pass1234';
process.env.FEATURE_2FA = '0';
process.env.DIZIEL_BREAKGLASS = '1';
// حارس البيئة بيرفض مجلد بيانات بره test/prod — القاعدة هنا فاضية ومؤقتة، فبنديله بديل قبل تحميل db.js
const egPath = require.resolve('../envguard');
require.cache[egPath] = { id: egPath, filename: egPath, loaded: true, children: [], paths: [], exports: {
  ROOTS: {}, assertBoot: () => ({ ok: true }), assertNotProdWrite: () => true, drillActive: () => false,
  isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
  check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
} };
const D = require('../db'); try { const _uc = D.db.prepare('PRAGMA table_info(users)').all().map(r => r.name); if (!_uc.includes('it_officer')) D.db.exec('ALTER TABLE users ADD COLUMN it_officer INTEGER DEFAULT 0'); } catch (e) { console.log('it_officer', e.message); }
const BASE = 'http://127.0.0.1:' + process.env.PORT;
// ٢٥ ديسمبر ٢٠٢٦ (UJ-DEP-26-MOVE-WIRING): بوابة الدفع (٨) وبوابة الديبوزيت (٥) بقوا متوصلين على
// مسار السواق كمان (كانوا مدفونين جوه تعليق بعد دمج). التيست ده مش عن المال — فبيقفل بوابتي
// الدفع زي ما بيقفل بوابة التسليم. البوابتين متغطيين سلوكيًا في uj-dep-26-move-wiring-behavior.
D.setSetting('load_pay_gate_mode', 'off');
D.setSetting('move_pay_gate_mode', 'off');

const T = { pass: 0, fail: [] };
const ok = (name, cond, extra) => { if (cond) { T.pass++; console.log('✓ ' + name); } else { T.fail.push(name + (extra ? ' :: ' + extra : '')); console.log('✗ ' + name + (extra ? ' :: ' + extra : '')); } };
const cols = (t) => { try { return new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name)); } catch (e) { return new Set(); } };
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); if (!k.length) return null; return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])); };
const user = (name, role, party, pw) => { const h = D.hashPw(pw || ('pw-' + name)); ins('users', { username: name, name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email_verified: 1, email: name + '@diziel.test', party: party || null }); return name; };   // بوابة الإيميل: حساب بإيميل غير متحقق = دخول مقفول
const today = new Date().toISOString().slice(0, 10);
const future = '2028-12-31';

// ---------- البيانات ----------
function fixture() {
  try { require('../stages'); } catch (e) { console.error('stages load', e.message); }
  // أعمدة مراجعة المرفقات (driver.js بيضيفها عند التحميل — الاختبار بيسجل الصورة قبل تحميله)
  for (const [c, ty] of [['expiry', 'TEXT'], ['review', 'TEXT'], ['review_by', 'TEXT'], ['review_at', 'TEXT'], ['review_note', 'TEXT']]) if (!cols('attachments').has(c)) D.db.exec(`ALTER TABLE attachments ADD COLUMN ${c} ${ty}`);
  // أطراف
  ins('parties', { code: 'CL-1', name: 'شركة العميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 5000000, phone: '01000000001' });
  ins('parties', { code: 'OW-1', name: 'مالك العربية', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', phone: '01000000002' });
  ins('parties', { code: 'SP-1', name: 'مورد العربية', type: 'مورد', status: 'نشط', approval: 'معتمد', phone: '01000000003' });
  ins('parties', { code: 'AG-1', name: 'وكيل ديزل', type: 'مورد', status: 'نشط', approval: 'معتمد', phone: '01000000004' });
  // سجل الوكيل + ربط العربية والسواق بالوكيل (المصدر اللي agent.stats بيقرا منه)
  ins('agents', { code: 'AG-001', user_id: null, name: 'وكيل ديزل', phone: '01000000004', own_party: 'AG-1', status: 'نشط', reg_fee: 500, trip_pct: 2, join_date: today, created_at: D.now(), created_by: 'admin' });
  // أعمدة موجودة على برود ومش في meta (مكتوبة بكود قديم) — قاعدة فاضية محتاجةاها عشان مسار الموافقة يشتغل
  if (!cols('operations').has('client_ok_by')) D.db.exec('ALTER TABLE operations ADD COLUMN client_ok_by TEXT');
  // أعمدة موجودة على برود ومش بتتعمل من migrate على قاعدة فاضية (الحاسبة/التسعير)
  for (const c of ['c_calc', 'calc', 's_calc', 'c_calc_at']) if (!cols('operations').has(c)) D.db.exec(`ALTER TABLE operations ADD COLUMN ${c} TEXT`);
  for (const c of ['agent_code', 'agent_pct']) if (!cols('offers').has(c)) D.db.exec(`ALTER TABLE offers ADD COLUMN ${c} TEXT`);   // WP-01: عمولة الوكيل
  try { require('../linking'); require('../appapi'); } catch (e) { console.log('  (linking/appapi: ' + e.message + ')'); }   // بيعملوا جداول ربط الوكيل بالعربية
  // جداول موجودة على برود ومش بتتعمل من migrate على قاعدة فاضية (زي testview)
  D.db.exec('CREATE TABLE IF NOT EXISTS place_distances(id INTEGER PRIMARY KEY AUTOINCREMENT, a_code TEXT, b_code TEXT, km REAL, source TEXT, computed_at TEXT, UNIQUE(a_code,b_code))');
  D.db.exec("CREATE TABLE IF NOT EXISTS owner_pay_accounts(id INTEGER PRIMARY KEY AUTOINCREMENT, owner_code TEXT, label TEXT, bank TEXT, account_no TEXT, iban TEXT, active INTEGER DEFAULT 1, approved_by TEXT, approved_at TEXT, created_by TEXT, created_at TEXT, changed_by TEXT, changed_at TEXT)");
  // أماكن (النقلة بتطلب مكان تحميل وتنزيل مرجعي)
  ins('places', { code: 'PL-1', name: 'القاهرة', kind: 'تحميل', active: 1, lat: 30.04, lng: 31.23 });
  ins('places', { code: 'PL-2', name: 'الإسكندرية', kind: 'تنزيل', active: 1, lat: 31.2, lng: 29.9 });
  ins('places', { code: 'PL-3', name: 'طنطا', kind: 'تنزيل', active: 1, lat: 30.78, lng: 31.0 });
  // العربية: مالك + مورد + مقطورة
  ins('trucks', { code: 'TK-1', type: 'تريلا', supplier: 'SP-1', owner1: 'OW-1', status: 'متاحة', approval: 'معتمد', head_plate: 'ط ب ج 1234', head_exp: future, insurance_exp: future, tons: 40 });

// 2026-12-22: بعد DOCSCORE-ENFORCE أي نقلة على عربية < 70٪ بتترفض — الفيكستشر بيحدد النسبة عشان يقيس اللي هو عايزه، مش البوابة
console.log('DOCSCORE', require('./_doctruck').seedDocumentedTruck(D, 'TK-1') + '%');  // السواق: رخصة سارية + رقم قومي سليم + صورة وش معتمدة (بوابة الإسناد assigngate)
  ins('drivers', { code: 'DR-1', name: 'سواق النقلة', status: 'نشط', approval: 'معتمد', phone: '01000000005', license_no: 'LIC-1', license_exp: future, national_id: '29001150101234', supplier: 'SP-1' });
  ins('attachments', { entity: 'drivers', ref_code: 'DR-1', kind: 'صورة', name: 'face.jpg', mime: 'image/jpeg', size: 10, stored: 'face.jpg', note: 'صورة وش', created_at: D.now(), created_by: 'admin', review: 'معتمد', review_by: 'admin', review_at: D.now() });
  D.db.exec('CREATE TABLE IF NOT EXISTS truck_agents (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, agent TEXT, party TEXT, status TEXT, created_at TEXT, decided_at TEXT)');
  ins('truck_agents', { agent: 'AG-001', truck: 'TK-1', status: 'active', created_at: D.now() });
  ins('driver_links', { driver: 'DR-1', truck: 'TK-1', party: 'SP-1', status: 'active', requested_at: D.now(), decided_at: D.now(), decided_by: 'admin' });
  // حارس مرجع المهمة على الكتابة: الاختبار بيكتب زي الواجهة، فبنسيبه مقفول بالكود نفسه (settings.task_ref_guard)
  try { D.setSetting('task_ref_guard', 'off'); } catch (e) { ins('settings', { k: 'task_ref_guard', v: 'off' }); }
  // ٢٦ ديسمبر ٢٠٢٦ (BOL-AND-INSURE-GATES-DENY، كوميت 90259329 — قرار محمد ١٥ ديسمبر): المرحلة ٨ «تم التحميل»
  // بقت مرفوضة من غير بوليصة + توقيع السواق على إقرار التضامن. التيست ده عن إسناد النقلة وقفلها المالي
  // مش عن مستندات البوليصة، فبيقفل بوابة التضامن زي تيستات المراحل. البوابة متغطية في تيستات البوليصة.
  try { D.setSetting('bol_driver_joint_sig_gate', 'off'); } catch (e) { ins('settings', { k: 'bol_driver_joint_sig_gate', v: 'off' }); }
  // ٢٨ ديسمبر ٢٠٢٦ (tripagree.js — قرار محمد): النقلة مابتبدأش قبل تأكيد العميل لاتفاق الأرقام.
  // التيست بيثبت إسناد النقلة والقفل المالي، فبيأكد الاتفاق بالمسار الحقيقي (card → confirm) بعد الإسناد.

  // بوابة الإسناد (assigngate): رخصة سارية + رقم قومي حقيقي + صورة معتمدة + سجل تجاري وتأمين معتمدين قبل أول نقلة
  D.db.prepare("UPDATE drivers SET license_exp='2029-12-31', national_id='29001011234567', face_ref_doc='face-dr1', face_ref_approved='نعم' WHERE code='DR-1'").run();
  for (const k of ['بطاقة / سجل تجاري', 'تأمين']) {
    try { D.db.prepare("INSERT INTO attachments (entity,ref_code,kind,name,mime,size,stored,review,created_at,created_by) VALUES('drivers','DR-1',?,?,'application/pdf',1,?,?,?,'test')").run(k, 'dr-1-' + k, 'store-' + k, 'معتمد', D.now()); } catch (e) { console.log('  (attach ' + k + ': ' + e.message + ')'); }
  }
  // حسابات: ستاف + عميل + سواق
  user('admin', 'admin'); user('ops1', 'operations'); user('acc1', 'accountant'); user('exec1', 'executive');
  user('client1', 'portal', 'CL-1'); user('drv1', 'driver', 'DR-1'); user('own1', 'portal', 'OW-1');   // 2026-12-21: مالك العربية — تأكيد التحويلة
  // حسابات الاختبار موثقة (قفل تأكيد الموبايل مش موضوع الاختبار)
  if (!cols('users').has('phone_verified')) D.db.exec('ALTER TABLE users ADD COLUMN phone_verified INTEGER DEFAULT 0');
  D.db.prepare('UPDATE users SET phone_verified=1 WHERE username IN (?,?)').run('drv1', 'client1');
}

// ---------- in-process (GOVERNANCE §٦: مفيش سوكِت — بننادي الـhandler مباشرة) ----------
const { Readable } = require('node:stream');
const jar = {};
function mkReq(method, path, body, headers) {
  const r = new Readable({ read() {} });
  r.method = method; r.url = path;
  r.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 'wp09-inproc' }, headers || {});
  r.socket = { remoteAddress: '127.0.0.1', remotePort: 1, encrypted: false };
  r.connection = r.socket;
  const _buf = Buffer.from(body === undefined ? "" : JSON.stringify(body));
  r.headers["content-length"] = String(_buf.length);
  r.push(_buf.length ? _buf : null); r.push(null);
  return r;
}
function mkRes() {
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
}
let handle = null;
async function call(who, method, p, body, hdrs) {
  const req = mkReq(method, '/api/' + p, body, Object.assign({}, jar[who] ? { cookie: jar[who] } : {}, hdrs || {}));
  const { res, o } = mkRes();
  try { await handle(req, res); } catch (e) { o.status = (e && e.status) || 500; o.text = JSON.stringify({ error: e && e.message }); }
  const sc = o.headers['set-cookie'];
  if (sc) jar[who] = (Array.isArray(sc) ? sc : [sc]).map((c) => String(c).split(';')[0]).join('; ');
  let jn = null; try { jn = JSON.parse(o.text); } catch (e) { jn = { raw: String(o.text).slice(0, 300) }; }
  return { status: o.status, body: jn };
}
async function login(who, pw) { const r = await call(who, 'POST', 'login', { username: who, password: pw || ('pw-' + who) }); return r.status; }

// ---------- fixture ----------
function fixture() {
  ins('parties', { code: 'CL-1', name: 'شركة العميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 5000000, phone: '01000000001', balance: 0 });
  user('client1', 'portal', 'CL-1');
  D.db.prepare("UPDATE users SET perms='accounts' WHERE username='client1'").run();
  if (!cols('users').has('phone_verified')) D.db.exec('ALTER TABLE users ADD COLUMN phone_verified INTEGER DEFAULT 0');
  D.db.prepare("UPDATE users SET phone_verified=1 WHERE username='client1'").run();
}
const KEY = 'pay-idem-key-0001';
const B = { amount: 1500, method: 'تحويل بنكي', name: 'receipt.png', data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8AAAwAB/wH+9WvBAAAAAElFTkSuQmCC', note: 'اختبار التكرار' };
(async () => {
  fixture();
  const { server } = require('../server'); handle = server._events.request;
  const s = await login('client1'); ok('PAY-IDEM: دخول حساب العميل', s === 200, 'status ' + s);
  // نداء واحد بيكتب، ونداء تاني بنفس المفتاح — لازم يرجّع نفس الرد المحفوظ ومش يكتب حاجة تانية
  const r1 = await call('client1', 'POST', 'portal/payments', B, { 'idempotency-key': KEY });
  ok('PAY-IDEM: أول رفع إيصال نجح', r1.status === 200 && r1.body && r1.body.ok === true && r1.body.id > 0, 'status=' + r1.status + ' ' + JSON.stringify(r1.body).slice(0, 140));
  const r2 = await call('client1', 'POST', 'portal/payments', B, { 'idempotency-key': KEY });
  ok('PAY-IDEM: نفس المفتاح = نفس الرد مش خطأ', r2.status === 200 && r2.body && r2.body.ok === true, 'status=' + r2.status + ' ' + JSON.stringify(r2.body).slice(0, 140));
  ok('PAY-IDEM: الرد التاني معلَّم كإعادة (idempotent_replay)', !!(r2.body && r2.body.idempotent_replay === true), JSON.stringify(r2.body).slice(0, 140));
  ok('PAY-IDEM: نفس رقم المرفق في النداءين', r1.body && r2.body && Number(r1.body.id) === Number(r2.body.id), 'id1=' + (r1.body && r1.body.id) + ' id2=' + (r2.body && r2.body.id));
  let att = -1; try { att = D.db.prepare("SELECT COUNT(*) c FROM attachments WHERE entity='parties' AND ref_code='CL-1'").get().c; } catch (e) {}
  ok('PAY-IDEM: مرفق واحد بس على ملف العميل (مش اتنين)', att === 1, 'rows=' + att);
  let au = -1; try { au = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='attach' AND entity='parties' AND code='CL-1'").get().c; } catch (e) {}
  ok('PAY-IDEM: سطر تدقيق واحد للرفع', au === 1, 'rows=' + au);
  // مفتاح تاني = عملية جديدة (المفتاح هو اللي بيمنع التكرار، مش المحتوى)
  const r3 = await call('client1', 'POST', 'portal/payments', B, { 'idempotency-key': KEY + '-b' });
  ok('PAY-IDEM: مفتاح مختلف = رفع جديد', r3.status === 200 && Number(r3.body.id) !== Number(r1.body.id), 'id3=' + (r3.body && r3.body.id));
  let att2 = -1; try { att2 = D.db.prepare("SELECT COUNT(*) c FROM attachments WHERE entity='parties' AND ref_code='CL-1'").get().c; } catch (e) {}
  ok('PAY-IDEM: بقى مرفقين بعد مفتاح جديد', att2 === 2, 'rows=' + att2);
  // جانب التحويل في نفس المسار (client_transfers): الإيصال غير مربوط بنقلة ⇒ سطر تدقيق unlinked مرة واحدة
  let un = -1; try { un = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='client_transfer_unlinked'").get().c; } catch (e) {}
  ok('PAY-IDEM: جانب التحويل اشتغل مرة واحدة للنداءين المتكررين', un === 2, 'rows=' + un);   // صفّين = نداءين فعليين (الأول + مفتاح جديد)، النداء المكرر مالوش صف
  console.log('\nPASS: ' + T.pass + '  FAIL: ' + T.fail.length);
  if (T.fail.length) T.fail.forEach(f => console.log('  ✗ ' + f));
  process.exit(T.fail.length ? 1 : 0);
})().catch(e => { console.error('CRASH', e && e.stack || e); process.exit(2); });
