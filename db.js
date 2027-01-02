'use strict';
const SK = require('./statuskeys');   // STATUS-KEYED-ON-CODE (١ يناير ٢٠٢٧): المقارنة على معنى الحالة مش رسم حروفها
const fs = require('node:fs'); const path = require('node:path'); const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const M = require('./meta');

// الذي يعمل على القاعدة. السكربتات تمرر DZ_ACTOR=<agent-id> لأثر التدقيق
// يقول مين عمل الحذف/التعديل بدل system:sql المجهول. فاضي = السلوك القديم زي ما هو.
const ACTOR = (process.env.DZ_ACTOR || '').trim();

// 2026-12-22 (أمر main): التيست اللي مبيحطش DATA_DIR ميعملش قاعدة جوه شجرة الكود —
// ياخد مجلد معزول تحت /tmp (dz-test-*). برود والتيست المنشور بيحطوا DATA_DIR بنفسهم فمش متأثرين.
const _osT = require('node:os');
const _isTestTree = /\/domains\/test\.diziel\.app\//.test(__dirname + '/') || fs.existsSync(path.join(__dirname, '.dz-test-env'));
const DATA_DIR = process.env.DATA_DIR || (_isTestTree
  ? path.join(_osT.tmpdir(), 'dz-test-' + path.basename(__dirname) + '-' + process.pid)
  : path.join(__dirname, 'data'));
// 2026-12-22 (أمر main): تيست محتاج المخطط الحقيقي ياخده من القالب المنضّف (مخطط 548 جدول، بدون صفوف) — مش من schema.sql الناقص.
const _TPL = process.env.DZ_SCHEMA_TEMPLATE || '/tmp/dz-schema-template.db';
if (_isTestTree && !fs.existsSync(path.join(DATA_DIR, 'app.db')) && fs.existsSync(_TPL)) {
  try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.copyFileSync(_TPL, path.join(DATA_DIR, 'app.db')); } catch (e) { try { console.error('schema template copy failed: ' + e.message); } catch (x) {} }
}
// حارس 2026-12-22 (أمر main): /tmp مسموح (معزول)؛ الممنوع هو DATA_DIR جوه شجرة برود من كود مش برود.
// حارس 2026-12-22 (أمر main): /tmp مسموح (معزول)؛ الممنوع هو DATA_DIR جوه شجرة برود من كود مش برود.
// استثناء 2026-12-18 (أمر main): الـCI بس — الشرطين في ops/tmpguard.js (كود تحت /home/runner/work + بيانات جوه RUNNER_TEMP).
const { tmpRefusedByGuard } = require('./ops/tmpguard');
if (tmpRefusedByGuard(DATA_DIR, __dirname)) {
  throw new Error('DATA_DIR inside a prod tree refused: ' + DATA_DIR + ' — tests must not point at prod data (/tmp is fine)');
}
fs.mkdirSync(DATA_DIR, { recursive: true });
// 2026-12-22: المجلد التلقائي للتيست لازم يبقى دريل معروف (dz-test-* + .drill) — القاعدة الضيقة
// في envguard.envOfPath مابتقبلش مجلد عريان تحت /tmp، والملف ده هو اللي بيعرّفه.
if (!process.env.DATA_DIR) { try { fs.writeFileSync(path.join(DATA_DIR, '.drill'), ''); } catch (e) { /* مش حرج */ } }
// حارس الفصل بين تيست وبرود: يشوف مكان الكود + مكان البيانات + ختم القاعدة قبل أي شغل. أي خلط = منع التشغيل.
require('./envguard').assertBoot(DATA_DIR, __dirname);
const db = new DatabaseSync(path.join(DATA_DIR, 'app.db'));
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
// 2026-12-15: قاعدة جديدة كانت بتتعمل 644 (مقروءة لغير المالك) — بنقفلها على المالك عند كل فتح (secureDbFile متعرّفة تحت وبتتنادى هنا بسبب الـhoisting)
secureDbFile(path.join(DATA_DIR, 'app.db'));

// 2026-12-19 (CI أحمر): schemaboot مكانش بيتنادى عند الإقلاع خالص — أي قاعدة قديمة كانت تفضل ناقصة أعمدة
// (verified_at/verified_by مثال)، فأي إنشاء مهمة كان بيرجع 428. التطبيق هنا: schema.sql (IF NOT EXISTS) + أعمدة schema-cols.json.

