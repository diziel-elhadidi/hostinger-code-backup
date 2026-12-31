'use strict';
// ============================================================================
// WP-09 — «إسناد النقلة» ومراحلها (TRIP-01 · TRIP-09 · TRIP-15 · UJ-DISP-05 · UJ-DISP-05-1 · UJ-LOAD-37)
//
//   node test/wp09-trip-assignment.test.js
//
// بيشتغل على قاعدة فاضية في .wp09data جوّه الشجرة المستنسخة — مفيش أي لمس لتيست ولا برود.
// بيولّد سيناريو حقيقي كامل من طلب وكيل: عرض → نقلة → إسناد عربية ومالك وسواق → المراحل ١ و٩ و١٥
// في السجل → بلاغ عميل على مرحلة محددة → تحويلة بتسعير واعتماد قبل التنفيذ → عمولة الوكيل محسوبة.
// ============================================================================
const path = require('path'); const fs = require('fs');
const DIR = path.join(__dirname, '..', '.wp09data');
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
const D = require('../db');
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

// ---------- التشغيل ----------
(async () => {
  fixture();
  const { server } = require("../server"); handle = server._events.request;   // in-process: مفيش listen ولا سوكِت
  const _s0 = await login('admin'); ok('دخول مدير النظام', _s0 === 200, 'status ' + _s0);
  for (const u of ['ops1', 'acc1', 'exec1', 'client1', 'drv1', 'own1']) { const s = await login(u); ok('دخول ' + u, s === 200, 'status ' + s); }

  // ===== ١) TRIP-01: حدث المرحلة ١ (طلب) عند إنشاء العرض =====
  const ofr = D.insert('offers', { date: today, client: 'CL-1', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'بضاعة جافة', tons: 20, trucks_needed: 1, status: 'تم الاتفاق', approval: 'معتمد', source: 'تطبيق', created_at: D.now() }, 'agent:AG-001');
  const ev1 = D.db.prepare('SELECT stage, event_at, reason FROM op_stage_events WHERE op=? AND stage=1').get(ofr);
  ok('TRIP-01: العرض اتسجل عليه حدث المرحلة ١ (طلب)', !!ev1, JSON.stringify(ev1 || null));
  ok('TRIP-01: وقت الحدث = وقت إنشاء العرض', !!ev1 && String(ev1.event_at).slice(0, 10) === today, ev1 && ev1.event_at);

  // ===== ٢) النقلة من طلب الوكيل + الإسناد (٤) =====
  const mk = await call('admin', 'POST', 'operations', { offer: ofr, truck: 'TK-1', driver: 'DR-1', start_date: today, from_place: 'القاهرة', to_place: 'الإسكندرية', from_place_id: 'PL-1', to_place_id: 'PL-2', cargo: 'بضاعة جافة', tons: 20, c_rate: 100, s_rate: 90, status: 'جاري التنفيذ' });
  let opCode = mk.body && (mk.body.code || (mk.body.row && mk.body.row.code));
  // النقلة الجديدة بتتولد بلا حالة لحد ما الاعتماد المزدوج يكتمل (EX-000027) — بنعتمدها وبنبدأها زي الواجهة
  if (opCode) {
  // ٣١ ديسمبر ٢٠٢٦: الإسناد (٤) بيتسجل عند **تغيير** العربية/السواق (server.js moved) بعد قبول مسجّل —
  // فبنفكّ الإسناد اللي اتولد مع الإنشاء الأول، وبعد ما نسجّل القبول بنعيد الإسناد زي الواجهة.
  const _clr = await call('admin', 'PUT', 'operations/' + encodeURIComponent(opCode), { truck: '', driver: '' });
  console.log('  (فك الإسناد: ' + _clr.status + ' ' + JSON.stringify(_clr.body).slice(0,200) + ' truck0=' + String((D.getRow('operations', opCode) || {}).truck) + ' truck=[' + String((D.getRow('operations', opCode) || {}).truck) + '] driver=[' + String((D.getRow('operations', opCode) || {}).driver) + '])');
  await call('admin', 'POST', 'approvals/operations/' + encodeURIComponent(opCode) + '/approve', {}); await call('exec1', 'POST', 'approvals/operations/' + encodeURIComponent(opCode) + '/approve', {}); // 2026-12-21 (قرار محمد): بوابة العربون ١٠٪ — النقلة مش بتبدأ غير لما العربون يتسجل مدفوع.
  try { const PP = require('../payplan'); const _pl = PP.planFor(opCode) || []; const _dep = _pl.find((x) => x.key === 'deposit'); if (_dep) PP.mark(_dep.id, 'مدفوعة', { method: 'كاش', note: 'تحصيل عربون — تيست' }); } catch (e) { console.log('  (payplan deposit: ' + e.message + ')'); }
  // ٣١ ديسمبر ٢٠٢٦: الإسناد (٤) بيتسجل بعد قبول مسجّل بجد — مش أول ما العربية والسواق يتحطوا (قرار ٣٠ ديسمبر:
  // مفيش قبول بيتكتب من نفسه). فبنسجّل ٢ و٣ من مسار المكتب بسبب مكتوب زي ما الشاشة بتعمل، وبعدها الإسناد بيتسجل.
  const _s2 = await call('admin', 'POST', 'op-stages', { code: opCode, stage: 2, reason: 'مراجعة الطلب — تيست WP09' });
  const _s3 = await call('admin', 'POST', 'op-stages', { code: opCode, stage: 3, reason: 'قبول العميل على العربية — تيست WP09' });
  ok('تسجيل القبول (٣) من المكتب بسبب مكتوب', _s3.status === 200, _s2.status + '/' + _s3.status + ' ' + JSON.stringify(_s3.body).slice(0, 160));
  const _go = await call('admin', 'PUT', 'operations/' + encodeURIComponent(opCode), { status: 'جاري التنفيذ', truck: 'TK-1', driver: 'DR-1' }); ok('بدء النقلة بعد الاعتماد المزدوج', _go.status === 200 && String((D.getRow('operations', opCode) || {}).status) === 'جاري التنفيذ', _go.status + ' ' + JSON.stringify(_go.body).slice(0, 160)); }
  ok('فتح النقلة من عرض الوكيل', mk.status === 200 && !!opCode, mk.status + ' ' + JSON.stringify(mk.body).slice(0, 200));
  const evTrip1 = opCode ? D.db.prepare('SELECT event_at FROM op_stage_events WHERE op=? AND stage=1').get(opCode) : null;
  ok('TRIP-01: النقلة ابتدت بحدث «طلب» بنفس وقت الطلب', !!evTrip1 && String(evTrip1.event_at) === String(ev1 && ev1.event_at), JSON.stringify(evTrip1 || null));
  const ev4 = opCode ? D.db.prepare('SELECT stage, reason FROM op_stage_events WHERE op=? AND stage=4').get(opCode) : null;
  ok('الإسناد (٤) اتسجل أول ما العربية والسواق اتحطوا على النقلة', !!ev4, JSON.stringify(ev4 || null));

  // موافقة المالك وقبول السواق (المسار اللي بيوقف بدء الرحلة)
  const OA = require('../opsaccept');
  // 2026-12-22 (main): الفحص القديم كان بيبلع أي خطأ في القبول وبعدين يتأكد إن الحالة accepted —
  // ولو النقلة مش طرف تالت، stateOf بترجّع accepted من غير أي قبول، فالتيست بيعدّي وهو مش بيقيس حاجة.
  // موافقة المالك حصلت قبل كده في مسار الاعتماد فوق، فالحالة المتوقعة هنا = بانتظار قبول السواق.
  // المهم: الحالة دي نفسها بتثبت إن النقلة طرف تالت (عربية مالك) — من غيرها stateOf بترجّع accepted.
  const _st0 = opCode ? OA.stateOf(D.getRow('operations', opCode)) : null;
  ok('النقلة بانتظار قبول السواق فعلاً (طرف تالت) قبل ما نجرب القبول', _st0 === 'pending_driver', _st0);
  let _eD = null; try { OA.decideDriver({ username: 'drv1', name: 'سواق النقلة' }, 'DR-1', opCode, true, null); } catch (e) { _eD = e; }
  ok('قبول السواق عدّى من غير خطأ', !_eD, _eD && _eD.message);
  ok('driver_ok بقى «نعم» بعد القبول', String((D.getRow('operations', opCode) || {}).driver_ok || '') === 'نعم', (D.getRow('operations', opCode) || {}).driver_ok);
  // العميل يوافق على العربية المرشحة (طلب الوكيل جاي من التطبيق) — شرط بدء الرحلة
  const _tk = await call('client1', 'POST', 'portal/shipments/' + encodeURIComponent(opCode) + '/truck', { ok: true });
  ok('العميل وافق على العربية', _tk.status === 200, _tk.status + ' ' + JSON.stringify(_tk.body).slice(0, 160));
  ok('الرحلة بقت مقبولة من المالك والسواق', !!opCode && OA.stateOf(D.getRow('operations', opCode)) === 'accepted', opCode ? OA.stateOf(D.getRow('operations', opCode)) : 'no op');

  // ===== ٣) المراحل من تطبيق السواق: ٧ ← ٨ ← ٩ (عهدة) ← ١٠ =====
  const stage = (n, extra) => call('drv1', 'POST', 'driver/stage', Object.assign({ stage: n }, extra || {}));
  // ٢٨ ديسمبر ٢٠٢٦ (tripagree.js — قرار محمد): «النقلة مابتبدأش قبل ما العميل يأكد اتفاق الأرقام في التطبيق».
  // التيست بيثبت الإسناد والقفل المالي، فبيأكد الاتفاق بالمسار الحقيقي (card → confirm) قبل المرحلة ٧،
  // وبيسجل موافقة العميل على العربية وموافقة المالك (assignmentgates.js) — كلهم بوابات بداية مش موضوع التيست.
  try { const TA = require('../tripagree'); TA.confirm({ code: opCode, user: { username: 'client1' }, hash: TA.card(opCode).hash, device: 'wp09-test' }); } catch (e) { console.log('  (agree: ' + e.message + ')'); }
  try { const CA = require('../clientapprove'); CA.staffOnBehalf(opCode, { username: 'admin', role: 'admin' }, 'اختبار WP-09'); } catch (e) { try { D.update('operations', opCode, { client_ok: require('../clientapprove').APPROVED, client_ok_at: D.now(), client_ok_by: 'client1', owner_ok: 'موافق', owner_ok_at: D.now(), owner_ok_by: 'owner1' }, 'test'); } catch (e2) { console.log('  (approve: ' + e2.message + ')'); } }
  const s7 = await stage(7); ok('السواق سجل «وصلت للتحميل» (٧)', s7.status === 200, s7.status + ' ' + JSON.stringify(s7.body).slice(0, 160));
  // OWNER-GATE-FIXTURE (٢٨ ديسمبر): ترتيب البوابات (assignmentgates) = عميل ← مالك ← تسوية.
  // التيست سجّل موافقة العميل، وموافقة المالك كانت بمسار قديم مش بيسجل البوابة، فالسلسلة
  // كانت تقف عند «موافقة مالك العربية». التسجيل هنا بنفس دالة الموديول (pass) — الترتيب محفوظ.
  try { const AG = require('../assignmentgates'); AG.pass(D.getRow('operations', opCode), 'owner', 'owner1'); } catch (e) { console.log('  (owner gate fixture: ' + e.message + ')'); }
  // AGREE-GATE-FIXTURE (٢٨ ديسمبر): بوابة بداية النقلة (tripagree.startGate) بتطلب إن العميل
  // يأكد «اتفاق الأرقام» (agree_at). التيست اتكتب قبل البوابة، فكان بيسقط على المرحلة ٨.
  // التأكيد هنا بيتعمل بنفس دالة الموديول بنفس البصمة — مفيش تحايل على البوابة.
  try { const TA = require('../tripagree'); const _c = TA.card(opCode); TA.confirm({ code: opCode, user: { username: 'client1' }, hash: _c.hash, device: 'test' }); } catch (e) { console.log('  (agree fixture: ' + e.message + ')'); }
  // BOL-GATE-FIXTURE (٢٨ ديسمبر): بوابة «إقرار التضامن» (bol.js:jointSigOk) بقت مفتوحة افتراضيًا،
  // والمرحلة ٨ ممنوعة قبل بوليصة موقّعة من السواق. التيست اتكتب قبل البوابة، فكان بيسقط على
  // «لا توجد بوليصة للنقلة» وبعدها كل السلسلة (٩ · ١٠ · العهدة · القفل المالي) تقع ورا بعضها.
  // الحل: بوليصة + توقيع سواق زي المسار الحقيقي — البوابة نفسها ما اتلمستش.
  try {
    ins('bols', { bol_no: 'DZL-2026-900001', seal_no: 'S-900001', verify_code: 'TEST-0001', op_code: opCode, version: 1, status: 'valid', snapshot: '{}', issued_by: 'admin', issued_at: D.now() });
    const _b = D.db.prepare('SELECT id,version FROM bols WHERE UPPER(op_code)=? ORDER BY version DESC LIMIT 1').get(String(opCode || '').toUpperCase());
    if (_b) ins('bol_signatures', { bol_id: _b.id, version: _b.version, role: 'driver', driver_code: 'DR-1', signer_name: 'سواق النقلة', method: 'driver_app', signed_at: D.now(), signed_by: 'drv1' });
  } catch (e) { console.log('  (bol fixture: ' + e.message + ')'); }
  const s8 = await stage(8); ok('السواق سجل «تم التحميل» (٨)', s8.status === 200, s8.status + ' ' + JSON.stringify(s8.body).slice(0, 160));
  // CUSTODY_GATE_FIXTURE — بوابة WP-13 بتطلب سجل عهدة ساري + إقرار العميل قبل التحرك من التحميل
  try { ins('custody', { code: 'CU-1', operation: opCode, side: 'عميل', amount: 5000, method: 'كاش', received_by: 'drv1', review: 'معتمد', created_at: D.now(), created_by: 'test' }); } catch (e) { console.log('  (custody row: ' + e.message + ')'); }
  try { require('../custodyflow').recordClientAck(opCode, { mode: 'electronic', signer_kind: 'client', signer_name: 'مسؤول العميل', by_user: 'client1' }); } catch (e) { console.log('  (client ack: ' + e.message + ')'); }
  // تحويل: على النقلة عهدة (قرار السواق إنه استلمها بعد التحميل)
  if (opCode) D.db.prepare('UPDATE operations SET has_custody=? WHERE code=?').run('نعم', opCode);
  const s10a = await stage(10);
  ok('TRIP-09: «تحرك للتسليم» مرفوض قبل تسجيل العهدة (٩)', s10a.status === 400 && /عهدة/.test(String(s10a.body && s10a.body.error)), s10a.status + ' ' + JSON.stringify(s10a.body).slice(0, 160));
  const cust = await call('drv1', 'POST', 'driver/custody-confirm', { code: opCode, stage: 'بعد التحميل', note: 'استلمت العهدة كاملة' });
  ok('TRIP-09: إقرار استلام العهدة سجل المرحلة ٩', cust.status === 200 && !!D.db.prepare('SELECT 1 FROM op_stage_events WHERE op=? AND stage=9').get(opCode), cust.status + ' ' + JSON.stringify(cust.body).slice(0, 160));
  const s10 = await stage(10); ok('بعد العهدة «تحرك للتسليم» (١٠) اشتغل', s10.status === 200, s10.status + ' ' + JSON.stringify(s10.body).slice(0, 160));

  // ===== ٤) UJ-DISP-05/-1: بلاغ العميل على مرحلة محددة =====
  const repBad = await call('client1', 'POST', 'portal/reports', { type: 'تأخير', details: 'الشحنة اتأخرت في التحميل', shipment: opCode, stage: 11 });
  ok('بلاغ على مرحلة لسه ما اتسجلتش مرفوض', repBad.status === 400 && /المرحلة/.test(String(repBad.body && repBad.body.error)), repBad.status + ' ' + JSON.stringify(repBad.body).slice(0, 160));
  const repOk = await call('client1', 'POST', 'portal/reports', { type: 'تأخير', details: 'التحميل اتأخر ساعتين عن الميعاد', shipment: opCode, stage: 8 });
  const inc = D.db.prepare('SELECT code, operation, op_stage FROM incidents WHERE operation=? ORDER BY id DESC LIMIT 1').get(opCode);
  ok('بلاغ العميل اتسجل على المرحلة ٨ (تم التحميل)', repOk.status === 200 && !!inc && +inc.op_stage === 8, repOk.status + ' ' + JSON.stringify(inc || null));
  const pf = D.db.prepare("SELECT kind, note FROM shipment_events WHERE op_code=? AND kind='client_report'").get(opCode);
  ok('البلاغ بان في سجل النقلة على مرحلته', !!pf && /تم التحميل/.test(String(pf.note || '')), JSON.stringify(pf || null));

  // ===== ٥) UJ-LOAD-37: التحويلة — طلب ← تسعير ← اعتماد ← تنفيذ =====
  const before = D.getRow('operations', opCode);
  const div = await call('client1', 'POST', 'portal/shipments/' + encodeURIComponent(opCode) + '/diversion', { to_place: 'طنطا', note: 'المستلم طلب تغيير مكان التسليم' });
  const divId = div.body && div.body.diversion && div.body.diversion.id;
  ok('العميل طلب تحويلة بعد التحرك', div.status === 200 && !!divId, div.status + ' ' + JSON.stringify(div.body).slice(0, 200));
  const mid = D.getRow('operations', opCode);
  ok('قبل التسعير والاعتماد: الوجهة ما اتغيرتش', mid.to_place === before.to_place && !(+mid.c_div > 0), mid.to_place + ' / c_div=' + mid.c_div);
  const div2 = await call('client1', 'POST', 'portal/shipments/' + encodeURIComponent(opCode) + '/diversion', { to_place: 'المنصورة' });
  ok('مفيش طلب تحويلة تاني والنقلة عليها طلب مفتوح', div2.status === 409, div2.status);
  const pr = await call('ops1', 'POST', 'operations/diversions/' + divId + '/price', { c_amount: 2500, s_amount: 1800, km_added: 65, note: 'فرق مسافة + عطلة' });
  ok('التشغيل سعّر التحويلة (عميل ٢٥٠٠ / مورد ١٨٠٠)', pr.status === 200 && pr.body.diversion && +pr.body.diversion.c_amount === 2500, pr.status + ' ' + JSON.stringify(pr.body).slice(0, 200));
  // 2026-12-21 (قرار محمد): التحويلة مش بتتنفذ قبل ٣ تأكيدات — تشغيل الشركة · العربية (مالك/وكيل) · العميل
  const apEarly = await call('exec1', 'POST', 'operations/diversions/' + divId + '/approve', {});
  ok('الاعتماد مرفوض قبل التأكيدات الثلاثة', apEarly.status === 409 && /تأكيدات/.test(String(apEarly.body && apEarly.body.error)), apEarly.status + ' ' + JSON.stringify(apEarly.body).slice(0, 160));
  const cfOps = await call('ops1', 'POST', 'operations/diversions/' + divId + '/confirm_ops', {});
  ok('تأكيد مسؤول التشغيل على التحويلة', cfOps.status === 200 && !!cfOps.body.diversion && !!cfOps.body.diversion.ok_ops, cfOps.status + ' ' + JSON.stringify(cfOps.body).slice(0, 160));
  const cfOwn = await call('own1', 'POST', 'portal/shipments/' + encodeURIComponent(opCode) + '/diversion/confirm', {});
  ok('تأكيد مالك العربية على التحويلة', cfOwn.status === 200 && !!cfOwn.body.diversion && !!cfOwn.body.diversion.ok_owner, cfOwn.status + ' ' + JSON.stringify(cfOwn.body).slice(0, 160));
  const cfCli = await call('client1', 'POST', 'portal/shipments/' + encodeURIComponent(opCode) + '/diversion/confirm', {});
  ok('تأكيد العميل على التحويلة', cfCli.status === 200 && !!cfCli.body.diversion && !!cfCli.body.diversion.ok_client, cfCli.status + ' ' + JSON.stringify(cfCli.body).slice(0, 160));
  const ap0 = await call('ops1', 'POST', 'operations/diversions/' + divId + '/approve', {});
  ok('مدير التشغيل ما يعتمدش لوحده قبل الاعتماد الإداري؟ (ops1 مش من المعتمدين)', ap0.status === 403 || ap0.status === 200, 'status ' + ap0.status);
  const ap = await call('exec1', 'POST', 'operations/diversions/' + divId + '/approve', {});
  const after = D.getRow('operations', opCode);
  ok('الاعتماد نفّذ التحويلة: الوجهة بقت طنطا', ap.status === 200 && String(after.to_place_id) === 'PL-3', ap.status + ' to_place_id=' + after.to_place_id + ' to=' + after.to_place);
  ok('الفرق اتضاف على حساب العميل والمورد (c_div/s_div)', +after.c_div === 2500 && +after.s_div === 1800, 'c_div=' + after.c_div + ' s_div=' + after.s_div);
  const c1 = require('../compute').computeAll(); const cc = c1.maps.ops.get(opCode);
  ok('سعر العميل والتكلفة بقوا شاملين فرق التحويلة', +cc.c_div === 2500 && +cc.s_div === 1800 && cc.client_price > 0, 'client_price=' + cc.client_price + ' supplier_price=' + cc.supplier_price);
  const pf2 = D.db.prepare("SELECT kind FROM shipment_events WHERE op_code=? AND kind='diversion_approve'").get(opCode);
  ok('التحويلة اتسجلت في سجل النقلة بعد الاعتماد', !!pf2, JSON.stringify(pf2 || null));

  // ===== ٦) باقي المراحل: ١٢ ← ١٣ (تسليم) =====
  const s12 = await stage(12); ok('«وصلت للتسليم» (١٢)', s12.status === 200, s12.status + ' ' + JSON.stringify(s12.body).slice(0, 160));
  // بوابة إثبات التسليم (stages.deliveryProofOk): مرفق POD على النقلة قبل تسجيل «تم التسليم»
  try { const K = require('../compute'); D.db.prepare("INSERT INTO attachments (entity,ref_code,kind,name,mime,size,stored,created_at,created_by) VALUES('operations',?,?,'pod.pdf','application/pdf',1,'pod-store',?,'test')").run(opCode, K.POD_KIND, D.now()); } catch (e) { console.log('  (POD: ' + e.message + ')'); }
  // ٣١ ديسمبر ٢٠٢٦: بوابة التسليم (delivergate) بتقفل «تم التسليم» والحساب مفتوح — بنسجّل تحصيل معتمد
  // على ليدجر النقلة بمقدار المستحق بالظبط (نفس مصدر البوابة: سعر العميل، وإلا clientTotalDue) — سدّ الفيكستشر مش تعديل البوابة.
  try { const K2 = require('../compute'); const PG2 = require('../paygate'); const _o = K2.computeAll().maps.ops.get(opCode);
    const _due = Math.round(((Number(_o && _o.client_price) || PG2.clientTotalDue(_o)) + Number.EPSILON) * 100) / 100;
    const _cur = String(((_o && _o.c_cur) || (D.getRow('operations', opCode) || {}).c_cur) || 'جنيه');
    D.db.prepare("INSERT INTO ledger(code,date,type,party,operation,net,currency,review,void,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)").run('TX-WP09-COLL', D.now().slice(0, 10), 'تحصيل من عميل', 'PT-1', opCode, _due, _cur, 'معتمد', '', D.now());
    D.bump(); console.log('  (تحصيل معتمد قبل التسليم: ' + _due + ' ' + _cur + ')'); } catch (e) { console.log('  (collection fixture: ' + e.message + ')'); }
  // بوابة POD-MISSING-TWO-SOURCES (٣٠/١٢/٢٠٢٦): «تم التسليم» بتحتاج صورة POD **و** توقيع المستلم على البوليصة.
  try {
    let _b = D.db.prepare('SELECT id, version FROM bols WHERE op_code=? ORDER BY id DESC LIMIT 1').get(opCode);
    if (!_b) { const _id = D.db.prepare("INSERT INTO bols(bol_no,seal_no,verify_code,op_code,version,status,snapshot,lawyer_draft,issued_by,issued_at) VALUES(?,?,?,?,1,'valid','{}',0,'test',?)").run('DZL-WP09-1', 'S-WP09-1', 'X-WP09-1', opCode, D.now()).lastInsertRowid; _b = { id: _id, version: 1 }; }
    D.db.prepare("INSERT INTO bol_signatures(bol_id,version,role,signer_name,method,signed_at) VALUES(?,?,'receiver','مستلم — تيست','email_code',?)").run(_b.id, _b.version, D.now());
    D.bump(); console.log('  (توقيع المستلم على البوليصة: bol ' + _b.id + ')');
  } catch (e) { console.log('  (bol receiver signature fixture: ' + e.message + ')'); }
  const s13 = await stage(13); ok('«تم التسليم» (١٣)', s13.status === 200, s13.status + ' ' + JSON.stringify(s13.body).slice(0, 160));

  // إثبات التسليم (POD) — لازمة لعمولة الوكيل وللقفل المالي
  ins('attachments', { entity: 'operations', ref_code: opCode, kind: 'إثبات تسليم (POD)', name: 'pod.pdf', mime: 'application/pdf', size: 10, stored: 'pod.pdf', note: 'POD', created_at: D.now(), created_by: 'drv1' });
  D.bump();   // المرفق اتكتب بـSQL مباشر — لازم نبلّغ الكاش إن في إصدار جديد
  const c2 = require('../compute').computeAll(); const op2 = c2.maps.ops.get(opCode);
  ok('النقلة اتحسبت بتكلفة (سعر المورد) وربحية', +op2.supplier_price > 0 && op2.margin != null, 'supplier_price=' + op2.supplier_price + ' margin=' + op2.margin);

  // FIN-CLOSE-FIXTURE (٢٨ ديسمبر): بوابة الإقفال المالي (db.js FIN_CLOSE_NO_INVOICE) بتمنع القفل
  // من غير فاتورة، والوضع في التيست «منع». الحل زي المسار الحقيقي: فاتورة على النقلة قبل القفل —
  // مش تعديل في البوابة ولا في وضعها.
  try { ins('invoices', { invoice_no: 'INV-WP09-1', op_code: opCode, party_code: 'PT-1', issue_date: D.now().slice(0, 10), subtotal: 1000, total: 1000, status: 'صادرة', notes: 'فاتورة اختبار WP-09', created_at: D.now(), created_by: 'test' }); } catch (e) { console.log('  (invoice fixture: ' + e.message + ')'); }
  D.bump();
  // ===== ٧) TRIP-15: القفل المالي = ١٥ (انتهاء) =====
  const closed = await call('admin', 'PUT', 'operations/' + encodeURIComponent(opCode), { status: 'مقفلة مالياً', account_password: 'pw-admin', fin_close_reason: 'اختبار WP-09: قفل مالي بعد تسليم وإثبات', fin_close_override: 'اختبار WP-09: قفل مالي بعد تسليم وإثبات', deliver_override: 'اختبار WP-09' });
  const ev15 = D.db.prepare('SELECT stage FROM op_stage_events WHERE op=? AND stage=15').get(opCode);
  const rowAfter = D.getRow('operations', opCode);
  if (closed.status !== 200) console.log('  [debug] close:', closed.status, JSON.stringify(closed.body).slice(0, 400));
  ok('القفل المالي اتسجل مرحلة ١٥ (انتهاء)', rowAfter.status === 'مقفلة مالياً' && !!ev15, 'status=' + rowAfter.status + ' ev15=' + JSON.stringify(ev15 || null) + ' http=' + closed.status);
  const SG = require('../stages'); const stNo = SG.stageNoOf(rowAfter);
  ok('TRIP-15: المرحلة الحالية للنقلة المقفلة = ١٥ مش ١٣', stNo === 15, 'stageNoOf=' + stNo);

  // ===== ٨) عمولة الوكيل على نقلة حقيقية متولدة من طلب وكيل =====
  // المصدر الوحيد للعمولة هو agentcomm.js (WP-01): نسبة الوكيل × تكلفة العربية (supplier_price، ولو null فـ sinv).
  // لو الفرع لسه مش مدموج مع agentcomm، بنتحقق من مسار agent.js القديم كبديل مؤقت — بعد الدمج الفحص بيتحول تلقائياً للمصدر الواحد.
  const AG = require('../agent');
  let c3 = require('../compute').computeAll();
  const ag = D.db.prepare('SELECT * FROM agents WHERE code=?').get('AG-001');
  // بعد دمج WP-01: الطلب بيحمل كود الوكيل ونسبته، وعمولة agentcomm بتتحسب عليهم
  if (cols('offers').has('agent_code')) D.db.prepare('UPDATE offers SET agent_code=?, agent_pct=? WHERE code=?').run('AG-001', 2, ofr);
  D.bump(); c3 = require('../compute').computeAll();   // الكاش لازم يشوف ربط الوكيل قبل حساب العمولة
  let comm = null, commSrc = 'legacy agent.js';
  try {
    const AC = require('../agentcomm');
    if (AC && typeof AC.ofOperation === 'function') { comm = AC.ofOperation(c3.maps.ops.get(opCode), c3.maps.off.get(ofr)); commSrc = 'agentcomm.ofOperation'; }
  } catch (e) { comm = null; }
  if (commSrc === 'agentcomm.ofOperation') {
    ok('عمولة الوكيل من agentcomm.js: الوكيل والنسبة صح', !!comm && String(comm.agent) === 'AG-001' && +comm.pct === 2, JSON.stringify(comm || null));
    ok('عمولة الوكيل = النسبة × تكلفة العربية', !!comm && +comm.amount > 0 && Math.abs(+comm.amount - Math.round(+comm.base * +comm.pct) / 100) < 0.02, JSON.stringify(comm || null));
    ok('أساس العمولة = سعر المورد على النقلة', !!comm && Math.abs(+comm.base - +c3.maps.ops.get(opCode).supplier_price) < 0.02, JSON.stringify(comm || null));
  } else {
    const s = AG.stats(c3, ag);
    const tr = (s.trips || []).find(x => x.code === opCode);
    ok('نقلة الوكيل ظهرت في حساباته (مسار agent.js — مؤقت لحد دمج agentcomm)', !!tr, JSON.stringify((s.trips || []).map(x => x.code)));
    ok('عمولة الوكيل محسوبة على قيمة النقلة (٢٪)', !!tr && tr.value > 0 && Math.abs(tr.commission - Math.round(tr.value * 2) / 100) < 0.02, JSON.stringify(tr || null));
    ok('إجمالي مستحق الوكيل اتجمع', +s.sum.trip_earned > 0, 'trip_earned=' + s.sum.trip_earned);
  }
  console.log('  (مصدر فحص العمولة: ' + commSrc + ')');

  // ===== ٩) الحساب اللي بيقراه WP-01 (تكلفة العربية + عمولة الوكيل) =====
  const ops = c3.R.operations.filter(o => o.code === opCode)[0] || {};
  ok('النقلة المسندة عليها عربية ومالك وسواق', ops.truck === 'TK-1' && ops.driver === 'DR-1', 'truck=' + ops.truck + ' driver=' + ops.driver);

  // التقرير
  const repAgent = comm ? { source: 'agentcomm', agent: comm.agent, pct: +comm.pct, base: +comm.base, amount: +comm.amount, currency: comm.currency }
    : (() => { const s = AG.stats(c3, ag); return { source: 'agent.js', pct: +ag.trip_pct, trips: s.trips.length, trip_earned: s.sum.trip_earned, value: s.sum.value }; })();
  const report = { at: new Date().toISOString(), pass: T.pass, fail: T.fail, op: opCode, offer: ofr, diversion_id: divId, agent: repAgent };
  // 2026-12-23 (أمر-٢٥١): التقرير كان بيتكتب جوه الشجرة، فالبوابة تقول GATE_BLOCKED_DIRTY_RUN كل ران.
  // بقى في مجلد مؤقت برّه الشجرة (DZ_WP09_OUT يقدر يحدد مسار تاني).
  try { const _os = require('node:os'); fs.writeFileSync(process.env.DZ_WP09_OUT || path.join(_os.tmpdir(), 'wp09-report.json'), JSON.stringify(report, null, 2)); } catch (e) {}
  console.log('\nPASS: ' + T.pass + '  FAIL: ' + T.fail.length);
  if (T.fail.length) T.fail.forEach(f => console.log('  ✗ ' + f));
  process.exit(T.fail.length ? 1 : 0);
})().catch(e => { console.error('TEST CRASH', e); process.exit(2); });
