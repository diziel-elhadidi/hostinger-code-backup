'use strict';
// ============================================================================
// JOURNAL-INVOICE-VAT-DOUBLE-DEDUCT — قيد فاتورة العميل لازم يتوازن والضريبة تتقيد مرة واحدة
//   node test/JOURNAL-INVOICE-VAT-DOUBLE-DEDUCT-vat-balance.test.js
// سيرفر in-process + دفتر اليومية الحقيقي (journal.js build) على قاعدة فاضية في .vatdata.
//
//   node test/wp09-trip-assignment.test.js
//
// بيشتغل على قاعدة فاضية في .vatdata جوّه الشجرة المستنسخة — مفيش أي لمس لتيست ولا برود.
// بيولّد سيناريو حقيقي كامل من طلب وكيل: عرض → نقلة → إسناد عربية ومالك وسواق → المراحل ١ و٩ و١٥
// في السجل → بلاغ عميل على مرحلة محددة → تحويلة بتسعير واعتماد قبل التنفيذ → عمولة الوكيل محسوبة.
// ============================================================================
const path = require('path'); const fs = require('fs');
const DIR = path.join(__dirname, '..', '.vatdata');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.PORT = String(3960 + (process.pid % 30));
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
const D = require('../db'); try { const _uc = D.db.prepare('PRAGMA table_info(users)').all().map(r => r.name); if (!_uc.includes('it_officer')) D.db.exec('ALTER TABLE users ADD COLUMN it_officer INTEGER DEFAULT 0'); } catch (e) { console.log('it_officer col', e.message); }   // sessUser بيقرا العمود ده — القاعدة المؤقتة بتتعمل من الصفر
const BASE = 'http://127.0.0.1:' + process.env.PORT;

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
  // السواق: رخصة سارية + رقم قومي سليم + صورة وش معتمدة (بوابة الإسناد assigngate)
  ins('drivers', { code: 'DR-1', name: 'سواق النقلة', status: 'نشط', approval: 'معتمد', phone: '01000000005', license_no: 'LIC-1', license_exp: future, national_id: '29001150101234', supplier: 'SP-1' });
  ins('attachments', { entity: 'drivers', ref_code: 'DR-1', kind: 'صورة', name: 'face.jpg', mime: 'image/jpeg', size: 10, stored: 'face.jpg', note: 'صورة وش', created_at: D.now(), created_by: 'admin', review: 'معتمد', review_by: 'admin', review_at: D.now() });
  D.db.exec('CREATE TABLE IF NOT EXISTS truck_agents (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, agent TEXT, party TEXT, status TEXT, created_at TEXT, decided_at TEXT)');
  ins('truck_agents', { agent: 'AG-001', truck: 'TK-1', status: 'active', created_at: D.now() });
  ins('driver_links', { driver: 'DR-1', truck: 'TK-1', party: 'SP-1', status: 'active', requested_at: D.now(), decided_at: D.now(), decided_by: 'admin' });
  // حارس مرجع المهمة على الكتابة: الاختبار بيكتب زي الواجهة، فبنسيبه مقفول بالكود نفسه (settings.task_ref_guard)
  try { D.setSetting('task_ref_guard', 'off'); } catch (e) { ins('settings', { k: 'task_ref_guard', v: 'off' }); }
  // بوابة الإسناد (assigngate): رخصة سارية + رقم قومي حقيقي + صورة معتمدة + سجل تجاري وتأمين معتمدين قبل أول نقلة
  D.db.prepare("UPDATE drivers SET license_exp='2029-12-31', national_id='29001011234567', face_ref_doc='face-dr1', face_ref_approved='نعم' WHERE code='DR-1'").run();
  for (const k of ['بطاقة / سجل تجاري', 'تأمين']) {
    try { D.db.prepare("INSERT INTO attachments (entity,ref_code,kind,name,mime,size,stored,review,created_at,created_by) VALUES('drivers','DR-1',?,?,'application/pdf',1,?,?,?,'test')").run(k, 'dr-1-' + k, 'store-' + k, 'معتمد', D.now()); } catch (e) { console.log('  (attach ' + k + ': ' + e.message + ')'); }
  }
  // حسابات: ستاف + عميل + سواق
  user('admin', 'admin'); user('ops1', 'operations'); user('acc1', 'accountant'); user('exec1', 'executive');
  user('client1', 'portal', 'CL-1'); user('drv1', 'driver', 'DR-1');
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
async function call(who, method, p, body) {
  const req = mkReq(method, '/api/' + p, body, jar[who] ? { cookie: jar[who] } : {});
  const { res, o } = mkRes();
  try { await handle(req, res); } catch (e) { o.status = (e && e.status) || 500; o.text = JSON.stringify({ error: e && e.message }); }
  const sc = o.headers['set-cookie'];
  if (sc) jar[who] = (Array.isArray(sc) ? sc : [sc]).map((c) => String(c).split(';')[0]).join('; ');
  let jn = null; try { jn = JSON.parse(o.text); } catch (e) { jn = { raw: String(o.text).slice(0, 300) }; }
  return { status: o.status, body: jn };
}
async function login(who, pw) { const r = await call(who, 'POST', 'login', { username: who, password: pw || ('pw-' + who) }); return r.status; }
// ---------- JOURNAL-INVOICE-VAT-DOUBLE-DEDUCT: قيد فاتورة العميل لازم يتوازن والضريبة مرة واحدة ----------
(async () => {
  fixture();
  // بوابة توثيق العربية مش موضوع الاختبار — نطفي حدها (70) عشان النقلة تتفتح على العربية التجريبية
  try { D.db.prepare("INSERT INTO settings(k,v) VALUES('docs_gate_min_trucks','0') ON CONFLICT(k) DO UPDATE SET v='0'").run(); } catch (e) { console.log('gate setting', e.message); }
  const { server } = require('../server'); handle = server._events.request;
  const s0 = await login('admin'); ok('دخول مدير', s0 === 200, 'status ' + s0);
  const ofr = D.insert('offers', { date: today, client: 'CL-1', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'بضاعة جافة', tons: 20, trucks_needed: 1, status: 'تم الاتفاق', approval: 'معتمد', source: 'تطبيق', created_at: D.now() }, 'agent:AG-001');
  const mk = await call('admin', 'POST', 'operations', { offer: ofr, truck: 'TK-1', driver: 'DR-1', start_date: today, from_place: 'القاهرة', to_place: 'الإسكندرية', from_place_id: 'PL-1', to_place_id: 'PL-2', cargo: 'بضاعة جافة', tons: 20, c_rate: 1000, s_rate: 900, status: 'جاري التنفيذ' });
  const op = mk.body && (mk.body.code || (mk.body.row && mk.body.row.code));
  ok('النقلة اتفتحت', !!op, mk.status + ' ' + JSON.stringify(mk.body).slice(0, 150));
  if (op) {
    // النقلة لازم تبقى «معتمد» وعندها سعر عشان تدخل الدفتر (_due) — الاعتماد المزدوج مش موضوع الاختبار
    D.db.prepare("UPDATE operations SET approval='معتمد', status='جاري التنفيذ', start_date=?, delivery_date=? WHERE code=?").run(today, today, op);
    // الضريبة بتتأخذ من الفاتورة الصادرة (مرجع الدفتر) — مفيش أعمدة ضريبة على جدول operations
    // فاتورة صادرة بضريبة ١٤٠ على ١٠٠٠
    const ic = D.db.prepare('PRAGMA table_info(invoices)').all().map(r => r.name);
    const irow = { invoice_no: 'INV-T1', op_code: op, party: 'CL-1', client: 'CL-1', date: today, issue_date: today, subtotal: 1000, vat_rate: 0.14, vat_amount: 140, total: 1140, status: 'صادرة', created_at: D.now() };
    const ik = Object.keys(irow).filter(x => ic.includes(x));
    try { D.db.prepare('INSERT INTO invoices (' + ik.join(',') + ') VALUES (' + ik.map(() => '?').join(',') + ')').run(...ik.map(x => irow[x])); } catch (e) { console.log('invoice insert', e.message); }
    const JR = require('../journal');
    const all = JR.build({ showTest: true });
    const mine = all.filter(e => String(e.operation || '') === String(op) || String(e.ref) === String(op));
    ok('JOURNAL-INVOICE-VAT-DOUBLE-DEDUCT: فيه قيود على النقلة', mine.length > 0, 'n=' + mine.length);
    const bad = mine.filter(e => Math.abs(e.lines.reduce((s, l) => s + (+l.debit || 0), 0) - e.lines.reduce((s, l) => s + (+l.credit || 0), 0)) > 0.01);
    ok('JOURNAL-INVOICE-VAT-DOUBLE-DEDUCT: كل قيود النقلة متوازنة (مدين = دائن)', bad.length === 0, bad.map(e => e.kind + ':' + e.lines.map(l => l.account + ' ' + l.debit + '/' + l.credit).join(' ; ')).join(' || ').slice(0, 400));
    const vatLines = mine.flatMap(e => e.lines).filter(l => /ضريبة القيمة المضافة/.test(String(l.account)));
    const vatCredit = vatLines.reduce((s, l) => s + (+l.credit || 0), 0), vatDebit = vatLines.reduce((s, l) => s + (+l.debit || 0), 0);
    ok('JOURNAL-INVOICE-VAT-DOUBLE-DEDUCT: الضريبة اتقيدت مرة واحدة (دائن ١٤٠)', Math.abs(vatCredit - vatDebit - 140) < 0.01, 'credit=' + vatCredit + ' debit=' + vatDebit);
    const tot = mine.filter(e => e.kind === 'فاتورة عميل').reduce((s, e) => s + e.lines.filter(l => /العملاء/.test(String(l.account))).reduce((x, l) => x + (+l.debit || 0), 0), 0);
    ok('JOURNAL-INVOICE-VAT-DOUBLE-DEDUCT: مدين حساب العميل = ١١٤٠ (فاتورة + ضريبة)', Math.abs(tot - 1140) < 0.01, 'client debit=' + tot);
  }
  console.log('\nPASS: ' + T.pass + '  FAIL: ' + T.fail.length);
  if (T.fail.length) T.fail.forEach(f => console.log('  ✗ ' + f));
  process.exit(T.fail.length ? 1 : 0);
})().catch(e => { console.error('CRASH', e && e.stack || e); process.exit(2); });