// حارس السكيما وقت التشغيل (20 ديسمبر 2026، أمر main): أي "no such table" أو "no such column" بيتسجل بصوت عالي
// بدل ما يفضل مبلوع في catch فاضي ويظهر كـ500 من غير سبب. ده اللي كان هيمسك review_account و auto_key و place_distances
// في أول لحظة استُخدموا فيها، من غير أي إيجابية كاذبة (بنسمع الخطأ الحقيقي مش بنخمّن السكيما).
const _schemaHits = new Map();
function noteSchemaErr(e, sql) {
  try {
    const m = /no such (table|column):\s*([\w.]+)/i.exec(String((e && e.message) || ''));
    if (!m) return;
    const key = m[1].toLowerCase() + ':' + m[2].toLowerCase();
    if (_schemaHits.has(key)) return;
    _schemaHits.set(key, Date.now());
    console.error('[SCHEMA] ' + (m[1].toLowerCase() === 'table' ? 'جدول ناقص' : 'عمود ناقص') + ': ' + m[2] + ' — SQL: ' + String(sql).replace(/\s+/g, ' ').slice(0, 180));
    try { _dbPrepare("INSERT INTO settings(k,v) VALUES('schema_missing',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(JSON.stringify({ at: new Date().toISOString(), key })); } catch (_e2) { console.error('[SCHEMA] تسجيل الخطأ نفسه فشل:', (_e2 && _e2.message) || _e2); }
  } catch (_e4) { console.error('[SCHEMA] خطأ داخلي في الحارس:', (_e4 && _e4.message) || _e4); }
}
const _dbPrepare = db.prepare.bind(db), _dbExec = db.exec.bind(db);
db.prepare = function (sql) { try { return _dbPrepare(sql); } catch (e) { noteSchemaErr(e, sql); throw e; } };
db.exec = function (sql) { try { return _dbExec(sql); } catch (e) { noteSchemaErr(e, sql); throw e; } };
const NUM = new Set(['number','money','pct','int','rating']);
const stored = (e) => M.entities[e].fields.filter(f => !f.computed && f.k !== 'code');
const colType = (f) => NUM.has(f.t) ? 'REAL' : 'TEXT';
// كاش الإعدادات (2026-12-21): يُعرَّف قبل أي نداء — getSettings بتتنادى أثناء الإقلاع قبل موضع تعريفها.
var _setCache = { at: 0, ver: -1, built: -1, json: '' };
// أي كتابة على settings في نفس العملية (إقلاع/ترحيل/حفظ إعداد) تُسقط الكاش فورًا — الإصدار مش بيتزوّد على كتابات الإقلاع.
function _dropSetCache() { _setCache = { at: 0, ver: -1, built: -1, json: '' }; }

function migrate() {
  const added = {};   // أعمدة أُضيفت الآن لجدول موجود من قبل (ترقية من إصدار أقدم)
  // h50: عمود الوكيل على الشاحنة (عمود جديد بس، من غير backfill)
  const hasTbl = (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);   // القاعدة الجديدة الفاضية: الجداول بتتعمل تحت
  // h49: مكان التحميل/التنزيل على العملية — عمودان جديدان فقط (SQLite لا يدعم IF NOT EXISTS في ADD COLUMN)
  if (hasTbl('operations')) { const have = new Set(db.prepare('PRAGMA table_info("operations")').all().map(r => r.name));
    for (const c of ['from_place_id', 'to_place_id']) if (!have.has(c)) db.exec(`ALTER TABLE "operations" ADD COLUMN "${c}" TEXT`); }
  // EX-124: نطاق النقلة (داخلي/دولي/رفح) + دولة المكان — الحقيقة التي كانت ناقصة بدل مطابقة اسم الوجهة كنص
  if (hasTbl('operations')) { const h1 = new Set(db.prepare('PRAGMA table_info("operations")').all().map(r => r.name));
    if (!h1.has('trip_scope')) db.exec('ALTER TABLE "operations" ADD COLUMN "trip_scope" TEXT'); }
  // 2026-12-25 (قرار محمد ٣:١٧م · DWELL-FEE-APPROVAL): مبلغ العطلة الجديدة (dwell_fee) مايدخلش فاتورة
  // النقلة غير بعد اعتماد الأدمن للمبلغ. قبل الاعتماد: مش في الفاتورة خالص.
  if (hasTbl('operations')) { const hdw = new Set(db.prepare('PRAGMA table_info("operations")').all().map(r => r.name));
    // dwell_system: الكود بيكتبه على كل نقلة جديدة (server.js:613) ومكانش في migrate — قاعدة مبنية
    // من schema.sql كانت بترمي «no column named dwell_system» على أي نقلة جديدة.
    for (const c of ['dwell_system', 'dwell_fee_review', 'dwell_fee_approved_egp', 'dwell_fee_approved_by', 'dwell_fee_approved_at'])
      if (!hdw.has(c)) db.exec(`ALTER TABLE "operations" ADD COLUMN "${c}" TEXT`); }
  // EX-124: جدول أسعار النقل الدولي المجمد — تخزين فقط في البداية (لا حساب ولا هامش ولا تحويل عملة)
  db.exec(`CREATE TABLE IF NOT EXISTS intl_rates(id INTEGER PRIMARY KEY AUTOINCREMENT,
    destination TEXT NOT NULL, country TEXT NOT NULL, dest_key TEXT NOT NULL,
    amount REAL NOT NULL, currency TEXT NOT NULL,
    goods_class TEXT NOT NULL DEFAULT 'normal',
    effective_date TEXT NOT NULL, superseded_by INTEGER,
    source TEXT, note TEXT, created_at TEXT, created_by TEXT, is_test INTEGER NOT NULL DEFAULT 0)`);
  { const hr = new Set(db.prepare('PRAGMA table_info("intl_rates")').all().map(r => r.name));
    for (const [c, ty] of [['amount_min','REAL'],['amount_max','REAL'],['detention_per_day_amount','REAL'],['detention_per_day_currency','TEXT']]) if (!hr.has(c)) db.exec(`ALTER TABLE "intl_rates" ADD COLUMN "${c}" ${ty}`);
    db.exec('UPDATE intl_rates SET amount_min=amount WHERE amount_min IS NULL');
    db.exec('UPDATE intl_rates SET amount_max=amount WHERE amount_max IS NULL'); }
  db.exec('CREATE INDEX IF NOT EXISTS intl_rates_key ON intl_rates(dest_key, effective_date)');
  // EX-124: عطلة الدولي — صف لكل وجهة: سماح بالأيام (مع استثناء حسب مكان التحميل) + سعر اليوم وعملته
  db.exec(`CREATE TABLE IF NOT EXISTS intl_detention(id INTEGER PRIMARY KEY AUTOINCREMENT,
    dest_key TEXT NOT NULL, destination TEXT, free_days REAL, free_days_by_origin TEXT,
    amount REAL, currency TEXT, effective_date TEXT, source TEXT, note TEXT, created_at TEXT, created_by TEXT)`);
  db.exec('CREATE INDEX IF NOT EXISTS intl_detention_key ON intl_detention(dest_key)');
  // EX-124: قايمة أسعار الخطوط المحلية (الشيت) — الخط الموجود فيها سعره ثابت ومحسوبش بالشرائح
  db.exec(`CREATE TABLE IF NOT EXISTS domestic_routes(id INTEGER PRIMARY KEY AUTOINCREMENT,
    from_key TEXT NOT NULL, to_key TEXT NOT NULL, from_place TEXT, to_place TEXT,
    km REAL, price30 REAL NOT NULL, effective_date TEXT, source TEXT, created_at TEXT, created_by TEXT)`);
  db.exec('CREATE INDEX IF NOT EXISTS domestic_routes_key ON domestic_routes(from_key, to_key)');
  db.exec(`CREATE TABLE IF NOT EXISTS intl_goods_adj(id INTEGER PRIMARY KEY AUTOINCREMENT,
    goods_class TEXT NOT NULL UNIQUE, adj_min_pct REAL NOT NULL, adj_max_pct REAL NOT NULL,
    note TEXT, created_at TEXT, created_by TEXT)`);
  if (hasTbl('places')) { const h2 = new Set(db.prepare('PRAGMA table_info("places")').all().map(r => r.name));
    if (!h2.has('country')) { db.exec("ALTER TABLE \"places\" ADD COLUMN \"country\" TEXT DEFAULT 'EG'"); db.exec("UPDATE \"places\" SET country='EG' WHERE COALESCE(country,'')=''"); } }
  // p82: وصف اختياري لنوع المقطورة (عمود جديد فقط)
  if (hasTbl('trailer_types')) { const ht = new Set(db.prepare('PRAGMA table_info("trailer_types")').all().map(r => r.name)); if (!ht.has('descr')) db.exec('ALTER TABLE "trailer_types" ADD COLUMN "descr" TEXT'); }
  // 2026-12-17 (أمر main): مرفقات الإثبات تتعلم — العمود في الجدول وفي مسار الترحيل مع بعض
  if (hasTbl('attachments')) { const hatt = new Set(db.prepare('PRAGMA table_info("attachments")').all().map(r => r.name)); if (!hatt.has('is_test')) db.exec('ALTER TABLE "attachments" ADD COLUMN "is_test" INTEGER DEFAULT 0'); }
  // p-hq: نوع المكان (مقر رئيسي / فرع / موقع) والمنطقة — أعمدة جديدة على جدول الأماكن (آمن للتكرار)
  if (hasTbl('places')) { const hp = new Set(db.prepare('PRAGMA table_info("places")').all().map(r => r.name));
    for (const c of ['site_type', 'region']) if (!hp.has(c)) db.exec(`ALTER TABLE "places" ADD COLUMN "${c}" TEXT`); }
  for (const [e, def] of Object.entries(M.entities)) {
    // 2026-12-08: قاعدة جديدة فاضية كانت بتفشل بـ duplicate column name (credit_limit/credit_days مكررين في parties)
    const _seen = new Set(); const _fields = stored(e).filter(f => { if (_seen.has(f.k)) return false; _seen.add(f.k); return true; });
    // أعمدة النظام مكتوبة تحت في CREATE: لو الكيان معرّفها كحقول، القاعدة الفاضية كانت بتقع بـ duplicate column name
    const cols = _fields.filter(f => !['created_at', 'updated_at', 'created_by', 'updated_by'].includes(f.k)).map(f => `"${f.k}" ${colType(f)}`).join(',');
    db.exec(`CREATE TABLE IF NOT EXISTS "${e}" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, ${cols}${cols ? ',' : ''} created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT)`);
    const have = new Set(db.prepare(`PRAGMA table_info("${e}")`).all().map(r => r.name));
    for (const f of _fields) if (!have.has(f.k)) { db.exec(`ALTER TABLE "${e}" ADD COLUMN "${f.k}" ${colType(f)}`); have.add(f.k); if (have.size) (added[e] || (added[e] = new Set())).add(f.k); }
  }
  // 2026-12-19 (أمر main): جدول tasks في schema.sql (اللي برود مبني عليها) فيه أعمدة مش في تعريف الكيان،
  // فقاعدة جديدة كانت بتفشل في إنشاء المهمة الآلية (optask.ensureEdit) وترجع 428 لكل تعديل موظف.
  // إضافة فقط: PRAGMA قبل كل عمود، ومفيش DROP ولا RENAME ولا تغيير نوع.
  if (hasTbl('tasks')) {
    const _ht = new Set(db.prepare('PRAGMA table_info("tasks")').all().map((r) => r.name));
    const TASK_COLS = [['project', 'TEXT'], ['assignee', 'TEXT'], ['due', 'TEXT'], ['priority', 'TEXT'], ['needs_approval', 'TEXT'], ['related', 'TEXT'], ['result', 'TEXT'], ['requested_by', 'TEXT'], ['done_at', 'TEXT'], ['approved_by', 'TEXT'], ['approved_at', 'TEXT'], ['approval_note', 'TEXT'], ['kind', 'TEXT'], ['plan_item', 'TEXT'], ['plan_label', 'TEXT'], ['link_state', 'TEXT'], ['place_id', 'TEXT'], ['pct', 'INTEGER DEFAULT 0'], ['dept', 'TEXT'], ['handoff_dept', 'TEXT'], ['handoff_state', 'TEXT'], ['decision_id', 'INTEGER'], ['proof_url', 'TEXT'], ['proof_at', 'TEXT'], ['late_at', 'TEXT'], ['scope', 'TEXT'], ['operation', 'TEXT'], ['party', 'TEXT'], ['reject_reason', 'TEXT'], ['auto_key', 'TEXT'], ['req_text', 'TEXT'], ['sec_audience', 'TEXT'], ['sec_sensitive', 'TEXT'], ['sec_level', 'TEXT'], ['close_criteria', 'TEXT'], ['origin_source', 'TEXT'], ['origin_ref', 'TEXT'], ['target_output', 'TEXT'], ['target_receiver', 'TEXT'], ['proof_kind', 'TEXT'], ['reviewer_name', 'TEXT'], ['reviewed_at', 'TEXT'], ['checklist_result', 'TEXT'], ['review_note', 'TEXT'], ['review_state', 'TEXT']];
    for (const [c, t] of TASK_COLS) if (!_ht.has(c)) { db.exec('ALTER TABLE "tasks" ADD COLUMN "' + c + '" ' + t); _ht.add(c); }
  }
  // h50: عمود الوكيل على الشاحنة — بعد حلقة إنشاء الجداول حتى يُعمل في قاعدة جديدة فارغة أيضًا (كان قبل الحلقة فلم يكن يُعمل لأن الجدول لم يكن موجودًا بعد)
  if (hasTbl('trucks')) { const have = new Set(db.prepare('PRAGMA table_info("trucks")').all().map(r => r.name)); if (!have.has('agent')) db.exec('ALTER TABLE "trucks" ADD COLUMN "agent" TEXT'); for (const c of ['owner_phone', 'owner_name']) if (!have.has(c)) db.exec(`ALTER TABLE "trucks" ADD COLUMN "${c}" TEXT`); }
  // 2026-12-15 (قرار main): سجل إدخال واعتماد بيانات الرخصة — أعمدة جديدة على الشاحنات (إضافة فقط)
  if (hasTbl('trucks')) { const hl = new Set(db.prepare('PRAGMA table_info("trucks")').all().map(r => r.name));
    for (const c of ['license_entered_by', 'license_entered_at', 'license_source', 'license_approved_by', 'license_approved_at']) if (!hl.has(c)) db.exec(`ALTER TABLE "trucks" ADD COLUMN "${c}" TEXT`); }
  // 2026-12-15 (قرار main): ربط ملف الرخصة الممسوح في درايف بالعربية — عمود + جدول خريطة (إضافة فقط)
  if (hasTbl('trucks')) { const hd = new Set(db.prepare('PRAGMA table_info("trucks")').all().map(r => r.name)); if (!hd.has('license_drive_file_id')) db.exec('ALTER TABLE "trucks" ADD COLUMN "license_drive_file_id" TEXT'); if (!hd.has('head_exp_source')) db.exec('ALTER TABLE "trucks" ADD COLUMN "head_exp_source" TEXT'); if (!hd.has('rated_capacity_ton')) db.exec('ALTER TABLE "trucks" ADD COLUMN "rated_capacity_ton" REAL'); if (!hd.has('needs_review')) db.exec('ALTER TABLE "trucks" ADD COLUMN "needs_review" INTEGER DEFAULT 0'); }
  db.exec('CREATE TABLE IF NOT EXISTS license_docs_map (drive_file_id TEXT PRIMARY KEY, truck TEXT, attachment_id INTEGER, at TEXT, by TEXT)');

  // قرار main 2026-12-15: تصنيف الملاك — فئة المالك وعلامة المراجعة على الأطراف (أعمدة جديدة، إضافة فقط)
  if (hasTbl('parties')) { const hpa = new Set(db.prepare('PRAGMA table_info("parties")').all().map(r => r.name));
    if (!hpa.has('owner_class')) db.exec('ALTER TABLE "parties" ADD COLUMN "owner_class" TEXT');
    // UJ-PARTY-EMAIL: بريد الطرف — لازم لحساب البوابة (كان مفيش عمود خالص)
    if (!hpa.has('email')) db.exec('ALTER TABLE "parties" ADD COLUMN "email" TEXT');
    if (!hpa.has('needs_review')) { db.exec('ALTER TABLE "parties" ADD COLUMN "needs_review" INTEGER DEFAULT 0'); db.exec('UPDATE "parties" SET "needs_review"=0 WHERE "needs_review" IS NULL'); }
    // ٢٥ ديسمبر ٢٠٢٦ (أمر-٢٤٩ · تيست ujmisc-i18n7): نوع الطرف إجباري على مستوى القاعدة كمان، مش على الواجهة بس.
    //   كان ممكن أي مسار يكتب طرف من غير نوع (meta بيمنعه في الـAPI بس)، والطرف بلا نوع بيكسر التصنيف والائتمان.
    try { db.exec("CREATE TRIGGER IF NOT EXISTS parties_type_required_ins BEFORE INSERT ON parties FOR EACH ROW WHEN COALESCE(NEW.type,'')='' BEGIN SELECT RAISE(ABORT,'نوع الطرف مطلوب'); END"); } catch (e) { require('./procsafe').note('parties_type_trigger', e, { where: 'db.js:parties-type' }); }
    try { db.exec("DROP TRIGGER IF EXISTS parties_type_required_upd; CREATE TRIGGER parties_type_required_upd BEFORE UPDATE ON parties FOR EACH ROW WHEN (COALESCE(OLD.type,'')<>'' AND COALESCE(NEW.type,'')='') BEGIN SELECT RAISE(ABORT,'نوع الطرف مطلوب'); END"); } catch (e) { require('./procsafe').note('parties_type_trigger_upd', e, { where: 'db.js:parties-type' }); } }
  db.exec(`CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, name TEXT, role TEXT NOT NULL, salt TEXT, hash TEXT, active INTEGER DEFAULT 1, employee TEXT, created_at TEXT);
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT);
    CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user TEXT, action TEXT, entity TEXT, code TEXT, detail TEXT);
    CREATE INDEX IF NOT EXISTS audit_ix ON audit(entity, code);
    CREATE INDEX IF NOT EXISTS ledger_party ON ledger(party);
    CREATE INDEX IF NOT EXISTS ops_truck ON operations(truck);
    CREATE TABLE IF NOT EXISTS attachments (id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT NOT NULL, ref_code TEXT NOT NULL, kind TEXT, name TEXT NOT NULL, mime TEXT, size INTEGER, stored TEXT NOT NULL, note TEXT, created_at TEXT, created_by TEXT, is_test INTEGER DEFAULT 0);
    CREATE INDEX IF NOT EXISTS att_ref ON attachments(entity, ref_code);
    CREATE TABLE IF NOT EXISTS places (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, kind TEXT, lat REAL, lng REAL, addr_desc TEXT, contact_name TEXT, contact_phone TEXT, work_hours TEXT, notes TEXT, active INTEGER DEFAULT 1, site_type TEXT, region TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);
    CREATE TABLE IF NOT EXISTS place_docs (id INTEGER PRIMARY KEY AUTOINCREMENT, place TEXT NOT NULL, kind TEXT, number TEXT, issuer TEXT, issued_at TEXT, expires_at TEXT, name TEXT NOT NULL, mime TEXT, size INTEGER, stored TEXT NOT NULL, note TEXT, created_at TEXT, created_by TEXT);
    CREATE INDEX IF NOT EXISTS place_docs_p ON place_docs(place);
    CREATE TABLE IF NOT EXISTS chain_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, kind TEXT NOT NULL, truck TEXT, trailer TEXT, driver TEXT, agent TEXT, from_value TEXT, to_value TEXT, reason TEXT, decided_by TEXT, decision_role TEXT, note TEXT, created_at TEXT);
    CREATE INDEX IF NOT EXISTS chain_log_truck ON chain_log(truck);
    CREATE TABLE IF NOT EXISTS cargo_types (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, name_ar TEXT NOT NULL, name_en TEXT, descr TEXT, active INTEGER DEFAULT 1, sort INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT);
    CREATE TABLE IF NOT EXISTS trailer_types (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, name_ar TEXT NOT NULL, name_en TEXT, descr TEXT, active INTEGER DEFAULT 1, sort INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT);
    CREATE TABLE IF NOT EXISTS cargo_trailers (cargo TEXT NOT NULL, trailer TEXT NOT NULL, PRIMARY KEY (cargo, trailer));
    CREATE TABLE IF NOT EXISTS rec_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, asked_by TEXT, client TEXT, cargo TEXT, tons REAL, from_place TEXT, to_place TEXT, trucks_count INTEGER, no_result_reason TEXT, chosen TEXT, no_choice_reason TEXT, decided_at TEXT, note TEXT);
    CREATE TABLE IF NOT EXISTS alert_seen (user_id INTEGER NOT NULL, key TEXT NOT NULL, seen_at TEXT, PRIMARY KEY (user_id, key));
    CREATE TABLE IF NOT EXISTS signups (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL, phone TEXT, contact TEXT, address TEXT, note TEXT, trucks_count INTEGER, status TEXT NOT NULL, created_at TEXT, decided_by TEXT, decided_at TEXT, reason TEXT, ref TEXT, ip TEXT);
    CREATE INDEX IF NOT EXISTS signups_user ON signups(user_id);
    CREATE TABLE IF NOT EXISTS agents (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, user_id INTEGER, name TEXT NOT NULL, phone TEXT, area TEXT, track TEXT, status TEXT NOT NULL, reg_fee REAL, trip_pct REAL, join_date TEXT, notes TEXT, created_at TEXT, created_by TEXT);
    CREATE TABLE IF NOT EXISTS agent_payouts (id INTEGER PRIMARY KEY AUTOINCREMENT, agent TEXT NOT NULL, amount REAL NOT NULL, date TEXT NOT NULL, note TEXT, by TEXT, by_name TEXT, at TEXT);
    CREATE INDEX IF NOT EXISTS agent_payouts_a ON agent_payouts(agent);
    CREATE TABLE IF NOT EXISTS signup_docs (id INTEGER PRIMARY KEY AUTOINCREMENT, signup_id INTEGER NOT NULL, title TEXT NOT NULL, status TEXT NOT NULL, note TEXT, stored TEXT, name TEXT, mime TEXT, size INTEGER, uploaded_at TEXT, decided_by TEXT, decided_at TEXT, requested_by TEXT, requested_at TEXT);
    CREATE INDEX IF NOT EXISTS signup_docs_s ON signup_docs(signup_id);
    CREATE TABLE IF NOT EXISTS signup_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, signup_id INTEGER NOT NULL, from_place TEXT NOT NULL, to_place TEXT NOT NULL, cargo TEXT, tons REAL, trucks_needed INTEGER, notes TEXT, created_at TEXT, offer TEXT);
    CREATE INDEX IF NOT EXISTS signup_requests_s ON signup_requests(signup_id);
    CREATE TABLE IF NOT EXISTS track_links (id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT UNIQUE NOT NULL, operation TEXT NOT NULL, created_at TEXT, created_by TEXT, revoked INTEGER DEFAULT 0, first_at TEXT, last_at TEXT);
    CREATE INDEX IF NOT EXISTS track_links_op ON track_links(operation);
    CREATE TABLE IF NOT EXISTS track_points (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, acc REAL, speed REAL, ts INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS track_points_op ON track_points(operation, ts);
    CREATE INDEX IF NOT EXISTS track_points_ts ON track_points(ts);
    CREATE INDEX IF NOT EXISTS ops_start_date ON operations(start_date);
    CREATE INDEX IF NOT EXISTS ops_status ON operations(status);
    CREATE TABLE IF NOT EXISTS offer_prices (id INTEGER PRIMARY KEY AUTOINCREMENT, offer TEXT NOT NULL, price REAL NOT NULL, side TEXT NOT NULL, channel TEXT, reason TEXT, final INTEGER DEFAULT 0, by TEXT, by_name TEXT, at TEXT);
    CREATE INDEX IF NOT EXISTS offer_prices_o ON offer_prices(offer);
    CREATE TABLE IF NOT EXISTS supplier_quotes (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, offer TEXT NOT NULL, supplier TEXT NOT NULL, status TEXT NOT NULL, note_out TEXT, deadline TEXT, requested_by TEXT, requested_name TEXT, requested_at TEXT, reminders INTEGER DEFAULT 0, reminded_at TEXT, seen_at TEXT,
      price REAL, basis TEXT, trucks INTEGER, available_date TEXT, note TEXT, replied_at TEXT, updated_at TEXT, replied_by TEXT, via TEXT, rounds INTEGER DEFAULT 0, history TEXT, decided_by TEXT, decided_at TEXT, decision_note TEXT);
    CREATE INDEX IF NOT EXISTS supplier_quotes_o ON supplier_quotes(offer);
    CREATE INDEX IF NOT EXISTS supplier_quotes_s ON supplier_quotes(supplier);
    CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, title TEXT NOT NULL, body TEXT, url TEXT, tag TEXT, at TEXT NOT NULL, read_at TEXT);
    CREATE INDEX IF NOT EXISTS notifications_u ON notifications(user_id, id);
    CREATE INDEX IF NOT EXISTS notifications_unread ON notifications(user_id, read_at);
    CREATE TABLE IF NOT EXISTS push_subs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, endpoint TEXT UNIQUE NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, ua TEXT, created_at TEXT, last_ok TEXT, last_err TEXT, fails INTEGER DEFAULT 0);
    CREATE INDEX IF NOT EXISTS push_subs_u ON push_subs(user_id);
    CREATE TABLE IF NOT EXISTS push_keys (id INTEGER PRIMARY KEY, public TEXT NOT NULL, private TEXT NOT NULL, created_at TEXT);
    CREATE TABLE IF NOT EXISTS price_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, side TEXT NOT NULL, kind TEXT NOT NULL, party TEXT, party_name TEXT, offer TEXT, ref TEXT, from_place TEXT, to_place TEXT, cargo TEXT, tons REAL, trucks INTEGER, price REAL NOT NULL, basis TEXT /* للنقلة | للطن | للبالتة */, per_truck REAL, per_ton REAL, via TEXT, by TEXT, final INTEGER DEFAULT 0);
    CREATE INDEX IF NOT EXISTS price_log_side ON price_log(side, id);
    CREATE TABLE IF NOT EXISTS auto_rules (key TEXT PRIMARY KEY, cfg TEXT, last_slot TEXT, last_run TEXT, last_ok INTEGER, last_msg TEXT);
    CREATE TABLE IF NOT EXISTS auto_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, rule TEXT NOT NULL, ok INTEGER, sent INTEGER DEFAULT 0, detail TEXT, test INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS auto_sent (rule TEXT NOT NULL, ref TEXT NOT NULL, at TEXT, PRIMARY KEY(rule, ref));
    CREATE TABLE IF NOT EXISTS site_events (day TEXT NOT NULL, ev TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day, ev));
    CREATE TABLE IF NOT EXISTS activities (id INTEGER PRIMARY KEY AUTOINCREMENT, ref_e TEXT NOT NULL, ref_code TEXT NOT NULL, kind TEXT, note TEXT, remind_at TEXT, remind_to INTEGER, done INTEGER NOT NULL DEFAULT 0, done_at TEXT, done_by TEXT, notified_at TEXT, created_at TEXT, created_by_id INTEGER, created_by TEXT);
    CREATE INDEX IF NOT EXISTS activities_ref ON activities(ref_e, ref_code);
    CREATE TABLE IF NOT EXISTS comments (id INTEGER PRIMARY KEY AUTOINCREMENT, ref_e TEXT NOT NULL, ref_code TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT, created_by_id INTEGER, created_by TEXT);
    CREATE INDEX IF NOT EXISTS comments_ref ON comments(ref_e, ref_code);
    CREATE TABLE IF NOT EXISTS archived (ref_e TEXT NOT NULL, ref_code TEXT NOT NULL, at TEXT, by TEXT, PRIMARY KEY (ref_e, ref_code));
    CREATE INDEX IF NOT EXISTS activities_due ON activities(notified_at, remind_at);
    CREATE TABLE IF NOT EXISTS driver_invites (id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT, agent TEXT, driver TEXT NOT NULL, status TEXT NOT NULL, note TEXT, created_at TEXT, created_by TEXT, decided_at TEXT);
    CREATE INDEX IF NOT EXISTS driver_invites_d ON driver_invites(driver, status);
    CREATE TABLE IF NOT EXISTS driver_links (id INTEGER PRIMARY KEY AUTOINCREMENT, driver TEXT NOT NULL, truck TEXT NOT NULL, party TEXT, status TEXT NOT NULL, note TEXT, requested_by TEXT, requested_at TEXT, decided_by TEXT, decided_at TEXT, ended_by TEXT, ended_at TEXT, end_reason TEXT);
    CREATE INDEX IF NOT EXISTS driver_links_d ON driver_links(driver, status);
    CREATE INDEX IF NOT EXISTS driver_links_t ON driver_links(truck, status);
    -- 2026-12-15 (قرار main): السواق يتربط بأكتر من عربية — القيد الفريد على السواق اتشال
    DROP INDEX IF EXISTS driver_links_one_active_driver;
    CREATE UNIQUE INDEX IF NOT EXISTS driver_links_one_active_truck ON driver_links(truck) WHERE status='active';
    CREATE TABLE IF NOT EXISTS driver_unlinks (id INTEGER PRIMARY KEY AUTOINCREMENT, link INTEGER NOT NULL, by_side TEXT NOT NULL, by_user TEXT, reason TEXT, status TEXT NOT NULL, admin_needed INTEGER NOT NULL DEFAULT 0, decided_by TEXT, decided_at TEXT, decision_note TEXT, created_at TEXT);
    CREATE INDEX IF NOT EXISTS driver_unlinks_l ON driver_unlinks(link, status);
    CREATE TABLE IF NOT EXISTS guide_steps (id TEXT PRIMARY KEY, role TEXT NOT NULL, stage TEXT, ord INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, media_id TEXT, action_url TEXT, completion_event TEXT);
    CREATE INDEX IF NOT EXISTS guide_steps_r ON guide_steps(role, ord);
    CREATE TABLE IF NOT EXISTS user_guide_state (user_id INTEGER NOT NULL, role TEXT NOT NULL, step_id TEXT NOT NULL, status TEXT NOT NULL, updated_at TEXT, PRIMARY KEY (user_id, role, step_id));
    CREATE TABLE IF NOT EXISTS guide_events (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, event TEXT NOT NULL, step_id TEXT, role TEXT, ts TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS guide_events_u ON guide_events(user_id, id);
    CREATE TRIGGER IF NOT EXISTS price_log_no_update BEFORE UPDATE ON price_log BEGIN SELECT RAISE(ABORT, 'price log is append-only'); END;
    CREATE TRIGGER IF NOT EXISTS price_log_no_delete BEFORE DELETE ON price_log BEGIN SELECT RAISE(ABORT, 'price log is append-only'); END;
    CREATE TABLE IF NOT EXISTS chat_history (id INTEGER PRIMARY KEY AUTOINCREMENT, role TEXT NOT NULL, text TEXT NOT NULL, at TEXT);
    CREATE TABLE IF NOT EXISTS tg_link_code (chat_id TEXT PRIMARY KEY, phone TEXT NOT NULL, party_code TEXT NOT NULL, hash TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, gens INTEGER NOT NULL DEFAULT 1, window_start INTEGER NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS mcp_used_codes (nonce TEXT PRIMARY KEY, at INTEGER NOT NULL);`);   // سجل الشات الشخصي مع المساعد العام على تليجرام (محمد فقط)
  // p54h38 (بند 8): ربط حساب المالك بسجل سائق — عمود nullable من غير default، ALTER واحد محمي بفحص، والـindex جزئي على القيم المش NULL بس
  // رسم المزود على دفعات البوليصة (الفرق بين ما دفعه العميل والمستحق) — عمود جديد فقط
  // 2026-12-19 (أمر main): bol_payments كان في schema.sql بس، فقاعدة جديدة كانت بتقع في s47-rulings (no such table).
  db.exec(`CREATE TABLE IF NOT EXISTS bol_payments (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  bol_id         INTEGER,
  operation      TEXT,
  amount         REAL NOT NULL CHECK (amount >= 0),
  cur            TEXT NOT NULL,
  paid_at        TEXT NOT NULL,
  ref            TEXT,
  status         TEXT NOT NULL DEFAULT 'مدفوعة' CHECK (status IN ('مدفوعة','معلقة','مرفوضة')),
  payer          TEXT,
  in_channel_id  INTEGER,
  out_channel_id INTEGER,
  note           TEXT,
  created_by     TEXT NOT NULL,
  created_at     TEXT NOT NULL,
  fee            REAL)`);
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='bol_payments'").get()) { const bp = new Set(db.prepare('PRAGMA table_info(bol_payments)').all().map(r => r.name)); if (!bp.has('fee')) db.exec('ALTER TABLE bol_payments ADD COLUMN fee REAL'); }
  // رسم المزود على دفعات البوليصة (الفرق بين ما دفعه العميل والمستحق) — عمود جديد فقط
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='bol_payments'").get()) { const bp = new Set(db.prepare('PRAGMA table_info(bol_payments)').all().map(r => r.name)); if (!bp.has('fee')) db.exec('ALTER TABLE bol_payments ADD COLUMN fee REAL'); }
  // 2026-12-18 (قرار محمد): التدقيق append-only عند الإقلاع كمان، في exec منفصل محمي —
  // عشان لو الجدول مش موجود ما يوقفش بقية الـDDL (كان بيسبب جدول ناقص في قاعدة التدريب).
  try { db.exec("CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END"); db.exec("CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END"); } catch (e) { require('./procsafe').note('audit_trigger_boot', e, { where: 'db.js:audit-triggers' }); }
  if (!db.prepare('PRAGMA table_info(drivers)').all().some(r => r.name === 'user_id')) db.exec('ALTER TABLE drivers ADD COLUMN user_id INTEGER');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS drivers_user_uq ON drivers(user_id) WHERE user_id IS NOT NULL');
  // H8: فهرس فريد على lower(username) — بدون COLLATE NOCASE وبدون triggers. لو فيه تصادم موجود الفهرس لا يُعمل (والاسم يُبلَّغ في اللوج) بدل أن يقع الإقلاع.
  // 2026-12-21 (UJ-VR-11): فهرس الإيميل اتشال من هنا — عمود users.email بيتضاف في الهجرة اللي تحت،
  // فالمحاولة هنا كانت بتفشل بـ«no such column: email» ورسالة «H8 index skipped» تفضل في اللوج
  // كأنها تصادم أسماء وهو مش تصادم. الفهرس بيتعمل مرة واحدة بعد إضافة الأعمدة (شوف تحت).
  try { db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_uq ON users(lower(username))'); } catch (e) { console.error('H8 index users_username_lower_uq skipped (تكرار موجود):', e.message); }
  if (!db.prepare('PRAGMA table_info(signups)').all().some(r => r.name === 'marketing_ok')) db.exec('ALTER TABLE signups ADD COLUMN marketing_ok INTEGER DEFAULT 0; ALTER TABLE signups ADD COLUMN marketing_at TEXT');   // PH-01-F03: موافقة تسويقية اختيارية، غير مفعّلة افتراضيًا
  // p83: تتبع المصدر على التسجيلات (أعمدة جديدة فقط)
  { const hs = new Set(db.prepare('PRAGMA table_info(signups)').all().map(r => r.name)); for (const c of ['src_channel', 'referrer', 'utm', 'heard_from', 'campaign']) if (!hs.has(c)) db.exec(`ALTER TABLE signups ADD COLUMN ${c} TEXT`); }   // campaign = UJ-ADS-4 (2026-12-21): كود الحملة اللي جاء منه التسجيل
  if (!db.prepare('PRAGMA table_info(signups)').all().some(r => r.name === 'agent')) db.exec('ALTER TABLE signups ADD COLUMN agent TEXT');   // كود وكيل ديزل اللي جاب المتقدّم (لو سجّل من رابط الوكيل)
  // P7 (20 ديسمبر 2026): place_distances كان ناقص من كل الهجرات — disttable/geocatalog/places بيقروا ويكتبوا فيه، فأي قاعدة جديدة كانت بترجع 500 على تعديل النقلات
  db.exec('CREATE TABLE IF NOT EXISTS place_distances (a_code TEXT NOT NULL, b_code TEXT NOT NULL, km REAL, minutes REAL, duration_min REAL, truck_empty_min REAL, truck_loaded_min REAL, source TEXT, computed_at TEXT, PRIMARY KEY (a_code,b_code))');
  if (!db.prepare('PRAGMA table_info(price_log)').all().some(r => r.name === 'currency')) db.exec('ALTER TABLE price_log ADD COLUMN currency TEXT');   // عملة السعر (الفاضي = جنيه)
  // بروفايل العطلة على الأماكن (3 ديسمبر 2026): عمود جديد فقط إن لم يكن موجودًا، دون تعديل أي عمود قديم
  if (!new Set(db.prepare('PRAGMA table_info(places)').all().map(r => r.name)).has('det_profile')) db.exec('ALTER TABLE places ADD COLUMN det_profile TEXT');
  // أعمدة أُضيفت لعروض الموردين: قبول العميل، سعر العميل والعمولة وقت القبول، مهلة انسحاب المورد، وإبلاغ العميل
  const qcols = new Set(db.prepare('PRAGMA table_info(supplier_quotes)').all().map(r => r.name));
  for (const [c, t] of [['client_price', 'REAL'], ['commission_pct', 'REAL'], ['take', 'INTEGER'], ['accepted_at', 'TEXT'], ['accepted_via', 'TEXT'], ['cancel_until', 'TEXT'], ['withdrawn_at', 'TEXT'], ['withdraw_note', 'TEXT'], ['client_notified_at', 'TEXT'], ['client_notified_by', 'TEXT'], ['target', 'REAL'], ['target_at', 'TEXT'], ['target_by', 'TEXT'], ['agreed', 'INTEGER DEFAULT 0']]) if (!qcols.has(c)) db.exec(`ALTER TABLE supplier_quotes ADD COLUMN ${c} ${t}`);
  // أعمدة أُضيفت للمستخدمين في إصدارات لاحقة: التحقق بخطوتين، حسابات الأطراف والسائقين (party / perms / must_change)، والتسجيل الذاتي (phone / email / google_sub)، ومسؤول شؤون الموظفين (hr_officer)
  const ucols = new Set(db.prepare('PRAGMA table_info(users)').all().map(r => r.name));
  for (const [c, t] of [['totp_secret', 'TEXT'], ['totp_enabled', 'INTEGER DEFAULT 0'], ['totp_recovery', 'TEXT'], ['totp_last', 'INTEGER'], ['party', 'TEXT'], ['perms', 'TEXT'], ['must_change', 'INTEGER DEFAULT 0'], ['last_login', 'TEXT'], ['phone', 'TEXT'], ['email', 'TEXT'], ['google_sub', 'TEXT'], ['prefs', 'TEXT'], ['hr_officer', 'INTEGER DEFAULT 0']]) if (!ucols.has(c)) db.exec(`ALTER TABLE users ADD COLUMN ${c} ${t}`);
  // P8 (20 ديسمبر 2026): فهرس H8 الفريد كان بيتعمل قبل ما أعمدة users (email) تتضاف في الهجرة،
  // فقاعدة جديدة كانت بتعدّي من غير فهرس فريد على الإيميل والخطأ مبلوع ("H8 index skipped"). بنعيده هنا بعد الأعمدة.
  for (const [nm, col, w] of [['users_username_lower_uq', 'lower(username)', ''], ['users_email_lower_uq', 'lower(email)', " WHERE email IS NOT NULL AND email <> ''"]]) {
    try { db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ' + nm + ' ON users(' + col + ')' + w); } catch (e) { console.error('H8 index ' + nm + ' skipped: ' + ((e && e.message) || e)); }
  }
  // 2026-12-21 (UJ-MONEY-04): المشغلات المكتوبة بنص بين تنصيص مزدوج بتقفل الحذف (no such column في node:sqlite).
  // المشغلات دي بتتعمل على القاعدة مباشرة مش من الريبو، فالحارس بيقرا القاعدة نفسها وقت الإقلاع
  // ويسجل بصوت عالي بدل ما العيب يفضل مبلوع لحد أول حذف. القراءة بس — الإصلاح: node ops/fix-dq-triggers.js <db> --apply
  try { require('./dqtrig').bootCheck(db, (bad) => {
    try { audit('system', 'dq_triggers_found', 'sqlite_master', bad.map((b) => b.name).slice(0, 5).join(','), { count: bad.length, tables: bad.map((b) => b.table).slice(0, 5) }); } catch (e) {}
    // 2026-12-21 (قرار main): التنبيه لازم يوصل، مش لوج بس — إشعار للأدمن النشطين. والنسخ الاحتياطي بيتوقف
    // لحد ما يتصلح (dqtrig.blockReason) عشان أي نسخة تتاخد دلوقتي بتحفظ العيب جواها.
    try {
      const ids = db.prepare("SELECT id FROM users WHERE role='admin' AND COALESCE(active,1)=1").all().map((r) => r.id);
      if (ids.length) require('./notify').notify(ids, {
        title: 'مشغلات حذف مكسورة — النسخ الاحتياطي موقوف',
        body: bad.length + ' مشغل بنص بين تنصيص مزدوج، والحذف على جداولهم بيرمي no such column: ' + bad.map((b) => b.table).slice(0, 4).join(' · ') + '. الإصلاح: node ops/fix-dq-triggers.js <db> --apply. النسخ الاحتياطي موقوف لحد ما يتصلح.',
        url: '/staff/#/backup', tag: 'dqtrig'
      , type: 'settings'});
    } catch (e) { console.error('[DQTRIG] إشعار الأدمن فشل: ' + ((e && e.message) || e)); }
  }); } catch (e) { console.error('[DQTRIG] فحص المشغلات فشل: ' + ((e && e.message) || e)); }

  // ---- تحويل الحسابات القديمة (سعر إجمالي للرحلة + فواتير) إلى الطريقة المعتمدة. آمن للتكرار. ----
  const oc = new Set(db.prepare('PRAGMA table_info(operations)').all().map(r => r.name));
  const flag = (k) => !!db.prepare('SELECT 1 FROM settings WHERE k=?').get(k), setFlag = (k) => db.prepare('INSERT OR REPLACE INTO settings(k,v) VALUES(?,?)').run(k, '1');
  // أمر-٢٧٣: عمود نوع العميل (فرد/شركة) — الترقية مرة واحدة، والنسخة الاحتياطية بتتعمل قبلها في preUpgradeBackup
  // أمر-٢٨٤: الفحص بقى على وجود العمود نفسه مش على العلم بس.
  // السبب: قوالب التيست/الدرل القديمة عليها العلم ومن غير العمود، فالترقية كانت بتتخطى
  // وبوابة أمر-٢٦٧ تقرا «نوع العميل مش مسجّل» على طول. الفحص إيديمبوتنت ورخيص.
  {
    const pc = db.prepare('PRAGMA table_info(parties)').all().map(r => r.name);
    // CLIENT-ADDON-ON-ACTIVE-ORDER (بند 2665، ٢٨ ديسمبر): الطلب الإضافي بيتربط بالطلب الأصلي
    { try { const fc = db.prepare('PRAGMA table_info(offers)').all().map((c) => c.name);
      if (!fc.includes('parent_offer')) db.exec('ALTER TABLE offers ADD COLUMN parent_offer TEXT'); } catch (e) { } }
    // BOL-FEE-PER-ORDER-OVERRIDE (٢٨ ديسمبر): تجاوز رسم البوليصة الورقية لكل نقلة فوق الإعداد العام
    { try { const oc = db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
      if (!oc.includes('paper_bol_fee_override')) db.exec('ALTER TABLE operations ADD COLUMN paper_bol_fee_override REAL'); } catch (e) { } }
    // OUT-BOL-01 (٢٨ ديسمبر ٢٠٢٦): اسم المقاول ورقم بوليصة المقاول على النقلة — إضافة بس، الافتراضي فاضي.
    // ليه هنا كمان: نفس درس paper_bol_fee — العمود لازم يتزود في مساري الإنشاء (schema.sql + الهجرة)،
    // وأي واحد ناقص بيرجّع العيب بصمت على القواعد القديمة.
    { try { const oc2 = db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
      if (!oc2.includes('contractor_name')) db.exec('ALTER TABLE operations ADD COLUMN contractor_name TEXT');
      if (!oc2.includes('contractor_bol_no')) db.exec('ALTER TABLE operations ADD COLUMN contractor_bol_no TEXT'); } catch (e) { } }
    // OPERATIONS-TRUCK-TYPE-NO-COLUMN (٣١ ديسمبر ٢٠٢٦): «نوع الشاحنة» على النقلة كان معرّف في الفورم
    // ومفيش عمود ليه على عمليات — فالحقل بيتبعت ويتوه، و٩ نقلات من ١٣١ بلا عربية مالهاش نوع خالص.
    // نفس درس paper_bol_fee: العمود لازم يتزود في المسارين (schema.sql + الهجرة هنا).
    { try { const oc3 = db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
      if (!oc3.includes('truck_type')) db.exec('ALTER TABLE operations ADD COLUMN truck_type TEXT'); } catch (e) { } }
    if (!pc.includes('client_class')) { try { db.exec('ALTER TABLE parties ADD COLUMN client_class TEXT'); } catch (e) { console.error('client_class upgrade: ' + e.message); } }
    if (!flag('client_class_done')) setFlag('client_class_done');
  }
  if ((oc.has('client_price') || oc.has('supplier_price')) && !flag('legacy_accounts_done')) {
    const net = db.prepare("SELECT SUM(l.net) n FROM ledger l WHERE l.operation=? AND l.type=? AND l.merged IS NULL AND l.party=?");
    const rows = db.prepare(`SELECT o.code, o.tons, ${oc.has('client_price') ? 'o.client_price' : 'NULL'} cp, ${oc.has('supplier_price') ? 'o.supplier_price' : 'NULL'} sp, o.c_rate, o.s_rate, f.client, COALESCE(o.supplier_snap, t.supplier) supplier FROM operations o LEFT JOIN offers f ON f.code=o.offer LEFT JOIN trucks t ON t.code=o.truck WHERE o.c_rate IS NULL OR o.s_rate IS NULL`).all();
    for (const r of rows) { const qty = r.tons > 0 ? r.tons : 1;
      const cp = r.cp > 0 ? r.cp : null, sp = r.sp > 0 ? r.sp : null;   // السعر القديم صفر = غير مسجَّل
      if (r.c_rate === null) { const v = cp ?? (r.client ? net.get(r.code, 'فاتورة عميل', r.client).n : null); if (v != null) db.prepare('UPDATE operations SET c_rate=? WHERE code=?').run(v / qty, r.code); }
      if (r.s_rate === null) { const v = sp ?? (r.supplier ? net.get(r.code, 'فاتورة مورد', r.supplier).n : null); if (v != null) db.prepare('UPDATE operations SET s_rate=? WHERE code=?').run(v / qty, r.code); } }
    for (const col of ['client_price', 'supplier_price']) if (oc.has(col)) db.exec(`UPDATE operations SET ${col}=NULL WHERE ${col} IS NOT NULL`);
    // فواتير الرحلات القديمة أصبحت جزءاً من حساب النقلة نفسها، فلا تُحسب مرتين
    db.exec(`UPDATE ledger SET merged='نعم' WHERE merged IS NULL AND operation IS NOT NULL AND (
      (type='فاتورة عميل' AND party=(SELECT f.client FROM operations o JOIN offers f ON f.code=o.offer WHERE o.code=ledger.operation)) OR
      (type='فاتورة مورد' AND party=(SELECT COALESCE(o.supplier_snap, t.supplier) FROM operations o LEFT JOIN trucks t ON t.code=o.truck WHERE o.code=ledger.operation)))`);
    // نقلة قديمة فاتورتها كان عليها ضريبة: تفضل بالضريبة حتى لو العميل مقاول
    db.exec(`UPDATE operations SET c_vat='نعم' WHERE c_vat IS NULL AND code IN (SELECT operation FROM ledger WHERE merged='نعم' AND type='فاتورة عميل' AND (vat_rate IS NULL OR vat_rate > 0))`);
    setFlag('legacy_accounts_done');
  }
  // ---- تثبيت بيانات النقلات القديمة (آمن للتكرار): مورد وملاك الشاحنة، وتصنيف العميل ----
  for (const [snap, col] of [['supplier_snap', 'supplier'], ['owner1_snap', 'owner1'], ['owner2_snap', 'owner2']]) db.exec(`UPDATE operations SET ${snap}=(SELECT ${col} FROM trucks WHERE trucks.code=operations.truck) WHERE ${snap} IS NULL AND (SELECT ${col} FROM trucks WHERE trucks.code=operations.truck) IS NOT NULL`);
  db.exec(`UPDATE operations SET c_class=(SELECT COALESCE(p.tax_class, CASE WHEN p.type='عميل باطن' THEN 'مقاول' ELSE 'شركة' END) FROM offers f JOIN parties p ON p.code=f.client WHERE f.code=operations.offer) WHERE c_class IS NULL AND (SELECT COALESCE(p.tax_class, CASE WHEN p.type='عميل باطن' THEN 'مقاول' ELSE 'شركة' END) FROM offers f JOIN parties p ON p.code=f.client WHERE f.code=operations.offer) IS NOT NULL`);
  // PH-19-F19: العميل القديم من غير نوع يُملأ بنفس القيمة التي كانت تُحسب تلقائيًا (باطن = مقاول، غير ذلك = شركة): السلوك لا يتغير (آمن للتكرار)
  db.exec(`UPDATE parties SET tax_class=CASE WHEN type='عميل باطن' THEN 'مقاول' ELSE 'شركة' END WHERE type LIKE 'عميل%' AND (tax_class IS NULL OR tax_class='')`);
  // عروض لها سعر من قبل تفعيل سجل التفاوض: سعرها الحالي يدخل السجل كأول سطر (آمن للتكرار)
  db.exec(`INSERT INTO offer_prices(offer,price,side,reason,final,by,by_name,at) SELECT code, price, 'عرض ديزل', 'سعر مسجَّل قبل تفعيل سجل التفاوض', CASE WHEN status='تم الاتفاق' THEN 1 ELSE 0 END, created_by, created_by, COALESCE(updated_at, created_at) FROM offers WHERE price IS NOT NULL AND price > 0 AND code NOT IN (SELECT offer FROM offer_prices)`);
  // ---- العهدة والعجز أصبحا سجلات مستقلة مربوطة بالنقلة: أرقام الخانات القديمة تتحول لسجلات بنفس القيم (الأرصدة لا تتغير). آمن للتكرار. ----
  if (!flag('custody_register_done')) {
    if (oc.has('c_custody') || oc.has('s_custody') || oc.has('c_short') || oc.has('s_short')) {
      const col = (k) => oc.has(k) ? `COALESCE(${k},0)` : '0'; const ts = new Date().toISOString(); const pad3 = (n) => String(n).padStart(3, '0');
      const rows = db.prepare(`SELECT code, start_date, created_by, ${col('c_custody')} cc, ${col('s_custody')} sc, ${col('c_short')} cs, ${col('s_short')} ss FROM operations ORDER BY id`).all().filter(r => r.cc > 0 || r.sc > 0 || r.cs > 0 || r.ss > 0);
      let cu = db.prepare('SELECT COUNT(*) c FROM custody').get().c, sh = db.prepare('SELECT COUNT(*) c FROM shortages').get().c;
      const insC = db.prepare('INSERT INTO custody(code,date,operation,side,amount,notes,created_at,updated_at,created_by,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?)');
      const insS = db.prepare('INSERT INTO shortages(code,date,operation,details,c_amount,s_amount,status,requested_by,decided_by,decided_at,decision_note,created_at,updated_at,created_by,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
      db.exec('BEGIN');
      try {
        for (const r of rows) { const d = r.start_date || ts.slice(0, 10), by = r.created_by || 'system', note = 'مرحَّلة من خانة العهدة على النقلة';
          const add = (side, amt) => insC.run(`CU-${pad3(++cu)}`, d, r.code, side, amt, note, ts, ts, by, 'system');
          const both = Math.min(r.cc, r.sc); if (both > 0) add('العميل والمورد', both); if (r.cc - both > 0) add('العميل فقط', r.cc - both); if (r.sc - both > 0) add('المورد فقط', r.sc - both);
          if (r.cs > 0 || r.ss > 0) insS.run(`SH-${pad3(++sh)}`, d, r.code, 'مرحَّل من خانة العجز على النقلة', r.cs > 0 ? r.cs : null, r.ss > 0 ? r.ss : null, 'معتمد', by, 'تحويل تلقائي', d, 'قيمة مسجلة قبل تفعيل إجراء العجز', ts, ts, by, 'system'); }
        for (const k of ['c_custody', 's_custody', 'c_short', 's_short']) if (oc.has(k)) db.exec(`UPDATE operations SET ${k}=NULL WHERE ${k} IS NOT NULL`);
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    }
    setFlag('custody_register_done');
  }
  // اللوحات والموبايلات المحفوظة من قبل تتحول لنفس الشكل الثابت (الحروف المتشابهة حرف واحد). آمن للتكرار.
  if (!flag('identity_canon_done')) { const n = require('./identity').migrate(db); if (n.plates || n.phones) console.log('identity canon:', JSON.stringify(n)); setFlag('identity_canon_done'); }
  // المقطورة أصبحت سجل مستقل: كل لوحة مقطورة على شاحنة بتتحول لمقطورة مربوطة بيها، والرحلات بتاخد مقطورة القاطرة. آمن للتكرار.
  // سجل أسعار السوق: أول مرة يُملأ من الأسعار المسجلة قبل ذلك (سجل التفاوض مع العملاء + ردود الموردين)
  if (!flag('price_log_backfill_done')) {
    db.exec(`INSERT INTO price_log(at,side,kind,party,party_name,offer,ref,from_place,to_place,cargo,tons,trucks,price,basis,per_truck,per_ton,via,by,final)
      SELECT COALESCE(p.at,''), 'عميل', p.side, f.client, (SELECT name FROM parties WHERE code=f.client), p.offer, NULL, f.from_place, f.to_place, f.cargo, CASE WHEN f.tons>0 THEN f.tons END, f.trucks_needed, p.price, CASE WHEN f.unit LIKE '%بالت%' THEN 'للبالتة' ELSE 'للنقلة' END, CASE WHEN f.unit LIKE '%بالت%' THEN NULL ELSE p.price END, CASE WHEN f.tons>0 AND (f.unit IS NULL OR f.unit NOT LIKE '%بالت%') THEN ROUND(p.price/f.tons,2) END, p.channel, p.by_name, p.final
      FROM offer_prices p LEFT JOIN offers f ON f.code=p.offer WHERE p.price>0 ORDER BY p.id`);
    const ins = db.prepare('INSERT INTO price_log(at,side,kind,party,party_name,offer,ref,from_place,to_place,cargo,tons,trucks,price,basis,per_truck,per_ton,via,by,final) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)');
    for (const q of db.prepare('SELECT q.*, f.from_place fp, f.to_place tp, f.cargo cg, f.tons ft, f.unit fu, (SELECT name FROM parties WHERE code=q.supplier) sn FROM supplier_quotes q LEFT JOIN offers f ON f.code=q.offer ORDER BY q.id').all()) { let hs = []; try { hs = JSON.parse(q.history || '[]') || []; } catch {} const t = q.ft > 0 ? q.ft : null;
      for (const x of hs) { if (!(x.price > 0)) continue; const pal = /بالت/.test(String(q.fu || '')) || x.basis === 'للبالتة'; const perTon = pal ? null : (x.basis === 'للطن' ? x.price : (t ? Math.round(x.price / t * 100) / 100 : null)), perTruck = pal ? null : (x.basis === 'للطن' ? (t ? Math.round(x.price * t * 100) / 100 : null) : x.price); ins.run(x.at || q.requested_at || '', 'مورد', 'عرض مورد', q.supplier, q.sn, q.offer, q.code, q.fp, q.tp, q.cg, t, x.trucks ?? null, x.price, pal ? 'للبالتة' : (x.basis || 'للنقلة'), perTruck, perTon, x.via || null, x.by || null); } }
    setFlag('price_log_backfill_done');
  }
  if (!flag('trailers_done')) {
    const tc = new Set(db.prepare('PRAGMA table_info(trucks)').all().map(r => r.name));
    if (tc.has('trailer_plate')) { const ts = new Date().toISOString(); const ID = require('./identity'); let n = db.prepare('SELECT COUNT(*) c FROM trailers').get().c; const seen = new Map();
      const TY = new Set(M.FIXED.trailer_types); db.exec('BEGIN');
      try {
        for (const t of db.prepare("SELECT code, type, trailer_plate, trailer_exp, supplier, approval, created_by FROM trucks WHERE trailer_plate IS NOT NULL AND trim(trailer_plate) != '' AND (trailer IS NULL OR trailer = '') ORDER BY id").all()) {
          const key = ID.plateKey(t.trailer_plate); if (seen.has(key)) continue;   // نفس المقطورة على شاحنتين: تتربط بالأولى بس
          const code = 'TL-' + String(++n).padStart(3, '0'); const ty = String(t.type || '').replace(/^تريلا\s*/, ''); 
          db.prepare('INSERT INTO trailers(code,plate,type,status,supplier,license_exp,approval,approval_by,approval_at,source,created_at,updated_at,created_by,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(code, ID.canonPlate(t.trailer_plate), TY.has(ty) ? ty : 'أخرى', 'متاحة', t.supplier || null, t.trailer_exp || null, t.approval || 'معتمد', 'تحويل تلقائي', ts.slice(0, 10), 'تحويل تلقائي', ts, ts, t.created_by || 'system', 'system');
          db.prepare('UPDATE trucks SET trailer=? WHERE code=?').run(code, t.code); seen.set(key, code); }
        db.exec("UPDATE operations SET trailer_code=(SELECT trailer FROM trucks WHERE trucks.code=operations.truck) WHERE trailer_code IS NULL AND (SELECT trailer FROM trucks WHERE trucks.code=operations.truck) IS NOT NULL");
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; } }
    setFlag('trailers_done');
  }
  // عنوان الشركة وتليفونها (من صاحب الشركة، 8 أكتوبر 2026): بيتكتبوا مرة واحدة لو الخانات فاضية، وبعدها التعديل من الإعدادات
  if (!flag('company_nap_done')) { const sv = (k) => { const r = db.prepare('SELECT v FROM settings WHERE k=?').get(k); try { return r ? JSON.parse(r.v) : ''; } catch { return ''; } };
    const put = db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v');
    if (!String(sv('company_phone') || '').trim()) put.run('company_phone', JSON.stringify(''));
    setFlag('company_nap_done'); }
  if (!flag('clear_old_address_done')) {
    const r = db.prepare("SELECT v FROM settings WHERE k='company_address'").get();
    let cur = ''; try { cur = r ? JSON.parse(r.v) : ''; } catch {}
    if (String(cur || '').includes('جامعة الدول')) db.prepare("INSERT INTO settings(k,v) VALUES('company_address','\"\"') ON CONFLICT(k) DO UPDATE SET v='\"\"'").run();
    setFlag('clear_old_address_done');
  }
  // الاسم الرسمي للشركة (8 أكتوبر 2026): الشبكة العنكبوتية للنقل البري (Spider Network). يُغيّر فقط لو كان الاسم القديم الافتراضي لا يزال
  if (!flag('company_name_spider_done')) { const r = db.prepare("SELECT v FROM settings WHERE k='company_name'").get(); let cur = ''; try { cur = r ? JSON.parse(r.v) : ''; } catch {}
    if (!cur || cur === 'الحديدي للنقل والتوريدات العمومية') db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run('company_name', JSON.stringify('الشبكة العنكبوتية للنقل البري'));
    setFlag('company_name_spider_done'); }
  // ضريبة القيمة المضافة بقت اختيارية لكل العملاء وبتأكيد الحسابات (11 أكتوبر 2026). النقلات الموجودة لعملاء (شركة / فرد) كانت ضريبتها تلقائية: بتتسجل عليها "مؤكدة" زي ما هي، فمفيش رصيد بيتغير بالترقية. مرة واحدة فقط
  if (!flag('vat_confirm_done')) {
    const oc = new Set(db.prepare('PRAGMA table_info(operations)').all().map(r => r.name)); const FLEX = ['مقاول', 'مكتب'];
    if (oc.has('c_vat')) { const cls = oc.has('c_class') ? 'o.c_class' : 'NULL'; const up = db.prepare("UPDATE operations SET c_vat='نعم', c_vat_by='تحويل تلقائي' WHERE code=?"); const upB = (() => { try { return db.prepare("UPDATE rent_bills SET vat='نعم', vat_by='تحويل تلقائي' WHERE operation=? AND (vat IS NULL OR vat='')"); } catch { return null; } })(); db.exec('BEGIN');
      try { for (const r of db.prepare(`SELECT o.code, o.c_vat, o.c_rate cr, ${cls} cc, p.tax_class tc, p.type pt FROM operations o LEFT JOIN offers f ON f.code=o.offer LEFT JOIN parties p ON p.code=f.client`).all()) { const tc = r.cc || r.tc || (r.pt === 'عميل باطن' ? 'مقاول' : r.pt ? 'شركة' : ''); const was = FLEX.includes(tc) ? r.c_vat === 'نعم' : true;
          if (was && r.c_vat !== 'نعم' && r.cr != null) up.run(r.code); if (was && upB) upB.run(r.code); }
        db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } }
    setFlag('vat_confirm_done');
  }
  // تصحيح للتحويل الذي فوق: النقلة التي لا تزال من غير سعر عميل ليس لها فاتورة، فضريبتها ترجع (لم تتأكد) والحسابات تؤكدها بعد الفاتورة النهائية. من غير أثر على أي رصيد. مرة واحدة فقط
  if (!flag('vat_noprice_done')) {
    const oc = new Set(db.prepare('PRAGMA table_info(operations)').all().map(r => r.name));
    if (oc.has('c_vat') && oc.has('c_vat_by') && oc.has('c_rate')) db.prepare("UPDATE operations SET c_vat=NULL, c_vat_by=NULL" + (oc.has('c_vat_at') ? ', c_vat_at=NULL' : '') + " WHERE c_vat_by='تحويل تلقائي' AND c_rate IS NULL").run();
    setFlag('vat_noprice_done');
  }
  const ao = added.operations || new Set();
  if (ao.has('c_vat_rate')) db.prepare('UPDATE operations SET c_vat_rate=? WHERE c_vat_rate IS NULL').run(+getSettings().vat_rate);   // النقلات الموجودة تحتفظ بنسبة الضريبة الحالية
  // النقلات المسلَّمة قبل نظام التسوية تُعتبر معتمدة للصرف كما كانت (حتى لا تتغير أرصدة الموردين عند الترقية)
  if (ao.has('settled')) db.exec(`UPDATE operations SET settled='نعم', settled_by='تحويل تلقائي', settled_at=COALESCE(delivery_date, start_date) WHERE status IN ('تم التسليم','مقفلة مالياً') AND (approval IS NULL OR approval='معتمد')`);
  // APPROVAL-DEFAULT-1227 (قرار محمد ٢٢ و٢٥ ديسمبر ٢٠٢٦): أي سجل من غير موافقة متحددة كان الكود
  // بيعتبره «معتمد» ضمنيًا. الافتراضي في الكود بقى «بانتظار الموافقة»، والاعتماد الضمني القديم
  // بيتثبت في البيانات مرة واحدة هنا — عشان مفيش سجل كان شغالًا بيفقد اعتماده بالترقية.
  if (!db.prepare("SELECT 1 FROM settings WHERE k='approval_default_1227'").get()) {
    const _per = {}; let _tot = 0;
    for (const _t of ['operations', 'trucks', 'drivers', 'parties', 'offers', 'trailers']) {
      try { const _r = db.prepare('UPDATE "' + _t + '" SET approval=' + String.fromCharCode(39) + 'معتمد' + String.fromCharCode(39) + ' WHERE approval IS NULL OR TRIM(approval)=' + String.fromCharCode(39) + String.fromCharCode(39)).run(); _per[_t] = _r.changes || 0; _tot += _per[_t]; } catch (e) { _per[_t] = -1; }
    }
    db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('approval_default_1227',?)").run(JSON.stringify(_tot));
    try { audit('system', 'approval_default_backfill', 'settings', 'approval_default_1227', _per); } catch (e) {}
  }
  // الفواتير اليدوية القديمة بدون نسبة ضريبة تحتفظ بالنسبة الحالية (تغيير الإعدادات بعدين لا يعيد تسعيرها)
  if ((added.ledger || new Set()).has('void')) db.prepare("UPDATE ledger SET vat_rate=? WHERE vat_rate IS NULL AND type IN ('فاتورة عميل','فاتورة مورد')").run(+getSettings().vat_rate);
  // طبقة البيع 2026-12-10: نوع كل قائمة (تكلفة / سعر نهائي) + مؤشر السولار + مفاتيح النسب في الإعدادات
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='price_lists'").get()) {
    const plc = db.prepare('PRAGMA table_info(price_lists)').all().map(r => r.name);
    if (!plc.includes('type')) db.exec('ALTER TABLE price_lists ADD COLUMN type TEXT');
    if (!plc.includes('fuel_indexed')) db.exec('ALTER TABLE price_lists ADD COLUMN fuel_indexed INTEGER DEFAULT 1');
    db.exec("UPDATE price_lists SET type=CASE WHEN code IN ('PL-01','PL-09') THEN 'final' WHEN code='PL-08' THEN 'intl' WHEN code IN ('PL-02','PL-03','PL-04','PL-05','PL-06','PL-07') THEN 'cost' END WHERE type IS NULL OR type NOT IN ('final','cost','intl')");
    db.exec('UPDATE price_lists SET fuel_indexed=1 WHERE fuel_indexed IS NULL');
  }
  // 2026-12-21 (قرار محمد): التوزيع بقى ٨٠٪ عربية · ٣٪ وكيل · ١٧٪ ديزل (١٢ إداري + ٥ عمولة).
  //   النسب القديمة (٣/٥/٥) كانت متخزّنة في الإعدادات وبتغلب الافتراضيات — بنرقّيها مرة واحدة بس.
  { try { const st = getSettings(); const pr = st.pricing || {}; const sl = pr.sales_layer || {}; const cs = sl.cases || {};
      // MIGRATION-CONST: أرقام ترحيل بيانات قديمة (مش قواعد شغّالة) — بأسماء عشان الحارس يميّزها.
      const MIG_OLD = { admin: 0.03, comm: 0.05, agent: 0.05 };
      const MIG_NEW = { admin: 0.12, comm: 0.05, agent: 0.03 };
      const old = (x) => x && +x.admin_pct === MIG_OLD.admin && +x.comm_pct === MIG_OLD.comm && +x.agent_pct === MIG_OLD.agent;
      let touched = false;
      for (const k of ['single', 'consolidated']) if (old(cs[k])) { cs[k] = Object.assign({}, cs[k], { admin_pct: MIG_NEW.admin, comm_pct: MIG_NEW.comm, agent_pct: MIG_NEW.agent }); touched = true; }
      if (touched) { sl.cases = cs; pr.sales_layer = sl; db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('pricing',?)").run(JSON.stringify(pr)); }
  } catch (e) { console.error('rates migrate: ' + e.message); } }
  { const st = getSettings(); const pr = st.pricing || {}; if (!pr.sales_layer) { const _RD = require('./ratedefaults'); pr.sales_layer = { enabled: false, profit_pct: 0.07, admin_pct: _RD.DEFAULT_ADMIN_ON_TOP_PCT, list_markup: 0.10, fuel_on: true, round: 'nearest' }; db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('pricing',?)").run(JSON.stringify(pr)); } }
  // WP-55: قاعدة جديدة فاضية بتعمل جدول المرفقات من غير أعمدة المصدر/الموقع اللي الرفع بيكتبها — الرفع كان بيقع 500 (عيب موجود، إصلاح بسيط)
  if (hasTbl('attachments')) { const ha = new Set(db.prepare('PRAGMA table_info("attachments")').all().map(r => r.name));
    for (const [c, ty] of [['source','TEXT'],['shot_at','TEXT'],['lat','REAL'],['lng','REAL']]) if (!ha.has(c)) db.exec(`ALTER TABLE "attachments" ADD COLUMN "${c}" ${ty}`); }
  // WP-13: إقرارات العهدة (سواق + عميل) — جدول جديد، صف ساري واحد لكل طرف على النقلة
  db.exec(`CREATE TABLE IF NOT EXISTS custody_acks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL, custody TEXT, party TEXT NOT NULL,
    mode TEXT, signer_kind TEXT, signer_name TEXT, signer_role TEXT, stage TEXT,
    place TEXT, lat REAL, lng REAL, at TEXT NOT NULL,
    by_user TEXT, ip TEXT, note TEXT, doc_no TEXT, attachment_id INTEGER,
    void INTEGER NOT NULL DEFAULT 0, void_reason TEXT, void_by TEXT, void_at TEXT, created_at TEXT NOT NULL)`);
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS custody_acks_one ON custody_acks(operation, party) WHERE void=0');
  // 2026-12-20: بنود مصاريف الطريق (كارتة/بوابات/موازين) والنثريات تتضاف لقايمة المصروفات المحفوظة مرة واحدة (من غير ما تمسح بند زوّده محمد)
  try {
    if (!flag('exp_cats_road_v1')) {
      const row = db.prepare("SELECT v FROM settings WHERE k='lists'").get(); const L = row && JSON.parse(row.v);
      if (L && Array.isArray(L.expense_categories)) {
        for (const c of ((require('./meta').DEFAULT_LISTS.expense_road_categories || []).concat(['نثريات']))) if (!L.expense_categories.includes(c)) L.expense_categories.push(c);
        db.prepare("INSERT INTO settings(k,v) VALUES('lists',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(JSON.stringify(L));
      }
      setFlag('exp_cats_road_v1');
    }
  } catch (e) { console.error('exp_cats_road_v1: ' + (e && e.message)); }
  // ٣١ ديسمبر ٢٠٢٦ (قاعدة محمد): مزامنة قوايم الإعدادات مع meta.DEFAULT_LISTS في كل تشغيل —
  //   الإضافة بس (union)، ومفيش flag جديد لكل بند. الحذف مش تلقائي: البند اللي اتشال من
  //   القايمة المعتمدة بيفضل في الجدول لحد ما حد يقرر — تقرير الفرق في cargo.orphans() وأنواع العربيات تحت.
  try {
    const _DEF = require('./meta').DEFAULT_LISTS || {};
    const _row = db.prepare("SELECT v FROM settings WHERE k='lists'").get();
    const _L = _row ? (JSON.parse(_row.v) || {}) : {};
    let _changed = false;
    for (const [k, arr] of Object.entries(_DEF)) {
      if (!Array.isArray(arr)) continue;
      const cur = Array.isArray(_L[k]) ? _L[k].slice() : [];
      for (const item of arr) if (!cur.includes(item)) { cur.push(item); _changed = true; }
      _L[k] = cur;
    }
    if (_changed) db.prepare("INSERT INTO settings(k,v) VALUES('lists',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(JSON.stringify(_L));
  } catch (e) { console.error('lists_sync: ' + (e && e.message)); }
}
// نسخة احتياطية كاملة قبل أي ترقية: لو إصدار البيانات المخزّن مختلف عن إصدار الكود، تتاخد نسخة من القاعدة قبل أي تغيير فيها (لا تُمسح تلقائياً)
const SCHEMA_VER = '2026-12-23-clientclass';   // WP-13: جدول إقرارات العهدة (سواق + عميل) وأعمدة مكان/وقت العهدة والتفويض. قبلها: 2026-12-07-advisor-chat-bots   // 4 نوفمبر: خانة الإيميل للعميل المحتمل (leads.email). قبلها: 2026-11-04-automation — 4 نوفمبر: جداول الأتمتة (auto_rules و auto_log و auto_sent). قبلها: 2026-10-28-squotes2 — 28 أكتوبر: ربط عروض الأسعار بالعملاء المحتملين + تفاصيل الشحنة والعطلة (sales_quotes.lead و info). قبلها: 2026-10-28-squotes
(function preUpgradeBackup() {
  try {
    if (!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='settings'").get()) return;   // قاعدة جديدة فاضية
    const cur = db.prepare("SELECT v FROM settings WHERE k='schema_ver'").get(); if (cur && cur.v === JSON.stringify(SCHEMA_VER)) return;
    const dir = path.join(DATA_DIR, 'backups'); secureDir(dir); const file = path.join(dir, `before-upgrade-${SCHEMA_VER}-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.db`);
    db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`); secureDbFile(file); console.log('pre-upgrade backup:', file);
    try { fs.chmodSync(file, 0o600); } catch (e) {}   // 2026-12-11: نسخة قاعدة ليست للعامة
  } catch (e) { console.error('pre-upgrade backup failed:', e.message); }
})();
migrate();
// 2026-12-20: review_account بيتقرأ في server.js/notify.js/finpermit.js — لازم يتضاف في الهجرة قبل أي prepare.
// قاعدة جديدة كانت بتتعمل من غير العمود، وأول استعلام عليه كان بيفشل (ولاقينا الفشل مبلوع في licalert).
try {
  if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'review_account')) {
    db.exec('ALTER TABLE users ADD COLUMN review_account INTEGER DEFAULT 0');
    console.log('migrate: users.review_account added');
  }
} catch (e) { console.error('MIGRATION FAILED users.review_account: ' + e.message); throw e; }
// 2026-12-20: نفس العيب على tasks — optask.ensureEdit/tasksync بيكتبوا auto_key و fields_auto،
// والعمودين مش في سكيما tasks، فأي مهمة آلية على قاعدة جديدة كانت بتفشل والخطأ مبلوع في server.js.
try {
  const tc = new Set(db.prepare('PRAGMA table_info(tasks)').all().map((c) => c.name));
  if (!tc.has('auto_key')) { db.exec('ALTER TABLE tasks ADD COLUMN auto_key TEXT'); console.log('migrate: tasks.auto_key added'); }
  if (!tc.has('fields_auto')) { db.exec('ALTER TABLE tasks ADD COLUMN fields_auto TEXT'); console.log('migrate: tasks.fields_auto added'); }
} catch (e) { console.error('MIGRATION FAILED tasks.auto_key/fields_auto: ' + e.message); throw e; }
// 2026-12-19 (CI): بعد migrate — migrate هي اللي بتعمل جدول tasks من meta (54 عمود، من غير verified_at)،
// فالتطبيق قبلها كان بيلاقي الجدول لسه مش موجود ويعدي، وبعدها الإدراج يفشل: no column named verified_at.
try { const _sb = require('./schemaboot').applyOn(db, { schema: false, createMissingTables: true }); if (_sb && _sb.failed && _sb.failed.length) console.error('[schemaboot] failed: ' + _sb.failed.join(' | ')); }
catch (e) { console.error('[schemaboot] ' + (e && e.message)); }
// MISSING-TABLES-SWALLOW-WRITES (بند 55): applyOn بـschema:false مابيعملش جداول جديدة خالص، فأي جدول
// اتضاف لـschema.sql بعد ما القاعدة اتعملت بيفضل ناقص والكتابة فيه بتتبلع بصمت. هنا بنعمل الناقص بس.
try { const _mt = require('./schemaboot').createMissingTables(db); if (_mt && _mt.failed && _mt.failed.length) console.error('[schemaboot] missing tables failed: ' + _mt.failed.join(' | ')); }
catch (e) { console.error('[schemaboot] createMissingTables ' + (e && e.message)); }
// OWNER-ACCT-APPROVED-BY2 (٣١ ديسمبر ٢٠٢٦): الملف migrations/2026-12-25-owner-accounts-approved-by2.sql موجود
//   بس بيتنفّذ يدويًا بـops/migrate.js — فعمود الموافقة التانية ناقص على أي قاعدة مااتشغّلش عليها، وراوت
//   /owner-accounts/<id>/approve2 بيرد ٤٠٠ دايمًا ⇒ حساب صرف المالك عمره ما بيتفعّل ⇒ التسوية مقفولة على كل نقلة.
//   الحل: ALTER idempotent بعد إنشاء الجداول (سكيمابوت) — لو العمود موجود بيرمي ويعدّي.
try { db.exec('ALTER TABLE "owner_pay_accounts" ADD COLUMN "approved_by2" TEXT'); } catch (e) { /* العمود موجود */ }
// 2026-12-28 (عيب قاعدة طازجة): migrate() بيفحص hasTbl('operations') قبل ما الجداول تتولد، فالأعمدة دي
// مكانت بتتضاف أبدًا على قاعدة جديدة، وأي كتابة عليها كانت ترمي «no column named …». بقت تتضاف بعد إنشاء الجداول.
try {
  const _hOps = new Set(db.prepare('PRAGMA table_info("operations")').all().map((r) => r.name));
  if (_hOps.size) for (const _c of ['dwell_system', 'dwell_fee_review', 'dwell_fee_approved_egp', 'dwell_fee_approved_by', 'dwell_fee_approved_at', 'from_place_id', 'to_place_id', 'trip_scope', 'cancel_fee_by'])
    if (!_hOps.has(_c)) db.exec('ALTER TABLE "operations" ADD COLUMN "' + _c + '" TEXT');
} catch (e) { console.error('[migrate-after-schema] ' + (e && e.message)); }

// 2026-12-23 (أمر main): الـviews/triggers/indexes اللي في schema.sql مش بتتنفّذ لأن schemaboot بيتنادى بـschema:false.
try { const _so = require('./ops/schema-objects').applyMissing(db); if (_so.created && _so.created.length) console.log('[schema-objects] اتعمل ' + _so.created.length + ': ' + _so.created.join(' , ')); } catch (e) { console.error('[schema-objects] ' + (e && e.message)); }// 2026-12-25 (INFRA-COLD-BOOT-IDLE): قياس وقت الإقلاع نفسه — أول طلب بعد خمول LiteSpeed. تقريري، مابيوقفش الإقلاع.
try { console.log('[boot] db ready in ' + Math.round(process.uptime() * 1000) + 'ms'); } catch (e) { }
// 2026-12-18 (بند ثغرة التدقيق): بصمة سلامة عند الإقلاع — بعد migrate وقبل أي كتابة تانية.
// تقريري مش حاجز: لو فشل بنسجّل في اللوج والإقلاع بيكمل.
try {
  const _bfPath = path.join(__dirname, 'ops', 'bootfp.js');
  if (fs.existsSync(_bfPath)) {
    require('node:child_process').execFile(process.execPath, [_bfPath], {
      env: Object.assign({}, process.env, {
        BOOTFP_DB: path.join(DATA_DIR, 'app.db'),
        // HOME بتاع العملية = مجلد الدومين مش الهوم الحقيقي — المخزن صريح
        // 2026-12-21: مسار البصمة كان بيطلع بره الشجرة على أي تشغيل مش على الاستضافة (‏/.dz-security) ويرمي ENOENT.
        // لو مجلد الأب مش موجود، المخزن يقع جوه مجلد بيانات نفس البيئة — برود زي ما هو بالحرف.
        BOOTFP_STORE: (process.env.BOOTFP_STORE || (/\/domains\/[^\/]+\//.test(__dirname) ? path.join(__dirname, '..', '..', '..', '.dz-security', 'bootfp.json') : path.join(path.dirname(DATA_DIR), '.dz-security', 'bootfp.json'))),
        BOOTFP_KEY: (process.env.BOOTFP_KEY || (__dirname.indexOf('test.diziel.app') >= 0 ? 'test' : 'prod'))
      }), timeout: 20000
    }, (_e, _out, _err) => {
      const _s = String(_out || '').trim(); if (_s) console.log('[bootfp] ' + _s);
      // 2026-12-18: خرج bootfp في ملف — stdout التطبيق مش بيوصل لوج على LiteSpeed
      try { const _lg = require('node:path').join(__dirname, '..', '..', '..', '.dz-security'); fs.mkdirSync(_lg, { recursive: true });
        fs.appendFileSync(require('node:path').join(_lg, 'bootfp.log'), new Date().toISOString() + ' ' + (_s || ('FAIL ' + (_e ? _e.message : ''))) + '\n'); } catch (_le) { }
      if (_e) console.error('[bootfp] fail ' + _e.message + ' ' + String(_err || '').trim());
    });
  }
} catch (e) { console.error('[bootfp] wire fail ' + e.message); }
// حجوزات النقل الدولي التي سُجلت قبل خانة الوسم: تأخذ وسمًا (نقل دولي)
try { db.prepare("UPDATE leads SET tag='نقل دولي' WHERE source='الموقع' AND (tag IS NULL OR tag='') AND notes LIKE 'طلب نقل دولي من الموقع%'").run(); }catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'db.js:329' }); }
// أسماء مراحل الفرص اتغيّرت لأسماء رسمية (28 أكتوبر): الفرص القديمة والقايمة المحفوظة في الإعدادات (لو اتعدّلت) بتاخد الأسماء الجديدة
{ const ST = { 'جديد': 'جديدة', 'اجتماع / معاينة': 'اجتماع ومعاينة', 'عرض مرسل': 'تم إرسال العرض', 'تفاوض': 'قيد التفاوض', 'تم التحويل لعميل': 'تم الفوز', 'خسرناه': 'مفقودة' };
  try { const up = db.prepare('UPDATE leads SET stage=? WHERE stage=?'); for (const [a, b] of Object.entries(ST)) up.run(b, a); }catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'db.js:332' }); }
  try { const r = db.prepare("SELECT v FROM settings WHERE k='lists'").get(); const L = r && JSON.parse(r.v); if (L && Array.isArray(L.lead_stages)) { L.lead_stages = L.lead_stages.map(x => ST[x] || x); db.prepare("UPDATE settings SET v=? WHERE k='lists'").run(JSON.stringify(L)); } }catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'db.js:333' }); } }
db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run('schema_ver', JSON.stringify(SCHEMA_VER));
try { _dropSetCache(); } catch (e) {}

// ---------- settings ----------
// 2026-12-21 (أداء، بند main): الإعدادات كانت تُقرأ من القاعدة وتُحلَّل لكل نداء — ٢٧ ألف نداء في computeAll واحدة (٥.١ ثانية).
// الكاش مربوط بإصدار البيانات (نفس نافذة getVersion: ثانية واحدة).
// 2027-01-01 (CACHE-SETTINGS-PARSE-PER-CALL): الكاش ده كان بيرجّع JSON.parse لكل نداء —
//   قياس على قاعدة ٦ آلاف سطر دفتر: **٥٨٢٠٦ نداء getSettings في computeAll واحدة = ١٣٩٦ms**
//   (٣٧% من زمن إعادة البناء)، والنداءات جاية من pricelayer/clientprice سطر بسطر.
//   الحل: الجسم المحلَّل نفسه بيتخزن ويتقدّم **مجمَّدًا (deep-frozen)** — قراءة بميكروثانية بدل ٢٤ ميكرو.
//   أي مستدعٍ عايز نسخة يعدّل فيها يستخدم getSettingsCopy() (نفس السلوك القديم بالحرف).
function _deepFreeze(o) {
  if (!o || typeof o !== 'object' || Object.isFrozen(o)) return o;
  try { Object.freeze(o); } catch (e) { return o; }
  for (const k of Object.keys(o)) { try { _deepFreeze(o[k]); } catch (e) { } }
  return o;
}
function _buildSettings() {
  const out = Object.assign({}, M.DEFAULT_SETTINGS, { lists: JSON.parse(JSON.stringify(M.DEFAULT_LISTS)) });
  for (const r of db.prepare('SELECT k,v FROM settings').all()) { try { out[r.k] = JSON.parse(r.v); } catch { out[r.k] = r.v; } }
  // قوائم جديدة تُضاف في إصدار لاحق تظهر بقيمها الافتراضية حتى لو سبق حفظ القوائم
  out.lists = Object.assign(JSON.parse(JSON.stringify(M.DEFAULT_LISTS)), out.lists || {});
  // UJ-DISP-11-3 (٢١ ديسمبر): الأنواع الجديدة جوه قايمة محفوظة (زي «عطل») لازم توصل للإعدادات المحفوظة —
  // القايمة المحفوظة بتفضل زي ما هي، وأي نوع افتراضي ناقص بيتضاف في الآخر (مفيش مسح ولا إعادة ترتيب).
  try {
    const it = Array.isArray(out.lists.incident_types) ? out.lists.incident_types.slice() : [];
    const def = M.DEFAULT_LISTS.incident_types || [];
    const add = def.filter((x) => x && !it.includes(x));
    if (it.length && add.length) out.lists.incident_types = it.concat(add);
  } catch (e) {}
  return out;
}
function getSettings() {
  const _now = Date.now();
  if (!_setCache.at || _now - _setCache.at >= 1000) { _setCache.at = _now; try { _setCache.ver = getVersion(); } catch (e) { _setCache.ver = -1; } }
  if (_setCache.obj && _setCache.built === _setCache.ver) return _setCache.obj;
  const out = _deepFreeze(_buildSettings());
  _setCache.built = _setCache.ver; _setCache.obj = out; _setCache.json = null;
  return out;
// حارس الإقلاع المالي (أمر main ٢ يناير ٢٠٢٧): بيبذر الغايب ويصرّخ على الصفر — مرة واحدة لكل عملية.
try { require('./moneyboot').runOnce(); } catch (e) { /* الإقلاع ما بيترفضش */ }
}
// نسخة قابلة للتعديل — للكود اللي بيعدّل في الإعدادات بعد قراءتها (نفس سلوك getSettings قبل ٢٠٢٧-٠١-٠١).
function getSettingsCopy() { return JSON.parse(JSON.stringify(getSettings())); }
// 2026-12-10: كل كتابة إعداد بتتسجل في audit — اسم المفتاح + القيمة القديمة + الجديدة + الحساب.
// المفاتيح الحساسة (سر/باسورد/توكن/مفتاح) تُسجَّل «محجوب» بالأطوال فقط، لا القيمة.
const SECRET_SETTING_RE = /(secret|pass|passwd|token|api_?key|hmac|private|credential|otp|totp|card)/i;
function settingSnap(v) { if (v == null) return null; const s = typeof v === 'string' ? v : JSON.stringify(v); return s.length > 300 ? s.slice(0, 300) + '…(' + s.length + ')' : v; }
// ============================================================================
// 2026-12-26 (قرار محمد عبر Main — بوابة تفعيل الضريبة):
// vat_registered مفتاح قرار مالك، مش إعداد عادي. التفعيل بيعدّي من vatgate.activate() بس،
// واللي بيتطلب مع بعض: مالك + تأكيد مكتوب بنص مطابق + تاريخ تسجيل ضريبي + رقم ضريبي (٩ أرقام)،
// والتلاتة بيتسجلوا في نفس السجل (vat_registration) مع مين فعّل وامتى.
// طبقة الكتابة نفسها بترفض أي كتابة مباشرة على المفتاحين من برّه البوابة — حتى لو حد نادى setSetting.
// ============================================================================
const VAT_FLAG_KEY = 'vat_registered';
const VAT_REC_KEY = 'vat_registration';
let _vatAllowDepth = 0;
function allowVatActivation(fn) { _vatAllowDepth++; try { return fn(); } finally { _vatAllowDepth = Math.max(0, _vatAllowDepth - 1); } }
const _vatSwitchOn = (v) => { const t = String(v == null ? '' : v).trim().toLowerCase().replace(/^"|"$/g, ''); return t === 'true' || t === '1' || t === 'نعم' || t === 'yes'; };
function _vatRegistrationComplete() {
  try {
    const r = db.prepare('SELECT v FROM settings WHERE k=?').get(VAT_REC_KEY); if (!r) return false;
    let o = null; try { o = JSON.parse(r.v); } catch (e) { return false; }
    if (!o || typeof o !== 'object') return false;
    return /^\d{4}-\d{2}-\d{2}$/.test(String(o.registered_at || '')) && /^\d{9}$/.test(String(o.tax_no || '')) && !!String(o.by || '') && String(o.confirm || '') === 'أوافق على تفعيل ضريبة القيمة المضافة';
  } catch (e) { return false; }
}
function _vatGateRefuse(k, v) {
  if (_vatAllowDepth > 0) return;
  if (k === VAT_REC_KEY) { const e = new Error('سجل التسجيل الضريبي بيتكتب من بوابة التفعيل (vatgate) بس — ممنوع كتابته مباشرة.'); e.status = 403; e.code = 'VAT_GATE_REQUIRED'; throw e; }
  if (k === VAT_FLAG_KEY) {
    if (!_vatSwitchOn(v)) { const e = new Error('إطفاء ضريبة القيمة المضافة قرار مالك مسجّل — بيتم من vatgate.deactivate بسبب مكتوب، مش بكتابة مباشرة على الإعداد.'); e.status = 403; e.code = 'VAT_GATE_REQUIRED'; throw e; }
    const e = new Error('تفعيل ضريبة القيمة المضافة قرار مالك: لازم يعدّي من vatgate.activate (مالك + تأكيد مكتوب + تاريخ تسجيل + رقم ضريبي).'); e.status = 403; e.code = 'VAT_GATE_REQUIRED'; throw e;
  }
}
function _vatGateRequireRegistration(k, v) {
  if (_vatAllowDepth <= 0) return;
  if (k !== VAT_FLAG_KEY || !_vatSwitchOn(v)) return;
  if (!_vatRegistrationComplete()) { const e = new Error('تفعيل الضريبة مرفوض: سجل التسجيل الضريبي مش كامل (تاريخ التسجيل + الرقم الضريبي + مين فعّل + نص التأكيد).'); e.status = 400; e.code = 'VAT_REGISTRATION_MISSING'; throw e; }
}

function setSetting(k, v, user) {
  _vatGateRefuse(k, v);
  // INS-OFF-SHARE-CLIENT-REMOVED (قرار محمد ١ يناير ٢٠٢٧): القيمة 'client' اتشالت من الإعدادات نهائيًا —
  //   العميل بيدفع ١٠٣٪ في كل الحالات. أي محاولة لكتابتها بترفض برسالة واضحة، مش بتتجاهل وتمشي.
  if (String(k) === 'ins_off_share' && String(v == null ? '' : v).trim().toLowerCase() === 'client') {
    const e = new Error('قيمة ins_off_share «client» اتشالت: العميل بيدفع ١٠٣٪ في كل الحالات. القيم المتاحة: diesel (افتراضي) أو owner.');
    e.status = 400; e.code = 'INS_OFF_SHARE_CLIENT_REMOVED'; throw e;
  }
  _vatGateRequireRegistration(k, v);
  let st = {}; try { st = reqCtx.getStore() || {}; } catch (e) { st = {}; }
  let oldRaw = null; try { const r = db.prepare('SELECT v FROM settings WHERE k=?').get(k); oldRaw = r ? r.v : null; } catch (e) { oldRaw = null; }
  const nv = JSON.stringify(v);
  db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, nv);
  bump();
  try {
    const parse = (s) => { if (s == null) return null; try { return JSON.parse(s); } catch (e) { return s; } };
    const who = user || st.user || (st.ip ? 'api' : 'system');
    const detail = SECRET_SETTING_RE.test(String(k))
      ? { redacted: true, old_len: oldRaw == null ? 0 : String(oldRaw).length, new_len: nv.length }
      : { old: settingSnap(parse(oldRaw)), new: settingSnap(parse(nv)) };
    audit(who, 'setting_update', 'settings', k, detail);
  } catch (e) { /* السجل مايوقفش الحفظ */ }
}

// ---------- version (cache invalidation) ----------
// 2026-12-15 (بند محمد عبر Main): الإصدار في القاعدة لا في ذاكرة العملية.
// السبب: bump() كانت عدّاد في ذاكرة العملية بس، فأي سكربت برّه العملية بيناديها ما بيلغيش كاش الـworker الحيّ
// والتعديل لا يظهر حتى restart أو ٣٠٠ ثانية خمول. الآن كل worker يقرأ الرقم من settings (كاش ثانية واحدة).
const VER_KEY = 'data_version';
let _verCache = { v: 0, at: 0 };
function _readVersionDb() {
  try { const r = db.prepare('SELECT v FROM settings WHERE k=?').get(VER_KEY); const n = Number(String((r && r.v) || '0').replace(/"/g, '')); return Number.isFinite(n) ? n : 0; } catch (e) { return 0; }
}
// CACHE-INVALIDATE-ON-ANY-WRITE (١ يناير ٢٠٢٧، وبعدها تبطيل أضيق في نفس اليوم):
//   المشكلة الأصلية: `data_version` بيتزوّد من `bump()` بتاع التطبيق بس، فأي كتابة من بروتين تاني
//   (سكربت · تصحيح يدوي على برود) ماكانتش بتبطّل الكاش ⇒ الشاشة تقرا قديم للأبد.
//   المحاولة الأولى كانت بصمة ملف القاعدة (mtime+حجم) — مسكت العيب بس **بتبطّل مع أي كتابة**،
//   حتى `UPDATE notifications SET read_at` اللي بتحصل مع كل poll للبوابة ⇒ حلقة: قراءة بتكتب
//   ⇒ الكاش يتبني كل قراءة (٦-١١ rebuild في الدقيقة على برود).
//   الحل النهائي: `PRAGMA data_version` — عدّاد SQLite بيزيد **لما اتصال تاني** يعمل commit،
//   وتكلفته O(1) ومابيتأثرش بكتابات نفس الاتصال (اللي `bump()` بيغطيها أصلًا).
//   ⇒ الكتابة من سكربت بتبطّل الكاش · كتابة السجل/الإشعارات من التطبيق مابتبطّلوش.
let _dvStmt = null;   // بيان PRAGMA data_version — بيتجهّز مرة واحدة
function getVersion() {
  const now = Date.now();
  // قراءة settings متسقّفة كل ثانية زي ما كانت — الـpragma رخيص فبيتحسب كل نداء
  if (!_verCache.at || now - _verCache.at >= 1000) { _verCache = { v: _readVersionDb(), at: now }; }
  let dv = 0;
  try { if (!_dvStmt) _dvStmt = db.prepare('PRAGMA data_version'); const r = _dvStmt.get(); dv = Number((r && r.data_version) || 0); } catch (e) { dv = 0; }   // البيان بيتجهّز مرة واحدة — prepare كل نداء كان بيخليها ١٧ ميكرو
  return _verCache.v + '|' + dv;
}
function bump() {
  try {
    const r = db.prepare("UPDATE settings SET v=CAST(CAST(COALESCE(NULLIF(REPLACE(v,'\"',''),''),'0') AS INTEGER)+1 AS TEXT) WHERE k=?").run(VER_KEY);
    if (!r.changes) db.prepare("INSERT INTO settings(k,v) VALUES(?, '1')").run(VER_KEY);
  } catch (e) { /* الكتابة ما توقفش العملية اللي طلبتها */ }
  // القراءة الجاية تقرا من القاعدة
  _verCache = { v: 0, at: 0 };
  _testEnvCache = { at: 0, v: false };   // 2026-12-21: أي كتابة إعداد تلغي كاش isTestEnv فورًا (مش تستنى الثانية)
  try { _dropSetCache(); } catch (e) { }   // 2026-12-21: نفس الحكاية لكاش الإعدادات — من غيره حفظ إعداد ثم قراءته يرجّع القيمة القديمة
}

// ---------- passwords / users ----------
/* M17 (٢٢ ديسمبر ٢٠٢٦): الجلسات بتتخزن هاش مش خام — قراءة app.db مابقتش تساوي اختطاف جلسة.
   القراءة بتقبل الصفوف القديمة الخام من غير ترحيل عشان محدش يتطرد، والقيمة المخزنة (هاش) مش بتتقبل ككوكي. */
function isHashedToken(t) { return /^h:[0-9a-f]{64}$/.test(String(t == null ? '' : t)); }
function th(t) { const s = String(t == null ? '' : t); if (isHashedToken(s)) return s; return 'h:' + crypto.createHash('sha256').update(s).digest('hex'); }
function sessionRow(t) {
  const s = String(t == null ? '' : t);
  if (!s || isHashedToken(s)) return null;
  try { const r = db.prepare('SELECT user_id, expires, token FROM sessions WHERE token=?').get(th(s)); if (r) return r; } catch (e) { }
  try { const r = db.prepare('SELECT user_id, expires, token FROM sessions WHERE token=?').get(s); if (r) return r; } catch (e) { }
  return null;
}
function hashPw(pw, salt = crypto.randomBytes(16).toString('hex')) { return { salt, hash: crypto.scryptSync(pw, salt, 32).toString('hex') }; }
function checkPw(pw, salt, hash) { const a = Buffer.from(crypto.scryptSync(pw, salt, 32).toString('hex')); const b = Buffer.from(hash); return a.length === b.length && crypto.timingSafeEqual(a, b); }
// بوابة الدخول السريع للاختبار — نفس شرط server.js بالظبط (2026-12-09)
const FAST_LOGIN = () => process.env.DIZIEL_TEST_FAST_LOGIN === '1'
  && String(process.env.NODE_ENV || '').toLowerCase() !== 'production'
  && /test\.diziel\.app/i.test(String(process.env.LSNODE_ROOT || '') + ' ' + String(process.env.DATA_DIR || ''));
function ensureAdmin() {
  if (FAST_LOGIN() && process.env.ADMIN_PASSWORD) {
    const pw = process.env.ADMIN_PASSWORD;
    const { salt, hash } = hashPw(pw);
    const ex = db.prepare("SELECT id FROM users WHERE username='admin'").get();
    if (ex) db.prepare('UPDATE users SET salt=?, hash=?, totp_enabled=0, must_change=0, active=1 WHERE id=?').run(salt, hash, ex.id);
    else db.prepare('INSERT INTO users(username,name,role,salt,hash,created_at) VALUES(?,?,?,?,?,?)').run('admin', 'مدير النظام', 'admin', salt, hash, new Date().toISOString());
    return pw;
  }
  if (db.prepare('SELECT COUNT(*) c FROM users').get().c > 0) return null;
  const pw = process.env.ADMIN_PASSWORD || crypto.randomBytes(6).toString('base64url');
  const { salt, hash } = hashPw(pw);
  db.prepare('INSERT INTO users(username,name,role,salt,hash,created_at) VALUES(?,?,?,?,?,?)').run('admin', 'مدير النظام', 'admin', salt, hash, new Date().toISOString());
  return pw;
}

// ---------- generic helpers ----------
const now = () => new Date().toISOString();
const today = () => require('./dzday').today();   // 2026-12-18: «النهاردة» بتوقيت القاهرة — مش UTC
// p54h17: عنوان IP مع كل حدث (سجل النشاط الموحد). يأتي من سياق الطلب الحالي (AsyncLocalStorage) ولا يُرسَل من المتصفح
if (!db.prepare('PRAGMA table_info(audit)').all().some(c => c.name === 'ip')) db.exec('ALTER TABLE audit ADD COLUMN ip TEXT');
const { AsyncLocalStorage } = require('node:async_hooks'); const reqCtx = new AsyncLocalStorage();
function audit(user, action, entity, code, detail) {
  const st = reqCtx.getStore() || {};
  db.prepare('INSERT INTO audit(at,user,action,entity,code,detail,ip) VALUES(?,?,?,?,?,?,?)').run(now(), user || '-', action, entity, code || '', detail ? JSON.stringify(detail) : null, st.ip || null);
}
// GOV-003: سجل الإجراءات — كل كتابة من D.* تُسجل أيضًا في action_log. أي فشل هنا لا يعطّل الكتابة الأصلية.
let _ALOG = null;
const ALOG_FAIL_LOG = path.join(DATA_DIR, 'action-log-failures.log');
function alogFail(o, e) {   // 2026-12-14 (قرار main): فشل السجل ما يعدّيش في صمت — لوج على القرص + صف في alog_failures
  const at = new Date().toISOString(); const msg = String((e && e.message) || e);
  try { fs.appendFileSync(ALOG_FAIL_LOG, JSON.stringify({ at, err: msg, action: o && o.action, entity: o && o.entity, entity_id: o && o.entity_id }) + '\n', { mode: 0o600 }); } catch (e2) { console.error('ALOG_FAIL log:', e2 && e2.message); }
  try { db.prepare('INSERT INTO alog_failures(at,action,entity,entity_id,err) VALUES(?,?,?,?,?)').run(at, (o && o.action) || null, (o && o.entity) || null, (o && o.entity_id) || null, msg.slice(0, 300)); } catch (e3) { console.error('ALOG_FAIL row:', e3 && e3.message); }
  console.error('ALOG_FAIL ' + msg + ' | action=' + ((o && o.action) || '') + ' entity=' + ((o && o.entity) || '') + ' id=' + ((o && o.entity_id) || ''));
}
function alog(o) { try { if (!_ALOG) _ALOG = require('./actionlog'); _ALOG.log(o); } catch (e) { alogFail(o, e); } }
// ---- وسم بيانات الاختبار (PH-02-F04): عمود is_test على الكيانات الرئيسية، ووسم تلقائي لأي سجل جديد من بيئة test ----
// ١ يناير ٢٠٢٧ (FND-01): 'trailers' كان ناقص من القايمة — عمود is_test موجود على الجدول بس مكانش بيتكتب،
//   فصفوف المقطورات التجريبية كانت بتتخزن is_test=NULL وتفلت من فلتر العرض وتظهر كبيانات حقيقية.
const TEST_ENTITIES = ['parties', 'drivers', 'trucks', 'trailers', 'offers', 'operations', 'ledger', 'expenses', 'custody', 'rent_bills', 'campaigns', 'content_items', 'signups', 'interactions', 'places', 'debt_plans', 'debt_installments', 'debt_invoices', 'deposit_receipts', 'client_truck_asks', 'projects'];   // FND-02: المشاريع كانت برّه الوسم فمكانش ليها is_test   // FND-02 (2026-12-22): الأقساط كانت برّه الوسم — خطط التيست كانت بتظهر في التقادم والدفتر كديون حقيقية
// 2026-12-21 (أمر main): isTestEnv كانت بتقرا الإعدادات من القاعدة في **كل نداء** — وجوه حلقة الصفوف ده كان
// استعلام settings لكل صف (٥٤٠٠ صف = ٥٤٠٠ استعلام = ~١٫٨ ثانية في فتحة لوحة العمليات). القيمة دي هوية بيئة
// ثابتة مش بتتغير أثناء التشغيل، فبتتكاش ثانية واحدة، والكاش بيتفضّى فورًا مع أي bump (أي كتابة إعداد).
let _testEnvCache = { at: 0, v: false };
function isTestEnv() {
  const _now = Date.now();
  if (_testEnvCache.at && _now - _testEnvCache.at < 1000) return _testEnvCache.v;
  const _v = _isTestEnvUncached(); _testEnvCache = { at: _now, v: _v }; return _v;
}
function _isTestEnvUncached() { let n = ''; try { n = String((getSettings() || {}).env_name || '').trim().toLowerCase(); } catch {} if (n) return n === 'test';
  // 2026-12-19 (أمر main): الدريل مش بيئة تيست. مجلد الدريل اسمه dz-test-* (قاعدة envguard)، والاسم ده كان
  // بيقلب isTestEnv لتيست فيقفل طبقة الفلتر في أي تيست بيشغّل السيرفر.
  try { if (require('./envguard').drillActive()) return false; } catch (e) { }
  return /(^|[\/.-])test([\/.-]|$)/i.test(String(DATA_DIR)); }
function ensureTestColumns() { for (const e of TEST_ENTITIES) { try {
  // 2026-12-23 (بند MISSING-TABLES-SWALLOW-WRITES): جدول لسه ما اتعملش مش «فشل كتابة» — نتخطاه بهدوء
  // بدل ما الحارس يزمّر ويكتب swallowed_write على حالة طبيعية.
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(e)) continue;
  const cols = new Set(db.prepare(`PRAGMA table_info("${e}")`).all().map(r => r.name)); if (!cols.has('is_test')) db.exec(`ALTER TABLE "${e}" ADD COLUMN is_test INTEGER NOT NULL DEFAULT 0`); }catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'db.js:434' }); } } }
// مقارنة علم التيست رقميًا — العمود TEXT وبيتخزن '1.0'، فأي ===1 أو ==='1' بتفشل
const isTestVal = (v) => v === true || Number(v) === 1;
function isTestRow(e, code) { if (!TEST_ENTITIES.includes(e) || !code) return false; try { const r = db.prepare(`SELECT is_test FROM "${e}" WHERE code=?`).get(code); return !!(r && r.is_test); } catch { return false; } }

// IS-TEST-FROM-OWNER (١ يناير ٢٠٢٧): القاعدة الواحدة لوسم صف جديد — نفس منطق D.insert بالحرف.
//   مبعوت ⇒ زي ما هو · وإلا علامة المستخدم من reqCtx · وسكربت (من غير مستخدم) ⇒ علامة البيئة.
//   السبب: الموديولات اللي بتعمل INSERT خام (creditnotes · depositreceipts · debtplans · paymentreceipts)
//   كانت بتوسم بـisTestEnv() ⇒ على بيئة التيست كل صف بيتوسم ١ حتى لو صاحبه حساب حقيقي،
//   وفلتر القراءة (=٠) بيخفيه ⇒ المستخدم بياخد ٢٠٠ والصف مش موجود في أي قراءة.
function isTestStamp() {
  try { const st = reqCtx.getStore(); if (st && st.is_test != null) return st.is_test ? 1 : 0; } catch (e) { }
  return isTestEnv() ? 1 : 0;
}// ---- TEST-VIEW: D.noTest(table, alias) → " AND CAST(COALESCE(a.is_test,0) AS REAL)=0 " (منقولة من ops db.js:360-362، ١١ ديسمبر) ----
// على بيئة التيست ترجع سلسلة فارغة (مثل scope.testAllowed)، والجدول من غير العمود ترجع سلسلة فارغة أيضًا
function hasTestCol(t) { const k = String(t); try { return !!tableHasIsTest(k); } catch (e) { return false; } }
// 2026-12-21 (قرار main): توحيد الفلتر — noTest بقى بيتبع نفس مفتاح testFilterOn() بدل ما يفلتر لوحده.
// المفتاح مقفول افتراضيًا = صفوف الاختبار ظاهرة زي باقي الشاشات، وكل نداءات noTest بتتفق مع بعض.
function noTest(table, alias) { if (isTestEnv() || !testFilterOn()) return ''; const a = alias || table; return hasTestCol(table) ? ` AND CAST(COALESCE(${a}.is_test,0) AS REAL)=0 ` : ''; }
function allRows(e) { return db.prepare(`SELECT * FROM "${e}" ORDER BY id`).all(); }
function getRow(e, code) { return db.prepare(`SELECT * FROM "${e}" WHERE code=?`).get(code); }

function pad(n, w = 3) { return String(n).padStart(w, '0'); }
function nextCode(e, row) {
  // يلف بـwithTest: ترقيم الأكواد يجب أن يرى صفوف الاختبار أيضًا وإلا يتكرر الكود
  return withTest(() => {
  if (e === 'operations' && row && row.exec_code) return String(row.exec_code);   // رقم التنفيذ المحجوز على العرض وقت الاتفاق
  const def = M.entities[e];
  let prefix, like;
  if (e === 'parties') { prefix = M.PARTY_TYPES[row.type]; like = prefix + '-%'; }
  else if (e === 'offers') { prefix = 'ORD-' + String(row.date || now()).slice(0, 4); like = prefix + '-%'; }   // 2026-12-06 (تليجرام 67592861): سلسلة أرقام مستقلة للطلبات
  else if (e === 'operations') { prefix = 'OP-' + String(row.start_date || now()).slice(0, 4); like = prefix + '-%'; }
  else if (e === 'ledger') { prefix = 'TX'; like = 'TX-%'; }
  else if (def.prefix) { prefix = def.prefix; like = prefix + '-%'; }
  else return null;
  // PARTY-CODE-NAN (٣١ ديسمبر ٢٠٢٦): صف قديم بكود مش على نمط <بادئة>-<رقم> (زي CD-LEGACY) كان بيخلي
  // parseInt يرجّع NaN ⇒ الكود الجديد «CD-NaN». الترقيم بقى بيتحسب على الأكواد الرقمية بس، وغير الرقمي = ١.
  const r = db.prepare(`SELECT code FROM "${e}" WHERE code LIKE ? AND CAST(substr(code, length(?)+2) AS INTEGER) > 0 ORDER BY CAST(substr(code, length(?)+2) AS INTEGER) DESC LIMIT 1`).get(like, prefix, prefix);
  const _n = r ? parseInt(String(r.code).slice(prefix.length + 1), 10) : 0;
  const n = Number.isFinite(_n) && _n > 0 ? _n + 1 : 1;
  return `${prefix}-${pad(n, e === 'ledger' ? 5 : e === 'offers' ? 6 : 3)}`;   // 2026-12-06: الطلبات 6 أرقام
  });
}
function reserveExecCode(year) {   // بيحجز رقم تنفيذ OP-YYYY-NNN من غير ما ينشئ عملية — الرقم المحجوز ميتعادش استخدامه
  return withTest(() => {
    const prefix = 'OP-' + String(year || now()).slice(0, 4);
    const a = db.prepare('SELECT code FROM "operations" WHERE code LIKE ? ORDER BY CAST(substr(code, length(?)+2) AS INTEGER) DESC LIMIT 1').get(prefix + '-%', prefix);
    const b = db.prepare('SELECT exec_code AS code FROM offers WHERE exec_code LIKE ? ORDER BY CAST(substr(exec_code, length(?)+2) AS INTEGER) DESC LIMIT 1').get(prefix + '-%', prefix);
    const mx = (r) => r && r.code ? parseInt(String(r.code).slice(prefix.length + 1), 10) || 0 : 0;
    return prefix + '-' + pad(Math.max(mx(a), mx(b)) + 1, 3);
  });
}
// 2026-12-15 (قرار محمد): أي كيان جديد يُسجل بالاسمين من أول لحظة — العربي والإنجليزي، من غير ترجمة لاحقة
const _nameTblCache = new Map();
function _nameCols(e) {
  if (_nameTblCache.has(e)) return _nameTblCache.get(e);
  let s = { ar: false, en: false };
  try { const cols = _rawPrep('PRAGMA table_info("' + String(e).replace(/"/g, '') + '")').all().map(function (c) { return c.name; }); s = { ar: cols.indexOf('name_ar') >= 0, en: cols.indexOf('name_en') >= 0 }; } catch (err) { }
  _nameTblCache.set(e, s);
  return s;
}
function _fillNames(e, obj, cur) {
  if (!obj) return obj;
  const c = _nameCols(e);
  if (!c.ar && !c.en) return obj;
  const src = String(obj.name != null ? obj.name : (obj.name_ar != null ? obj.name_ar : (cur && cur.name) || '')).trim();
  const ar = String(obj.name_ar != null ? obj.name_ar : (cur && cur.name_ar) || '').trim();
  const en = String(obj.name_en != null ? obj.name_en : (cur && cur.name_en) || '').trim();
  let outAr = ar, outEn = en;
  try {
    const NM = require('./names');
    const hasAr = /[\u0621-\u064A]/.test(src || ar);
    if (!outAr && hasAr) outAr = src;
    if (!outAr && en && /[\u0621-\u064A]/.test(String(obj.name || ''))) outAr = String(obj.name).trim();
    if (!outEn && (outAr || src)) outEn = hasAr ? '' : String(outAr || src).trim();   // 2026-12-19 (قرار المستخدم): مفيش transliteration جديد — الاسم العربي بيفضل فاضي في الإنجليزي والشاشة تعرض العربي، بدل نطق مكسّر زي Batats
  } catch (err) { }
  if (c.ar && !ar && outAr) obj = Object.assign({}, obj, { name_ar: outAr });
  if (c.en && !en && outEn) obj = Object.assign({}, obj, { name_en: outEn });
  return obj;
}
// DATA-ISTEST-TYPE: العمود is_test نوعه TEXT وبيتخزن '1.0' أو '1' حسب نوع القيمة المربوطة،
// فأي مقارنة نصية مع '1' بتفشل. التطبيع في مكان واحد قبل أي كتابة: القيمة بتتخزن 1 أو 0.
function normTestFlag(v) { return isTestVal(v) ? 1 : 0; }
// PLATE-NORMALIZE-AT-WRITE: اللوحة كانت بتتطبع في العرض بس، فبتتخزن بترتيبين
// («أبج123» و«أ ب ج 123») حسب المسار اللي كتبها. التطبيع بقى قبل أي كتابة.
function _normPlateIn(e, obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const keys = e === 'trucks' ? ['head_plate'] : e === 'trailers' ? ['plate'] : null;
  if (!keys) return obj;
  let out = null;
  for (const k of keys) {
    if (!Object.prototype.hasOwnProperty.call(obj, k) || obj[k] == null) continue;
    let v = null; try { v = require('./identity').canonPlate(obj[k]); } catch (err) { v = obj[k]; }
    if (v !== obj[k]) { out = out || Object.assign({}, obj); out[k] = v; }
  }
  return out || obj;
}

function _normTestIn(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (!Object.prototype.hasOwnProperty.call(obj, 'is_test')) return obj;
  return Object.assign({}, obj, { is_test: normTestFlag(obj.is_test) });
}

// TEST-STAMP-ACTOR-1227 (أمر محمد ٢٧ ديسمبر، عبر main): الصف اللي بيتعمل من حساب is_test=1 أو جوه رحلة
// تجريبية بيتوسم is_test=1 صراحة. isTestEnv() لوحدها مابتغطيش الحالة دي: على برود بترجّع false، فرحلة
// تجريبية بحساب تيست كانت بتتسجل is_test=0 — تفضل ظاهرة في الشاشات وتفلت من التصفير.
// IS-TEST-QA-PREFIX (٢ يناير ٢٠٢٧، طلب main): حساب الفحص بيتعرف من بادئة الاسم — QA- أو qa. أو qa_ أو qa-
// البادئة نفسها هي الدليل، مش فلاج ممكن يتنسى (١٩ حساب QA على برود اتعملوا is_test=0).
// استثناء ضيق لقرار ٢٨ ديسمبر («الوسم من الزارع بس»): مابيوسمش صفوف حسابات حقيقية، لأن اسم العميل الحقيقي مابيبدأش بـQA-.
const QA_ACCOUNT_RE = /^(?:qa[-._]|qa\d)/i;
function isQaAccountName(name) { return QA_ACCOUNT_RE.test(String(name == null ? "" : name).trim()); }

function actorIsTest(user) {
  try {
    const u = String((user && typeof user === 'object') ? (user.username || user.name || '') : (user || '')).trim();
    if (!u) return false;
    // القراءة لازم تشوف صف المستخدم حتى لو الفلتر شغال (الصف نفسه is_test=1)
    let r = null;
    _showTestCtx.run(true, () => { r = db.prepare('SELECT CAST(ifnull(is_test,0) AS INTEGER) t FROM users WHERE username=? LIMIT 1').get(u); });
    return !!(r && r.t === 1);
  } catch (e) { return false; }
}

// OWNER-DUAL-COLUMN-MERGE (١ يناير ٢٠٢٧، قرار محمد ٣٢٨٧٢٧٤٣٤ + توضيح ٣٢٨٧٣٥٦٨٤): عمود واحد ظاهر اسمه «المالك».
//   الحقل في الفورم واحد (supplier) وowner1 اتشال منه، لكن ٤٨ ملف لسه بيقرا owner1 —
//   فالقيمة بتتكتب في الاتنين مع بعض عند أي كتابة على trucks. الوكيل (agent) عمود مستقل تمامًا ومش داخل هنا.
//   مفيش migration على البيانات: الصفوف الحالية الاتنين فيها نفس القيمة أصلًا.
function syncTruckOwner(e, obj) {
  if (e !== 'trucks' || !obj || typeof obj !== 'object') return obj;
  const hasS = Object.prototype.hasOwnProperty.call(obj, 'supplier');
  const hasO = Object.prototype.hasOwnProperty.call(obj, 'owner1');
  if (!hasS && !hasO) return obj;
  const v = hasS ? (String(obj.supplier == null ? '' : obj.supplier).trim() || null) : (String(obj.owner1 == null ? '' : obj.owner1).trim() || null);
  return Object.assign({}, obj, { supplier: v, owner1: v });
}

function insert(e, obj, user) {

  // 2026-12-22 (UJ-VR-06/UJ-VR-11): أي كيان شخص بيتحقق رقمه القومي ويتربط بالشخص بعد الإدخال
  if (['drivers', 'parties', 'agents'].indexOf(e) >= 0) { try { obj = require('./persons').enforceEntity(e, obj, { strict: false }); } catch (err) { if (err && err.code === 'NID_DUPLICATE') throw err; } }
  { if (!db.prepare('PRAGMA table_info(offers)').all().some((c) => c.name === 'track_no')) db.exec('ALTER TABLE offers ADD COLUMN track_no TEXT'); }   // 2026-12-15: العمود كان ناقص فكل إصدار رقم تتبع كان بيفشل بصمت
  if (e === 'tasks' && obj.status === 'منفذ') obj = Object.assign({}, obj, { status: 'مكتملة' });   // «منفذ» مرادف لـ«مكتملة»
  obj = _normTestIn(obj);   // DATA-ISTEST-TYPE: '1.0' وtrue و'1' كلهم بيتكتبوا 1
  obj = _normPlateIn(e, obj);   // PLATE-NORMALIZE-AT-WRITE
  obj = syncTruckOwner(e, obj);   // OWNER-DUAL-COLUMN-MERGE: supplier وowner1 نفس القيمة
  obj = _fillNames(e, obj, null);   // 2026-12-15 (قرار محمد): الاسمين من أول لحظة لكل جدول فيه name_ar/name_en
  const SYS = ['code', 'created_at', 'updated_at', 'created_by', 'updated_by', 'is_test'];   // db-syscols: أعمدة النظام بتتكتب مرة واحدة من الدالة — كانت بتتكرر في INSERT فتسجّل created_at فاضي
  // رقم تتبع مقروء لكل طلب (قرار محمد 2026-12-13): YYMM-0001
  if (e === 'offers' && !obj.track_no) { const _pre = (String(obj.date || now()).slice(0, 7).replace('-', '').slice(2) || '2612'); const _mx = db.prepare("SELECT COALESCE(MAX(CAST(substr(track_no,6) AS INTEGER)),0) m FROM offers WHERE track_no LIKE ?").get(_pre + '-%').m; obj = Object.assign({}, obj, { track_no: _pre + '-' + String(_mx + 1).padStart(4, '0') }); }   // 2026-12-15: رقم التتبع إجباري — الـcatch الذي كان يأكل الخطأ أُزيل
  if (e === 'users' && obj && String(obj.party || '').trim()) { const _pc = String(obj.party).trim(); let _ok = false; try { _ok = !!db.prepare('SELECT 1 FROM parties WHERE code=?').get(_pc); } catch (err) { _ok = false; }   /* 2026-12-22: فشل التحقق = كود الطرف مرفوض، مش مقبول */ if (!_ok) throw Object.assign(new Error('كود الطرف «' + _pc + '» غير موجود في جدول الأطراف — أنشئ الطرف أولًا قبل ربط الحساب.'), { status: 400 }); }
  // DINSERT-SILENT-DROP (٢٨ ديسمبر): قبل كده أي عمود مش معرّف في meta.js كان بيتسقط **بهدوء**
  // والص﻿ف بيتكتب ناقص من غير أي خطأ (حصل مع offers.parent_offer). دلوقتي بيرمي باسم العمود.
  // المفاتيح اللي بتبدأ بـ_ أو __ (حقول محسوبة/مساعدات داخلية) مش أعمدة ومش بتتحسب.
  { let _cols = []; try { _cols = db.prepare('PRAGMA table_info("' + e + '")').all().map((c) => c.name); } catch (x) { _cols = []; }
    const _known = new Set([..._cols, ...SYS, ...stored(e).map((f) => f.k)]);
    const _unknown = Object.keys(obj || {}).filter((k) => !_known.has(k) && String(k).charAt(0) !== '_');
    if (_unknown.length) {
      const _err = new Error('DINSERT-UNKNOWN-COLUMN: العمود «' + _unknown.join('، ') + '» مش معرّف على ' + e + ' في meta.js — الصف مش هيتكتب ناقص بهدوء.');
      _err.code = 'DINSERT_UNKNOWN_COLUMN'; _err.entity = e; _err.columns = _unknown;
      throw _err;
    } }
  const fs_ = stored(e).filter(f => !SYS.includes(f.k));
  // INSERT-HONOUR-CODE (٢٨ ديسمبر ٢٠٢٦ — قرار main): الكود المبعوت بيتحترم.
  //   قبل كده SYS فيها 'code' فالكود بيتولّد دايمًا واللي اتبعت بيتلغى بصمت — نفس عائلة
  //   DINSERT-SILENT-DROP: استيراد أو سكربت بيمرّر كود صريح كان بيتكتب بكود تاني من غير ما حد يعرف.
  //   القاعدة: مبعوت + مش مستعمل ⇒ يتكتب زي ما هو · مش مبعوت أو مستعمل ⇒ يتولّد (الافتراضي ما اتغيّرش).
  const _wantCode = String((obj && obj.code) || '').trim();
  let _keepCode = false;
  if (_wantCode) { try { _keepCode = !db.prepare('SELECT 1 AS x FROM "' + String(e) + '" WHERE code=?').get(_wantCode); } catch (err) { _keepCode = false; } }
  const code = _keepCode ? _wantCode : nextCode(e, obj);
  const cols = ['code', ...fs_.map(f => f.k), 'created_at', 'updated_at', 'created_by', 'updated_by'];
  // INSERT-BIND-NAMED (٣١ ديسمبر ٢٠٢٦): `user` كان بيتبعت خام، فأي `D.insert(e, obj)` من غير فاعل
  // بيربط undefined في created_by/updated_by ويرمي «Provided value cannot be bound to SQLite parameter N»
  // برقم غامض مالوش علاقة باسم العمود. الافتراضي بقى 'system'، وأي قيمة مش قابلة للربط بتترمي بخطأ باسم العمود.
  const _actor = (user == null || user === '') ? 'system' : user;
  const _rowVals = fs_.map((f) => {
    const v = (obj && Object.prototype.hasOwnProperty.call(obj, f.k)) ? obj[f.k] : null;
    // SIGNUP-INSERT-UNDEFINED (٣١ ديسمبر ٢٠٢٦): `undefined` معناها «الحقل مش متحدّد» — زي null بالظبط.
    //   قبل كده كانت بترمي DINSERT-BAD-VALUE، فأي كائن فيه مفتاح قيمته undefined (زي onboard.js:116
    //   client_class/national_id) كان بيوقّع التسجيل بـ٥٠٠. الحارس باقي شغال على الأنواع الغلط الحقيقية.
    if (v === null || v === undefined) return null;
    if (typeof v === 'string' || typeof v === 'bigint' || Buffer.isBuffer(v)) return v;
    if (typeof v === 'number' && isFinite(v)) return v;
    const _e = new Error('DINSERT-BAD-VALUE: القيمة المبعوتة لـ' + e + '.' + f.k + ' من نوع ' +
      (v === undefined ? 'undefined' : Array.isArray(v) ? 'array' : typeof v) + ' مش قابلة للربط في SQLite — حوّلها لنص أو رقم قبل الإدراج.');
    _e.code = 'DINSERT_BAD_VALUE'; _e.entity = e; _e.column = f.k; _e.value_type = typeof v;
    throw _e;
  });
  const vals = [code, ..._rowVals, now(), now(), _actor, _actor];
  if (TEST_ENTITIES.includes(e)) {
    // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد عبر main، بعد تشخيص client-docs-gate):
    // **الوسم بيتحط من زارع البيانات التجريبية بس** — أو من بيئة تيست حقيقية.
    // TEST-STAMP-ACTOR-1227 كان بيوسم أي صف اتعمله فاعل حسابه is_test=1 أو من جوه شاشة عرض تجريبي،
    // والنتيجة إن عميل حقيقي ممكن يتوسم test ويختفي عن كل قراءة (الفلتر شغال في كل البيئات).
    // بقى **تسجيل بس** — من غير وسم.
    cols.push('is_test');
    // IS-TEST-TRUTHINESS (٢٨ ديسمبر): العلامة بتوصل نص «0.0» من صف مقروء، و`!!'0.0'` = true
    // ⇒ كان أي D.insert جاي بالعلامة من صف حقيقي بيتحول ١ (الجذر بتاع كل الفواتير/القيود المتعلّمة غلط).
    // IS-TEST-FROM-OWNER (١ يناير ٢٠٢٧، قرار main): العلم بيوصف **البيانات ومين صاحبها**، مش البيئة.
    //   كان بيرجع لـisTestEnv() ⇒ على بيئة التيست كل صف جديد يتوسم ١ حتى لو صاحبه حساب حقيقي،
    //   وصاحبه بعدها مايشوفهوش (فلتر القراءة =0). دلوقتي: مبعوت ⇒ زي ما هو · مش مبعوت ⇒ قيمة
    //   المستخدم اللي بيعمل العملية (reqCtx) · ومن غير مستخدم (سكربت) ⇒ قيمة البيئة زي الأول.
    let _tst = obj.is_test != null ? (isTestVal(obj.is_test) ? 1 : 0) : isTestStamp();
    // IS-TEST-QA-PREFIX: الصف اللي بيعمله حساب QA بيتوسم is_test=1 — استثناء ضيق لقرار ٢٨ ديسمبر.
    if (!_tst && isQaAccountName(user)) _tst = 1;
    if (!_tst) {
      try {
        const _byActor = actorIsTest(user);
        const _inShow = showTest();
        if (_byActor || _inShow) console.warn('[test-stamp-log-only] ' + e + ' اتعمل من ' + (_byActor ? 'حساب تيست' : 'سياق عرض تجريبي') + ' — **مش متوسم** is_test (قرار محمد ٢٨ ديسمبر)');
      } catch (e2) { }
    }
    vals.push(_tst);
  }
  db.prepare(`INSERT INTO "${e}" (${cols.map(c => `"${c}"`).join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...vals);
  // TEST-CONTEXT-CREATE-INVISIBLE (٢ يناير ٢٠٢٧، قرار main): الصف اللي بيتوسم ١ في سياق تيست مايتشالش
  //   بصمت — بيتكتب له سطر تدقيق صريح باسم الإجراء، ويظهر لصاحبه (شوف testFilterSql).
  if (TEST_ENTITIES.includes(e) && vals[vals.length - 1] === 1) {
    try { audit(_actor, 'test_context_create', e, code, { note: 'اتعمل في سياق تيست — مش هيظهر في الشاشات لباقي المستخدمين', entity: e, code: code }); } catch (e3) { }
  }
  // موافقة محمد (71568714): كل طلب جديد = مهمة لمسؤول العمليات، مربوطة برقم الطلب (كل مسارات الإنشاء بتعدي من هنا)
  if (['drivers', 'parties', 'agents'].indexOf(e) >= 0) { try { require('./persons').linkAfterInsert(e, code, obj); } catch (err) { } }
  // TG-05 (2026-12-22): النداء كان تايه — notifyNewOffer كانت مكتوبة ومصدّرة ومحدش بيناديها، فالطلب الجديد مكانش بيوصل غرفة التحكم على تليجرام
  if (e === 'offers' && SK.keyOf(String(obj.status || 'جديد')) === 'submitted') { try { require('./notify').offerTask('new', code, Object.assign({}, obj, { code }), { username: user }); } catch (err) { console.error('offerTask:', err && err.message); } } try { Promise.resolve(require('./ops/offeralert').notifyNewOffer({ D: module.exports, code, row: Object.assign({}, obj, { code }) })).catch((err) => console.error('offerAlert:', err && err.message)); } catch (err) { console.error('offerAlert:', err && err.message); }
  // قرار محمد 2026-12-13: العميل يوصله إشعار مع كل تغيير في حالة طلبه — أولها «وصل»
  // TG-05: الطلب الجديد يوصل غرفة التحكم على تليجرام مش إشعار جرس بس
  if (e === 'offers' && obj.client) { try { const NT = require('./notify'); NT.safe(() => { const ids = NT.party(obj.client); if (ids.length) NT.notify(ids, { title: 'طلبك وصل', title_en: 'Your request arrived', body: `طلب النقل ${code} وصل للشركة ومحتاج مراجعة. هتلاقي حالته في «طلباتي».`, body_en: `Transport request ${code} reached the company and needs review. You will find its status in My Requests.`, url: '/client/#/requests/' + code, tag: 'req-in-' + code , type: 'offers'}); }); } catch (err) { console.error('offerArrived:', err && err.message); } }
  if (e === 'operations') { try { require('./ocprice').applyOnCreate(code); } catch (err) { console.error('ocprice:', err && err.message); } }   // تسعير الاتفاق لحظة إنشاء النقلة
  // WP-09 (TRIP-01/TRIP-15): سجل المراحل — حدث المرحلة ١ (الطلب) عند إنشاء العرض، ونقله على النقلة أول ما تتفتح من العرض
  if (e === 'offers') { try { require('./stages').offerRequest(code, user); } catch (err) { console.error('stages.offerRequest:', err && err.message); } }
  if (e === 'operations') { try { require('./stages').tripCreated(code); } catch (err) { console.error('stages.tripCreated:', err && err.message); } }
  // توقيت المراحل (TRIP-01…15): المصروف أو القيد المالي بيتربط بالمرحلة اللي سبّبه، والعمود ما بيتغيّرش بعدها
  if (e === 'expenses' || e === 'ledger') { try { require('./stagetiming').attach(e, code, obj); } catch (err) { console.error('stagetiming.attach:', err && err.message); } }
  bump(); audit(user, 'create', e, code, obj); alog({ action: 'create', entity: e, entity_id: code, after: obj, username: (user && typeof user === 'object') ? (user.username || user.name || null) : (user || null) }); return code;
}
const DIFF_STATE = /^(status|approval|review|state|role|scope|paid|settled|client_ok|driver_ok|owner_ok|weigh_state|paper_waybill_status|need_waybill|waybill_status|unit|unit_review|close_criteria|proof_kind|sec_level|sec_sensitive)$/i;
function _isNumLike(v) { return v !== null && v !== undefined && v !== '' && (typeof v === 'number' || (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()))); }
function pendingApproval(e, code, patch, user, st, fields) {
  try { db.exec("CREATE TABLE IF NOT EXISTS edit_approvals(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, entity TEXT, code TEXT, user TEXT, task_ref TEXT, patch_json TEXT, fields TEXT, status TEXT, approved_by TEXT, approved_at TEXT)"); } catch (err) { require('./procsafe').note('swallowed_write', err, { where: 'db.js:521' }); }
  const r = db.prepare('INSERT INTO edit_approvals(at,entity,code,user,task_ref,patch_json,fields,status,reason) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(now(), e, code, user || '-', (st && st.task_ref) || null, JSON.stringify(patch), (fields || []).join(','), 'معلق', (st && st.reason) || null);
  return Number(r.lastInsertRowid);
}
function applyApproved(id, approver) {
  const r = db.prepare('SELECT * FROM edit_approvals WHERE id=?').get(Number(id));
  if (!r) { const er = new Error('طلب الموافقة غير موجود'); er.status = 404; throw er; }
  if (String(r.status) !== 'معلق') { const er = new Error('الطلب مش معلق (الحالة: ' + r.status + ')'); er.status = 409; throw er; }
  if (String(r.user) === String(approver)) { const er = new Error('الموافقة يجب أن تكون من مستخدم آخر غير من طلب التعديل'); er.status = 403; throw er; }
  const patch = JSON.parse(r.patch_json || '{}');
  db.prepare('UPDATE edit_approvals SET status=?, approved_by=?, approved_at=? WHERE id=?').run('معتمد', approver, now(), Number(id));
  const st = (() => { try { return reqCtx.getStore(); } catch (err) { return null; } })();
  if (st) { st.approved_by = approver; st.reason = r.reason || st.reason || null; st.task_ref = st.task_ref || r.task_ref || null; }
  try { update(r.entity, r.code, patch, r.user); } catch (er) { db.prepare('UPDATE edit_approvals SET status=? WHERE id=?').run('فشل', Number(id)); throw er; }
  db.prepare('UPDATE edit_approvals SET status=? WHERE id=?').run('مطبّق', Number(id));
  return { id: Number(id), entity: r.entity, code: r.code, fields: Object.keys(patch) };
}
const ALERT_MONEY = /price|amount|total|net|rate|cost|commission|tip|vat|amt|credit|limit/i;
const ALERT_PAY = /paid|settled|pay_at|payment|settle_client|defer_at/i;
const ALERT_PERM = /role|scope|perms|caps|access/i;
function emitAlerts(e, code, out, st, user) {   // 2026-12-13: تنبيه واحد لكل عملية (ضم الحقول) — ومنفذ التنبيه بنفسه ميتبعتلوش
  try {
    db.exec("CREATE TABLE IF NOT EXISTS alerts(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, kind TEXT, entity TEXT, code TEXT, field TEXT, before TEXT, after TEXT, task_ref TEXT, reason TEXT, actor TEXT, executor TEXT, sent INTEGER DEFAULT 0, sent_at TEXT, fields TEXT)");
    try { db.exec("ALTER TABLE alerts ADD COLUMN fields TEXT"); } catch (err) { /* العمود موجود */ }
    for (const c of ['summary TEXT', 'client_name TEXT', 'task_title TEXT']) { try { db.exec('ALTER TABLE alerts ADD COLUMN ' + c); } catch (err) { require('./procsafe').note('audit_write_failed', err, { where: 'db.js:546' }); } }
  } catch (err) { return; }
  // (أ) ضم: كل الحقول التي تغيّرت في نفس العملية تخرج تنبيهًا واحدًا
  const items = [];
  for (const x of out) {
    if (x.kind === 'text_full') continue;
    const kind = ALERT_PERM.test(x.f) ? 'perm' : (ALERT_MONEY.test(x.f) ? 'money' : (ALERT_PAY.test(x.f) ? 'pay' : null));
    if (!kind) continue;
    items.push({ kind: kind, f: x.f, before: String(x.before == null ? '' : x.before).slice(0, 300), after: String(x.after == null ? '' : x.after).slice(0, 300) });
  }
  if (!items.length) return;
  // (ب) إن كان من عدّل هو صاحب الحساب نفسه: يُسجَّل في سجل التعديلات (الموجود أصلًا) ولا يُنبَّه
  const self = (() => { try { const r = db.prepare("SELECT v FROM settings WHERE k='alert_self_users'").get(); return String((r && r.v) || 'elhadidi').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean); } catch (err) { return ['elhadidi']; } })();
  if (self.includes(String(user || '').trim().toLowerCase())) return;
  const kind = items.some((x) => x.kind === 'money') ? 'money' : (items.some((x) => x.kind === 'pay') ? 'pay' : 'perm');
  const fld = items.length === 1 ? items[0].f : 'fields';
  const LBL = { price: 'سعر العرض', unit_price: 'سعر الوحدة', amount: 'المبلغ', total: 'الإجمالي', net: 'الصافي', rate: 'السعر', cost: 'التكلفة', other_costs: 'تكاليف أخرى', tons: 'الكمية', paid: 'المدفوع', settled: 'التسوية', role: 'الدور', perms: 'الصلاحيات' };
  const summary = (() => {
    if (items.length > 1) return (LBL[items[0].f] || items[0].f) + ' و' + (items.length - 1) + ' حقل تاني اتغيّروا في نفس العملية';
    const it = items[0], b = Number(it.before), av = Number(it.after), lab = LBL[it.f] || it.f;
    if (it.before !== '' && it.after !== '' && !isNaN(b) && !isNaN(av)) {
      const d = av - b;
      return lab + (d > 0 ? ' زاد ' : (d < 0 ? ' قل ' : ' اتغيّر ')) + (d === 0 ? '' : Math.abs(d).toLocaleString('en-US'));
    }
    return lab + ': من «' + it.before + '» إلى «' + it.after + '»';
  })();
  const clientName = (() => { try { if (e === 'offers' || e === 'operations') { const r = db.prepare('SELECT client FROM ' + e + ' WHERE code=?').get(code); const cc = r && r.client; if (cc) { const p = db.prepare('SELECT name FROM parties WHERE code=?').get(cc); return (p && p.name ? p.name : cc) + ' (' + cc + ')'; } } } catch (err) { } return null; })();
  const taskTitle = (() => { try { const r = db.prepare('SELECT title FROM tasks WHERE code=?').get(String((st && st.task_ref) || '')); return r ? r.title : null; } catch (err) { return null; } })();
  try {
    db.prepare('INSERT INTO alerts(at,kind,entity,code,field,before,after,task_ref,reason,actor,executor,fields,summary,client_name,task_title) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(now(), kind, e, code || '', fld, items[0].before, items[0].after, (st && st.task_ref) || null, (st && st.reason) || null, user || '-', (st && st.executor) || 'human', JSON.stringify(items), summary, clientName, taskTitle);
  } catch (err) { require('./procsafe').note('audit_write_failed', err, { where: 'db.js:574' }); }
}
function diffAudit(e, code, before, patch, user) {   // 2026-12-13 (محمد): قبل/بعد لكل حقل في سجل التعديلات
  const st = (() => { try { return reqCtx.getStore() || {}; } catch (err) { return {}; } })();
  const txt = (v) => { const t = v == null ? '' : String(v); return t.length > 8000 ? t.slice(0, 8000) + '…[trimmed]' : t; };
  const out = [];
  for (const k of Object.keys(patch || {})) {
    const b = before ? before[k] : null, a = patch[k];
    if (String(b == null ? '' : b) === String(a == null ? '' : a)) continue;
    const num = _isNumLike(b) || _isNumLike(a), state = DIFF_STATE.test(k);
    out.push({ f: k, kind: num ? 'num' : state ? 'state' : (String(a == null ? '' : a).length > 200 ? 'text_full' : 'text'), before: txt(b), after: txt(a) });
  }
  if (!out.length) return;
  db.prepare("INSERT INTO audit(at,user,action,entity,code,detail,ip,executor,task_ref) VALUES(?,?,?,?,?,?,?,?,?)")
    .run(now(), user || '-', 'field_diff', e, code || '', JSON.stringify({ fields: out, task_ref: st.task_ref || null, reason: st.reason || null, approved_by: st.approved_by || null }), st.ip || null, st.executor || 'human', st.task_ref || null);
  try { emitAlerts(e, code, out, st, user); } catch (err) { }
}
// =======================================================================================
// 2675 GATE-INSIDE-DB-UPDATE (٢٨ ديسمبر ٢٠٢٦، قرار main): بوابة سعر العميل **جوه db.update**.
// المشكلة: البوابة كانت عند حدود العملية (offers-accept.js / doAccept) — أي كود بيكتب أسعار على
// `operations` أو `supplier_quotes` قبل تحديث `offers` كان بياخد شكل تاني ويفلت.
// الحل: تقييم واحد لكل كتابة مالية على الجدولين، من نفس دالة البوابة (`pricegate.acceptBlocked`).
// **مفتاح `price_gate_in_db_update`**: 'off' | 'monitor' (الافتراضي) | 'enforce'.
//   monitor = بيسجّل «كانت هتتقفل» في التدقيق + عدّاد، **ومايمنعش**. enforce = يمنع.
// =======================================================================================
const PRICE_GATE_FIELDS = ['c_rate', 'client_price', 's_rate', 's_lump', 'c_lump', 'unit_price'];
const _pgStats = { evaluated: 0, would_block: 0, blocked: 0, by_entity: {}, by_caller: {} };
function _pgMode() {
  try { const s = getSettings() || {}; const v = String(s.price_gate_in_db_update || 'monitor'); return ['off', 'monitor', 'enforce'].indexOf(v) >= 0 ? v : 'monitor'; } catch (e) { return 'monitor'; }
}
function _pgCaller() {
  // أول إطار **بره db.js** — ده المسار الحقيقي اللي بيكتب (مش دالة الكتابة نفسها)
  try {
    const lines = String((new Error()).stack || '').split('\n').slice(1);
    for (const ln of lines) {
      const m = ln.match(/([A-Za-z0-9_.\-/]+\.js):(\d+)/);
      if (!m) continue;
      if (/[\/\\]db\.js$/.test(m[1]) || m[1] === 'db.js') continue;
      return m[1].replace(/^.*[\/\\]/, '') + ':' + m[2];
    }
  } catch (e) { }
  return 'unknown';
}
function _priceGateOnWrite(e, code, patch) {
  if (e !== 'operations' && e !== 'supplier_quotes') return;
  if (!patch) return;
  const fields = Object.keys(patch).filter((k) => PRICE_GATE_FIELDS.indexOf(k) >= 0);
  if (!fields.length) return;
  const mode = _pgMode(); if (mode === 'off') return;
  _pgStats.evaluated++;
  let offerCode = null;
  try { const r = db.prepare('SELECT offer FROM "' + e + '" WHERE code=?').get(code); offerCode = (r && r.offer) || null; } catch (err) { offerCode = null; }
  if (!offerCode) return;
  let gate = { ok: true, why: 'NO_OFFER' };
  try { const f = db.prepare('SELECT code, price, price_confirmed_at FROM offers WHERE code=?').get(offerCode); gate = require('./pricegate').acceptBlocked(f, getSettings() || {}); } catch (err) { gate = { ok: false, why: 'GATE_ERROR' }; }
  if (gate.ok) return;
  _pgStats.would_block++;
  _pgStats.by_entity[e] = (_pgStats.by_entity[e] || 0) + 1;
  const caller = _pgCaller(); _pgStats.by_caller[caller] = (_pgStats.by_caller[caller] || 0) + 1;
  try { audit('system', 'price_gate_would_block', e, String(code), { offer: offerCode, fields, why: gate.why, mode, caller }); } catch (err) { }
  if (mode === 'enforce') {
    _pgStats.blocked++;
    const err = new Error('بوابة سعر العميل: سعر الطلب ' + offerCode + ' مش مؤكد كتابةً — مفيش كتابة مالية على ' + e + ' قبل التأكيد.');
    err.code = 'PRICE_GATE'; err.status = 400; err.fields = fields; err.offer = offerCode;
    throw err;
  }
}
function priceGateStats() { return { mode: _pgMode(), evaluated: _pgStats.evaluated, would_block: _pgStats.would_block, blocked: _pgStats.blocked, by_entity: Object.assign({}, _pgStats.by_entity), by_caller: Object.assign({}, _pgStats.by_caller) }; }
function update(e, code, patch, user) {
  patch = syncTruckOwner(e, patch);   // OWNER-DUAL-COLUMN-MERGE: supplier وowner1 نفس القيمة
  let _prevStatus = null, _prevApproval = null;
  if (e === 'offers' && patch && 'approval' in patch) { try { _prevApproval = (db.prepare('SELECT approval FROM offers WHERE code=?').get(code) || {}).approval || null; } catch (err) { _prevApproval = null; } }
  if (e === 'offers' && patch && 'status' in patch) { try { _prevStatus = (db.prepare('SELECT status FROM offers WHERE code=?').get(code) || {}).status || null; } catch (err) { _prevStatus = null; } }
  // 2026-12-25 (قرار محمد ٦:٤٥ م): «تم الاتفاق» مايبقاش اتفاق ملزم من غير اعتماد سعر مدير الحساب.
  // المكان = **الانتقال للحالة بس** (مش حفظ العرض)، وكل مسار بيعدّي على D.update بياخدها —
  // server.js PUT · approve.js · portal.js · transportplans · bulkorders. البوابة نفسها في priceapprove.js
  // (requireApproved + canApprove الموجودين). فشل القراءة = منع (stateOf بترجع no_approval).
  if (e === 'offers' && patch && patch.status === 'تم الاتفاق' && _prevStatus !== 'تم الاتفاق') {
    // السعر المحاسب عليه = السعر اللي بيتكتب في نفس التعديل لو موجود (انتقال العميل بيكتب السعر والحالة مع بعض)
    const _row = db.prepare('SELECT code, price, unit_price FROM offers WHERE code=?').get(code) || { code };
    const _eff = Object.assign({}, _row, {
      price: ('price' in patch ? patch.price : _row.price),
      unit_price: ('unit_price' in patch ? patch.unit_price : _row.unit_price),
    });
    require('./priceapprove').requireApproved(_eff);
  }
  if (e === 'tasks' && patch.status === 'منفذ') patch = Object.assign({}, patch, { status: 'مكتملة' });   // «منفذ» مرادف لـ«مكتملة»
  patch = Object.assign({}, patch); for (const _k of ['code', 'created_at', 'created_by', 'updated_at', 'updated_by']) delete patch[_k];
  // UPDATE-UNKNOWN-COLUMN (١ يناير ٢٠٢٧، أمر main): نفس حارس الإدخال — عمود مش معرّف يترفض بخطأ ٤٠٠ باسمه،
  // مش يتسقط في صمت. كان الإدخال بيرفض والتعديل بيسقط — فالكتابة بعمود غلط كانت بتضيع من غير ما حد يعرف.
  { let _ucols = []; try { _ucols = db.prepare('PRAGMA table_info("' + e + '")').all().map((c) => c.name); } catch (x) { _ucols = []; }
    const _uknown = new Set([..._ucols, ...['code', 'created_at', 'updated_at', 'created_by', 'updated_by', 'is_test'], ...stored(e).map((f) => f.k)]);
    const _uunknown = Object.keys(patch || {}).filter((k) => !_uknown.has(k) && String(k).charAt(0) !== '_');
    if (_uunknown.length) {
      const _uerr = new Error('DUPDATE-UNKNOWN-COLUMN: العمود «' + _uunknown.join('، ') + '» مش معرّف على ' + e + ' — التعديل اترفض');
      _uerr.code = 'DUPDATE_UNKNOWN_COLUMN'; _uerr.status = 400; _uerr.entity = e; _uerr.columns = _uunknown;
      throw _uerr;
    } }
  try { _priceGateOnWrite(e, code, patch); } catch (_pgErr) { if (_pgErr && _pgErr.code === 'PRICE_GATE') throw _pgErr; }   // 2675: بوابة سعر العميل جوه الكتابة
  patch = _normTestIn(patch);   // DATA-ISTEST-TYPE: نفس التطبيع على التعديل
  patch = _normPlateIn(e, patch);   // PLATE-NORMALIZE-AT-WRITE
  if (e === 'users' && String(patch.party || '').trim()) { const _pc = String(patch.party).trim(); let _ok = true; try { _ok = !!db.prepare('SELECT 1 FROM parties WHERE code=?').get(_pc); } catch (err) { _ok = true; } if (!_ok) throw Object.assign(new Error('كود الطرف «' + _pc + '» غير موجود في جدول الأطراف — أنشئ الطرف أولًا قبل ربط الحساب.'), { status: 400 }); }   // db-syscols: أعمدة النظام لا تُكتب من التعديل
  if (e === 'operations' && patch && 'c_rate' in patch) patch.priced_by = 'manual';   // تعديل السعر بيد = manual لا agreement
  let _beforeRow0 = null; try { _beforeRow0 = db.prepare(`SELECT * FROM "${e}" WHERE code=?`).get(code) || null; } catch (err) { _beforeRow0 = null; }
  // APPROVAL-STATE-AUDIT (٢٠٢٦-١٢-٣٠، أمر main): أي كتابة على driver_ok/owner_ok/client_ok على النقلة بتتسجل في التدقيق
  //   بقيمة قبل/بعد ومين عملها. السبب: الإسناد من بوابة المالك كان بيصفّر driver_ok وowner_ok جوه الـpatch
  //   من غير أي أثر، فقبول السواق «ضاع» ومحدش عرف مين ولا امتى.
  if (e === 'operations' && patch && ['driver_ok', 'owner_ok', 'client_ok'].some((k) => k in patch)) {
    try {
      const _b = _beforeRow0 || {}; const _chg = {};
      for (const k of ['driver_ok', 'owner_ok', 'client_ok']) if (k in patch && String(_b[k] == null ? '' : _b[k]) !== String(patch[k] == null ? '' : patch[k])) _chg[k] = { before: _b[k] == null ? null : _b[k], after: patch[k] == null ? null : patch[k] };
      if (Object.keys(_chg).length) audit(user, 'approval_state_change', 'operations', code, _chg);
    } catch (err) { /* التدقيق مايعطّلش الكتابة */ }
  }
  if ('name' in patch || 'name_ar' in patch || 'name_en' in patch) patch = _fillNames(e, patch, _beforeRow0);   // 2026-12-15: لو تغيّر الاسم العربي وما فيش إنجليزي، الإنجليزي يُولَّد — والمكتوب بيد لا يُلمس
  // 429-ب (٢٥ ديسمبر — قرار main): النقلة متتقفلش ماليًا من غير فاتورة أو سبب مكتوب.
  // البوابة اسمها finclose في warngate — وضعها من finclose_gate_mode (warn يسجل / block يمنع)،
  // وبتظهر في شاشة البوابات /gates.html. السبب بييجي في patch.fin_close_reason وبيتشال قبل الكتابة (مش عمود).
  let _finCloseReason = null;
  if (e === 'operations' && patch && patch.status === 'مقفلة مالياً') {
    if ('fin_close_reason' in patch) { _finCloseReason = String(patch.fin_close_reason || '').trim().slice(0, 300) || null; delete patch.fin_close_reason; }
    const _invRow = (() => { try { return db.prepare("SELECT invoice_no FROM invoices WHERE op_code=? AND COALESCE(status,'')<>'ملغاة' ORDER BY id DESC LIMIT 1").get(code) || null; } catch (err) { return null; } })();
    const _noInv = !_invRow;
    const _hasReason = !!(_finCloseReason && _finCloseReason.length >= 5);
    if (_noInv) {
      const _g = (() => { try { return require('./warngate').gate('finclose', true, code, { op: String(code || ''), reason: _hasReason ? 'reason_given' : 'no_invoice', note: _finCloseReason }); } catch (err) { return { ok: true, mode: 'off' }; } })();
      if (!_g.ok) {
        const e0 = new Error('النقلة ' + code + ' مش هتتقفل ماليًا من غير فاتورة. أصدر فاتورة من شاشة الفواتير، أو ابعت سبب الإقفال بدون فاتورة (٥ حروف على الأقل) في fin_close_reason.');
        e0.status = 400; e0.code = 'FIN_CLOSE_NO_INVOICE'; e0.gate = { mode: _g.mode, reason: 'no_invoice' }; throw e0;
      }
      if (_hasReason) { try { audit(user, 'fin_close_no_invoice', 'operations', code, { reason: _finCloseReason, mode: (_g && _g.mode) || null }); } catch (err) {} }
    }
  }
  const keys = Object.keys(patch); if (!keys.length) return;
  let _beforeRow = _beforeRow0;
  // 2026-12-13 (محمد): سبب إجباري لتعديل مبلغ بعد الإصدار/التحصيل + قاعدة الأربع عيون
  { const _st0 = (() => { try { return reqCtx.getStore() || {}; } catch (err) { return {}; } })();
    const MONEY = /price|amount|total|net|rate|cost|commission|tip|vat|amt|mablagh|qema/i;
    // CONFIRM-STAMP-NOT-MONEY (٢ يناير ٢٠٢٧): أختام تأكيد السعر (price_confirmed_at/by) **مش مبالغ** —
    //   كتابتها مش تعديل مبلغ، وكانت بتتقري كـ«تعديل فلوس» فتمنع العميل من تأكيد السعر على عرض معتمد.
    //   أي تغيير فعلي في price/amount نفسه بيفضل يطلب سبب مكتوب زي ما هو.
    const MONEY_STAMP = /^price_confirmed_(at|by)$/i;
    // EDIT-REASON-BODY-TOO (٢ يناير ٢٠٢٧): سبب التعديل اللي بييجي مع نفس الحقول (price_reason/reason/edit_reason)
    //   كان بيتحسب للواجهة بس؛ الجارد بيقرا الهيدر/السياق، فكان بيرمي ٤٠٠ حتى لما السبب مكتوب في البودي.
    //   و`price_reason` مش مبلغ — كان بيتعدّ ضمن حقول الفلوس المتغيرة.
    const NON_MONEY_REASON = /^(price_reason|edit_reason|reason|docs_override_reason)$/i;
    const _stR = (() => { const b = Object.assign({}, _st0); if (!b.reason && patch) { const r = patch.price_reason || patch.reason || patch.edit_reason; if (r != null && String(r).trim()) b.reason = String(r).trim(); } return b; })();
    const chMoney = keys.filter(k => !MONEY_STAMP.test(k) && !NON_MONEY_REASON.test(k) && MONEY.test(k) && String((_beforeRow || {})[k] == null ? '' : (_beforeRow || {})[k]) !== String(patch[k] == null ? '' : patch[k]));
    if (chMoney.length) {
      const row = _beforeRow || {};
      const post = (e === 'ledger' && (SK.isApproved(row.review) || row.pay_at)) ||
        (e === 'offers' && (SK.isApproved(row.approval) || SK.keyOf(row.status) === 'approved')) ||
        (e === 'operations' && (['delivered', 'closed'].indexOf(String(SK.keyOf(row.status))) >= 0 || SK.isYes(row.settled)));
      if (post) requireEditReason(_stR, { message: 'تعديل مبلغ بعد الإصدار أو التحصيل يحتاج سبب مكتوب — اكتبه في خانة السبب أو الهيدر X-Edit-Reason.', extra: { fields: chMoney } });   // EDIT-REASON-ONE-GATE
      if (!_st0.approved_by) {
        const gs = getSettings() || {}; const pctThr = Number(gs.edit_approval_pct || 5), amtThr = Number(gs.edit_approval_amount || 50000);
        const bad = chMoney.filter(k => { const b = Number(row[k]), a = Number(patch[k]); if (!isFinite(a)) return false; if (!isFinite(b) || b === 0) return Math.abs(a) >= amtThr; return (Math.abs((a - b) / b) * 100) > pctThr || Math.abs(a - b) >= amtThr; });
        if (bad.length) { const q = { e: e, code: code, patch: patch, user: user, st: _st0, fields: bad }; let id = null; if (_txDepth > 0) { _pendingQ.push(q); } else { id = pendingApproval(e, code, patch, user, _st0, bad); } const er = new Error('هذا التعديل يحتاج موافقة مستخدم آخر قبل التطبيق (فرق أكبر من ' + pctThr + '% أو ' + amtThr + '). الطلب رقم ' + id + ' مستني موافقة.'); er.status = 409; er.extra = { need_four_eyes: true, approval_id: id, fields: bad }; throw er; }
      }
    } }
  const sets = keys.map(k => `"${k}"=?`).join(',') + ',updated_at=?,updated_by=?';
  db.prepare(`UPDATE "${e}" SET ${sets} WHERE code=?`).run(...keys.map(k => patch[k] ?? null), now(), user, code);
  // قرار محمد 2026-12-13: «بندور على شاحنة» — إشعار العميل لحظة تحوّل الطلب لاتفاق
  if (e === 'offers' && patch && SK.keyOf(patch.status) === 'approved' && SK.keyOf(_prevStatus) !== 'approved') { try { const NT = require('./notify'); const r = db.prepare('SELECT client, from_place, to_place FROM offers WHERE code=?').get(code); if (r && r.client) NT.safe(() => { const ids = NT.party(r.client); if (ids.length) NT.notify(ids, { title: 'بندور على شاحنة', title_en: 'Looking for a truck', body: `طلبك ${code}${r.from_place ? ' من ' + r.from_place : ''}${r.to_place ? ' إلى ' + r.to_place : ''} اتوافق عليه، وبنشوف الشاحنة المناسبة.`, body_en: `Your request ${code} was approved and we are matching a suitable truck.`, url: '/client/#/requests/' + code, tag: 'req-truck-' + code , type: 'offers'}); }); } catch (err) { console.error('offerTruck:', err && err.message); } }
  // قرار محمد 2026-12-13: «اتوافق» — إشعار العميل لحظة اعتماد الطلب
  if (e === 'offers' && patch && SK.isApproved(patch.approval) && !SK.isApproved(_prevApproval)) { try { const NT = require('./notify'); const row = db.prepare('SELECT client FROM offers WHERE code=?').get(code) || {}; if (row.client) NT.safe(() => { const ids = NT.party(row.client); if (ids.length) NT.notify(ids, { title: 'طلبك اتوافق', title_en: 'Your request was approved', body: `طلبك ${code} اتوافق عليه ومحتاج مراجعة من الشركة. هتلاقي حالته في «طلباتي».`, body_en: `Your request ${code} was approved and needs review by the company. Check My Requests.`, url: '/client/#/requests/' + code, tag: 'req-appr-' + code , type: 'offers'}); }); } catch (err) { console.error('offerApproved:', err && err.message); } }
  // قرار محمد 2026-12-13: «مرفوض» — إشعار العميل بالرفض مع السبب لو مكتوب
  if (e === 'offers' && patch && (SK.keyOf(patch.status) === 'rejected' || SK.keyOf(patch.approval) === 'rejected') && SK.keyOf(_prevStatus) !== 'rejected' && SK.keyOf(_prevApproval) !== 'rejected') { try { const NT = require('./notify'); const row2 = db.prepare('SELECT client, approval_note, reason FROM offers WHERE code=?').get(code) || {}; if (row2.client) NT.safe(() => { const ids = NT.party(row2.client); const why = String(row2.approval_note || row2.reason || '').trim().slice(0, 200); if (ids.length) NT.notify(ids, { title: 'طلبك اترفض', title_en: 'Your request was rejected', body: `طلبك ${code} اترفض${why ? ': ' + why : '.'}`, body_en: `Your request ${code} was rejected${why ? ': ' + why : '.'}`, url: '/client/#/requests/' + code, tag: 'req-rej-' + code , type: 'offers'}); }); } catch (err) { console.error('offerRejected:', err && err.message); } }
  // قرار محمد 2026-12-13: «ملغي» — إشعار العميل بإلغاء الطلب
  if (e === 'offers' && patch && SK.keyOf(patch.status) === 'cancelled' && SK.keyOf(_prevStatus) !== 'cancelled') { try { const NT = require('./notify'); const row3 = db.prepare('SELECT client FROM offers WHERE code=?').get(code) || {}; if (row3.client) NT.safe(() => { const ids = NT.party(row3.client); if (ids.length) NT.notify(ids, { title: 'طلبك اتلغى', title_en: 'Your request was cancelled', body: `طلبك ${code} أُلغي. لو يحتاج تنقل آخر اعمل طلب جديد أو كلم الشركة.`, body_en: `Your request ${code} was cancelled. To move again, create a new request or contact the company.`, url: '/client/#/requests/' + code, tag: 'req-cancel-' + code , type: 'offers'}); }); } catch (err) { console.error('offerCancelled:', err && err.message); } }
  const _act = (e === 'operations' && patch && patch.status === 'ملغاة') ? 'op_cancel' : 'update';   // DEV-302: إلغاء النقلة له اسم حركة واضح
  // WP-09 (TRIP-15): القفل المالي يسجّل مرحلة الانتهاء (١٥) — مكان واحد لكل مسارات القفل
  if (e === 'operations' && patch && patch.status === 'مقفلة مالياً') { try { require('./stages').recordEnd(code, { user: (typeof user === 'string' ? user : (user && (user.username || user.name)) || 'system'), role: 'staff' }); } catch (err) { console.error('stages.recordEnd:', err && err.message); } }
  // قاعدة ٥: عند الإقفال المالي، العمولة المحجوزة تتحول لمستحق الشركة (release) — مش تفضل معلّقة
  if (e === 'operations' && patch && patch.status === 'مقفلة مالياً') { try { const _st = require('./commissionhold').state(code); if (_st && _st.exists) { const _left = Math.max(0, (+_st.due || 0) - (+_st.reserved || 0) - (+_st.released || 0)); if (_left > 0) require('./commissionhold').release(code, _left, { username: (typeof user === 'string' ? user : 'system') }, 'إقفال مالي'); } } catch (err) { console.error('commissionhold.release:', err && err.message); } }
  let _afterRow = null; try { _afterRow = db.prepare(`SELECT * FROM "${e}" WHERE code=?`).get(code) || null; } catch (err) { _afterRow = null; }   // 2026-12-14 (main): صورة الصف بعد التعديل — التدقيق بقى قابل للتحقق
  bump(); audit(user, _act, e, code, patch); alog({ action: _act, entity: e, entity_id: code, before: _beforeRow, after: _afterRow || patch, username: (user && typeof user === 'object') ? (user.username || user.name || null) : (user || null) });
  try { diffAudit(e, code, _beforeRow, patch, user); } catch (err) { }
}
function remove(e, code, user) { let _delRow = null; try { _delRow = db.prepare(`SELECT * FROM "${e}" WHERE code=?`).get(code) || null; } catch (err) { _delRow = null; }   // 2026-12-14 (main): صورة الصف قبل الحذف
  try { if (_delRow) require('./actionlog').snapDeleted(e, _delRow, 'remove'); } catch (err) { }
  db.prepare(`DELETE FROM "${e}" WHERE code=?`).run(code); bump(); audit(user, 'delete', e, code); alog({ action: 'delete', entity: e, entity_id: code, username: (user && typeof user === 'object') ? (user.username || user.name || null) : (user || null), before: _delRow }); }   // 2026-12-14: الحذف كان يُسجل من غير اسم — صار يأخذ المستخدم مثل الإنشاء
let _txDepth = 0; const _pendingQ = [];
function flushPending() { while (_pendingQ.length) { const q = _pendingQ.shift(); try { pendingApproval(q.e, q.code, q.patch, q.user, q.st, q.fields); } catch (e) { } } }
// 2026-12-15 (درس مدفوع): أي سكربت يكتب صفوفًا بـSQL مباشر يجب أن ينادي D.bump() بعد الكتابة — الإصدار صار في القاعدة (settings.data_version) فالنداء يلغي كاش كل الـworkers الحية، لا الذي ناداه فقط.
// 2026-12-17 (بند ٥): mode=immediate لمنع سباق الفحص-والكتابة في مسارات الفلوس
// ٢٨ ديسمبر ٢٠٢٦ (main ٥:٢٥م — عيب «الصف بيتكتب والعداد بيزيد» في سياق الطلب): التداخل بقى SAVEPOINT.
// قبل كده: أي نداء جوه معاملة خارجية كان بيعمل BEGIN تاني ⇒ SQLite بيرمي
// «cannot start a transaction within a transaction» ⇒ الكاتش بينفّذ ROLLBACK **على المعاملة الخارجية**
// ⇒ شغل الطلب كله بيضيع (والإيصال بيرجع null). مقيس: /tmp/tx-probe.js.
// دلوقتي: بره أي معاملة = BEGIN/COMMIT زي الأول · جوه معاملة = SAVEPOINT/RELEASE/ROLLBACK TO.
function tx(fn, mode) {
  if (_txDepth > 0) {
    const sp = 'dzsp_' + _txDepth;
    db.exec('SAVEPOINT ' + sp); _txDepth++;
    try { const r = fn(); db.exec('RELEASE ' + sp); return r; }
    catch (err) {
      try { db.exec('ROLLBACK TO ' + sp); } catch (e) { }
      try { db.exec('RELEASE ' + sp); } catch (e) { }
      throw err;                       // الفشل الداخلي بيرجع للداخل بس؛ الخارجي بيكمّل
    } finally { _txDepth--; }
  }
  db.exec(mode === 'immediate' ? 'BEGIN IMMEDIATE' : 'BEGIN'); _txDepth++;
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (err) { try { db.exec('ROLLBACK'); } catch (e) { } bump(); try { flushPending(); } catch (e) { } throw err; }
  finally { _txDepth--; }
}

function backup(force) {
  try {
    const dir = path.join(DATA_DIR, 'backups'); fs.mkdirSync(dir, { recursive: true });
    const d = new Date(); const stamp = new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16).replace(/[-:T]/g, '');
    const file = path.join(dir, `app-${stamp}.db`);
    // 2026-12-11: نسخة واحدة في اليوم — لو فيه نسخة بتاريخ اليوم، لا نعمل واحدة جديدة (كان يأخذ نسخة مع كل قيام)
    const today = stamp.slice(0, 8);
    if (!force && fs.readdirSync(dir).some(f => /^app-\d+\.db$/.test(f) && f.startsWith('app-' + today))) return null;
    if (!fs.existsSync(file)) { db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`); secureDbFile(file); }
    try { fs.chmodSync(file, 0o600); } catch (e) {}   // 2026-12-11: النسخة بتطلع 644 بسبب umask 0022 — تتقفل على صاحبها
    const old = fs.readdirSync(dir).filter(f => /^app-\d+\.db$/.test(f)).sort().slice(0, -(+process.env.BACKUP_KEEP || 3));
    for (const f of old) { try { require('./actionlog').purgeFileSafe(path.join(dir, f), 'دوران نسخ ما قبل الترقية', { by: 'system', role: 'system' }); } catch (e2) {} }
    return file;
  } catch (e) { console.error('backup failed:', e.message); return null; }
}
// 2026-12-11 (احتفاظ البيانات — سياسة الخصوصية قسم ٩): عمود تاريخ إغلاق الحساب + trigger بيكتبه لحظة active 1->0 من أي مسار
for (const _c of ['closed_at', 'anonymized_at']) { try { if (!db.prepare('PRAGMA table_info(users)').all().some((x) => x.name === _c)) db.exec(`ALTER TABLE users ADD COLUMN ${_c} TEXT`); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'db.js:662' }); } }
try { db.exec("CREATE TRIGGER IF NOT EXISTS users_closed_at AFTER UPDATE OF active ON users WHEN NEW.active=0 AND OLD.active=1 AND (NEW.closed_at IS NULL OR NEW.closed_at='') BEGIN UPDATE users SET closed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=NEW.id; END"); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'db.js:663' }); }
// 2026-12-14 (main): users.updated_at/updated_by — كانا ناقصين فصفوف التعديل غير قابلة للتحقق بالتاريخ
try { const _uc = new Set(db.prepare('PRAGMA table_info(users)').all().map(c => c.name)); if (!_uc.has('updated_at')) db.exec('ALTER TABLE users ADD COLUMN updated_at TEXT'); if (!_uc.has('updated_by')) db.exec('ALTER TABLE users ADD COLUMN updated_by TEXT'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'db.js:665' }); }
try { const _uc2 = new Set(db.prepare('PRAGMA table_info(users)').all().map(c => c.name)); if (!_uc2.has('is_test')) db.exec('ALTER TABLE users ADD COLUMN is_test INTEGER NOT NULL DEFAULT 0'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'db.js:666' }); }
// 2026-12-22: إعفاء كود الدخول بقى بيانات على الحساب (login_code_exempt + السبب والتاريخ) بدل مقارنة الاسم shot في server.js.
// شرط محمد (عبر main، ٢٢ ديسمبر ٢٠٢٦): ممنوع أي كتابة تلقائية لإعفاء حساب بالاسم. صف shot مايتكتبش له إعفاء من الكود،
// ومفيش علامة login_code_exempt_seeded بتتكتب. الإعفاء اليدوي (شاشة الأدمن) شغال زي ما هو — الكود بيقرا العمود ومابيكتبوش.
// الدالة بتضمن الأعمدة التلاتة بس.
function loginCodeExemptMigrate() {
  try {
    const cols = new Set(db.prepare('PRAGMA table_info(users)').all().map((r) => r.name));
    if (!cols.has('login_code_exempt')) db.exec('ALTER TABLE users ADD COLUMN login_code_exempt TEXT');
    if (!cols.has('login_code_exempt_reason')) db.exec('ALTER TABLE users ADD COLUMN login_code_exempt_reason TEXT');
    if (!cols.has('login_code_exempt_at')) db.exec('ALTER TABLE users ADD COLUMN login_code_exempt_at TEXT');
  } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'db.js loginCodeExemptMigrate' }); } catch (e2) {} }
}
loginCodeExemptMigrate();   /* 2026-12-15 (قرار محمد): أي حساب اختبار على برود بيتوسم is_test=1 من لحظة الإنشاء */

// 2026-12-22 (قرار محمد 222136154): أعمدة الكود بيكتبها فعلًا ومش موجودة في schema.sql — تتضاف وقت الإقلاع قبل أي استخدام.
// agents.national_id — agent.js:40 بيكتبه في INSERT من غير try/catch؛ غيابه = فشل اعتماد أي وكيل جديد.
// task.agreed — taskplan.js:61 بيكتبه (TEXT)؛ taskplan.js:23 بيضيفه بنفسه كاحتياط لكن مش مضمون يسبق أول كتابة.
try {
  const _bootCols = [
    ['agents', 'national_id', 'TEXT'],
    ['task', 'agreed', 'TEXT'],
  ];
  for (const [t, c, ty] of _bootCols) {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t)) continue;
    const _h = new Set(db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
    if (!_h.has(c)) db.exec('ALTER TABLE "' + t + '" ADD COLUMN "' + c + '" ' + ty);
  }
} catch (e) { console.error('db.js: أعمدة الإقلاع فشلت — ' + (e && e.message)); }


// 2026-12-14 (main): سنابشوت أي صف يُمسح من طلبات حذف الحسابات — التريجر يجب أن يُولَّد من الكود لا من سكريبت يدوي
if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='account_delete_requests'").get()) try { db.exec("CREATE TRIGGER IF NOT EXISTS del_audit_account_delete_requests AFTER DELETE ON account_delete_requests BEGIN INSERT INTO deleted_rows(at, tbl, code, row_json, src) VALUES(strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'account_delete_requests', CAST(OLD.id AS TEXT), json_object('id',OLD.\"id\",'user_id',OLD.\"user_id\",'username',OLD.\"username\",'party',OLD.\"party\",'status',OLD.\"status\",'note',OLD.\"note\",'at',OLD.\"at\",'source',OLD.\"source\",'contact',OLD.\"contact\",'due_at',OLD.\"due_at\",'verified_at',OLD.\"verified_at\",'appr1',OLD.\"appr1\",'appr2',OLD.\"appr2\",'executed_at',OLD.\"executed_at\",'backup_path',OLD.\"backup_path\"), 'sql'); END"); } catch (e) { require('./procsafe').note('audit_write_failed', e, { where: 'db.js:668' }); }
// DETENTION-NO-STORED-EXPLICITLY (١ يناير ٢٠٢٧): «قال مفيش عطلة» و«مختارش» كانوا نفس القيمة (NULL).
//   العمود ده بيحفظ **القرار** (نعم/لا) من غير ما يلمس det_on — عشان مفيش كود فلوس يقراه.
try { if (!db.prepare('PRAGMA table_info(offers)').all().some((x) => x.name === 'det_declared')) db.exec('ALTER TABLE offers ADD COLUMN det_declared TEXT'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'db.js:det_declared' }); }
try { if (!db.prepare('PRAGMA table_info(offers)').all().some((x) => x.name === 'ops_claimed_at')) db.exec('ALTER TABLE offers ADD COLUMN ops_claimed_at TEXT'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'db.js:669' }); }   /* 2026-12-15: العمود كان ناقص فمسار claim/accept بيرجع 500 لكل حد */
// DEF-039 (٣١ ديسمبر ٢٠٢٦): أعمدة إقرار التأمين موجودة في schema.sql ومش في تعريف الكيان،
// فقاعدة اتبنت من الكود بترفض حفظ الإقرار: «no such column: ins_declared_by». هجرة آمنة ومتكررة.
try { const _oc = db.prepare('PRAGMA table_info(offers)').all().map((x) => x.name);
  for (const [_n, _t] of [['ins_declared_by', 'TEXT'], ['ins_policy_no', 'TEXT'], ['ins_no_insurance_ack', 'INTEGER'], ['ins_declared_at', 'TEXT']]) {
    if (!_oc.includes(_n)) db.exec('ALTER TABLE offers ADD COLUMN "' + _n + '" ' + _t);
  } } catch (e) { }
/* 2026-12-15 (فحص أمان): أي trigger من del_audit_* لازم يحط id في لقطة الحذف — الوصل بين action_log واللقطة بيضيع من غيره */
try { for (const _t of db.prepare("SELECT name,sql FROM sqlite_master WHERE type='trigger' AND name LIKE 'del_audit_%'").all()) { const _s = String(_t.sql || ''); if (!_s.includes('json_object(') || /'id'\s*,\s*OLD\."id"/.test(_s)) continue; try { db.exec('DROP TRIGGER IF EXISTS "' + _t.name + '"'); db.exec(_s.replace('json_object(', 'json_object(\'id\',OLD."id",')); } catch (e) { console.error('del_audit id fix:', _t.name, e && e.message); } } } catch (e) { require('./procsafe').note('audit_write_failed', e, { where: 'db.js:671' }); }
// 2026-12-11: عمود ربط تليجرام صار خارج meta (لا كتابة له من الفورم) — يجب أن يبقى موجودًا في الجدول، وإلا قاعدة جديدة تُعمل من الصفر لا يكون فيها العمود وlinkChat يفشل
try { if (!db.prepare('PRAGMA table_info(parties)').all().some((x) => x.name === 'telegram_chat_id')) db.exec('ALTER TABLE parties ADD COLUMN telegram_chat_id TEXT'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'db.js:673' }); }
ensureTestColumns();   // أعمدة وسم الاختبار على الكيانات الرئيسية

// ---------- PW_AUDIT (test only, off by default): يراقب أي تغيير في هاش الباسورد ----------
// بيتفعّل بس لو PW_AUDIT=1 في بيئة العملية. من غير المتغير ده الملف بيتصرف زي ما هو بالحرف.
if (process.env.PW_AUDIT === '1') {
  try {
    db.exec("CREATE TABLE IF NOT EXISTS pw_audit(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, pid INTEGER, ip TEXT, user_id INTEGER, username TEXT, old_prefix TEXT, new_prefix TEXT, salt_changed INTEGER, src TEXT)");
    db.exec("CREATE TRIGGER IF NOT EXISTS users_pw_audit AFTER UPDATE OF hash ON users FOR EACH ROW WHEN OLD.hash IS NOT NEW.hash BEGIN "
      + "INSERT INTO pw_audit(at,pid,ip,user_id,username,old_prefix,new_prefix,salt_changed,src) VALUES "
      + "(strftime('%Y-%m-%dT%H:%M:%fZ','now'),NULL,NULL,NEW.id,NEW.username,substr(OLD.hash,1,8),substr(NEW.hash,1,8),"
      + "CASE WHEN OLD.salt IS NOT NEW.salt THEN 1 ELSE 0 END,'trigger'); END");
    const _prep = db.prepare.bind(db);
    const _hit = new Map();
    const _ctx = () => { try { const s = reqCtx.getStore() || {}; return String(s.ip || ''); } catch (e) { return ''; } };
    const _log = (uid, src) => { try { _prep("INSERT INTO pw_audit(at,pid,ip,user_id,src) VALUES(?,?,?,?,?)").run(new Date().toISOString(), process.pid, _ctx(), uid == null ? null : (Number(uid) || null), String(src).slice(0, 400)); } catch (e) { require('./procsafe').note('audit_write_failed', e, { where: 'db.js:688' }); } };
    db.prepare = function (sql) {
      let m = _hit.get(sql);
      if (m === undefined) { const t = String(sql); m = /^\s*UPDATE\s+users\b/i.test(t) && /\bhash\b|\bsalt\b/i.test(t); _hit.set(sql, m); }
      const st = _prep(sql);
      if (!m) return st;
      const run0 = st.run.bind(st);
      st.run = function (...a) {
        let src = 'prepare';
        try { src = 'prepare: ' + String((new Error()).stack || '').split('\n').slice(2, 4).map(x => x.trim().replace(/^at\s+/, '')).join(' <- '); } catch (e) {}
        _log(a && a.length ? a[a.length - 1] : null, src);
        return run0(...a);
      };
      return st;
    };
  } catch (e) { console.error('pw_audit setup failed:', e && e.message); }
}

// =======================================================================================
// طبقة فلتر بيانات الاختبار — مكان واحد بدل ٩٢ موضع (2026-12-11، موافقة محمد)
// كل قراءة (SELECT/WITH) على الجداول الستة بتستثني is_test=1 تلقائيًا، بشرط إن العمود موجود.
// الكتابة (INSERT/UPDATE/DELETE) لا تُلمس أصلًا.
// شاشة إدارة عايزة تعرض التجريبي: D.withTest(() => ...)
// على بيئة التيست الطبقة مقفولة أصلًا (كل الصفوف هناك تجريبية). FORCE_TEST_FILTER=1 بيشغّلها قسرًا للتجربة.
// ملاحظات تنفيذ مهمة (بعد لفّة 2026-12-11):
//  * testFilterOn تُحسب مرة واحدة وتُخزن — كانت تستدعي isTestEnv → getSettings → db.prepare → هنا، لفّة لا نهائية.
//  * أثناء حسابها _tfBusy بيقفل الفلترة مؤقتًا فمفيش أي إعادة دخول.
//  * أي SQL فيه الفلتر أصلًا لا يُلف مرة أخرى (idempotent).
//  * المسح بالسلاسل (indexOf) لا بتعبير نمطي.
// =======================================================================================
const TEST_FILTER_TABLES = ['operations', 'places', 'trucks', 'drivers', 'offers', 'parties'];
const TEST_FILTER_SQL = "CAST(ifnull(is_test,'0') AS INTEGER)=0";
// READ-MATCHES-SESSION-TEST-FLAG (١ يناير ٢٠٢٧، قرار main): الفلتر كان **بقيمة ثابتة** (=0)، فحساب
//   تجريبي (is_test=1) مابيشوفش حتى طلباته هو — الطلب بيتكتب ٢٠٠، والإشعار بيوصل (استعلام الإشعارات
//   على users ومش مفلتر)، والقراءة ٤٠٤/قايمة فاضية. الإصلاح: الفلتر بقيمة **الجلسة** — حساب تجريبي
//   يشوف بيانات تجريبية، وحساب حقيقي يشوف بيانات حقيقية. مش تخفيف: الحساب الحقيقي لسه مش شايف التجريبي.
const _createdByCol = new Map();
function _hasCreatedBy(t) {
  if (_createdByCol.has(t)) return _createdByCol.get(t);
  let v = false;
  try { v = _rawPrepare('PRAGMA table_info("' + t + '")').all().some((r) => r.name === 'created_by'); } catch (e) { v = false; }
  _createdByCol.set(t, v);
  return v;
}
function testFilterSql(tbl) {
  let st = null; try { st = reqCtx.getStore(); } catch (e) { st = null; }
  const isTest = !!(st && st.is_test);
  let sql = "CAST(ifnull(is_test,'0') AS INTEGER)=" + (isTest ? '1' : '0');
  // READ-MATCHES-OWNER (١ يناير ٢٠٢٧، قرار main): المستخدم بيشوف صفوفه هو مهما كانت علامة الاختبار —
  //   «الفلتر بيحمي المستخدم من بيانات غيره، مش من بياناته». من غير ده، عميل على بيئة تيست بيكتب طلب
  //   (is_test=1 من البيئة) ويقراه ٤٠٤، والإشعار بيوصل (استعلامه على users ومش مفلتر) — ٧٠ إشعار وصفر طلب.
  // بناء النص: كود الطرف بيتحط **جوه علامة نص واحدة** بعد تهريب كل `'` بـ`''` (تهريب SQLite
  //   القياسي للنص الحرفي). يعني `P-X' OR '1'='1` بيبقى `'P-X'' OR ''1''=''1'` — نص واحد، مش شرط.
  //   الكود بييجي من `users.party` في الجلسة مش من المستخدم، والتهريب مصمَّم إنه يشتغل حتى لو جاء من
  //   المستخدم. التيست `READ-MATCHES-OWNER-TEST-FLAG` فحص ٩ بيجرّب الحقن ده وبيتأكد إنه ما بينفعش.
  //   (لو احتجنا باراميتر حقيقي: `db.prepare` بياخد ? بس الفلتر بيتبني جوه rewriteTestFilter قبل
  //    تجهيز البيان — فالبارامترات هتزحزح كل ربط في كل استعلام. التهريب هو الحل الصح هنا.)
  // TEST-CONTEXT-CREATE-INVISIBLE (٢ يناير ٢٠٢٧، قرار main): الصف اللي بيتوسم is_test=1 في سياق تيست
  //   كان بيختفي عن **اللي عمله** لو قرأ بره نفس السياق (شاشة/سكربت/جلسة عادية) — من غير أي خطأ.
  //   القرار: العزل يفضل زي ما هو، واللي عمل الصف يشوف صفوفه هو (نفس مبدأ READ-MATCHES-OWNER تحت).
  //   بيتضاف بـcreated_by في الجلسة، والتهريب زي باقي الشروط هنا (نص واحد، مش شرط).
  const _me = st && st.username ? String(st.username).replace(/'/g, "''") : '';
  if (_me && _hasCreatedBy(tbl)) sql = '(' + sql + " OR COALESCE(created_by,'')='" + _me + "')";
  const party = st && st.party ? String(st.party).replace(/'/g, "''").toUpperCase() : '';
  if (party) {
    if (tbl === 'parties') sql = '(' + sql + " OR UPPER(COALESCE(code,''))='" + party + "')";
    else if (tbl === 'offers') sql = '(' + sql + " OR UPPER(COALESCE(client,''))='" + party + "')";
    //   `operations` مالهاش عمود client (بتشاور على العرض) — استثناء النقلات عبر عرض العميل،
    //   عشان مسار `shipments` كمان يشوف نقلات صاحبها مهما كانت العلامة.
    else if (tbl === 'operations') sql = '(' + sql + " OR offer IN (SELECT code FROM offers WHERE UPPER(COALESCE(client,''))='" + party + "'))";
  }
  return sql;
}
const _showTestCtx = new AsyncLocalStorage();
const withTest = (fn, ...a) => _showTestCtx.run(true, fn, ...a);
// 2026-12-19 (تحقيق main): showTest() **مابتقرأش reqCtx.show_test خالص**. المفتاح الوحيد لتخطي فلتر SQL
//   هو D.withTest() (أو علم الجلسة demo). reqCtx.show_test بتخصّ scope.testAllowed (ظهور الصف للمدير) وبس —
//   فحارس/راوت بيعتمد عليها لوحده عشان يعرض صفوف تيست هيعرض صفر وهو فاكر نفسه شغال. الحارس في test/testview.js.
const showTest = () => _showTestCtx.getStore() === true || (() => { try { return (reqCtx.getStore() || {}).demo === true; } catch (e) { return false; } })();
let _tfOn = null;
let _tfBusy = false;
// 2026-12-22 (قرار محمد 218010972، عبر main): المفتاح القسري FORCE_TEST_FILTER مايشتغلش بره بيئة التيست.
// كان بيخفي كل الصفوف التجريبية (كل صفوف برود is_test=1) فتظهر شاشات العمليات والتقارير فاضية وأرقامها صفر.
// الصف التجريبي يظهر بشارة «تجريبي» بدل ما يختفي — الشارة في public/app.js (tag-test) وفي القوايم العامة.
function _forceFilterAllowed() {
  // قرار محمد ٢٦ ديسمبر (268521746): نفس فلتر التيست يشتغل على برود افتراضيًا.
  // الإطفاء بمفتاح صريح FORCE_TEST_FILTER=0 (kill switch)، والاستثناء المقصود عبر D.withTest() أو show_test=1 للأدمن.
  if (process.env.FORCE_TEST_FILTER === '0') return false;
  return true;
}
function testFilterOn() {
  if (_tfOn !== null) return _tfOn;
  if (_tfBusy) return true;                     // جوه الحساب: مانع إعادة الدخول
  _tfBusy = true;
  try { _tfOn = _forceFilterAllowed(); } catch (e) { _tfOn = false; } finally { _tfBusy = false; }
  return _tfOn;
}
const _rawPrepare = db.prepare.bind(db);
const _isTestCol = new Map();
function tableHasIsTest(t) {
  if (_isTestCol.has(t)) return _isTestCol.get(t);
  let v = false;
  try { v = _rawPrepare('PRAGMA table_info("' + t + '")').all().some((r) => r.name === 'is_test'); } catch (e) { v = false; }
  _isTestCol.set(t, v);
  return v;
}
const refreshTestColumns = () => { _isTestCol.clear(); return TEST_FILTER_TABLES.map((t) => t + '=' + (tableHasIsTest(t) ? 'yes' : 'no')).join(' '); };
const _ALIAS_STOP = new Set(['where', 'on', 'group', 'order', 'limit', 'left', 'right', 'inner', 'outer', 'cross', 'join', 'using', 'set', 'values', 'select', 'union', 'having', 'as', 'natural', 'window', 'returning', 'when', 'then', 'else', 'end', 'and', 'or', 'from', 'indexed', 'not', 'exists', 'offset']);
const _isWordCh = (ch) => !!ch && (/[A-Za-z0-9_$]/.test(ch));
function _findTableRefs(text) {
  const refs = [];
  const low = text.toLowerCase();
  for (let i = 0; i < low.length; i++) {
    const isFrom = low.startsWith('from', i);
    const isJoin = low.startsWith('join', i);
    if (!isFrom && !isJoin) continue;
    if (_isWordCh(low[i - 1])) continue;
    let j = i + 4;
    if (!/\s/.test(low[j] || '')) continue;
    while (j < low.length && /\s/.test(low[j])) j++;
    const quote = (low[j] === '"' || low[j] === '`' || low[j] === '[') ? low[j] : null;
    if (quote) j++;
    const startName = j;
    while (j < low.length && /[a-z0-9_]/.test(low[j])) j++;
    const tbl = low.slice(startName, j);
    if (!tableHasIsTest(tbl)) continue;   // قرار 268521746: الفحص بالعمود الفعلي، مش بقايمة مكتوبة بالإيد
    if (quote && (low[j] === '"' || low[j] === '`' || low[j] === ']')) j++;
    refs.push({ kw: low.slice(i, i + 4), tbl, kwAt: i, nameEnd: j });
    i = j - 1;
  }
  return refs;
}
function rewriteTestFilter(sql) {
  const text = String(sql == null ? '' : sql);
  if (_tfBusy) return null;                                            // داخل حساب الفلتر: لا فلترة
  if (/CAST\(ifnull\(is_test,'0'\) AS INTEGER\)=\d/.test(text)) return null;   // مفلتر من قبل (بقيمة الجلسة)
  // 2027-01-01 (أمر main): التعليق القديم هنا كان «التيست: لا فلتر» — **مضلّل**: testFilterOn()
  //   مابتفحصش isTestEnv أصلًا، وبترجّع true إلا لو FORCE_TEST_FILTER=0. يعني الفلتر شغال على التيست كمان.
  //   اللي بيمنع الخلط هو إن الصف الجديد بيتوسم بعلامة صاحبه (isTestStamp) مش بعلامة البيئة.
  if (!testFilterOn()) return null;                                     // مفتاح إطفاء صريح: FORCE_TEST_FILTER=0
  const head = text.replace(/^\s+/, '').slice(0, 8).toLowerCase();
  if (!(head.startsWith('select') || head.startsWith('with'))) return null;
  const refs = _findTableRefs(text).filter((r) => tableHasIsTest(r.tbl));
  if (!refs.length) return null;
  let out = '', last = 0;
  for (const r of refs) {
    let i = r.nameEnd, alias = r.tbl, consume = 0;
    const m = /^\s+(?:as\s+)?([A-Za-z_][A-Za-z0-9_]*)/i.exec(text.slice(i));
    if (m && !_ALIAS_STOP.has(m[1].toLowerCase())) { alias = m[1]; consume = m[0].length; }
    // 2026-12-27 (قرار main بعد ران 6466f44b): الـsubquery كان بيفقد rowid فأي استعلام فيه rowid بيرمي
    // «no such column: rowid» (stages.js · apps.js · backupx.js). التفريع هنا على وجود rowid في نص الاستعلام نفسه:
    // لو موجود نمرّره صريح، ولو مش موجود منضيفش أي عمود زيادة عشان شكل الصفوف ما يتغيّرش.
    const _needRowid = /\browid\b/i.test(text);
    const _proj = r.tbl + '.*' + (_needRowid ? ', ' + r.tbl + '.rowid AS rowid' : '');
    out += text.slice(last, r.kwAt) + r.kw + ' (SELECT ' + _proj + ' FROM ' + r.tbl + ' WHERE ' + testFilterSql(r.tbl) + ') ' + alias;
    last = i + consume;
  }
  return out + text.slice(last);
}
// 2026-12-19 (أمر main): أي فشل في تحضير استعلام لازم يقول الاستعلام نفسه — التشخيص من غير SQL تخمين.
function _prepWithSql(text) {
  try { return _rawPrepare(text); }
  catch (e) {
    try { e.message = String(e.message) + ' | SQL: ' + String(text).replace(/\s+/g, ' ').trim().slice(0, 300); } catch (e2) { }
    throw e;
  }
}
const _filterCache = new Map();
const _tfStats = { filtered: 0, bypassed: 0, plain: 0 };
function _filteredStmt(text) { let st = _filterCache.get(text); if (!st) { st = _prepWithSql(text); _filterCache.set(text, st); } return st; }
db.prepare = function (sql) {
  const text = String(sql);
  const plain = _prepWithSql(text);
  const rw = rewriteTestFilter(text);
  if (!rw) { _tfStats.plain++; return plain; }
  const filtered = _filteredStmt(rw);
  const pick = () => { if (showTest()) { _tfStats.bypassed++; return plain; } _tfStats.filtered++; return filtered; };
  return {
    get: (...a) => pick().get(...a),
    all: (...a) => pick().all(...a),
    iterate: (...a) => pick().iterate(...a),
    run: (...a) => pick().run(...a),
    columns: () => plain.columns(),
    setReadBigInts: (v) => { plain.setReadBigInts(v); filtered.setReadBigInts(v); },
    setAllowBareNamedParameters: (v) => { plain.setAllowBareNamedParameters(v); filtered.setAllowBareNamedParameters(v); },
    sourceSQL: text,
  };
};
const testFilterStats = () => Object.assign({}, _tfStats, { on: testFilterOn(), cache: _filterCache.size, columns: TEST_FILTER_TABLES.map((t) => t + '=' + (tableHasIsTest(t) ? 'yes' : 'no')).join(' ') });

const AUDIT_UPDATE_ACTS = new Set(['update', 'op_cancel']);   // DEV-302: حركات التدقيق التي تغيّر حالة النقلة
// forSelfRead: استثناء مقصود — للقراءة الذاتية فقط (صف المتصل نفسه)، مش للقوايم أو العدّ.
const forSelfRead = (fn, ...a) => withTest(fn, ...a);
module.exports = { syncTruckOwner, forSelfRead, allowVatActivation, VAT_FLAG_KEY, VAT_REC_KEY, normTestFlag, opsConn: () => _ops, OPS_DB_PATH: () => OPS_DB, isHashedToken, th, sessionRow, loginCodeExemptMigrate, secureDbFile, secureDir, _rowKey, wipeTable, applyApproved, pendingApproval, AUDIT_UPDATE_ACTS, reserveExecCode, backup, db, stored, getSettings, setSetting, bump, getVersion, hashPw, checkPw, ensureAdmin, audit, reqCtx, allRows, getRow, insert, update, remove, tx, now, today, NUM, DATA_DIR, TEST_ENTITIES, isTestEnv, isTestStamp, ensureTestColumns, isTestRow, isTestVal, isQaAccountName, hasTestCol, noTest, withTest, showTest, testFilterOn, rewriteTestFilter, testFilterStats, refreshTestColumns, tableHasIsTest, TEST_FILTER_TABLES, TEST_FILTER_SQL };

// 2026-12-23 (بند SCHEMA-COLS-TRUTH-TEST-BROKEN): load_posts بيتعمل جوه loadboard.js عند تحميله بس،
// وops/agent_roster.js:69 بيقراه من غير ما يضمن وجوده — فقاعدة جديدة بتفشل في التيست وفي الروستر.
// لازم بعد module.exports (loadboard.js بياخد D من هنا، فالتحميل قبل كده بيلاقيه ناقص).
try { require('./loadboard'); } catch (e) { console.error('db.js: loadboard (load_posts) — ' + (e && e.message)); }


// فلتر صفوف التيست المولّد من جدول العلامات (2026-12-11) — أي جدول فيه علامة بيتفلتر لوحده
// OPS_READONLY_20261214 (أمر main): الداشبورد يقرا قاعدة الأوبس الحية — قراءة بس.
// أي SELECT بيتوجّه لاتصال readOnly على قاعدة الأوبس؛ أي كتابة تفضل على قاعدة الداشبورد المحلية.
// التوجيه يتم فقط إن كانت كل الجداول في الاستعلام موجودة في قاعدة الأوبس وليست من جدول محلي.
const OPS_DB = process.env.OPS_DB || '/home/u203575446/ops-data/app.db';   // 2026-12-14 (قرار محمد عبر main): قاعدة الشغل الحقيقي = قاعدة برود، قراءة وكتابة   // 2026-12-14 (أمر main): قاعدة الأوبس جوه الداشبورد
// ROUTE_20261214 (أمر main): اتصالان، وكل جدول يُقرأ ويُكتب من نفس الاتصال. لا دمج صفوف ولا مسح.
let _ops = null;
// 2026-12-14 (قرار محمد عبر main): الداشبورد مستقل — لا اتصال بقاعدة خارجية. كل القراءة والكتابة على قاعدته المحلية.
// 2026-12-22 (أمر محمد 222124503 عبر main): المقبض ده كان بيتفتح قراءة وكتابة على قاعدة جوه شجرة برود
// بمتغير بيئة واحد ومن غير حارس. القاعدة اللي مش بتتكتب (الراوتينج _connFor مش متنادى من أي مكان)
// مش أمان — الكود الميت بيحيى. فالاتنين: الحارس قبل الفتح + readOnly دايمًا.
if (process.env.DZ_OPS_EXTERNAL === '1') {
  require('./envguard').assertNotProdWrite(OPS_DB);   // بره try: خطأ الحارس لازم يوقف العملية، مش يتحوّل لـ_ops=null في صمت
  try { _ops = new DatabaseSync(OPS_DB, { readOnly: true }); _ops.exec('PRAGMA busy_timeout=5000;'); } catch (e) { _ops = null; try { require('./procsafe').note('ops_db_open_failed', e, { where: 'db.js:OPS_DB', path: String(OPS_DB) }); } catch (x) { try { console.error('db.js: فتح قاعدة الأوبس فشل — ' + ((e && e.message) || e)); } catch (y) { } } }
}
const _opsTables = new Set();
if (_ops) { try { for (const r of _ops.prepare("SELECT name FROM sqlite_master WHERE type IN ('table','view')").all()) _opsTables.add(String(r.name).toLowerCase()); } catch (e) {} }
const LOCAL_TABLES = new Set(['documents','doc_text','decisions','dash_sample','agent_notifications','rate_hits','proj_tasks','dept_owners','hq_grants','document_access','guide_events','task','task_assign','document_variants','document_fields','document_suggestions','document_favorites','document_sections','docstore_tokens','room_files','instinct_files','sessions','settings','users','saved_filters','user_prefs','secrets','audit_log','login_blocks','push_subs','registered_devices','agent_alias','demo_hidden','nlog','site_events','auto_rules','test_row_marks','_trm','sqlite_master','sqlite_sequence','doc_point','doc_decision','docs','trusted_devices','webauthn_creds','webauthn_chal','admin_login_log','blocked_devices','login_otp','registered_devices','device_platforms','device_locs','notif_prefs','push_keys','push_subs','push_tokens','demo_pref','test_creds','vault_gate_sessions','drv_sessions','drv_session_alerts']);
const _rawPrep = db.prepare.bind(db);
// 2026-12-15 (أمر main): أي نسخة قاعدة على القرص لازم 0600، ومجلدها 0700
function secureDbFile(f) { try { require('fs').chmodSync(String(f), 0o600); } catch (e) { } return f; }
function secureDir(d) { try { require('fs').mkdirSync(String(d), { recursive: true, mode: 0o700 }); require('fs').chmodSync(String(d), 0o700); } catch (e) { } return d; }
// 2026-12-15 (فحص أمان — جولة 3): هوية الصف في اللقطة من عمود المفتاح الحقيقي (PRAGMA)، لا افتراض code/id
const _pkCache = new Map();
function _pkOf(tbl) {
  const t = String(tbl || '').replace(/"/g, '');
  if (_pkCache.has(t)) return _pkCache.get(t);
  let pk = null;
  try { const cols = _rawPrep('PRAGMA table_info("' + t + '")').all(); const p = cols.filter(function (c) { return Number(c.pk) > 0; }).sort(function (a, b) { return Number(a.pk) - Number(b.pk); })[0]; if (p) pk = p.name; } catch (e) { }
  _pkCache.set(t, pk);
  return pk;
}
function _rowKey(tbl, r) {
  if (!r) return '';
  const pk = _pkOf(tbl);
  if (pk && r[pk] != null) return String(r[pk]);
  if (r.code != null) return String(r.code);
  if (r.id != null) return String(r.id);
  if (r.rowid != null) return String(r.rowid);
  return '';
}
function _tablesIn(sql) { const out = []; const re = /\b(?:from|join|into|update)\s+"?([A-Za-z_][A-Za-z0-9_]*)"?/gi; let m; while ((m = re.exec(sql))) out.push(m[1].toLowerCase()); return out; }
const _routeUnknown = new Set();
function _connFor(sql) {
  if (!_ops || !_opsTables.size) return null;
  const ts = _tablesIn(sql);
  if (!ts.length) return null;
  const main = ts[0];   // 2026-12-14: القرار بالجدول الأساسي (أول FROM/INTO/UPDATE) لا بأي جدول في الاستعلام
  if (LOCAL_TABLES.has(main)) return null;
  if (_opsTables.has(main)) return _ops;
  _routeUnknown.add(main);
  return null;
}
// 2026-12-15 (فحص أمان): الحذف الكامل للجدول قرار واعي — لازم يعدي من هنا باسم سبب، وبياخد لقطة.
// 2026-12-15 (فحص أمان — الجولة الثانية): الحارس ليس داخل try، والـregex يغطي الفاصلة المنقوطة،
// وأي DELETE داخل exec يُغطى، واللقطة تُقسَّم دفعات حتى آخر صف (لا سقف).
const DEL_RE = /^\s*DELETE\s+FROM\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\s*(WHERE[\s\S]*?)?\s*;?\s*$/i;
function _snapAll(tbl, where, args, src, reason) {
  const AL2 = require('./actionlog');
  let off = 0, total = 0;
  const CH = 2000;
  for (;;) {
    let rows = [];
    try { rows = _rawPrep('SELECT * FROM "' + tbl + '"' + (where ? ' ' + where : '') + ' LIMIT ' + CH + ' OFFSET ' + off).all(...(args || [])); } catch (e) { break; }
    if (!rows.length) break;
    for (const r of rows) {
      AL2.snapDeleted(tbl, r, src || 'sql');
      try { AL2.log({ action: 'delete', entity: tbl, entity_id: _rowKey(tbl, r), before: r, detail: String(reason || 'حذف بـSQL مباشر').slice(0, 200), username: ACTOR ? 'agent:' + ACTOR : 'system:' + (src || 'sql'), role: ACTOR ? 'agent' : 'system', surface: 'script', ip: '-', request_id: (src || 'sql') + '-' + tbl + '-' + Date.now().toString(36) }); } catch (e) { }
    }
    total += rows.length; off += rows.length;
    if (rows.length < CH) break;
  }
  return total;
}
function wipeTable(tbl, opts) {
  opts = opts || {};
  const t = String(tbl || '').replace(/"/g, '');
  if (!t) throw new Error('اسم جدول مطلوب');
  const rid = 'wipe-' + t + '-' + Date.now().toString(36);
  const n = _snapAll(t, null, [], 'wipe', opts.reason);
  _rawExec('DELETE FROM "' + t + '"');
  return { table: t, deleted: n, request_id: rid };
}
const _rawExec = db.exec.bind(db);
db.exec = function (sql, opts) {
  const q = String(sql);
  for (const st of q.split(';').map(x => x.trim()).filter(Boolean)) {
    const m = DEL_RE.exec(st);
    if (!m) continue;
    if (!m[2]) {
      if (!(opts && opts.allowFullTable)) throw new Error('حذف كامل للجدول ' + m[1] + ' مرفوض — استخدم D.wipeTable(tbl,{reason}) أو مرّر allowFullTable');
      _snapAll(m[1], null, [], 'exec', 'حذف كامل (allowFullTable)');
    } else {
      _snapAll(m[1], m[2], [], 'exec', 'حذف بـexec');
    }
  }
  return _rawExec(sql);
};
db.prepare = function (sql) {
  const text = String(sql);
  const m = DEL_RE.exec(text);   // الماتش بره أي try — الرفض لازم يوصل
  if (m && !m[2]) throw new Error('حذف كامل للجدول ' + m[1] + ' مرفوض — استخدم D.wipeTable(tbl,{reason})');
  if (m && m[2]) {
    const tbl = m[1], where = m[2];
    const st0 = _rawPrep(text);
    return {
      run: function (...a) { try { _snapAll(tbl, where, a, 'sql', 'حذف بـSQL مباشر'); } catch (e) { } return st0.run(...a); },
      all: (...a) => st0.all(...a), get: (...a) => st0.get(...a), iterate: (...a) => st0.iterate(...a),
    };
  }
  return _rawPrep(text);
};
module.exports._dropSetCache = _dropSetCache;
module.exports.getSettingsCopy = getSettingsCopy;
module.exports.routeUnknown = function () { return Array.from(_routeUnknown).sort(); };
module.exports.routeTables = function (sql) { return _tablesIn(sql); };
module.exports.localTables = function () { return Array.from(LOCAL_TABLES).sort(); };
// SAMPLE_STORE_20261214: مخزن البيانات المقترحة — في قاعدة الداشبورد المحلية، لا في قاعدة الأوبس.
// بتظهر بس على شاشة عدد صفوفها الحقيقي صفر، وبتتحسب وقت العرض.
try { db.exec('CREATE TABLE IF NOT EXISTS dash_sample (entity TEXT PRIMARY KEY, payload TEXT NOT NULL, at TEXT)'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'db.js:924' }); }
module.exports.sampleRows = function (entity) {
  try {
    const r = db.prepare('SELECT payload FROM dash_sample WHERE entity=?').get(String(entity));
    if (!r) return null;
    const a = JSON.parse(r.payload);
    return Array.isArray(a) ? a : null;
  } catch (e) { return null; }
};
require('./marksfilter')(module.exports);
// تاريخ القاهرة (YYYY-MM-DD) — 2026-12-23: تيست uj-quote-withdraw-notify بينادي db.todayISO
module.exports.todayISO = function todayISO() {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
  catch (e) { return new Date().toISOString().slice(0, 10); }
};

module.exports.priceGateStats = priceGateStats;   // 2675: عدّاد المراقبة (كام كتابة كانت هتتقفل وأنهي مسار)
require('./demomode')(module.exports);
// 2026-12-20 (main): جداول مسار الفلوس تُنشأ بالهجرة مع الإقلاع — مش CREATE يدوي وقت الحاجة.
// قفل حق صاحب العربية (owner_payables) وحجز العمولة (commission_holds): لو فشلوا، الإقلاع يفشل.
try { require('./ownerlock').ensure(); require('./commissionhold').ensure(); }
catch (e) { console.error('MIGRATION FAILED owner_payables/commission_holds: ' + e.message); throw e; }
// PAY-LEDGER-LINK (١ يناير ٢٠٢٧): ربط ثابت بين دفعة bol_payments وقيدها في الليدجر (source_ref = 'PAY:<id>').
//   البوابة كانت بتجمع قيود الليدجر وbol_payments فبتعدّ الدفعة مرتين. إضافة عمود فقط، محكومة بـPRAGMA.
try { if (!db.prepare('PRAGMA table_info(ledger)').all().some((c) => c.name === 'source_ref')) db.exec('ALTER TABLE ledger ADD COLUMN source_ref TEXT'); } catch (e) { }
// 2026-12-19 (أمر main): فرق الأعمدة بين schema.sql وdb.js — 37 جدول، 314 عمود. إضافة فقط، محكومة بـPRAGMA table_info.
// السبب: db.js بيبني 72 جدول من 409، فقاعدة جديدة بتطلع ناقصة أعمدة الكود بيلبس فيها (users 36 · trucks 23 · supplier_quotes 21).
try {
  const _COLS37 = [  [   "agents",   [    [     "license_no",     "TEXT"    ],    [     "license_issue",     "TEXT"    ],    [     "license_exp",     "TEXT"    ],    [     "own_party",     "TEXT"    ],    [     "name_ar",     "TEXT"    ],    [     "name_en",     "TEXT"    ],    [     "is_test",     "TEXT"    ]   ]  ],  [   "alerts",   [    [     "at",     "TEXT"    ],    [     "kind",     "TEXT"    ],    [     "entity",     "TEXT"    ],    [     "code",     "TEXT"    ],    [     "field",     "TEXT"    ],    [     "before",     "TEXT"    ],    [     "after",     "TEXT"    ],    [     "task_ref",     "TEXT"    ],    [     "reason",     "TEXT"    ],    [     "actor",     "TEXT"    ],    [     "executor",     "TEXT"    ],    [     "sent",     "TEXT"    ],    [     "sent_at",     "TEXT"    ]   ]  ],  [   "attachments",   [    [     "expiry",     "TEXT"    ],    [     "review",     "TEXT"    ],    [     "review_by",     "TEXT"    ],    [     "review_at",     "TEXT"    ],    [     "review_note",     "TEXT"    ],    [     "source",     "TEXT"    ],    [     "shot_at",     "TEXT"    ],    [     "lat",     "TEXT"    ],    [     "lng",     "TEXT"    ],    [     "sha256",     "TEXT"    ]   ]  ],  [   "audit",   [    [     "ip",     "TEXT"    ]   ]  ],  [   "cargo_types",   [    [     "ins_rate",     "TEXT"    ]   ]  ],  [   "custody",   [    [     "is_test",     "TEXT"    ]   ]  ],  [   "dash_sample",   [    [     "payload",     "TEXT"    ],    [     "at",     "TEXT"    ]   ]  ],  [   "drivers",   [    [     "is_test",     "TEXT"    ],    [     "user_id",     "TEXT"    ],    [     "driver_code",     "TEXT"    ],    [     "display_handle",     "TEXT"    ],    [     "is_archived",     "TEXT"    ],    [     "face_ref_note",     "TEXT"    ],    [     "id_is_placeholder",     "TEXT"    ],    [     "national_id_suggested",     "TEXT"    ]   ]  ],  [   "edit_approvals",   [    [     "at",     "TEXT"    ],    [     "entity",     "TEXT"    ],    [     "code",     "TEXT"    ],    [     "user",     "TEXT"    ],    [     "task_ref",     "TEXT"    ],    [     "patch_json",     "TEXT"    ],    [     "fields",     "TEXT"    ],    [     "status",     "TEXT"    ],    [     "approved_by",     "TEXT"    ],    [     "approved_at",     "TEXT"    ],    [     "reason",     "TEXT"    ]   ]  ],  [   "employees",   [    [     "manager_code",     "TEXT"    ],    [     "dept",     "TEXT"    ],    [     "national_id",     "TEXT"    ],    [     "id_is_placeholder",     "TEXT"    ],    [     "name_ar",     "TEXT"    ],    [     "name_en",     "TEXT"    ]   ]  ],  [   "expenses",   [    [     "is_test",     "TEXT"    ]   ]  ],  [   "guide_steps",   [    [     "title_en",     "TEXT"    ],    [     "body_en",     "TEXT"    ]   ]  ],  [   "interactions",   [    [     "is_test",     "TEXT"    ]   ]  ],  [   "intl_rates",   [    [     "amount_min",     "TEXT"    ],    [     "amount_max",     "TEXT"    ],    [     "detention_per_day_amount",     "TEXT"    ],    [     "detention_per_day_currency",     "TEXT"    ]   ]  ],  [   "leads",   [    [     "is_archived",     "TEXT"    ],    [     "is_dup",     "TEXT"    ],    [     "dup_of",     "TEXT"    ]   ]  ],  [   "ledger",   [    [     "is_test",     "TEXT"    ]   ]  ],  [   "license_docs_map",   [    [     "truck",     "TEXT"    ],    [     "attachment_id",     "TEXT"    ],    [     "at",     "TEXT"    ],    [     "by",     "TEXT"    ]   ]  ],  [   "notifications",   [    [     "kind",     "TEXT"    ],    [     "ref_type",     "TEXT"    ],    [     "ref_code",     "TEXT"    ],    [     "title_en",     "TEXT"    ],    [     "body_en",     "TEXT"    ]   ]  ],  [   "offers",   [    [     "is_test",     "TEXT"    ],    [     "excl_items",     "TEXT"    ],    [     "missing_data",     "TEXT"    ],    [     "cargo_w",     "TEXT"    ],    [     "cargo_h",     "TEXT"    ],    [     "cargo_overhang",     "TEXT"    ],    [     "custody_amount",     "TEXT"    ],    [     "settle_amount",     "TEXT"    ],    [     "pay_notes",     "TEXT"    ],    [     "expense_bearer",     "TEXT"    ],    [     "is_archived",     "TEXT"    ],    [     "ops_claimed_at",     "TEXT"    ],    [     "cargo_pack",     "TEXT"    ],    [     "ins_premium",     "TEXT"    ],    [     "liability_cap",     "TEXT"    ],    [     "pay_terms_requested",     "TEXT"    ]   ]  ],  [   "operations",   [    [     "waybill_status",     "TEXT"    ],    [     "driver_wage",     "REAL"    ],    [     "loading_fee",     "REAL"    ],    [     "unloading_fee",     "REAL"    ],    [     "loading_detention",     "REAL"    ],    [     "unloading_detention",     "REAL"    ],    [     "component_bearers",     "TEXT"    ],    [     "loading_fee_bearer",     "TEXT"    ],    [     "unloading_fee_bearer",     "TEXT"    ],    [     "loading_detention_bearer",     "TEXT"    ],    [     "unloading_detention_bearer",     "TEXT"    ],    [     "waybill_status",     "TEXT"    ],    [     "channel",     "TEXT"    ],    [     "receiver_name",     "TEXT"    ],    [     "receiver_phone",     "TEXT"    ],    [     "receiver_contact",     "TEXT"    ],    [     "owner_ok",     "TEXT"    ],    [     "owner_ok_at",     "TEXT"    ],    [     "owner_ok_by",     "TEXT"    ],    [     "owner_ok_note",     "TEXT"    ],    [     "driver_ok",     "TEXT"    ],    [     "driver_ok_at",     "TEXT"    ],    [     "driver_ok_by",     "TEXT"    ],    [     "driver_ok_note",     "TEXT"    ],    [     "client_ok_by",     "TEXT"    ],    [     "is_archived",     "TEXT"    ],    [     "weigh_state",     "TEXT"    ],    [     "weigh_client",     "TEXT"    ],    [     "weigh_ops",     "TEXT"    ],    [     "settle_client_note",     "TEXT"    ],    [     "load_units",     "TEXT"    ],    [     "unload_units",     "TEXT"    ],    [     "weigh_basis",     "TEXT"    ],    [     "load_arrived_at",     "TEXT"    ],    [     "load_arrived_lat",     "TEXT"    ],    [     "load_arrived_lng",     "TEXT"    ],    [     "load_done_at",     "TEXT"    ],    [     "trip_scope",     "TEXT"    ],    [     "vat_base_mode",     "TEXT"    ],    [     "closed_by",     "TEXT"    ],    [     "closed_at",     "TEXT"    ],    [     "proof_doc_id",     "TEXT"    ],    [     "proof_by_role",     "TEXT"    ],    [     "proof_at",     "TEXT"    ],    [     "proof_source",     "TEXT"    ],    [     "dispute_open",     "TEXT"    ],    [     "dispute_deadline",     "TEXT"    ],    [     "priced_by",     "TEXT"    ],    [     "agreed_rate_id",     "TEXT"    ],    [     "stops",     "TEXT"    ],    [     "container_no",     "TEXT"    ],    [     "container_type",     "TEXT"    ],    [     "container_weight",     "TEXT"    ],    [     "dwell_json",     "TEXT"    ],    [     "dwell_state",     "TEXT"    ],    [     "dwell_delta_min",     "TEXT"    ],    [     "dwell_flagged",     "TEXT"    ],    [     "dwell_fee",     "TEXT"    ],    [     "dwell_calc",     "TEXT"    ],    [     "dwell_discount_egp",     "TEXT"    ],    [     "dwell_discount_pct",     "TEXT"    ],    [     "dwell_discount_reason",     "TEXT"    ],    [     "dwell_discount_by",     "TEXT"    ],    [     "dwell_discount_at",     "TEXT"    ],    [     "declared_value",     "TEXT"    ],    [     "insurance",     "TEXT"    ],    [     "waiver_signed",     "TEXT"    ],    [     "waiver_by",     "TEXT"    ],    [     "waiver_doc",     "TEXT"    ],    [     "cargo_condition_loading",     "TEXT"    ],    [     "cargo_condition_loading_note",     "TEXT"    ],    [     "cargo_condition_loading_at",     "TEXT"    ],    [     "cargo_condition_loading_by",     "TEXT"    ],    [     "cargo_condition_delivery",     "TEXT"    ],    [     "cargo_condition_delivery_note",     "TEXT"    ],    [     "cargo_condition_delivery_at",     "TEXT"    ],    [     "cargo_condition_delivery_by",     "TEXT"    ],    [     "receiver_address",     "TEXT"    ],    [     "waiver_approved_by",     "TEXT"    ],    [     "waiver_note",     "TEXT"    ],    [     "stage_events_on",     "TEXT"    ],    [     "stage_review_reason",     "TEXT"    ],    [     "stage_review_at",     "TEXT"    ],    [     "stage_review_notified_at",     "TEXT"    ],    [     "weigh_tol_frozen_at",     "TEXT"    ],    [     "weigh_tol_frozen_by",     "TEXT"    ],    [     "weigh_tol_started_by",     "TEXT"    ],    [     "stage_review_stage",     "TEXT"    ],    [     "stage_override_stages",     "TEXT"    ],    [     "stage_override_at",     "TEXT"    ],    [     "load_started_at",     "TEXT"    ],    [     "unload_arrived_at",     "TEXT"    ],    [     "unload_started_at",     "TEXT"    ],    [     "unload_done_at",     "TEXT"    ],    [     "moving_to_load_at",     "TEXT"    ],    [     "ops_emp",     "TEXT"    ],    [     "trailer_plate",     "TEXT"    ],
    [     "agreed_price",     "REAL"    ]   ]  ],  [   "parties",   [    [     "is_test",     "TEXT"    ],    [     "social",     "TEXT"    ],    [     "telegram_chat_id",     "TEXT"    ],    [     "is_archived",     "TEXT"    ],    [     "owner_class",     "TEXT"    ],    [     "needs_review",     "TEXT"    ]   ]  ],  [   "places",   [    [     "det_profile",     "TEXT"    ],    [     "country",     "TEXT"    ],    [     "is_test",     "TEXT"    ],    [     "name_en",     "TEXT"    ]   ]  ],  [   "price_log",   [    [     "currency",     "TEXT"    ],    [     "truck",     "TEXT"    ]   ]  ],  [   "projects",   [    [     "client",     "TEXT"    ]   ]  ],  [   "pw_audit",   [    [     "at",     "TEXT"    ],    [     "pid",     "TEXT"    ],    [     "ip",     "TEXT"    ],    [     "user_id",     "TEXT"    ],    [     "username",     "TEXT"    ],    [     "old_prefix",     "TEXT"    ],    [     "new_prefix",     "TEXT"    ],    [     "salt_changed",     "TEXT"    ],    [     "src",     "TEXT"    ]   ]  ],  [   "rent_bills",   [    [     "is_test",     "TEXT"    ]   ]  ],  [   "sessions",   [    [     "did",     "TEXT"    ],    [     "ua",     "TEXT"    ],    [     "ip",     "TEXT"    ],    [     "created",     "TEXT"    ],    [     "last_seen",     "TEXT"    ],    [     "demo",     "TEXT"    ],    [     "active_party",     "TEXT"    ],    [     "active_role",     "TEXT"    ]   ]  ],  [   "signup_docs",   [    [     "optional",     "TEXT"    ]   ]  ],  [   "signup_requests",   [    [     "status",     "TEXT"    ]   ]  ],  [   "signups",   [    [     "agent",     "TEXT"    ],    [     "is_test",     "TEXT"    ],    [     "marketing_ok",     "TEXT"    ],    [     "marketing_at",     "TEXT"    ],    [     "client_class",     "TEXT"    ],    [     "src_channel",     "TEXT"    ],    [     "referrer",     "TEXT"    ],    [     "utm",     "TEXT"    ],    [     "heard_from",     "TEXT"    ],    [     "supplier_class",     "TEXT"    ],    [     "email",     "TEXT"    ],    [     "no_account",     "TEXT"    ], [ "national_id", "TEXT" ]   /* UJ-SIGNUP-NID: مكتوب في INSERT بتاع onboard.js:81 من غير أي CREATE/ALTER — تسجيل أي حساب جديد كان بيرمي ٥٠٠ */ ]  ],  [   "supplier_change_requests",   [    [     "decision_note",     "TEXT"    ],    [     "settle_required",     "TEXT"    ],    [     "settle_snapshot",     "TEXT"    ],    [     "settle_id",     "TEXT"    ],    [     "settled_at",     "TEXT"    ]   ]  ],  [   "supplier_quotes",   [    [     "client_price",     "TEXT"    ],    [     "commission_pct",     "TEXT"    ],    [     "take",     "TEXT"    ],    [     "accepted_at",     "TEXT"    ],    [     "accepted_via",     "TEXT"    ],    [     "cancel_until",     "TEXT"    ],    [     "withdrawn_at",     "TEXT"    ],    [     "withdraw_note",     "TEXT"    ],    [     "client_notified_at",     "TEXT"    ],    [     "client_notified_by",     "TEXT"    ],    [     "target",     "TEXT"    ],    [     "target_at",     "TEXT"    ],    [     "target_by",     "TEXT"    ],    [     "agreed",     "TEXT"    ],    [     "confirm_at",     "TEXT"    ],    [     "confirm_by",     "TEXT"    ],    [     "lapsed_at",     "TEXT"    ],    [     "valid_until",     "TEXT"    ],    [     "client_counter",     "TEXT"    ],    [     "counter_at",     "TEXT"    ],    [     "client_remind_at",     "TEXT"    ]   ]  ],  [   "track_links",   [    [     "wtoken",     "TEXT"    ]   ]  ],  [   "track_points",   [    [     "unverified",     "TEXT"    ]   ]  ],  [   "trailers",   [    [     "is_test",     "TEXT"    ],    [     "insurance_amount_egp",     "TEXT"    ],    [     "insurance_cover_egp",     "TEXT"    ],    [     "insurance_doc_id",     "TEXT"    ]   ]  ],  [   "trucks",   [    [     "is_test",     "TEXT"    ],    [     "agent",     "TEXT"    ],    [     "owner_phone",     "TEXT"    ],    [     "owner_name",     "TEXT"    ],    [     "expense_cap",     "TEXT"    ],    [     "is_archived",     "TEXT"    ],    [     "empty_weight_ton",     "TEXT"    ],    [     "rated_capacity_ton",     "TEXT"    ],    [     "needs_review",     "TEXT"    ],    [     "head_exp_source",     "TEXT"    ],    [     "license_entered_by",     "TEXT"    ],    [     "license_entered_at",     "TEXT"    ],    [     "license_source",     "TEXT"    ],    [     "license_approved_by",     "TEXT"    ],    [     "license_approved_at",     "TEXT"    ],    [     "license_drive_file_id",     "TEXT"    ],    [     "license_exp",     "TEXT"    ],    [     "insurance_doc_id",     "TEXT"    ],    [     "driver_photo_state",     "TEXT"    ],    [     "driver_photo_note",     "TEXT"    ],    [     "insurance_amount_egp",     "TEXT"    ],    [     "insurance_cover_egp",     "TEXT"    ],    [     "supplier_name_en",     "TEXT"    ]   ]  ],  [   "users",   [    [     "totp_secret",     "TEXT"    ],    [     "totp_enabled",     "TEXT"    ],    [     "totp_recovery",     "TEXT"    ],    [     "totp_last",     "TEXT"    ],    [     "party",     "TEXT"    ],    [     "perms",     "TEXT"    ],    [     "must_change",     "TEXT"    ],    [     "last_login",     "TEXT"    ],    [     "phone",     "TEXT"    ],    [     "email",     "TEXT"    ],    [     "google_sub",     "TEXT"    ],    [     "prefs",     "TEXT"    ],    [     "hr_officer",     "TEXT"    ],    [     "twofa_grace",     "TEXT"    ],    [     "review_account",     "TEXT"    ],    [     "twofa_off_at",     "TEXT"    ],    [     "twofa_off_by",     "TEXT"    ],    [     "twofa_off_reason",     "TEXT"    ],    [     "phone_verified",     "TEXT"    ],    [     "pv_grace",     "TEXT"    ],    [     "person_code",     "TEXT"    ],    [     "extra_roles",     "TEXT"    ],    [     "email_verified",     "TEXT"    ],    [     "twofa_grace_by",     "TEXT"    ],    [     "is_archived",     "TEXT"    ],    [     "closed_at",     "TEXT"    ],    [     "anonymized_at",     "TEXT"    ],    [     "is_super",     "TEXT"    ],    [     "my_code",     "TEXT"    ],    [     "ref_code",     "TEXT"    ],    [     "referrer_user",     "TEXT"    ],    [     "updated_at",     "TEXT"    ],    [     "updated_by",     "TEXT"    ],    [     "is_test",     "TEXT"    ],    [     "twofa_enroll_required",     "TEXT"    ],    [     "twofa_enroll_set_at",     "TEXT"    ]   ]  ] ];
  const _hasT = (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
  let _added = 0;
  for (const [t, cols] of _COLS37) {
    if (!_hasT(t)) continue;
    const have = new Set(db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
    for (const [name, type, def] of cols) {
      if (have.has(name)) continue;
      db.exec('ALTER TABLE "' + t + '" ADD COLUMN "' + name + '" ' + type + (def !== undefined ? ' DEFAULT ' + def : ''));
      have.add(name); _added++;
    }
  }
  if (_added && process.env.DZ_SCHEMA_VERBOSE === '1') console.log('db.js: أعمدة schema.sql المضافة = ' + _added);
  try { ensureTestColumns(); } catch (e) { }   // FND-02: الأقساط والمشاريع بتتعمل في الـmigration دي بعد أول نداء
} catch (e) { console.error('db.js: فرق أعمدة schema.sql فشل — ' + (e && e.message)); }

// 2026-12-24 (قرار main): ١١ عمود موجودين على برود ومش في الجيت — الكود بيستخدمهم ومفيش ALTER بيضيفهم،
// يعني فرع النشرة مش قادر يطلع نسخة من برود من الصفر. المصدر: فرق مخطط برود/التيست (shared-table-prod-only-columns-20261224.csv).
// idempotent: IF NOT EXISTS بالفحص على PRAGMA، مفيش DROP ولا إعادة تسمية. الـ٣ اليتيمة (tasks.sheet_name/sheet_tab/sheet_url) مستثناة بقرار main.
try {
  const _COLS1224 = [
    ['client_credits', [['created_by', 'TEXT'], ['refund_state', 'TEXT', "'رصيد'"], ['remaining', 'REAL', '0'], ['source_ref', 'TEXT']]],
    ['followups', [['escalated_at', 'TEXT'], ['reminded_at', 'TEXT']]],
    ['tasks', [['sheet_item_no', 'TEXT'], ['assignee_type', 'TEXT'], ['expected_proof', 'TEXT'], ['plan_steps', 'TEXT'], ['proof_location', 'TEXT']]],
    ['company_docs', [['attachment_id', 'INTEGER'], ['created_at', 'TEXT'], ['created_by', 'TEXT'], ['issue', 'TEXT'], ['owner_name', 'TEXT'], ['category', 'TEXT'], ['note', 'TEXT'], ['updated_at', 'TEXT'], ['updated_by', 'TEXT']]],
  ];
  let _added1224 = 0;
  for (const [t, cols] of _COLS1224) {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t)) continue;
    const have = new Set(db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
    for (const [name, type, def] of cols) {
      if (have.has(name)) continue;
      db.exec('ALTER TABLE "' + t + '" ADD COLUMN "' + name + '" ' + type + (def !== undefined ? ' DEFAULT ' + def : ''));
      have.add(name); _added1224++;
    }
  }
  if (_added1224 && process.env.DZ_SCHEMA_VERBOSE === '1') console.log('db.js: أعمدة فرق برود ٢٤ ديسمبر = ' + _added1224);
} catch (e) { console.error('db.js: فرق أعمدة برود ٢٤ ديسمبر فشل — ' + (e && e.message)); }

// 2026-12-22 (قرار محمد 222136154 — شرط أول): تعبئة task.agreed من title عند الإقلاع.
// النداء هنا بعد module.exports عشان الدايرة مع taskplan.js تتكسر (taskplan بياخد ./db في الآخر).
// السطر نفسه اتنقل لـtaskplan.js عشان db.js ملف CRITICAL في schemaguard وميظهرش فيه «UPDATE task SET».
try { require('./taskplan').bootBackfill(); } catch (e) { console.error('db.js: taskplan bootBackfill — ' + (e && e.message)); }

  // 2026-12-23 (بند TRUCKS-TRAILER-PLATE-COLUMN-MISSING): trucks.trailer_plate بيُقرا في 4 مواضع
  // (db.js:357 · assist.js:31 · links.js:361 · portal.js:388) ومش موجود في أي تعريف ولا ALTER — فشل صامت.
  // 2026-12-25 (أمر main): العدّاد هنا كان بيزوّد _added اللي معرّفة في بلوك تاني ⇒ بعد ما الـALTER
  // بينجح بيرمي ReferenceError ويتاكل في catch، فيطبع «_added is not defined» في كل بوت والعدّاد ينقص.
  let _addedTp = 0;
  try { const _th = new Set(db.prepare('PRAGMA table_info("trucks")').all().map((r) => r.name)); if (_th.size && !_th.has('trailer_plate')) { db.exec('ALTER TABLE "trucks" ADD COLUMN "trailer_plate" TEXT'); _addedTp++; } } catch (e) { console.error('db.js: trucks.trailer_plate — ' + (e && e.message)); }
  if (_addedTp && process.env.DZ_SCHEMA_VERBOSE === '1') console.log('db.js: أعمدة trucks.trailer_plate المضافة = ' + _addedTp);
  // CLIENT-DOC-TYPES (٢٩ ديسمبر ٢٠٢٦): تواريخ المستند ومين رفعه وحالة المراجعة على جدول attachments.
  //   إضافة أعمدة بس — مفيش صف بيتغيّر ومفيش بيانات بتتشال.
  try {
    const _att = new Set(db.prepare('PRAGMA table_info("attachments")').all().map((r) => r.name));
    for (const col of ['issued_at TEXT', 'expires_at TEXT', 'uploaded_by TEXT', 'review_state TEXT']) {
      if (_att.size && !_att.has(col.split(' ')[0])) { try { db.exec('ALTER TABLE attachments ADD COLUMN ' + col); } catch (e) { } }
    }
  } catch (e) { }

// ---------------------------------------------------------------------------
// EDIT-REASON-ONE-GATE (أمر main ١ يناير ٢٠٢٧): بوابة واحدة لسبب التعديل المالي.
//   كان في ٣ نسخ متفرقة بحدود مختلفة (حرف واحد في تعديل المبالغ · ٥ حروف في تعديل سعر النقلة ·
//   ١٠ حروف في الخصم تحت القاع) ورسائل مختلفة — فاللي بيمنع في شاشة مش بيمنع في التانية.
//   دلوقتي: db.requireEditReason، وكل موضع بيحدد الحد والرسالة بس. الافتراضي ٥ حروف (كان ١ في
//   تعديل المبالغ — التشديد مقصود: سبب بحرف واحد مش سبب، ومحمد بيسأل «ليه الرقم اتغيّر»).
function requireEditReason(st, opts) {
  const o = opts || {};
  const min = o.min != null ? +o.min : 5;
  const raw = st && (st.reason != null ? st.reason : st.why);
  const why = String(raw == null ? '' : raw).trim();
  if (why.length >= min) return why;
  const err = new Error(o.message || ('التعديل المالي محتاج سبب مكتوب (' + min + ' حروف على الأقل) — السبب بيتسجل في سجل التعديل.'));
  err.status = 400; err.code = o.code || 'EDIT_REASON_REQUIRED';
  err.extra = Object.assign({ need_reason: true, min: min }, o.extra || {});
  throw err;
}
module.exports.requireEditReason = requireEditReason;

// VAT-RATE-ONE-SOURCE (٢ يناير ٢٠٢٧): الترحيل بيزرع ٠٫١٤ في الإعدادات مرة واحدة عند فتح القاعدة —
//   كل فاتورة كانت بتطلع ١٤٪ تفضل ١٤٪، ومفيش فاتورة تتوقف. بعد كده النسبة مصدرها الإعدادات بس.
try { require('./vatrate').seed(); } catch (e) { }
