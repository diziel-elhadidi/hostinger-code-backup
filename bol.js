'use strict';
// bol.js — البوليصة الإلكترونية (e-BOL) لديزل. ملف جديد بالكامل، لا يعدّل أي موديول قائم.
// يتربط بالسيرفر عبر بلوك تفويض في server.js: /api/bol/* ← هذا الملف.
// التخزين: نفس قاعدة app.db (WAL) بجداول مستقلة bols / bol_versions / bol_signatures / bol_counters.
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const db = new DatabaseSync(path.join(DATA_DIR, 'app.db'));
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
const INS = require('./insure');   // بند 525: سطر تأمين الناقل (شركة · رقم وثيقة · سارية حتى)
const RD = require('./ratedefaults');   // مصدر واحد لنسبة الضريبة — مفيش ٠٫١٤ مكتوب في الملف ده
const D = require('./db');   // 2026-12-11: كتلة TEST-FILTER استخدمت D.noTest من غير ما تعرّف D — ده سبب الـ500 في /api/bol/issue
const BT = require('./bolterms');

// SILENT-READ-LOUD (٣١ ديسمبر ٢٠٢٦ — أمر main): البوليصة مستند قانوني بيخرج للمستلم.
// فشل قراءة الضريبي/السجل التجاري أو فشل الحساب كان بيتبلع في catch فاضي، فالبوليصة تطبع
// ناقصة أو بأرقام خام ومحدش يعرف. بقى: يتسجل `swallowed_read` في api-errors.log، والإصدار يتوقف.
const _bolReadNote = (where, e) => { try { require('./procsafe').note('swallowed_read', e, { where: String(where) }); } catch (e2) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:19' }); } };
const _mustRead = (where, fn, Err) => {
  try { return fn(); }
  catch (e) {
    _bolReadNote(where, e);
    const E = Err || Error;
    const err = new E('تعذر إصدار البوليصة (' + where + '): ' + ((e && e.message) || e));
    err.status = 500; err.code = 'BOL_READ_FAILED'; err.where = String(where);
    throw err;
  }
};

// ٣١ ديسمبر ٢٠٢٦ (قاعدة محمد): نص جزاء التأخير المطبوع على العقد بيتقرا من الإعدادات، مش نص مكتوب —
//   لو محمد غيّر النسبة النص لازم يتغيّر معاها. الدالة في نطاق الملف عشان تتنادى من أي TERMS block.
function _lateText() {
  // النص بيتحسب وقت تحميل الملف (كتلة TERMS)، فلو الإعداد مش مسجّل بنقرا البذرة الرسمية من
  // meta.DEFAULT_SETTINGS بدل ما نكسر تحميل bol.js. الرفض الصريح مكانه latepenalty.calc (مسار الفلوس).
  let c = null;
  try { c = require('./latepenalty').cfg(); } catch (e) { try { c = require('./meta').DEFAULT_SETTINGS.late_delivery || null; } catch (x) { c = null; } }
  if (!c) return 'جزاء التأخير عن ميعاد التسليم — راجع إعدادات settings.late_delivery.';
  const num = (n) => { const t = String(n); return t.endsWith('.0') ? t.slice(0, -2) : t; };
  return 'جزاء التأخير عن ميعاد التسليم ' + num(c.pct_per_day) + '٪ من النولون عن كل يوم، وبحد أقصى ' + num(c.cap_pct) + '٪ من النولون.';
}

// 2026-12-07 (قرار المالك): حقول المستلم على النقلة — اسم / تليفون / الصفة (مسؤول). البوليصة بتطبعها في «تسليم البضاعة».
function migrateReceiverCols() {
  // 2026-12-15 (مواصفة التأمين): أعمدة إضافة فقط — NULL على كل الصفوف القديمة، لا تعبئة تقديرية
  for (const c of ['declared_value REAL', 'insurance TEXT', 'waiver_signed TEXT', 'waiver_by TEXT', 'waiver_doc TEXT', 'waiver_approved_by TEXT', 'waiver_note TEXT', 'receiver_address TEXT']) {
    try { db.exec('ALTER TABLE operations ADD COLUMN ' + c); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:35' });}
  }
  for (const c of ['receiver_name TEXT', 'receiver_phone TEXT', 'receiver_contact TEXT']) {
    try { db.exec('ALTER TABLE operations ADD COLUMN ' + c); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:38' });}
  }
}

function migrateOfferCols() {
  // BOL-RECEIVER-FIELDS-EMPTY (٢٩ ديسمبر ٢٠٢٦): عنوان المستلم مكنش ليه حقل على العرض أصلًا
  for (const c of ['cargo_pack TEXT', 'ins_premium REAL', 'liability_cap REAL', 'receiver_address TEXT']) { try { db.exec('ALTER TABLE offers ADD COLUMN ' + c); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:44' });} }
}

// 2026-12-15: معدل تأمين لكل نوع بضاعة (إضافة فقط)
function migrateCargoTypeCols() {
  try { db.exec('ALTER TABLE cargo_types ADD COLUMN ins_rate REAL'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:49' });}
}

function migrate() {
  db.exec(`
  CREATE TABLE IF NOT EXISTS bols (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bol_no TEXT UNIQUE NOT NULL,          -- DZL-YYYY-NNNNNN
    seal_no TEXT UNIQUE NOT NULL,         -- S-NNNNNN
    verify_code TEXT UNIQUE NOT NULL,     -- XXXX-XXXX
    op_code TEXT NOT NULL,                -- كود النقلة OP-...
    wo_code TEXT,                         -- أمر الشغل WO-...
    version INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'valid', -- valid | superseded | canceled
    snapshot TEXT NOT NULL,               -- JSON: كل حقول البوليصة وقت الإصدار (٧ أقسام)
    lawyer_draft INTEGER NOT NULL DEFAULT 1, -- بانر مسودة المحامي: 1 ظاهر
    issued_by TEXT NOT NULL,
    issued_at TEXT NOT NULL,
    is_test INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS bol_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bol_id INTEGER NOT NULL REFERENCES bols(id),
    version INTEGER NOT NULL,
    change_note TEXT NOT NULL,            -- وصف التغيير: «تصاريح 0 ← 500»
    changed_by TEXT NOT NULL,
    changed_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS bol_signatures (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bol_id INTEGER NOT NULL REFERENCES bols(id),
    version INTEGER NOT NULL,             -- التوقيع على إصدار بعينه
    role TEXT NOT NULL,                   -- shipper | driver | receiver | delegate (المندوب اختياري)
    signer_name TEXT NOT NULL,
    method TEXT NOT NULL,                 -- email_code | driver_app
    signed_at TEXT NOT NULL,
    UNIQUE(bol_id, version, role)
  );
  CREATE TABLE IF NOT EXISTS bol_counters (
    key TEXT PRIMARY KEY,                 -- bol:YYYY | seal
    val INTEGER NOT NULL
  );`);
}
migrate();
migrateReceiverCols();
migrateOfferCols();
migrateCargoTypeCols();
try { db.exec('ALTER TABLE bol_signatures ADD COLUMN driver_code TEXT'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:96' }); /* العمود موجود بالفعل — ALTER مكرر، مش خطأ */ }
try { db.exec('ALTER TABLE bol_signatures ADD COLUMN signed_by TEXT'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:97' }); /* العمود موجود بالفعل — ALTER مكرر، مش خطأ */ }   // 2026-12-19 (بند 24): مين اللي سجّل التوقيع فعلًا — الاسم المكتوب مش دليل على صاحبه

const now = () => new Date().toISOString();
const pad = (n, w) => String(n).padStart(w, '0');

// DBOL-VERSION-LOG (٢٩ ديسمبر ٢٠٢٦): كل إصدار بيحفظ نسخته الكاملة — الإصدار القديم يفضل مقروء بعد أي تعديل.
// قبل كده bol_versions كان بيحفظ الوصف والمين والوقت بس، فلقطة الإصدار القديم كانت بتضيع.
function ensureVersionSnapshots() {
  try {
    const cols = db.prepare('PRAGMA table_info(bol_versions)').all().map((x) => x.name);
    if (!cols.includes('snapshot')) db.exec('ALTER TABLE bol_versions ADD COLUMN snapshot TEXT');
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:108' }); /* قاعدة قديمة/مقفولة — الكود بيكمل بالوصف بس */ }
}
ensureVersionSnapshots();

// قراءة سجل الإصدارات كامل: كل إصدار بلقطته ومين عدّل وامتى. الإصدار الأحدث الأول.
function versions(id) {
  let rows = [];
  try { rows = db.prepare('SELECT version,change_note,changed_by,changed_at,snapshot FROM bol_versions WHERE bol_id=? ORDER BY version DESC').all(id); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:115' }); rows = []; }
  return rows.map((r) => { let sn = null; try { sn = r.snapshot ? JSON.parse(r.snapshot) : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:116' }); sn = null; } return { version: r.version, change_note: r.change_note, changed_by: r.changed_by, changed_at: r.changed_at, snapshot: sn, readable: sn != null }; });
}

function nextNo(kind) {
  const year = new Date().getFullYear();
  const key = kind === 'seal' ? 'seal' : 'bol:' + year;
  db.prepare('INSERT INTO bol_counters(key,val) VALUES(?,0) ON CONFLICT(key) DO NOTHING').run(key);
  db.prepare('UPDATE bol_counters SET val=val+1 WHERE key=?').run(key);
  const { val } = db.prepare('SELECT val FROM bol_counters WHERE key=?').get(key);
  return kind === 'seal' ? 'S-' + pad(val, 6) : 'DZL-' + year + '-' + pad(val, 6);
}

const newVerifyCode = () => {
  const a = crypto.randomBytes(4).toString('hex').toUpperCase().replace(/[01IO]/g, 'K');
  return a.slice(0, 4) + '-' + a.slice(4, 8);
};

// إصدار بوليصة لنقلة. snapshot يتبنى في الراوت من بيانات النقلة الحية + الحقول الجديدة.
function issue({ opCode, woCode, snapshot, isTest, issueMode, stallStage, stallReason }, username) {
  if (!opCode || !snapshot) throw new Error('MISSING_FIELDS');
  // 2026-12-15 (مواصفة main v2 — قسم ٧): الإصدار من داخل issue() ممنوع بلقطة مسار ناقصة، وكل رفض يُسجَّل
  const _rt = (snapshot && snapshot.route) || {};
  const _tk = (snapshot && snapshot.truck) || {};
  const _tdv = _tk.driver || {};
  const _mn = (snapshot && snapshot.money) || {};
  const _badRoute = [];
  if (!_rt.from_place) _badRoute.push('route.from_place');
  if (!_rt.to_place) _badRoute.push('route.to_place');
  // 2026-12-15 (مراجعة main): بوليصة بدون لوحة أو سائق أو رخصة سارية ليست مستندًا قانونيًا
  if (!String(_tk.plate || '').trim()) _badRoute.push('truck.plate');
  if (!String(_tdv.name || '').trim()) _badRoute.push('driver');
  const _lic = String(_tdv.license_no || '').trim();
  if (!_lic || (/^TEST-/i.test(_lic) && !isTest)) _badRoute.push('licence');
  if (_mn.client_total == null) _badRoute.push('money.client_total');
  // BOL-RECEIVER-REQ (٢٩ ديسمبر ٢٠٢٦، أمر محمد): المستلم باسمه ورقمه إجباريين قبل إصدار البوليصة
  { const _rc = (snapshot && snapshot.parties && snapshot.parties.receiver) || {};
    if (!String(_rc.name || '').trim()) _badRoute.push('parties.receiver.name');
    if (!String(_rc.phone || '').trim()) _badRoute.push('parties.receiver.phone'); }
  if (_badRoute.length) {
    try {
      db.prepare('INSERT INTO audit(at,"user",action,entity,code,detail,ip) VALUES(?,?,?,?,?,?,?)')
        .run(now(), username || 'system', 'bol_issue_blocked', 'bols', opCode,
          JSON.stringify({ reasons: _badRoute, mode: gateMode(), is_test: !!isTest, skipped: !!isTest, source: 'issue' }), null);
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:159' });}
    if (!isTest) {
      // BOL-ROUTE-MISSING-REASONS (٢٩ ديسمبر ٢٠٢٦): الرد كان بيقول BOL_ROUTE_MISSING لأي سبب،
      // والسبب الحقيقي في الأوديت بس. بقى بيرجّع مصفوفة أسباب بالعربي + كود كل سبب،
      // وبيفرّق بين مسار ناقص ومستلم ناقص ورخصة تجريبية.
      const _REASON_AR = {
        'route.from_place': 'مسار النقلة ناقص: مكان التحميل (من) غير محدد',
        'route.to_place': 'مسار النقلة ناقص: مكان التسليم (إلى) غير محدد',
        'truck.plate': 'لوحة العربية غير مسجلة على النقلة',
        'driver': 'السائق غير مسجل على العربية',
        'licence': 'رخصة السائق ناقصة أو تجريبية (TEST-) — سجّل رخصة سارية',
        'money.client_total': 'إجمالي الفاتورة للعميل غير محدد',
        'parties.receiver.name': 'اسم المستلم مطلوب قبل إصدار البوليصة',
        'parties.receiver.phone': 'رقم موبايل المستلم مطلوب قبل إصدار البوليصة',
      };
      const _reasons = _badRoute.map((k) => ({ code: k, ar: _REASON_AR[k] || ('بيانات ناقصة: ' + k) }));
      const _e = new Error('BOL_ROUTE_MISSING'); _e.status = 400;
      _e.extra = {
        code: 'BOL_ROUTE_MISSING',
        error_ar: 'مش قادر أصدر البوليصة: ' + _reasons.map((r) => r.ar).join(' · '),
        reasons: _reasons,
        reason_codes: _badRoute,
      };
      throw _e;
    }
  }
  try { const _S = D.getSettings() || {}; snapshot = Object.assign({}, snapshot, { terms_version: _S.terms_version || '', terms_version_date: _S.terms_version_date || '' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:185' });}   // 2026-12-11: إصدار الشروط يتسجل مع البوليصة
  // 2026-12-14 (عيب تصميم اتكشف من طباعة محمد): الفحص كان بيستثني البوالص التجريبية دايمًا،
  // فأي بوليصة تجريبية تانية على نفس النقلة كانت بتعدّي — وطلع اتنين valid على OP-2026-589.
  // القاعدة: البوليصة التجريبية بتتشيك على الكل. بس البوليصة الحقيقية بتستثني التجريبية.
  const dup = db.prepare("SELECT id, bol_no, version FROM bols WHERE 1=1" + (isTest ? '' : D.noTest('bols')) + " AND op_code=? AND status='valid'").get(opCode);
  if (dup) { const e = new Error('BOL_EXISTS'); e.bol = dup; throw e; }
  const bolNo = nextNo('bol'); const sealNo = nextNo('seal'); const vc = newVerifyCode();
  const _c = bolCols();
  const _vals = { valid_until: require('./dzday').addDays(require('./dzday').today(), bolValidDays()), issue_mode: (issueMode === 'manual_stalled' ? 'manual_stalled' : 'auto'), stall_stage: stallStage || null, stall_reason: stallReason || null };
  const _cols = Object.keys(_vals).filter((k) => _c.has(k));   // الأعمدة الجديدة تُنزَّل بالـmigration — الكود يعمل قبلها وبعدها
  const _sql = `INSERT INTO bols(bol_no,seal_no,verify_code,op_code,wo_code,version,status,snapshot,lawyer_draft,issued_by,issued_at,is_test${_cols.map((k) => ',' + k).join('')}) VALUES(?,?,?,?,?,1,'valid',?,?,?,?,?${_cols.map(() => ',?').join('')})`;
  const r = db.prepare(_sql).run(bolNo, sealNo, vc, opCode, woCode || null, JSON.stringify(snapshot), (termsReview().approved ? 0 : 1), username, now(), isTest ? 1 : 0, ..._cols.map((k) => _vals[k]));
  const id = Number(r.lastInsertRowid);
  // BOL-NO-NOT-STORED (٢ يناير ٢٠٢٧، قرار main): الإصدار كان بيكتب في bols بس، فالنقلة مالهاش أي أثر
  //   للبوليصة — الراوت اللي بيقرا بالكود مابيلاقيش حاجة (٤٠٤) والتوقيع مستحيل. المصدر الوحيد للرقم
  //   هو bols (مفيش عمود جديد)، والنقلة بتاخد علامة الإصدار في نفس المعاملة.
  //   ملاحظة: client_bol_no **مالوش علاقة** — ده رقم بوليصة العميل اللي بيدخله هو، ومابنكتبوش هنا.
  try { db.prepare('UPDATE operations SET waybill_status=? WHERE code=?').run('صادرة', String(opCode || '')); }
  catch (e) { throw new Error('البوليصة اتسجلت بس علامة الإصدار على النقلة فشلت — مش هنسيبها نص-مسجلة: ' + ((e && e.message) || e)); }
  db.prepare('INSERT INTO bol_versions(bol_id,version,change_note,changed_by,changed_at,snapshot) VALUES(?,1,?,?,?,?)')
    .run(id, 'إصدار v1', username, now(), JSON.stringify(snapshot));   // DBOL-VERSION-LOG: لقطة v1 تتحفظ
  // DBOL-SHIPMENT-NUMBER (٢٩ ديسمبر ٢٠٢٦): رقم شحنة موحّد مستقل عن النقلة/العقد/الفاتورة،
  // بيتولد مرة واحدة ويتكتب على البوليصة. أي فشل هنا مايمنعش إصدار البوليصة (ملحق مش شرط).
  try { require('./shipmentno').attachBol(opCode, bolNo, now()); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:202' });}
  // 2653: العميل بيوصله إشعار «بوليصة جديدة» على الجرس برابط البوليصة
  try { const _op = db.prepare('SELECT f.client AS client FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE o.code=?').get(String(opCode || '')); if (_op && _op.client) require('./notifbell').bolIssued({ code: opCode, client: _op.client, bol_no: bolNo }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:204' });}
  try { require('./db').bump(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:205' });}   // D21: bols يُكتب بالـSQL مباشرة — يجب إبطال كاش compute حتى يرى settle_status البوليصة
  return get(id);
}

function get(id) {
  const b = db.prepare('SELECT * FROM bols WHERE id=?').get(id);   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
  if (!b) return null;
  b.snapshot = JSON.parse(b.snapshot);
  b.versions = db.prepare('SELECT version,change_note,changed_by,changed_at FROM bol_versions WHERE bol_id=? ORDER BY version').all(id);
  b.version_log = versions(id);   // DBOL-VERSION-LOG: اللقطات الكاملة لكل إصدار
  b.signatures = db.prepare('SELECT version,role,signer_name,method,signed_at,signed_by FROM bol_signatures WHERE bol_id=? ORDER BY version,role').all(id);
  return b;
}

const getByNo = (bolNo) => { const r = db.prepare('SELECT id FROM bols WHERE bol_no=?').get(bolNo); return r ? get(r.id) : null; };   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
// BOL-SIGN-BY-OP: آخر بوليصة سارية على النقلة (بالكود) — للقراءة والتوقيع لما اللي قدامه كود النقلة بس
const getByOp = (opCode) => { const c = String(opCode || '').trim(); if (!c) return null; try { const r = db.prepare("SELECT id FROM bols WHERE op_code=? AND COALESCE(status,'valid')='valid' ORDER BY id DESC LIMIT 1").get(c); return r ? get(r.id) : null; } catch (e) { return null; } };
const listByOp = (opCode) => db.prepare("SELECT id,bol_no,version,status,issued_at FROM bols WHERE 1=1" + D.noTest('bols') + " AND op_code=? AND status<>'canceled' ORDER BY id DESC").all(opCode);   // EX-000032: البوليصة الملغية لا تمنع إصدار واحدة جديدة

// إصدار جديد بعد تعديل: القديم superseded والجديد valid بنفس رقم البوليصة؟ لا — قرار النموذج: الإصدار الجديد رقم v جديد على نفس البوليصة.
function bumpVersion(id, { snapshot, changeNote }, username) {
  const b = db.prepare('SELECT * FROM bols WHERE id=?').get(id);   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
  if (!b) return null;
  if (b.status === 'canceled') throw new Error('BOL_CANCELED');
  const v = b.version + 1;
  //   2026-12-14 (قرار محمد عبر main): النسخة الجديدة والقديمة في معاملة واحدة — لا لحظة فيها اثنتان سارية على نفس النقلة
  D.tx(() => {
    db.prepare("UPDATE bols SET status='superseded' WHERE op_code=? AND status='valid' AND id<>?").run(b.op_code, id);
    db.prepare('UPDATE bols SET version=?, snapshot=?, status=?, issued_at=? WHERE id=?').run(v, JSON.stringify(snapshot), 'valid', now(), id);
    db.prepare('INSERT INTO bol_versions(bol_id,version,change_note,changed_by,changed_at,snapshot) VALUES(?,?,?,?,?,?)')
      .run(id, v, changeNote || ('تعديل — إصدار v' + v), username, now(), JSON.stringify(snapshot));   // DBOL-VERSION-LOG: لقطة كل إصدار
  });
  try { require('./db').bump(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:235' });}
  return get(id);
}

// BOL-163-V2-PROOF (٢٩ ديسمبر ٢٠٢٦): إعادة بناء البوليصة من بيانات النقلة **الحية** وإصدار v2.
//   الفرق عن bumpVersion: اللي بيمرر اللقطة بنفسه هو اللي بيختار البيانات. هنا اللقطة بتتبني
//   من النقلة زي ما هي دلوقتي (نفس buildSnapshot اللي بيستخدمه الإصدار الأول) — عشان إصدار v2
//   يبقى «بيانات حية كاملة قابلة للطباعة» مش لقطة مكتوبة بالإيد.
function reviseFromLive(bolNo, user, note) {
  const b = getByNo(bolNo);
  if (!b) { const e = new Error('BOL_NOT_FOUND'); e.status = 404; throw e; }
  if (b.status === 'canceled') throw new Error('BOL_CANCELED');
  const raw = db.prepare('SELECT * FROM operations WHERE code=?').get(String(b.op_code || ''));   // TEST-FILTER: قراءة نقلة واحدة بالكود
  if (!raw) { const e = new Error('TRIP_NOT_FOUND'); e.status = 404; throw e; }
  let trip = raw;
  try { const cr = require('./compute').computeAll().maps.ops.get(String(b.op_code || '')); if (cr) trip = Object.assign({}, raw, cr); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:250' });}
  const snap = buildSnapshot(trip, {});
  return bumpVersion(b.id, { snapshot: snap, changeNote: note || 'إعادة بناء من بيانات النقلة الحية' }, user);
}

function sign(id, { role, signerName, method }, username) {
  const b = db.prepare('SELECT * FROM bols WHERE id=?').get(id);   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
  if (!b) return null;
  if (!['shipper', 'driver', 'receiver', 'delegate'].includes(role)) throw new Error('BAD_ROLE');   // delegate = المندوب (اختياري — قرار محمد 2026-12-12)
  db.prepare(`INSERT INTO bol_signatures(bol_id,version,role,signer_name,method,signed_at,signed_by) VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(bol_id,version,role) DO UPDATE SET signer_name=excluded.signer_name, method=excluded.method, signed_at=excluded.signed_at, signed_by=excluded.signed_by`)
    .run(id, b.version, role, signerName, method, now(), username || null);
  if (role === 'driver') {
    let dc = null;
    // 2026-12-19 (بند 24): كود السواق من النقلة نفسها. قبل كده كان String(snapshot.truck.driver) واللقطة بتخزّن كائن،
    //   فالقيمة كانت بتتخزن «[object Object]» وبوابة إقرار التضامن كانت بترفض أي توقيع بحجة «السواق اتغير».
    // TEST-FILTER: قراءة كود السواق من النقلة (SELECT على كود محدد) — قراءة مش فلترة قايمة
    try { const o = db.prepare('SELECT driver FROM operations WHERE code=?').get(String(b.op_code || '')); dc = o && o.driver ? String(o.driver) : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:267' });}
    if (!dc) try { const sn = typeof b.snapshot === 'string' ? JSON.parse(b.snapshot) : b.snapshot; const dv = sn && sn.truck && sn.truck.driver; dc = dv && typeof dv === 'object' ? (dv.code || null) : (dv ? String(dv) : null); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:268' });}
    try { db.prepare('UPDATE bol_signatures SET driver_code=? WHERE bol_id=? AND version=? AND role=?').run(dc, id, b.version, role); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:269' });}
  }
  return get(id);
}

// تحقق عام (بدون تسجيل): الكود يقول صالحة/قديمة/غير موجودة. صفحة diziel.app/verify تستهلكه.
// قرار محمد 2026-12-15: لا انتقال لمرحلة «تم التحميل» بدون توقيع سائق على إقرار التضامن.
// البوابة مقفولة افتراضيًا (bol_driver_joint_sig_gate) لحد ما تطبيق السواق يبعت التوقيع فعلًا.
function jointSigOk(opCode) {
  if (!jointSigGateOn()) return { ok: true, off: true };
  const b = db.prepare('SELECT id, version, status FROM bols WHERE UPPER(op_code)=? ORDER BY version DESC LIMIT 1').get(String(opCode || '').toUpperCase());
  if (!b) return { ok: false, why: 'لا توجد بوليصة للنقلة — إصدار البوليصة مطلوب قبل التحميل' };
  const sig = db.prepare("SELECT signer_name, driver_code, signed_at, signed_by FROM bol_signatures WHERE bol_id=? AND version=? AND role='driver' ORDER BY id DESC LIMIT 1").get(b.id, b.version);
  if (!sig) return { ok: false, why: 'توقيع السواق على إقرار التضامن مطلوب — اطلبه من تطبيق السواق أو سجّله من شاشة النقلة' };
  const o = db.prepare('SELECT driver FROM operations WHERE code=?').get(String(opCode || ''));
  const cur = o && o.driver ? String(o.driver).toUpperCase() : '';
  const sg = sig.driver_code ? String(sig.driver_code).toUpperCase() : '';
  if (cur && sg && cur !== sg) return { ok: false, why: 'السواق اتغير بعد التوقيع — السواق الجديد لازم يمضي إقرار التضامن قبل بدء النقلة' };
  return { ok: true, signer: sig.signer_name, at: sig.signed_at, by: sig.signed_by || null };
}

function verify(code) {
  const b = db.prepare('SELECT id,bol_no,version,status,issued_at FROM bols WHERE verify_code=?').get(String(code || '').trim().toUpperCase());   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
  if (!b) return { found: false };
  return { found: true, bol_no: b.bol_no, version: b.version, latest: b.status === 'valid', status: b.status, issued_at: b.issued_at };
}


// تحقق عام بأضيق بيانات ممكنة (للنشر على المسار العام): كود التحقق + رقم النسخة + هل هي الأحدث. لا أي بيانات أخرى.
function verifyPublic(code) {
  const b = db.prepare('SELECT verify_code,version,status FROM bols WHERE verify_code=?').get(String(code || '').trim().toUpperCase());   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
  if (!b) return null;
  return { verify_code: b.verify_code, version: b.version, latest: b.status === 'valid' };
}
// UJ-LOAD-23: الرد العام ٣ حقول بالظبط مهما كان اللي في السجل — الفلترة هنا مش في السيرفر، عشان تتختبر
function verifyPublicSafe(code) {
  const v = verifyPublic(code);
  if (!v) return null;
  return { verify_code: v.verify_code, version: v.version, latest: !!v.latest };
}

// buildSnapshot: يبني الـJSON الكامل للبوليصة من سجل النقلة الحي + إثراء من جداول parties/drivers/trucks.
// كل الأرقام المالية مشتقة من C واحد (سعر الجهة المشغلة المقبول) — ممنوع أرقام مكتوبة.
// الحقول الناقصة من النظام حاليًا تُسجَّل null وتُجمَّع في snapshot.missing لتظهر للمراجعة.
// p76 (2026-12-04): كتالوج شروط البوليصة — القائمة الكاملة بحالة كل بند (لا الناقص فقط).
// الترتيب ثابت، والنص هو نفسه الذي يُوضع في snapshot.missing، فالمطابقة بالحرف.
const BOL_SUPER = ['admin'];   // p79: تجاوز قفل الطباعة للسوبر أدمن بس
// bol-issue-flow (قرار محمد ١٠ ديسمبر): الإصدار خطوة في مسار العملية — التشغيل يصدر، والحصر كان بيمنع ٣٨٧ رحلة من القفل
const BOL_ISSUE_ROLES = ['admin', 'executive', 'operations', 'ops_mgr'];
const BOL_TERMS_ROLES = ['admin', 'executive'];   // إقرار نموذج الشروط مرة واحدة — للمالك/الإدارة
function termsReview() { try { const r = db.prepare("SELECT v FROM settings WHERE k='bol_terms_review'").get(); if (!r) return { approved: false }; const v = JSON.parse(r.v); return (v && typeof v === 'object') ? v : { approved: false }; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:319' }); return { approved: false }; } }
const BOL_SIGN_ROLES = ['admin', 'executive', 'operations', 'ops_mgr', 'fleet_mgr'];   // قرار محمد 2026-12-12: توقيع المندوب حركة اختيارية داخل التطبيق، ليست بوابة قبل الإصدار
const BOL_COND = [
  'money.C (سعر الجهة المشغلة)',
  'money.permits_cost (حقل جديد: تكلفة التصاريح)',
  'parties.shipper.name',
  'parties.operator.name',
  'route.from_place',
  'route.to_place',
  'cargo.desc',
  'parties.receiver.* (حقول جديدة على النقلة)',
  'route.times (أوقات وصل/بدأ/خلص + المصدر — جديدة)',
  'route.distance_km',
  'cargo.declared_value (جديد)',
  'cargo.requirements (جديد)',
  'parties.broker.tax_no/commercial_reg (بيانات الوسيط)',
  'truck.driver.phone',
];
function buildSnapshot(trip, extra) {
  extra = extra || {};
  // 2026-12-07: جدول operations مفيهوش client / from_place / to_place / cargo — دي على العرض المرتبط (offers).
  // من غير الدمج ده البوليصة بتطلع فاضية (اسم الشاحن والمسار والصنف) وكل شروط الطباعة بتفضل مفتوحة.
  let _distFromOffer = false;   // المسافة قادمة من عرض السعر لا من النقلة — لتُطبع بتسميتها
  let _OF = null;               // BOL-RECEIVER-FIELDS-EMPTY: صف العرض نفسه — المستلم والوكيل بياناتهم الحقيقية عليه
  let _offerFail = null;        // بند BOL-QUOTE-SILENT: فشل قراءة العرض بيتعلّم على المستند مش بيتسكت
  let _offerMissing = null;     // BOL-OFFER-MISSING-ROW-SILENT: العرض نفسه مش موجود — برضه مايتسكتش
  try {
    const OF = trip && trip.offer ? (db.prepare('SELECT * FROM offers WHERE code=?').get(trip.offer) || null) : null;
    // BOL-OFFER-MISSING-ROW-SILENT (٣١ ديسمبر ٢٠٢٦): النقلة مربوطة بعرض والعرض نفسه مش موجود في الجدول
    // (كود غلط/صف اتشال) — كان بيمشي في السكوت والبوليصة تطبع من غير شاحن ولا مسار ولا صنف.
    // بقى يتعلّم في الناقص زي فشل القراءة، والطباعة تتقفل بدل مستند ناقص.
    if (!OF && trip && trip.offer) {
      _offerMissing = String(trip.offer);
      try { require('./procsafe').note('bol_offer_row_missing', new Error('عرض غير موجود: ' + trip.offer), { where: 'bol.buildSnapshot', trip: (trip && (trip.code || trip.id)) || null }); } catch (x) { }
    }   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
    if (OF) { _OF = OF; const own = {}; for (const k of Object.keys(trip)) if (trip[k] != null && trip[k] !== '') own[k] = trip[k]; trip = Object.assign({}, OF, own);
      if (own.distance_km == null && trip.distance_km != null && String(trip.distance_km).trim() !== '') _distFromOffer = true; }
  } catch (e) {
    // بند BOL-QUOTE-SILENT (2026-12-25): كان catch فاضي — لو قراءة عرض السعر فشلت البوليصة كانت تتطبع
    // بأرقام وشروط ناقصة في السكوت (اسم الشاحن · المسار · الصنف · السعر). بنسجّل الفشل وبنعلّمه في الناقص.
    _offerFail = e;
    try { require('./procsafe').note('bol_offer_snapshot_failed', e, { where: 'bol.buildSnapshot', trip: (trip && (trip.code || trip.id)) || null }); } catch (x) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:352' }); }
  }
  const missing = [];
  if (_offerFail) missing.push('عرض السعر: فشلت قراءته — تعذّرت قراءة العرض (أرقام وشروط ناقصة) — البوليصة ماتتطبعش بأرقام ناقصة');
  if (_offerMissing) missing.push('عرض السعر: الصف مش موجود (' + _offerMissing + ') — النقلة مربوطة بعرض مش في جدول العروض (اسم الشاحن والمسار والصنف ناقصين) — البوليصة ماتتطبعش ناقصة');
  const look = (table, code) => {
    if (!code) return null;
    if (extra[table]) return extra[table];
    try { return db.prepare('SELECT * FROM ' + table + ' WHERE code=?').get(code) || null; }
    catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:360' }); return null; }
  };
  const client = look('parties', trip.client);
  // 2026-12-07: operations مفيهاش عمود supplier — فيه supplier_snap (كود أو اسم). بنجرّبه كود الأول وبعدين كاسم.
  const supplier = look('parties', trip.supplier) || (trip.supplier_snap ? look('parties', trip.supplier_snap) : null);
  if (!trip.supplier && trip.supplier_snap) trip.supplier = trip.supplier_snap;
  const driver = look('drivers', trip.driver);
  const truck = look('trucks', trip.truck);
  const agent = truck && truck.agent ? (() => { try { return db.prepare('SELECT * FROM agents WHERE code=?').get(String(truck.agent)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:368' }); return null; } })() : null;
  // BOL-AGENT-MISSING (٢٩ ديسمبر ٢٠٢٦): الوكيل كان بيتقرا من truck.agent بس. لو العربية من غير وكيل
  // يبقى الطرف فاضي، مع إن كود الوكيل متسجل على العرض (offers.agent_code — بيكتبه portal.js).
  // الترتيب: truck.agent ← offers.agent_code ← parties.agent (الوكيل المسجّل على طرف العميل).
  const _agentCode = (truck && truck.agent) || (_OF && _OF.agent_code) || (client && client.agent) || null;
  const _agentRow = _agentCode ? (() => { try { return db.prepare('SELECT * FROM agents WHERE code=?').get(String(_agentCode)) || look('parties', _agentCode); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:373' }); return null; } })() : null;
  const agentP = _agentRow;
  const setv = (k) => { try { const r = db.prepare('SELECT v FROM settings WHERE k=?').get(k); if (!r || r.v == null) return null; let v = r.v; try { v = JSON.parse(r.v); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:375' });} return v == null ? null : (String(v).trim() || null); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:375' }); return null; } };
  const brTax = setv('company_tax_id'), brCr = setv('company_cr');
  const req = (v, label) => { if (v == null || v === '') missing.push(label); return v == null || v === '' ? null : v; };
  // 2026-12-14 (طلب محمد عبر main): 249 نقلة مستوردة عندها from_place_id/to_place_id من غير نص المكان،
  // فالبوليصة كانت بتقول «مكان التحميل ناقص» وهي مربوطة بمكان مسجّل. بنقرا الاسم من جدول الأماكن.
  const placeNameOf = (id) => { if (!id) return null; try { const p = db.prepare('SELECT name FROM places WHERE code=? OR id=?').get(String(id), +id || -1); return (p && p.name) ? String(p.name) : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:380' }); return null; } };
  // 2026-12-15 (مواصفة main): النص الحر يكسب — لكن إن كان كود مكان موجودًا، نطبع اسمه لا الكود
  const placeText = (txt, id) => { const t = String(txt == null ? '' : txt).trim(); if (t) return placeNameOf(t) || t; return placeNameOf(id); };

  const C = require('./compute').supplierTotal(trip);   // EX-000032: الإجمالي الصحيح لا سعر الوحدة
  if (C == null) missing.push('money.C (سعر الجهة المشغلة)');
  const r2m = (x) => Math.round(x * 100) / 100;
  const det = +trip.c_det || 0, ovn = +trip.c_overnight || 0, permits = +trip.c_road || 0;   // 2026-12-09 (F2): رسوم الطريق من c_road المحسوب بدل permits_cost
  // 2026-12-09 (F1): permits_cost غير موجود في meta/db — أزلناه من قائمة الناقص حتى يُنشأ الحقل فعلًا
  //   2026-12-07 (قرار المالك): نسخة العميل بالسعر المتفق عليه في العرض (c_rate / offers.price) — غير محسوب من سعر المورد.
  // النولون = السعر/0.93 والإدارية 3% والهامش: حسابات داخلية للنظام فقط، ما تتطبعش على نسخة العميل ولا المشغّلة.
  // AGREED-OFFER-PRICE-NOT-CARRIED: سعر العرض المقبول هو سعر العميل حتى لو محدش كتب `c_rate` على النقلة.
  //   البوابة كانت بتقرا `c_rate`/`price` بس، فترفض بوليصة سعرها موجود ومقبول في العرض.
  const _agreedCp = (trip.client_price != null && trip.client_price !== '' && String(trip.client_price_source || '') === 'agreed_offer') ? +trip.client_price : null;
  const cRate = (trip.c_rate != null && trip.c_rate !== '') ? +trip.c_rate : (_agreedCp != null ? _agreedCp : ((trip.price != null && trip.price !== '') ? +trip.price : null));
  // 2026-12-22: الكمية اللي سعر الوحدة بيتضرب فيها — للعرض على سطر قيمة النقل
  const _qty = (() => { try { const q = require('./compute').calcQty(trip).qty; return q == null ? null : q; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:393' }); return null; } })();
  if (cRate == null) missing.push('money.c_rate (السعر المتفق عليه مع العميل — من العرض)');
  //   2026-12-11 (EX-000030): تحذير خسارة — سعر المورد أعلى من سعر العميل. يُحسب على الإجمالي لو موجود، وعلى سعر الوحدة وإلا فلا.
  try {
    const _sp = trip.supplier_price != null ? +trip.supplier_price : null;
    const _cp = trip.client_price != null ? +trip.client_price : null;
    const _sr = trip.s_rate != null ? +trip.s_rate : null;
    const _loss = (_sp != null && _cp != null && _sp > _cp) || (_sp == null && _sr != null && cRate != null && _sr > cRate);
    if (_loss) global.__dzLossWarn = true;   // تحذير لا منع — يُوضع في رد الإصدار أدناه
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:402' });}
  let expRows = []; try { expRows = trip.offer ? db.prepare('SELECT kind,bearer,amount FROM request_expenses WHERE offer_code=? ORDER BY id').all(trip.offer) : []; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:403' }); expRows = []; }
  const expC = r2m(expRows.filter((x) => (x.bearer || 'customer') !== 'company').reduce((s, x) => s + (+x.amount || 0), 0));
  const expCo = r2m(expRows.filter((x) => x.bearer === 'company').reduce((s, x) => s + (+x.amount || 0), 0));
  const base = C == null ? null : C + det + ovn;
  // ٢٩ ديسمبر ٢٠٢٦ (قاعدة محمد — moneyrule.js، تلجرام 302502545 · 302517259 · 302537896 · 302538934):
  //   كل أرقام التقسيم من سعر العربية المتفق عليه C: سعر العميل = C × ١٫٢٠ · من الفرق تأمينات محجوزة
  //   ١٠٪ ووكيل ٢٪ من سعر العربية والباقي عمولة ديزل · الإداري ٣٪ فوق سعر العميل · الضريبة على الإجمالي اللي فيه الإداري.
  //   داخلي فقط — ولا رقم من دول بيتطبع على نسخة العميل ولا الناقل ولا الوكيل.
  const MR = require('./moneyrule');
  const _mrHasAgent = !!(truck && truck.agent && String(truck.agent).trim());
  const _mr = C == null ? { ok: false } : MR.build(C, { hasAgent: _mrHasAgent });
  const nawlon = _mr.ok ? _mr.client_price : null;   // سعر العميل بالقاعدة (داخلي فقط)
  const admin3 = _mr.ok ? _mr.admin : null;          // الإداري بالقاعدة (داخلي فقط)
  const _ct = require('./compute').clientTotal(trip);   // EX-000033: إجمالي العميل (لا سعر الوحدة)
  // ٢٩ ديسمبر ٢٠٢٦: الإداري جزء من اللي العميل بيدفعه (قرار محمد: «٣٪ تُضاف على حساب العميل»)،
  //   والضريبة بتتحسب على الإجمالي اللي فيه الإداري — نفس قاعدة الفاتورة، عشان البوليصة والفاتورة مايختلفوش.
  //   الرقم المسجّل على النقلة (cp_admin) هو الأول؛ لو النقلة مسعّرة بالدالة الواحدة ناخده من القاعدة.
  const _adminAmt = (trip.cp_admin != null && +trip.cp_admin > 0) ? r2m(+trip.cp_admin)
    : ((_mr.ok && String(trip.client_price_source || '') === 'clientprice') ? admin3 : 0);
  const clientPreVat = _ct == null ? null : r2m(_ct + expC + _adminAmt);   // 2026-12-09 (F2b): الأساس من client_price المحسوب (سعر الطن × الكمية + العطلة + الانتظار + الطريق + العمولة) — c_rate سعر الطن لوحده
  // فرق القاعدة عن السعر اللي على النقلة — للعرض الداخلي بس (البوليصة مايغيّرش سعر اتقال لعميل؛ بتنبّه)
  const ruleMismatch = (_mr.ok && _ct != null) ? r2m(_ct - _mr.client_price) : null;
  // VAT-RATE-ONE-SOURCE (٢ يناير ٢٠٢٧): نسبة الضريبة من مصدر واحد — مفيش ٠٫١٤ بصمت.
  const vatRate = require('./vatrate').rate(trip);
  // 2026-12-22 (قرار محمد عبر main، 222380752): الضريبة مقفولة لحد التسجيل.
  // قاعدة غير قابلة للتفاوض: يا السطر موجود والمبلغ مضاف، يا الاتنين مش موجودين — ممنوع نخفي السطر ونضيف المبلغ.
  // 2026-12-25 (بند VAT-PER-BOL-QUESTION، قرار محمد: «مانقدر نفتحه ونلغيه على أي طلب»):
  // سويتش البوليصة نفسها (operations.c_vat) هو اللي بيحكم؛ والإعداد العام settings.vat_registered افتراضي بس
  // لما البوليصة لسه مااختارتش. مصدر واحد للحقيقة: vatguard.js
  const vatReg = require('./vatguard').vatApplies(trip);
  const vatRecorded = (trip.c_vat_amt != null && trip.c_vat_amt !== '') ? +trip.c_vat_amt : null;   // 2026-12-09 (F2): c_vat نص ('نعم'/'لا') و+نص = NaN — الرقم في c_vat_amt
  const vat = vatRecorded != null ? r2m(vatRecorded) : (clientPreVat == null ? null : r2m(clientPreVat * vatRate));
  // 2026-12-22 (أمر محمد 222502912، عيب ضريبة مخفية): cinv بيتبني في compute.js وفيه c_vat_amt.
  // لو السويتش مقفول، السطر مش بيتطبع — فالإجمالي لازم يتشال منه الضريبة، وإلا العميل بياخد ورقة
  // فيها ضريبة مدفوعة في الإجمالي وسطرها مش موجود. يا الاتنين مع بعض، يا مفيش الاتنين.
  const clientTotal = (trip.cinv != null && +trip.cinv > 0) ? r2m(+trip.cinv - ((!vatReg && vatRecorded != null) ? vatRecorded : 0)) : (clientPreVat == null ? null : r2m(clientPreVat + ((vatReg && vatRecorded != null) ? vatRecorded : 0)));   // 2026-12-09 (F2): الإجمالي من cinv
  const suppTotal = (trip.sinv != null && +trip.sinv > 0) ? r2m(+trip.sinv) : (C == null ? null : r2m(C));   // EX-000033: C فيه s_road — لا + permits (هذا رسم طريق العميل)   // 2026-12-09 (F2): إجمالي المورد من sinv
  const margin = (clientPreVat == null || suppTotal == null) ? null : r2m(clientPreVat - suppTotal);

  const profOf = (raw) => { if (!raw) return null; try { return JSON.parse(raw); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:441' }); return null; } };
  const placeProf = (pid) => { if (!pid) return null; try { const r = db.prepare('SELECT det_profile FROM places WHERE code=? OR id=?').get(String(pid), +pid || -1); return profOf(r && r.det_profile); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:442' }); return null; } };   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
  const profL = placeProf(trip.from_place_id), profU = placeProf(trip.to_place_id);   // بروفايل عطلة كل مكان (places.det_profile) — العملة والبنود بتيجي منه
  const profC = profOf(client && client.det_profile_c);   // بروفايل العميل: يحدد المبلغ فقط، لا العملة
  const profTerms = [...new Set([profL, profU].filter(Boolean).map(p => p.terms).filter(t => t && String(t).trim()))];

  const snap = {
    meta: { generated_at: now(), terms: { client: 'AGR-C-v3.1', supplier: 'AGR-S-v2.1' }, lawyer_draft: true },
    client_no: String(trip.client_bol_no || '').trim() || null,   // CH-019: رقم بوليصة العميل — اختياري، مبيوقفش الإصدار
    // OUT-BOL-01 (٢٨ ديسمبر ٢٠٢٦): التحميل من مقاول — اسم المقاول ورقم بوليصته. الاتنين اختياريين،
    // ومبيوقفوش الإصدار: نقلة مباشرة (مفيش مقاول) بتطبع «—».
    contractor: (String(trip.contractor_name || '').trim() || String(trip.contractor_bol_no || '').trim())
      ? { name: String(trip.contractor_name || '').trim() || null, bol_no: String(trip.contractor_bol_no || '').trim() || null }
      : null,
    // بند 419: الشروط الخاصة على الطلب (special_terms) — كانت متخزنة ومتوعود إنها «بتتطبع على عرض السعر»
    // بس مش مطبوعة في أي مكان فعليًا. بند 411: صياغة العطلة القاطعة (مدة مجانية + سعر + مين يتحملها) —
    // نفس القصة: det_rate/det_bearer/det_on متخزنين بس مش مطبوعين على البوليصة.
    special_terms: String(trip.special_terms || '').trim() || null,
    det_clause: (trip.det_rate != null && +trip.det_rate > 0) ? { on: trip.det_on || null, free_load: trip.det_free_load != null ? +trip.det_free_load : null, free_unload: trip.det_free_unload != null ? +trip.det_free_unload : null, rate: +trip.det_rate, bearer: trip.det_bearer || null } : null,
    parties: {
      shipper: { code: trip.client || null, name: req(trip.client_name || (client && client.name), 'parties.shipper.name'), tax_no: (client && client.tax_no) || null, phone: (client && client.phone) || null, contact: (client && client.contact) || null, address: (client && client.address) || null },
      // BOL-RECEIVER-FIELDS-EMPTY: أعمدة operations.receiver_* موجودة بس مفيش كود بيكتب فيها —
      // البيانات الحقيقية على العرض (offers.receiver_name/phone/note + receiver_address).
      // الأولوية لقيمة النقلة لو موجودة، وبعدها العرض، والملاحظة بتروح خانة «المسؤول».
      receiver: {
        name: trip.receiver_name || (_OF && _OF.receiver_name) || null,
        address: trip.receiver_address || (_OF && (_OF.receiver_address || _OF.to_desc)) || null,
        contact: trip.receiver_contact || (_OF && (_OF.receiver_note || _OF.receiver_contact)) || null,
        phone: trip.receiver_phone || (_OF && _OF.receiver_phone) || null,
        delivery_date: trip.delivery_date || (_OF && _OF.deliver_by) || null,
      },
      // BOL-AGENT-PARTY (٢٩ ديسمبر ٢٠٢٦، أمر محمد): الوكيل طرف رابع على البوليصة — اسم + مرجع العملية
      // BOL-AGENT-MISSING (٣١ ديسمبر ٢٠٢٦، DEF-383): خانة «مرجع العملية» كانت بتتعبّى بـ**كود الوكيل** نفسه،
      // فالبوليصة تطبع كود الوكيل بدل مرجع العملية. المرجع بقى من النقلة: مرجع العميل/أمر الشراء لو موجود،
      // وإلا كود النقلة. كود الوكيل مكانه `code` واسمه `name` — مش في خانة المرجع.
      agent: { code: (agentP && agentP.code) || _agentCode || null, name: (agentP && (agentP.name || agentP.name_ar)) || null,
        // DEF-383 (٢ يناير ٢٠٢٧، قرار main): «مرجع العملية» (كود النقلة) **يفضل** على البوليصة —
        //   ده اللي المطابقة بتستخدمه. كود الوكيل بيطبع في حقل مستقل جنبه (bol.js:1056) — إضافة مش استبدال.
        ref: (String(trip.client_ref || '').trim() || String(trip.code || '').trim() || null),
        phone: (agentP && (agentP.phone || agentP.phone2)) || null },
      broker: { name: 'شركة الشبكة العنكبوتية للنقل البري (ديزل)', tax_no: brTax, commercial_reg: brCr, emergency: '', ops_contact: trip.ops_emp_name || null },
      operator: { code: trip.supplier || null, name: req(trip.supplier_name || (supplier && supplier.name) || (trip.supplier_snap && !supplier ? trip.supplier_snap : null), 'parties.operator.name'), supplier_class: (supplier && supplier.supplier_class) || null, tax_no: (supplier && supplier.supplier_class === 'فرد') ? null : ((supplier && supplier.tax_no) || null), transport_license: (supplier && supplier.supplier_class === 'فرد') ? null : ((supplier && supplier.transport_license) || null) },
    },
    route: {
      from_place: req(placeText(trip.from_place, trip.from_place_id), 'route.from_place'), to_place: req(placeText(trip.to_place, trip.to_place_id), 'route.to_place'),
      note: (String(trip.from_desc || '').trim() || String(trip.to_desc || '').trim()) ? [String(trip.from_desc || '').trim(), String(trip.to_desc || '').trim()].filter(Boolean).join(' ← ') : null,
      // قرار محمد ١٠ ديسمبر: لو distance_km غير موجود، نقرأ المسافة من km_loaded + km_empty، وبعدها من عرض السعر.
      // distance_source يقول من أين تأتي المسافة — لتُطبع بتسميتها الصحيحة («حسب عرض السعر»).
      ...(function () {
        const d = (trip.distance_km != null && String(trip.distance_km).trim() !== '') ? Number(trip.distance_km) : null;
        if (d != null && !isNaN(d)) return { distance_km: d, distance_source: _distFromOffer ? 'offer' : 'trip' };
        const km = (Number(trip.km_loaded || 0) || 0) + (Number(trip.km_empty || 0) || 0);
        if (km > 0) return { distance_km: km, distance_source: 'km' };
        // حلقة تالتة: مسافة عرض السعر المرتبط بالنقلة (برود مخزّنها في offers.distance_km — ٥٤٥ عرض مليان)
        try {
          if (trip.offer) {
            const o = db.prepare('SELECT distance_km, distance_kind FROM offers WHERE code=?').get(String(trip.offer));   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
            if (o && o.distance_km != null && +o.distance_km > 0) return { distance_km: +o.distance_km, distance_source: 'offer' };
          }
        } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:498' });}
        // 2026-12-15 (قرار main): المسافة من جدول طرق حقيقي — لا معامل تقديري
        try {
          const DT = require('./disttable');
          const _fromName = placeNameOf(trip.from_place_id) || trip.from_place;
          const _toName = placeNameOf(trip.to_place_id) || trip.to_place;
          const _r = DT.routeKm(trip.from_place_id, trip.to_place_id, _fromName, _toName);
          if (_r && _r.km != null && _r.km > 0) return { distance_km: _r.km, distance_source: _r.source };
        } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:506' });}
        return { distance_km: null, distance_source: null };
      })(),
      // 2026-12-15: خط مستقيم — للشاشة الداخلية بس، وميتطبعش على أي مستند
      straight_line_km: (function () { try { const DT = require('./disttable'); const pf = db.prepare('SELECT lat,lng FROM places WHERE code=?').get(String(trip.from_place_id || '')); const pt = db.prepare('SELECT lat,lng FROM places WHERE code=?').get(String(trip.to_place_id || '')); return DT.straightKm(pf, pt); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:510' }); return null; } })(),
      load: { arrived_at: trip.load_arrived_at || null, started_at: trip.load_started_at || null, done_at: trip.load_done_at || null, source: trip.load_time_source || null, allowed_h: trip.det_free_load != null ? trip.det_free_load : null },
      unload: { arrived_at: trip.unload_arrived_at || null, started_at: trip.unload_started_at || null, done_at: trip.unload_done_at || null, source: trip.unload_time_source || null, allowed_h: trip.det_free_unload != null ? trip.det_free_unload : null },
    },
    cargo: {
      // قرار محمد ٢٥ ديسمبر: التخزين كود واللافتة للعرض. القراية بتحوّل النص القديم بكود معياري
      // (بدون migration وبدون تعديل أي صف على برود) — و«اللي مش متطابق» يفضل نص حر زي ما هو.
      desc: (function () { try { const r = require('./cargotypes').resolve(trip.cargo); return req(r.ar || r.raw || null, 'cargo.desc'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:517' }); return req(trip.cargo, 'cargo.desc'); } })(),
      code: (function () { try { return require('./cargotypes').resolve(trip.cargo).code; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:518' }); return null; } })(),
      safety: (function () {
        try {
          const r = require('./cargotypes').resolve(trip.cargo);
          if (r.code) { const x = db.prepare('SELECT safety_rules FROM cargo_types WHERE code=?').get(String(r.code)); if (x && x.safety_rules && String(x.safety_rules).trim()) return String(x.safety_rules).trim(); }
        } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:523' }); }
        return trip.cargo_safety || null;
      })(),
      qty: trip.qty != null ? trip.qty : null, tons: trip.tons != null ? trip.tons : null,
      declared_value: trip.declared_value != null ? trip.declared_value : null,
      condition: trip.cargo_condition_loading || null,
      pack: trip.cargo_pack || null,
      condition_delivery: trip.cargo_condition_delivery || null,
      condition_note: trip.cargo_condition_loading_note || null,
      insurance: (trip.ins_company) ? { company: trip.ins_company, price: trip.ins_price != null ? trip.ins_price : null } : null,
      requirements: trip.cargo_requirements || null,
      // بند BOL-PRINT-FIELDS (2026-12-25): حقول موجودة في الداتا ومكانتش بتوصل للمستند
      container: { no: trip.container_no || null, type: trip.container_type || null, weight: trip.container_weight != null ? trip.container_weight : null },
      stops: (function () { try { const v = trip.stops ? (typeof trip.stops === 'string' ? JSON.parse(trip.stops) : trip.stops) : null; return Array.isArray(v) ? v.slice(0, 12) : []; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:536' }); return []; } })(),
      intl: { country: trip.country || null, customs_port: trip.customs_port || null, customs_bearer: trip.customs_bearer || null },
      // BOL-PRINT-FIELDS (٢٩ ديسمبر ٢٠٢٦): التصاريح — المصدر كيان offers (permit_req/type/no/exp)، ومفيش صف إلا لما فيه قيمة
      permit: { req: trip.permit_req || null, type: trip.permit_type || null, no: trip.permit_no || null, exp: trip.permit_exp || null },
      // BOL-PRINT-FIELDS (٢٩ ديسمبر ٢٠٢٦، أمر محمد): تصاريح النقلة (شركة/مقاول) موجودة على العملية ومكانتش بتوصل للمستند
      permits: { company: trip.company_permit || null, contractor: trip.contractor_permit || null },
    },
    truck: {
      type: (truck && truck.type) || trip.truck || null, plate: (truck && truck.head_plate) || trip.plate || null,
      trailer: (truck && truck.trailer_plate) || trip.trailer || null,
      license_unit: (truck && truck.license_unit) || null, head_exp: (truck && truck.head_exp) || null,
      traffic_dept: (truck && truck.traffic_dept) || null,   // «وحدة المرور» عمود مستقل عن رقم الرخصة (license_unit)
      // بند 525: تأمين الناقل — رقم الوثيقة وشركتها وتاريخ سريانها على البوليصة
      ins_policy_no: (truck && truck.insurance_policy_no) || null, ins_company: (truck && truck.insurance_company) || null, ins_exp: (truck && truck.insurance_exp) || null,
      driver: { name: (driver && driver.name) || trip.driver_name || null, phone: (driver && driver.phone) || null, license_no: (driver && driver.license_no) || null },
    },
    detention: {   // العطلة بالساعات: بروفايل كل مكان + عملته (العطلة بعملة مكانها، من غير تحويل) + بنود المكان المطبوعة في نص البند
      load_profile: profL, unload_profile: profU, client_profile: profC, terms: profTerms,
      hours: { load: trip.det_load_hours != null ? +trip.det_load_hours : null, unload: trip.det_unload_hours != null ? +trip.det_unload_hours : null, nights: trip.det_hours_nights != null ? +trip.det_hours_nights : null },
      kind: trip.det_kind_eff || trip.det_kind || null,
      currency_s: trip.det_hours_s_cur || null, currency_c: trip.det_hours_c_cur || null,
      amount_s: trip.det_amount_s != null ? trip.det_amount_s : (trip.s_det != null ? +trip.s_det : null),
      amount_c: trip.det_amount_c != null ? trip.det_amount_c : (trip.c_det != null ? +trip.c_det : null),
      client_decision: trip.det_client || null,
      // 2026-12-18 (بند ٤١١ و١٦٧): مين يتحمل العطلة والسعر وكسر المدة — من عرض سعر النقلة، ولو مش محدد من الإعدادات
      bearer: (() => { try { const f = trip.offer ? db.prepare('SELECT det_bearer FROM offers WHERE code=?').get(trip.offer) : null; return (f && f.det_bearer) || String((D.getSettings() || {}).det_rate_bearer || '').trim() || null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:561' }); return null; } })(),
      rate_c: (() => { try { const f = trip.offer ? db.prepare('SELECT det_rate FROM offers WHERE code=?').get(trip.offer) : null; const v = f && f.det_rate; return v != null && v !== '' ? +v : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:562' }); return null; } })(),
      rate_s: (() => { try { const f = trip.offer ? db.prepare('SELECT det_rate_s FROM offers WHERE code=?').get(trip.offer) : null; const v = f && f.det_rate_s; return v != null && v !== '' ? +v : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:563' }); return null; } })(),
      free_load_h: (() => { try { const f = trip.offer ? db.prepare('SELECT det_free_load FROM offers WHERE code=?').get(trip.offer) : null; const d = f && f.det_free_load; return d != null && d !== '' ? +d * 24 : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:564' }); return null; } })(),
      free_unload_h: (() => { try { const f = trip.offer ? db.prepare('SELECT det_free_unload FROM offers WHERE code=?').get(trip.offer) : null; const d = f && f.det_free_unload; return d != null && d !== '' ? +d * 24 : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:565' }); return null; } })(),
      block_hours: (() => { try { const v = (D.getSettings() || {}).det_block_hours; return v != null && v !== '' ? +v : 6; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:566' }); return 6; } })(),
    },
    money: {
      currency: trip.c_cur || 'جنيه', C: C, detention: det, overnight: ovn, permits: permits,
      // 2026-12-22 (قرار محمد عبر main): الضريبة مقفولة لحد التسجيل في القيمة المضافة.
      // مفيش سويتش تسجيل في settings؛ company_tax_id موجود بالفعل (الرقم الضريبي للشركة) فمينفعش يكون هو السويتش.
      // السويتش: settings.vat_registered = true|1|نعم. غايبة أو أي قيمة تانية ⇒ مقفول ⇒ السطر مش بيتولد في الـHTML خالص.
      vat_registered: vatReg,
      client_base: (trip.client_price != null && +trip.client_price > 0) ? r2m(+trip.client_price) : cRate, offer_code: trip.offer || null,
      // 2026-12-22 (محمد عبر main): السطر يعرض إجمالي النقل مش سعر الوحدة. مقطوع لو العميل متفق على client_price، وإلا سعر × كمية.
      // العرض بس — compute.clientTotal والحساب زي ما هما.
      transport_value: (trip.client_price != null && +trip.client_price > 0) ? r2m(+trip.client_price) : (cRate != null && _qty != null ? r2m(cRate * _qty) : null),
      transport_rate: (trip.client_price != null && +trip.client_price > 0) ? null : cRate,
      transport_qty: (trip.client_price != null && +trip.client_price > 0) ? null : _qty,   // 2026-12-09 (F2b): القيمة المطبوعة = إجمالي النقل (سعر الطن × الكمية) لا سعر الطن وحده      // السعر المتفق عليه مع العميل (من العرض) — هذا الذي يُطبع
      vat_rate: vatRate, vat_recorded: vatRecorded, vat: vat, vat_base_mode: (trip.vat_base_mode || 'value'), vat_base_amt: (trip.vat_base_amt != null ? r2m(+trip.vat_base_amt) : null), vat_base_missing: !!trip._vat_base_missing,
      client_prevat: clientPreVat, client_total: clientTotal, supplier_total: suppTotal, expenses_customer: expC, expenses_company: expCo,
      // داخلي فقط — لا يُطبع على أي نسخة
      nawlon: nawlon, admin3: admin3, margin: margin,
      // ٢٩ ديسمبر ٢٠٢٦: الإداري اللي على العميل — بيتطبع في نسخة العميل عشان مجموع السطور يقفل على الإجمالي
      admin_client: _adminAmt || null, admin_client_pct: (_adminAmt && _mr.ok) ? _mr.pct.admin : null,
      // ٢٩ ديسمبر ٢٠٢٦ (moneyrule.js): تفصيل القاعدة — داخلي فقط، portal.js bolPublic بيشيله من أي نسخة برّه
      rule: _mr.ok ? {
        truck: _mr.truck, diff: _mr.diff, insurance_reserve: _mr.insurance_reserve, agent: _mr.agent,
        diesel: _mr.diesel, has_agent: _mr.has_agent,
        pct: _mr.pct, mismatch: ruleMismatch, warnings: _mr.warnings,
        insurance_mode: _mr.insurance_mode, insurance_fixed: _mr.insurance_fixed,
      } : null,
    },
    // 2026-12-18 (بند ١٧٠): سطر الإحالة على البوليصة — وكيل ديزل اللي سجّل العميل
    ref_line: (() => { try { return require('./refline').refLine(client && client.agent, client && client.ref_code); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:595' }); return ''; } })(),
    // 2026-12-18 (بند ٤١٩): الشروط الخاصة على الطلب توصل للبوليصة
    special_terms: (() => { try { const f = trip.offer ? db.prepare('SELECT special_terms FROM offers WHERE code=?').get(trip.offer) : null; return f && f.special_terms ? String(f.special_terms).trim().slice(0, 300) : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:597' }); return null; } })(),
    delivery: { status: trip.qty_status || null, received: trip.unload_weight || trip.qty || null, short: trip.c_short || null, notes: trip.qty_review_note || null, pod: trip.pod || null },
    signatures: [],
  };
  // حقول غير موجودة أصلًا في النظام (جديدة معتمدة): المستلم، أوقات التحميل/التفريغ ومصدرها، القيمة المعلنة، اشتراطات الشحنة، ترخيص نقل المشغلة، تكلفة التصاريح، بيانات الوسيط الضريبية/السجل
  // 2026-12-09 (F1): receiver_name غير موجود في meta/db — أُزيل من الناقص
  // 2026-12-09 (F1): load_arrived_at غير موجود في meta/db — أُزيل من الناقص
  if (snap.route.distance_km == null) missing.push('route.distance_km');   // بعد الـfallback على km_loaded + km_empty
  // 2026-12-09 (F1): declared_value غير موجود في meta/db — أُزيل من الناقص
  // 2026-12-09 (F1): cargo_requirements غير موجود في meta/db — أُزيل من الناقص
  // قرار محمد ١٠ ديسمبر ٢٠٢٦: رخصة العربية وانتهاؤها خرجوا من شروط القفل — صفر من ٥٧٣ عربية على برود عندها license_unit،
  // وحقل فارغ على الأسطول ليس سببًا يمنع شحنة تتحرك. لو موجودين يُطبعان في «بيانات العربية»، ولو فاضيين لا يُطبع السطر إطلاقًا.
  // قرار Main ١٠ ديسمبر ٢٠٢٦: head_exp يبقى شرط قفل — ٥٤٠ من ٥٤٠ عربية على برود عندها التاريخ، وصفر منتهٍ اليوم
  if (!(truck && truck.head_exp) || String(truck.head_exp).slice(0, 10) < now().slice(0, 10)) missing.push('truck.head_exp (رخصة الشاحنة سارية وقت الإصدار)');
  // p79: شرط 16 يُضاف فقط إن كانت بيانات الوسيط ناقصة فعلًا (قبل ذلك كانت null ثابتة فمستحيل أن يُقفل)
  if (!brTax || !brCr) missing.push('parties.broker.tax_no/commercial_reg (بيانات الوسيط)');
  if (!(driver && driver.phone)) missing.push('truck.driver.phone');
  // p76 (2026-12-04): الشرط ده كان بيتضاف دايمًا فمستحيل يتقفل. نفس المطلوب بيتحقق فعليًا في gateReasons
  // من الإعدادات (company_tax_id + company_cr) — فأُزيل من هنا حتى لا يكون مكررًا ومستحيلًا.
  snap.missing = missing;
  // 2026-12-14 (طلب محمد عبر main): فصل ما يوقف الإصدار عن البنود التعريفية.
  // الخمسة هؤلاء أُضيفوا 2026-12-04 كبنود مستقبلية وأُزيلوا من قائمة المنع 2026-12-09 (الحقول غير موجودة في meta/db)،
  // فمكانها في الكتالوج للعرض فقط — لم توقف إصدارًا قط، وتظهر الآن كبنود تعريفية لا كأخطاء.
  const BOL_INFO = new Set([
    'money.permits_cost (حقل جديد: تكلفة التصاريح)',
    'parties.receiver.* (حقول جديدة على النقلة)',
    'route.times (أوقات وصل/بدأ/خلص + المصدر — جديدة)',
    'cargo.declared_value (جديد)',
    'cargo.requirements (جديد)',
  ]);
  snap.conditions = BOL_COND.map((l) => ({ key: l, label: l, ok: !missing.includes(l), owner: 'العمليات', level: BOL_INFO.has(l) ? 'info' : 'required' }));
  return snap;
}

// ==== p54h61+ : قالب طباعة البوليصة (٣ نسخ) + مولّد QR مستقل — مبني على العينات المعتمدة من المالك ٣ ديسمبر ====
// يطلّع مصفوفة 0/1 وSVG. الاستخدام: qrSvg('https://diziel.app/verify/K7Q4-M9XP')

const GF_EXP = new Uint8Array(512), GF_LOG = new Uint8Array(256);
{ let x = 1; for (let i = 0; i < 255; i++) { GF_EXP[i] = x; GF_LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; } for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]; }
const gmul = (a, b) => (a && b) ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0;

function rsDivisor(deg) { const res = new Array(deg).fill(0); res[deg - 1] = 1; let root = 1; for (let i = 0; i < deg; i++) { for (let j = 0; j < deg; j++) { res[j] = gmul(res[j], root); if (j + 1 < deg) res[j] ^= res[j + 1]; } root = gmul(root, 2); } return res; }
function rsEcc(data, deg) { const div = rsDivisor(deg); const res = new Array(deg).fill(0); for (const b of data) { const f = b ^ res.shift(); res.push(0); if (f) for (let i = 0; i < deg; i++) res[i] ^= gmul(div[i], f); } return res; }

// الإصدارات المدعومة (مستوى M، بلوك واحد): [إجمالي كلمات البيانات، كلمات التصحيح، سعة البايت]
const VERSIONS = { 1: { data: 16, ecc: 10, cap: 14 }, 2: { data: 26, ecc: 16, cap: 26 }, 3: { data: 44, ecc: 26, cap: 42 } };

function matrix(text) {
  const bytes = Buffer.from(text, 'utf8');
  let v = null;
  for (const k of [1, 2, 3]) if (bytes.length <= VERSIONS[k].cap) { v = k; break; }
  if (!v) throw new Error('qrgen: النص أطول من ٤٢ بايت');
  const V = VERSIONS[v], size = 17 + 4 * v;

  const bits = [];
  const push = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  push(0b0100, 4); push(bytes.length, 8);
  for (const b of bytes) push(b, 8);
  const capBits = V.data * 8;
  push(0, Math.min(4, capBits - bits.length));
  while (bits.length % 8) bits.push(0);
  const dataCw = [];
  for (let i = 0; i < bits.length; i += 8) dataCw.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  const pads = [0xec, 0x11]; let pi = 0;
  while (dataCw.length < V.data) dataCw.push(pads[pi++ % 2]);
  const ecc = rsEcc(dataCw, V.ecc);
  const all = dataCw.concat(ecc);

  const m = Array.from({ length: size }, () => new Array(size).fill(null));   // null=فاضي، 'F'=نمط ثابت، 'D'=بيانات
  const setF = (r, c, val) => { m[r][c] = { t: 'F', v: val }; };
  const finder = (r, c) => { for (let i = -1; i <= 7; i++) for (let j = -1; j <= 7; j++) { const rr = r + i, cc = c + j; if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue; const ii = Math.max(0, Math.min(6, i)), jj = Math.max(0, Math.min(6, j)); setF(rr, cc, (i < 0 || j < 0 || i > 6 || j > 6) ? 0 : (ii % 6 === 0 || jj % 6 === 0 || (ii >= 2 && ii <= 4 && jj >= 2 && jj <= 4)) ? 1 : 0); } };
  finder(0, 0); finder(0, size - 7); finder(size - 7, 0);
  for (let i = 8; i < size - 8; i++) { setF(6, i, i % 2 === 0 ? 1 : 0); setF(i, 6, i % 2 === 0 ? 1 : 0); }
  if (v >= 2) { const c = size - 7; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) setF(c + i, c + j, Math.max(Math.abs(i), Math.abs(j)) !== 1 ? 1 : 0); }
  setF(size - 8, 8, 1);   // dark module
  // حجز مناطق الـformat info
  const setR = (r, c) => { m[r][c] = { t: 'R', v: 0 }; };
  for (let i = 0; i <= 8; i++) { if (i !== 6) { setR(8, i); setR(i, 8); } }
  for (let i = 0; i < 8; i++) { setR(8, size - 1 - i); setR(size - 1 - i, 8); }

  let bitIdx = 0; const totalBits = all.length * 8;
  const bitAt = (k) => (all[k >> 3] >> (7 - (k & 7))) & 1;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col = 5;
    for (let i = 0; i < size; i++) {
      const r = upward ? size - 1 - i : i;
      for (const cc of [col, col - 1]) {
        if (m[r][cc] !== null) continue;
        let b = bitIdx < totalBits ? bitAt(bitIdx) : 0; bitIdx++;
        if ((r + cc) % 2 === 0) b ^= 1;   // قناع 0
        m[r][cc] = { t: 'D', v: b };
      }
    }
    upward = !upward;
  }

  // format info: مستوى M (00) + قناع 0 → 5 بت = 00000 → BCH
  const fmt = formatBits(0b00000);
  const posA = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  const posB = [[size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8], [size - 5, 8], [size - 6, 8], [size - 7, 8], [8, size - 8], [8, size - 7], [8, size - 6], [8, size - 5], [8, size - 4], [8, size - 3], [8, size - 2], [8, size - 1]];
  for (let i = 0; i < 15; i++) { m[posA[i][0]][posA[i][1]] = { t: 'F', v: (fmt >> (14 - i)) & 1 }; m[posB[i][0]][posB[i][1]] = { t: 'F', v: (fmt >> (14 - i)) & 1 }; }

  return m.map(row => row.map(cell => (cell && cell.v) ? 1 : 0));
}

function formatBits(data5) {
  let d = data5 << 10;
  const g = 0b10100110111;   // BCH(15,5) generator
  for (let i = 14; i >= 10; i--) if ((d >> i) & 1) d ^= g << (i - 10);
  return ((data5 << 10) | d) ^ 0b101010000010010;   // قناع الـformat الثابت
}

function qrSvg(text, { scale = 4, border = 4 } = {}) {
  const m = matrix(text), n = m.length, w = (n + border * 2) * scale;
  let rects = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (m[r][c]) rects += `<rect x="${(c + border) * scale}" y="${(r + border) * scale}" width="${scale}" height="${scale}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${w}" viewBox="0 0 ${w} ${w}"><rect width="${w}" height="${w}" fill="#fff"/><g fill="#000">${rects}</g></svg>`;
}

// BOL-FIVE-COPIES (٢٩ ديسمبر ٢٠٢٦، أمر محمد): ٥ نسخ (عميل · وكيل · مالك · سواق · مستلم) + نسخة ديزل داخلية.
// التصميم/اللون لكل نسخة، والتخطيط بيتحدد من COPY_LAYOUT (تخطيط العميل أو تخطيط المشغّل أو تخطيط المستلم).
const COPIES = {
  // BOL-COPY-NAME-ONE (٣١ ديسمبر ٢٠٢٦، مراجعة main): اسم النسخة كان بيختلف بين الشريط والعنوان والفوتر
  // («نسخة العمل» / «نسخة العميل» / «(الناقل)»). بقى اسم واحد قصير لكل نسخة، ومفيش (الشاحن)/(الناقل)
  // جنبه — صفة الأطراف مكانها جدول الأطراف وبند الوسيط، مش اسم النسخة.
  client:    { n: 1, color: '#1f2a44', onColor: '#ffffff', label: 'الأصل · أبيض · نسخة العميل', chip: 'نسخة العميل', note: '', agr: 'AGR-C-v3.1', doc: 'BOL-C-v1' },
  agent:     { n: 4, color: '#8E44AD', onColor: '#ffffff', label: 'بنفسجي · نسخة الوكيل', chip: 'نسخة الوكيل', note: 'مرجع العملية مطبوع عليها', agr: 'AGR-C-v3.1', doc: 'BOL-A-v1' },
  owner:     { n: 5, color: '#2E86C1', onColor: '#ffffff', label: 'أزرق · نسخة مالك العربية', chip: 'نسخة مالك العربية', note: 'لمتابعة النقلة على عربيته', agr: 'AGR-S-v2.1', doc: 'BOL-O-v1' },
  driver:    { n: 6, color: '#E67E22', onColor: '#ffffff', label: 'برتقالي · نسخة السائق', chip: 'نسخة السائق', note: 'تتوقّع من السائق في تطبيقه قبل التحرك', agr: 'AGR-S-v2.1', doc: 'BOL-D-v1' },
  receiver:  { n: 7, color: '#F2A4C0', onColor: '#1f2a44', label: 'وردي · نسخة المستلم', chip: 'نسخة المستلم', note: 'بتتفضل مع المستلم وقت الاستلام', agr: 'AGR-C-v3.1', doc: 'BOL-R-v1' },
  internal:  { n: 8, color: '#95A5A6', onColor: '#1f2a44', label: 'رمادي · نسخة ديزل الداخلية', chip: 'نسخة ديزل الداخلية', note: 'للملف الداخلي فقط — لا تُسلَّم لطرف خارجي', agr: 'AGR-S-v2.1', doc: 'BOL-I-v1' },
  diesel:    { n: 8, color: '#95A5A6', onColor: '#1f2a44', label: 'رمادي · نسخة ديزل الداخلية', chip: 'نسخة ديزل الداخلية', note: 'للملف الداخلي فقط — لا تُسلَّم لطرف خارجي', agr: 'AGR-S-v2.1', doc: 'BOL-I-v1' },
  carrier:   { n: 2, color: '#F5B301', onColor: '#1f2a44', label: 'أصفر · نسخة الناقل', chip: 'نسخة الناقل', note: 'بترجع موقعة بإثبات التسليم', agr: 'AGR-S-v2.1', doc: 'BOL-S-v1' },
  consignee: { n: 3, color: '#F2A4C0', onColor: '#1f2a44', label: 'وردي · نسخة المستلم', chip: 'نسخة المستلم', note: 'بتتفضل مع المستلم وقت الاستلام', agr: 'AGR-C-v3.1', doc: 'BOL-R-v1' },   // BOL-RECEIVER-COPY-DUP-CODE: كود المستلم مميز — مش كود نسخة العميل
  staff:     { n: 9, color: '#16A085', onColor: '#ffffff', label: 'أخضر · نسخة الستاف', chip: 'نسخة الستاف', note: 'لمتابعة التشغيل الداخلي — مش بتتسلّم لطرف خارجي', agr: 'AGR-S-v2.1', doc: 'BOL-T-v1' },
};
// BOL-COPIES-FOUR (٢ يناير ٢٠٢٧ — قرار محمد): البوليصة بتطلع **٤ نسخ**:
//   الأصل (عميل) · الناقل · المستلم · الوكيل/الستاف (نسخة واحدة).
//   كانوا ٦ (زاد عليهم ستاف منفصل + داخلية ديزل). التعريفات التانية **سايبها معرّفة في COPIES**
//   ومش داخلة المجموعة الرسمية — ترجع بسطر واحد لو القرار اتغيّر.
//   الأرقام ١·٢·٣·٤ = ترتيب الطباعة.
const BOL_COPY_SET = ['client', 'carrier', 'consignee', 'agent'];
const BOL_COPY_SET_RETIRED = ['staff', 'receiver', 'internal', 'diesel', 'owner', 'driver'];

// بنود الاتفاق (نص مبدئي مبني على قرارات المالك ٣ ديسمبر — بانتظار مراجعة المحامي)
// BOL-FIVE-COPIES: كل نسخة بتطبع بتخطيط من التلاتة الموجودة (عميل / مشغّل / مستلم) — مفيش تخطيط جديد.
const COPY_LAYOUT = { client: 'client', carrier: 'carrier', consignee: 'consignee', agent: 'carrier', owner: 'carrier', driver: 'carrier', receiver: 'consignee', internal: 'carrier', staff: 'carrier' };
const TERMS = {
  // 2026-12-18 (بند ٥٦٦، قرار محمد): الإصدار المعتمد v3.1 = الكتالوج الحالي + سطر الصفة + صندوق السقف. النص زي ما هو.
  'AGR-C-v3.1': [
    ['الأدوار', 'شركة الشبكة العنكبوتية للنقل البري («ديزل») وسيط شحن بين العميل والجهة المشغّلة، وليست ناقلًا. والجهة المشغّلة هي التي تنفّذ النقل.'],
    ['المسؤولية والتأمين', 'الجهة المشغّلة مسؤولة عن البضاعة من الاستلام للتسليم حسب الاتفاق، وبحد أقصى القيمة المعلنة في البوليصة. ديزل بتفرض على الناقل تأمين البضاعة على كل نقلة، ولو رفض بيوقّع إقرار بتحمّله المسؤولية قبل الإسناد.'],
    ['التحميل والتفريغ والانتظار', 'يُؤخذ الوقت المسموح وسعر الانتظار من عرض سعر النقلة، وتُسجَّل الأوقات من تطبيق السائق بالوقت والموقع. وتُراجَع الزيادة التي تتجاوز ١٠٪ من الوقت المسموح مع إدارة التشغيل قبل إصدار الفاتورة.'],
    ['التأخير', _lateText()],
    ['العجز والتلف', 'أي عجز أو تلف بيتثبت في البوليصة وقت الاستلام بالكمية والسبب والصور، وبتراجع قيمتها على حساب الجهة المشغّلة.'],
    ['السداد', 'التحصيل باسم شركة الشبكة العنكبوتية للنقل البري، خلال ٧ أيام من تسليم الفاتورة من ديزل بالبريدية.'],
    ['مدة الاتفاق', 'سنة من تاريخ الموافقة، وتتجدد تلقائي، وأي طرف يقدر ينهيه بإخطار قبلها بـ ٣٠ يوم.'],
    ['التعديل والتحقق', 'أي تعديل بعد التوقيع بيطلع إصدار جديد من البوليصة، والإصدار القديم بيفضل في السجل. للتأكد إن البوليصة أصلية: امسح الـ QR أو افتح diziel.app/verify واكتب الرقم. لو اتعدلت بعد الطباعة، الصفحة هتقول إن النسخة قديمة.'],
  ],
  'AGR-S-v2.1': [
    ['الأدوار', 'شركة الشبكة العنكبوتية للنقل البري («ديزل») وسيط شحن بين العميل والجهة المشغّلة، وليست ناقلًا. والجهة المشغّلة هي التي تنفّذ النقل.'],
    ['المسؤولية والتأمين', 'الجهة المشغّلة مسؤولة عن البضاعة من الاستلام للتسليم حسب الاتفاق، وبحد أقصى القيمة المعلنة في البوليصة. ديزل بتفرض على الناقل تأمين البضاعة على كل نقلة، ولو رفض بيوقّع إقرار بتحمّله المسؤولية قبل الإسناد.'],
    ['التحميل والتفريغ والانتظار', 'يُؤخذ الوقت المسموح وسعر الانتظار من عرض سعر النقلة، وتُسجَّل الأوقات من تطبيق السائق بالوقت والموقع. وتُراجَع الزيادة التي تتجاوز ١٠٪ من الوقت المسموح مع إدارة التشغيل قبل إصدار الفاتورة.'],
    ['التأخير', _lateText()],
    ['العجز والتلف', 'أي عجز أو تلف بيتثبت في البوليصة وقت الاستلام بالكمية والسبب والصور، وبتراجع قيمتها على حساب الجهة المشغّلة.'],
    ['السداد', 'ديزل بتصرف مستحق الجهة المشغّلة بعد استلام إثبات التسليم والتوقيع. العهدة والحجز وخصم المكتب بيتخصموا في كشف الحساب.'],
    ['مدة الاتفاق', 'سنة من تاريخ الموافقة، وتتجدد تلقائي، وأي طرف يقدر ينهيه بإخطار قبلها بـ ٣٠ يوم.'],
    ['التعديل والتحقق', 'أي تعديل بعد التوقيع بيطلع إصدار جديد من البوليصة، والإصدار القديم بيفضل في السجل. للتأكد إن البوليصة أصلية: امسح الـ QR أو افتح diziel.app/verify واكتب الرقم. لو اتعدلت بعد الطباعة، الصفحة هتقول إن النسخة قديمة.'],
  ],
};

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (v) => (v == null || v === '') ? '—' : Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dtm = (s) => esc(s || '—');
const fmtDt = (s) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : String(s || '—'); };

function row2(l1, v1, l2, v2) {
  return `<tr><th>${esc(l1)}</th><td>${v1}</td><th>${esc(l2)}</th><td>${v2}</td></tr>`;
}

function section(n, title, body) {
  return `<div class="sec"><div class="sec-h"><span class="sec-n">${n}</span>${esc(title)}</div>${body}</div>`;
}

// 2026-12-09: قاعدة المحاسب للشروط — وعاء الضريبة بقى محسوب من البوليصة نفسها بدل علامة يدوية.
// القاعدة المعتمدة: ١٤٪ على نقل البضائع، والوعاء إما الإجمالي قبل الضريبة (ديزل بائع) أو العمولة (ديزل وكيل) — الاتنين مسموحين.
function vatBaseCheck(snap, opCode) {
  const m = (snap && snap.money) || {};
  // VAT-OFF-PRINT (٢٩ ديسمبر ٢٠٢٦، قرار محمد عبر main): بوابة الطباعة كانت بتقفل أي بوليصة شركة مش مسجّلة
  //   في الضريبة، لأن الضريبة المحسوبة = ٠ مش ١٤٪. الضريبة بقت تُطلب **بس** لما تكون مفعّلة فعلًا
  //   (سويتش البوليصة أو التفعيل المعتبر من vatgate). مقفولة ⇒ البوليصة تتطبع من غير سطر ضريبة.
  try {
    const VG = require('./vatguard');
    const _op = db.prepare('SELECT * FROM operations WHERE code=?').get(String(opCode || ''));   // TEST-FILTER: قراءة سجل واحد بالكود
    if (VG && typeof VG.vatApplies === 'function' && !VG.vatApplies(_op)) return { key: 'vat_base', ok: true, off: true, rate: null, vat: null, on_total: null, on_commission: null, commission: null, why: null };
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:785' }); /* لو vatguard مش متحمّل نكمل بالفحص القديم — مش بنفتح البوابة بالغلط */ }
  // ٢٩ ديسمبر ٢٠٢٦ (قرار محمد 300111282): قاعدة الضريبة إجبارية على الطلب — البوابة ترفض لو مش محددة.
  if (!String(m.vat_base_mode || '').trim()) return { key: 'vat_base', ok: false, why: 'وعاء الضريبة مش محدد على الطلب — اختار «إجمالي» أو «عمولة» الأول' };
  const r2 = (x) => Math.round(x * 100) / 100;
  // VAT-RATE-ONE-SOURCE (٢ يناير ٢٠٢٧): نفس دالة المسارات التانية — مفيش ٠٫١٤ بصمت.
  const rate = (m.vat_rate != null && m.vat_rate !== '') ? +m.vat_rate : require('./vatrate').rate({});
  const vat = (m.vat != null && m.vat !== '') ? r2(+m.vat) : null;
  // VAT-BASE-RECORDED (٢٩ ديسمبر ٢٠٢٦، قرار محمد عبر main): الفحص كان بياخد الوعاء من client_prevat (١٨٬٢٠٠)
  //   بينما النظام بيحسب الضريبة على الوعاء المسجّل vat_base_amt (١٨٬٧٤٦ = ١٨٬٢٠٠ + ٣٪ إدارية) ⇒ ٢٬٦٢٤٫٤٤.
  //   البوابة كانت بتقفل بوليصة سليمة. الوعاء المسجّل هو الحاكم لو موجود؛ الحساب نفسه ما اتغيّرش.
  const _vbAmt = (m.vat_base_amt != null && m.vat_base_amt !== '' && isFinite(+m.vat_base_amt)) ? +m.vat_base_amt : null;
  const total = _vbAmt != null ? _vbAmt : ((m.client_prevat != null && m.client_prevat !== '') ? +m.client_prevat : null);
  let comm = 0;
  try { const o = require('./compute').computeAll().maps.ops.get(opCode); comm = o ? (+o.commission_amt || 0) : 0; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:797' }); comm = 0; }
  if (!comm) { try { const r = db.prepare('SELECT commission FROM operations WHERE code=?').get(opCode); comm = r ? (+r.commission || 0) : 0; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:798' });} }   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
  // NO-HARDCODED-RATE: نفس النسبة المقروءة فوق (rate) — مفيش ٠٫١٤ مكتوبة هنا.
  const onTotal = total == null ? null : r2(total * rate);
  const onComm = comm > 0 ? r2(comm * rate) : null;
  const out = { key: 'vat_base', rate: rate, vat: vat, on_total: onTotal, on_commission: onComm, commission: comm };
  if (vat == null) return Object.assign(out, { ok: false, why: 'الضريبة غير محسوبة على البوليصة' });
  // VAT-RATE-ONE-SOURCE: المقارنة على نسبة النظام الفعلية، مش ٠٫١٤ مكتوبة
  if (Math.abs(rate - require('./vatrate').rate({})) > 1e-9) return Object.assign(out, { ok: false, why: 'نسبة الضريبة على البوليصة ' + r2(rate * 100) + '% مش نسبة النظام (' + r2(require('./ratedefaults').DEFAULT_VAT_RATE * 100) + '%)' });
  const okT = onTotal != null && Math.abs(vat - onTotal) <= 0.01;
  const okC = onComm != null && Math.abs(vat - onComm) <= 0.01;
  const _m = String(m.vat_base_mode || 'value');
  if (_m === 'commission') { if (onComm != null && Math.abs(vat - onComm) <= 0.01) return Object.assign(out, { ok: true, base: 'commission' }); return Object.assign(out, { ok: false, why: 'وعاء الضريبة على النقلة = العمولة، والضريبة المحسوبة ' + vat + ' ج.م ليست ١٤٪ على العمولة (' + (onComm == null ? 'العمولة غير مسجّلة' : onComm) + ')' }); }
  // ٢٩ ديسمبر ٢٠٢٦ (قرار محمد 300091906): البوابة تتحقق من الوعاء **المختار** على النقلة، مش من أي وعاء يطابق.
  //   اختيار «إجمالي» ⇒ الضريبة لازم = ١٤٪ × الإجمالي؛ اختيار «عمولة» ⇒ ١٤٪ × العمولة. مفيش قبول بالبديل.
  if (okT) return Object.assign(out, { ok: true, base: 'total' });
  if (onTotal == null && okC) return Object.assign(out, { ok: true, base: 'commission' });
  return Object.assign(out, { ok: false, why: 'الضريبة المحسوبة ' + vat + ' ج.م ليست ١٤٪ على الإجمالي (' + (onTotal == null ? '—' : onTotal) + ') ولا على العمولة (' + (onComm == null ? '—' : onComm) + ')' });
}

// أسباب قفل الطباعة (print-gate): كل سبب + مين مسؤول عنه
// قرار محمد ١٠ ديسمبر: قفل «القيمة المعلنة» جاهز في الكود ومطفي لحد ما الخانة تتفعّل.
// قرار محمد ٢٦ ديسمبر (268427289): القفل **مفعّل افتراضيًا** — الغياب = شغال. الإطفاء بمفتاح صريح off.
function declaredValueGateOn() {
  try { const r = db.prepare("SELECT v FROM settings WHERE k='bol_declared_value_gate'").get(); if (!r) return true;
    let v = r.v; try { v = JSON.parse(v); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:820' });}
    if (v === 'off' || v === false || v === 0) return false;
    return v === 'on' || v === true || v === 1; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:822' }); return true; }
}
// قرار محمد 2026-12-15: لا تحميل بدون توقيع السائق على إقرار التضامن — والبوابة مقفولة افتراضيًا
// لحد ما شاشة التحميل تطلب التوقيع، والفتح بإعداد bol_driver_joint_sig_gate.
// 2026-12-22 (قرار محمد): الغياب = البوابة شغالة (منع)، والقيمة بتتقرا boolean مش نص.
// قبل كده: المفتاح مش موجود على برود → false → البوابة مطفية → مرحلة التحميل بتتسجل قبل أي بوليصة.
function jointSigGateOn() {
  try { const r = db.prepare("SELECT v FROM settings WHERE k='bol_driver_joint_sig_gate'").get(); return require('./warngate').flag(r ? r.v : null, true); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:829' }); return true; }
}

// بند 508 (قرار محمد): تأمين المسؤولية المهنية للوسيط — رقم الوثيقة وشركتها وسريانها من الإعدادات.
// فاضي = السطر بيطبع «غير مسجّل» (مفيش قفل: البند إثبات، والقفل قرار تاني).
function settingText(k) {
  try {
    const S = (D.getSettings && D.getSettings()) || {};
    const v = S[String(k)];
    return String(v == null ? '' : (typeof v === 'object' ? '' : v)).trim();
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:839' }); return ''; }
}
function piLine() {
  const co = settingText('pi_insurer'), no = settingText('pi_policy_no'), exp = String(settingText('pi_exp')).slice(0, 10);
  const okExp = /^\d{4}-\d{2}-\d{2}$/.test(exp);
  const parts = [];
  if (co) parts.push(co);
  if (no) parts.push('وثيقة رقم ' + no);
  if (okExp) parts.push('سارية حتى ' + exp);
  return { ok: !!(co && no && okExp), text: parts.length ? parts.join(' · ') : 'غير مسجّل' };
}
function gateReasons(snap, opts) {
  const r = [];
  // بند 525 (قرار محمد ١٨ ديسمبر): رقم وثيقة تأمين الناقل — القفل خلف مفتاح insure_policy_gate (مطفي افتراضيًا).
  // مطفي = السطر بيطبع «غير مسجّل» والبوليصة بتعدي؛ مفتوح = البوليصة بتتقفل لحد ما الرقم يتسجل.
  // INS-POLICY-OPTIONAL (قرار محمد ٢٥٨٠٩٠٢٣٢ · ٢٦ ديسمبر ٢٠٢٦): رقم وثيقة تأمين الناقل اختياري — لو موجود بيتكتب
  // في البوليصة، ولو مش موجود التحميل بيمشي. القاعدة القديمة (المنع بغض النظر عن insure_policy_gate) اتشالت
  // لأنها كانت منسوبة لقرار محمد ٢٥ ديسمبر ٩:٠١ م — والقرار ده مش موجود في قرارات محمد.
  // بوابة إخطار شركة التأمين قبل التحميل **مش موجودة في النشرة دي** (قرار محمد ٢:١٩ص ٢٦ ديسمبر ٢٠٢٦).
  // البند INSURER-NOTICE-GATE مسجّل في القايمة الرئيسية كمنع إطلاق «قبل أول عميل حقيقي»، ومربوط بتجديد عرض التأمين:
  // التصميم (٣ أعمدة ins_notice_at/by/channel + راوت POST /api/operations/<code>/ins-notice + ٤٠٩ INS_NOTICE_MISSING
  // عند «تم التحميل» بغض النظر عن insure_policy_gate + استثناء حسابي ٣/١٥٩ بسبب مسجّل + إعفاء السودان) في وصف البند — صفر كود.
  if (opts && opts.lawyer_draft !== false) r.push('مراجعة المحامي للبنود (المالك)');
  if (!opts || !opts.broker_reg_ready) r.push('تسجيل السجل التجاري والرقم الضريبي في الإعدادات (مدير النظام)');
  const vb = (opts && opts.vat_base) || null;
  const vatOk = !!(vb === true || (vb && vb.ok));
  if (!vatOk) r.push('وعاء الضريبة على العمولة (قاعدة المحاسب: ١٤٪ على الإجمالي أو على العمولة)' + ((vb && vb.why) ? ' — ' + vb.why : ''));
  if (snap && snap.money && snap.money.vat_base_missing) { const _l = 'العمولة'; r.push('وعاء الضريبة المختار على النقلة (' + _l + ') والعمولة غير مسجلة — سجّل نسبة أو مبلغ العمولة، أو غيّر وعاء الضريبة'); }
  const MISS_AR = { 'route.from_place': 'مكان التحميل غير مسجَّل على العرض', 'route.to_place': 'مكان التنزيل غير مسجَّل على العرض' };
  for (const m of (snap.missing || [])) r.push((MISS_AR[m] ? MISS_AR[m] + ' — ' + m : m) + ' (الأوبريشن)');
  try { if (declaredValueGateOn() && !(opts && opts.reprint) && (!snap || !snap.cargo || snap.cargo.declared_value == null)) r.push('البوليصة محتاجة القيمة المعلنة للبضاعة — اكتبها في عرض السعر أو على النقلة (الأوبريشن)'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:869' });}
  return r;
}

// p76: القايمة الكاملة (3 شروط ثابتة + شروط البوليصة) بحالة كل بند — للعرض في شاشة العمليات.
function gateConditions(snap, opts) {
  const out = [];
  out.push({ key: 'lawyer_review', label: 'مراجعة المحامي للبنود (المالك)', ok: !(opts && opts.lawyer_draft !== false), owner: 'المالك' });
  out.push({ key: 'broker_reg', label: 'تسجيل السجل التجاري والرقم الضريبي في الإعدادات (مدير النظام)', ok: !!(opts && opts.broker_reg_ready), owner: 'مدير النظام' });
  const vbc = (opts && opts.vat_base) || null;
  const vatOk2 = !!(vbc === true || (vbc && vbc.ok));
  try { if (INS.policyGateOn()) out.push({ key: 'insure_policy', label: 'رقم وثيقة تأمين الناقل مسجَّل على الشاحنة', ok: !!(snap && snap.truck && String(snap.truck.ins_policy_no || '').trim()), level: 'optional', owner: 'العمليات' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:880' });}
  out.push({ key: 'vat_base', label: 'وعاء الضريبة على العمولة (قاعدة المحاسب: ١٤٪ على الإجمالي أو على العمولة)', ok: vatOk2, owner: 'المحاسب', why: (vbc && vbc.why) || null, detail: (vbc && typeof vbc === 'object') ? { rate: vbc.rate, vat: vbc.vat, on_total: vbc.on_total, on_commission: vbc.on_commission, base: vbc.base || null } : null });
  for (const c of (snap && snap.conditions) || []) out.push(Object.assign({ level: 'required' }, c));
  return out;
}


// 2026-12-07: snapshot يخرج بأسماء (route.from_place / cargo.desc / delivery.received / receiver.delivery_date ...)
// والقالب يقرأ أسماء أخرى (R.from / CG.type / DL.weight / P.receiver.due ...). من غير الوسيط هذا يخرج نص البوليصة «—»
// رغم إن البيانات موجودة. الوسيط بيقبل الشكلين.
function docData(s) {
  const P = s.parties || {}, R = s.route || {}, CG = s.cargo || {}, T = s.truck || {}, M = s.money || {}, DL = s.delivery || {};
  const g = (o, k) => (o && o[k] != null && o[k] !== '') ? o[k] : null;
  const LOAD = R.load_times || R.load || {}, UN = R.unload_times || R.unload || {};
  const tm = (o) => ({ arrived: g(o, 'arrived_at') || g(o, 'arrived'), started: g(o, 'started_at') || g(o, 'started'), finished: g(o, 'done_at') || g(o, 'finished'), source: g(o, 'source'), result: g(o, 'result') });
  const ins = CG.insurance;
  return {
    P: {
      shipper: { name: g(P.shipper, 'name'), tax: g(P.shipper, 'tax') || g(P.shipper, 'tax_no'), contact: g(P.shipper, 'contact'), phone: g(P.shipper, 'phone'), address: g(P.shipper, 'address') },
      receiver: { name: g(P.receiver, 'name'), due: g(P.receiver, 'due') || g(P.receiver, 'delivery_date'), contact: g(P.receiver, 'contact'), phone: g(P.receiver, 'phone'), address: g(P.receiver, 'address') },
      broker: { name: g(P.broker, 'name'), reg: g(P.broker, 'reg') || g(P.broker, 'commercial_reg'), license: g(P.broker, 'license') || g(P.broker, 'transport_license'), contact: g(P.broker, 'ops_contact') || g(P.broker, 'contact'), phone: g(P.broker, 'phone'), tax: g(P.broker, 'tax_no') || g(P.broker, 'tax') },
      // BOL-AGENT-MISSING: الوكيل طرف على البوليصة (السجل من parties أو agents) — كان بيطلع فاضي
      agent: { name: g(P.agent, 'name'), code: g(P.agent, 'code'), ref: g(P.agent, 'ref'), phone: g(P.agent, 'phone') },
      operator: P.operator || {},
    },
    R: { from: g(R, 'from') || g(R, 'from_place'), to: g(R, 'to') || g(R, 'to_place'), distance_km: g(R, 'distance_km'), distance_source: R.distance_source || null, note: g(R, 'note'), load_times: tm(LOAD), unload_times: tm(UN) },
    // BOL-PRINT-FIELDS (٢٩ ديسمبر ٢٠٢٦): بعض البوالص القديمة خزّنت الحاويات والجمارك على جذر cargo
    // (container_no / customs_port / country) مش جوه container و intl — فكانت بتتطبع فاضية.
    // القراءة بقت تقبل الشكلين، والوقفات بتتقبل نص JSON زي ما بتتقبل مصفوفة.
    CG: { type: g(CG, 'type') || g(CG, 'desc'), code: g(CG, 'code'), safety: g(CG, 'safety'),
      container: { no: g(CG.container || {}, 'no') || g(CG, 'container_no'), type: g(CG.container || {}, 'type') || g(CG, 'container_type'), weight: g(CG.container || {}, 'weight') != null ? g(CG.container || {}, 'weight') : g(CG, 'container_weight') },
      stops: (function () { try { const v = Array.isArray(CG.stops) ? CG.stops : (typeof CG.stops === 'string' ? JSON.parse(CG.stops) : null); return Array.isArray(v) ? v : []; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:911' }); return []; } })(),
      permit: { req: g(CG.permit || {}, 'req'), type: g(CG.permit || {}, 'type'), no: g(CG.permit || {}, 'no'), exp: g(CG.permit || {}, 'exp') },
      permits: { company: g(CG.permits || {}, 'company') || g(CG, 'company_permit'), contractor: g(CG.permits || {}, 'contractor') || g(CG, 'contractor_permit') },
      intl: { country: g(CG.intl || {}, 'country') || g(CG, 'country') || g(CG, 'origin_country'), port: g(CG.intl || {}, 'port') || g(CG.intl || {}, 'customs_port') || g(CG, 'customs_port'), bearer: g(CG.intl || {}, 'bearer') || g(CG.intl || {}, 'customs_bearer') }, condition: g(CG, 'condition'), pack: g(CG, 'pack'), count: g(CG, 'count') || g(CG, 'qty'), weight: g(CG, 'weight') || (CG.tons != null ? CG.tons + ' طن' : null), declared_value: g(CG, 'declared_value'), insurance: ins && ins.company ? (ins.company + (ins.price != null ? ' — ' + ins.price : '')) : ins, requirements: g(CG, 'requirements') },
    T: T, M: M,
    DL: { status: g(DL, 'status'), received_full: DL.received_full != null ? DL.received_full : (DL.status === 'كاملة' || DL.status === 'اتسلمت كاملة'), count: g(DL, 'count'), weight: g(DL, 'weight') || g(DL, 'received'), shortage: g(DL, 'shortage') || g(DL, 'short'), notes: g(DL, 'notes'), photos: DL.photos || (DL.pod ? [DL.pod] : []) },
  };
}

// 2026-12-15 (طلب تطبيق العميل): كل خلية <td> تاخد data-label بعنوان عمودها.
// التطبيق بيحوّل الجداول لصفوف مفتاح/قيمة على الموبايل، ومن غير العنوان التحويل بيبقى تخمين على الأعمدة.
// ليس تغييرًا بصريًا: سمة إضافية فقط — الطباعة والـPDF كما هما.
function addDataLabels(html) {
  const strip = (s) => String(s).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  const attr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return String(html).replace(/<table\b[^>]*>[\s\S]*?<\/table>/g, (table) => {
    const rows = table.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/g) || [];
    if (!rows.length) return table;
    let heads = [];
    for (const r of rows) {
      const cells = r.match(/<(th|td)\b[^>]*>[\s\S]*?<\/\1>/g) || [];
      if (cells.length && cells.every((c) => /^<th\b/.test(c))) { heads = cells.map((c) => strip(c)); break; }
    }
    let out = table;
    for (const r of rows) {
      const cells = r.match(/<(th|td)\b[^>]*>[\s\S]*?<\/\1>/g) || [];
      if (!cells.some((c) => /^<td\b/.test(c))) continue;
      let lastTh = '', idx = 0;
      const rebuilt = r.replace(/<(th|td)\b([^>]*)>([\s\S]*?)<\/\1>/g, (m, tag, attrs, body) => {
        if (tag === 'th') { lastTh = strip(body); idx += 1; return m; }
        const label = lastTh || heads[idx] || '';
        idx += 1;
        if (!label || /\bdata-label=/.test(attrs)) return m;
        return '<td' + attrs + ' data-label="' + attr(label) + '">' + body + '</td>';
      });
      out = out.replace(r, () => rebuilt);
    }
    return out;
  });
}

function printHtmlRaw(bol, copyKey, opts) {
  opts = opts || {};
  const C = COPIES[copyKey]; if (!C) throw new Error('copyKey؟');
  const LAY = COPY_LAYOUT[copyKey] || copyKey;   // BOL-FIVE-COPIES: التخطيط من النسخة، واللون/الاسم من COPIES
  let s = typeof bol.snapshot === 'string' ? JSON.parse(bol.snapshot) : bol.snapshot;
  // BOL-RECEIVER-FIELDS-EMPTY (٢٩ ديسمبر ٢٠٢٦): بوالص اتصدرت قبل ما المستلم يبقى إجباري على الإصدار
  // لقطتها فيها parties.receiver فاضي/ناقص — والبيانات موجودة على النقلة. بنكمّل وقت الطباعة
  // (نسخة المستلم واللينك العام بيرندروا من نفس الدالة) من غير ما نلمس صف البوليصة نفسه.
  try {
    const _rcv = (s && s.parties && s.parties.receiver) || null;
    if (!_rcv || !String(_rcv.name || '').trim() || !String(_rcv.phone || '').trim()) {
      const _op = db.prepare('SELECT receiver_name,receiver_phone,receiver_contact,receiver_address,delivery_date FROM operations WHERE code=?').get(String(bol.op_code || ''));
      if (_op && (_op.receiver_name || _op.receiver_phone)) {
        s = Object.assign({}, s, { parties: Object.assign({}, (s && s.parties) || {}) });
        s.parties.receiver = Object.assign({}, _rcv || {}, {
          name: (_rcv && _rcv.name) || _op.receiver_name || null,
          phone: (_rcv && _rcv.phone) || _op.receiver_phone || null,
          contact: (_rcv && _rcv.contact) || _op.receiver_contact || null,
          address: (_rcv && _rcv.address) || _op.receiver_address || null,
          delivery_date: (_rcv && _rcv.delivery_date) || _op.delivery_date || null,
        });
      }
    }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:975' });}

  const DD = docData(s); const P = DD.P, R = DD.R, CG = DD.CG, T = DD.T, M = DD.M, DL = DD.DL;
  // حالة التسليم: الـsnapshot يأخذ qty_status (مراجعة الكمية) — وإن كان فارغًا نأخذ حالة النقلة نفسها
  if (opts.live && opts.live.delivery) { if (!DL.status) DL.status = opts.live.delivery.status; if (DL.weight == null && opts.live.delivery.weight != null) DL.weight = opts.live.delivery.weight; }
  const sigs = bol.signatures || [];
  const sigOf = (role) => sigs.find(x => x.role === role) || null;
  //   2026-12-07 (طلب محمد): الـQR يفتح صفحة تتبع الشحنة العامة /b/<كود التحقق> — مسار + مراحل + صلاحية النسخة.
  const baseUrl = String(opts.baseUrl || 'https://diziel.app').replace(/\/+$/, '');
  const verifyUrl = baseUrl + '/verify/' + encodeURIComponent(bol.verify_code || '');
  const trackUrl = baseUrl + '/b/' + encodeURIComponent(bol.verify_code || '');
  const qrInline = qrSvg(trackUrl, { scale: 4, border: 2 });
  // 2026-12-17 (بند 489): الإعداد waybill_terms هو المصدر. الكتالوج الثابت احتياطي بس لو الإعداد فاضي.
  const _wtTerms = String(((typeof D !== 'undefined' && D.getSettings && D.getSettings()) || {}).waybill_terms || '').trim();
  // 2026-12-18 (بند ١٧٠): سطر الإحالة في خانة بارزة على البوليصة
  const refLineTxt = String(s && s.ref_line || '').trim();
  // 2026-12-25 (أمر-٢٧٢): الإعداد بقى ٦ نقاط بلا أي سقف، وفلتر سقف العمولة (termsfilter) اتشال من مسار الطباعة — اللي في الإعداد بيتطبع بالحرف.
  // العنوان «المسؤولية عن البضاعة» بيتشال من أول النص بس، لأنه هو نفسه عنوان البند في termsFor.
  const _wtPrinted = _wtTerms ? String(_wtTerms).replace(/^المسؤولية عن البضاعة\s*\n+/, '') : '';
  const terms = BT.termsFor(C.agr, _wtPrinted, TERMS);   // 2026-12-21: التذكرة تتضاف على الكتالوج، ما تستبدلوش
  // 2026-12-07 (قواعد محمد): بند العطلة الافتراضي من جدول التسعير بيتطبع مع شروط البوليصة
  try { const PRc = require('./pricing'); const _ds = ((typeof D !== 'undefined' && D.getSettings && D.getSettings()) || {}); const dt = PRc.demurrageDefaultsText(PRc.get(), { bearer: _ds.det_rate_bearer, blockHours: _ds.det_block_hours }); if (dt && !terms.some(t => /^العطلة/.test(String(t[0] || '')))) terms.push(['العطلة (غرامة التأخير)', dt]); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:996' });}
  // 2026-12-18 (بند ٤١١): مين يتحمل العطلة وكسر المدة على البوليصة — نفس اللي بيتطبع على عرض السعر
  try { const _dl = require('./detline').detentionLine(s && s.detention); if (_dl) terms.push(['العطلة — مين يتحملها وكسر المدة', _dl]); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:998' });}
  // 2026-12-18 (بند ٤١٩): الشروط الخاصة على الطلب بتتطبع على البوليصة زي عرض السعر
  try { const _sr = require('./splterms').specialTermsRow(s && s.special_terms); if (_sr) terms.push(_sr); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1000' });}
  // 2026-12-07 (طلب محمد): قاعدة التسوية المحلية تتطبع على البوليصة
  if (!terms.some((t) => /^التصفية/.test(String(t[0] || '')))) terms.push(['التصفية (النقل المحلي)', ['١. لا تصفية إلا بثلاثة شروط: تسليم البوليصة، وسلامة البضاعة، وموافقة العميل على الصرف.',
'٢. الصرف يتم على الحسابات التي يعتمدها مالك السيارة لإدارة الحسابات، لا على أي حساب آخر.',
'٣. المسؤول عن التصفية: مالك السيارة.',
'٤. أوراق التفريغ: يُسأل العميل قبل التنفيذ هل يحتاج أوراقًا من التفريغ، وعند اللزوم تُبلَّغ الجهة المشغّلة، وتكون تكلفة إرسال الأوراق عليها، ويُرسل إليها عنوان الإرسال.'
  ].join('\n')]);
  const valid = bol.status === 'valid';
  const reasons = opts.gate ? gateReasons(s, opts) : [];
  // قرار محمد 2026-12-15: توقيع السواق على إقرار التضامن شرط للتحميل
  if (opts.gate && !opts.reprint && jointSigGateOn() && !sigs.some((x) => x.role === 'driver')) reasons.push('توقيع السواق على إقرار التضامن مع مالك الوحدة قبل التحميل (الأوبريشن)');
  //   2026-12-14 (توجيه main عبر وكيل البوليصة): أي بوليصة/نقلة معلّمة اختبار تُطبع بشارة «بيانات اختبار» — قبل ذلك كانت تخرج كأنها حقيقية
  const isTestDoc = require('./db').isTestVal(bol.is_test) || (!!s && (require('./db').isTestVal(s.is_test) || (!!s.trip && require('./db').isTestVal(s.trip.is_test))));

  // ترقيم الأقسام ديناميكي: المستلم بلا قسم أجرة فالترقيم يبقى متسلسلًا
  let sn = 0; const N = () => ++sn;
  const secs = [];
  const opCls = (P.operator && P.operator.supplier_class) || null;   // تصنيف المورد: عام / فرد / null

  // 2026-12-22 (قرار محمد 222136154 + طلب «سطر السقف جنب خانة توقيع العميل»):
  // جملة السقف معرّفة مرة واحدة، وبتتطبع في مكانين: صندوق الصفة فوق، وسطر بارز فوق مربعات التوقيع.
  // 2026-12-24 (أمر-٣٠٥): سقف عمولة الوساطة اتشال من البوليصة — نص المسؤولية بقى ٦ نقاط بلا أي سقف بمبلغ أو نسبة (meta.js هو المصدر).
  secs.push(section(N(), 'الأطراف', `<table class="t">
    ${row2('الشاحن (العميل)', LAY === 'carrier' ? `<span dir="ltr">${esc((P.shipper && P.shipper.code) || '—')}</span>` : `<b>${esc(P.shipper && P.shipper.name)}</b><br>${P.shipper && P.shipper.address ? 'العنوان: ' + esc(P.shipper.address) + '<br>' : ''}الرقم الضريبي: ${esc(P.shipper && P.shipper.tax || '—')}<br>المسؤول: ${esc(P.shipper && P.shipper.contact || '—')} · الهاتف: ${esc(P.shipper && P.shipper.phone || '—')}`,
      'المستلم', `<b>${esc(P.receiver && P.receiver.name)}</b><br>${P.receiver && P.receiver.address ? 'العنوان: ' + esc(P.receiver.address) + '<br>' : ''}ميعاد التسليم: ${esc(P.receiver && P.receiver.due || '—')}<br>المسؤول: ${esc(P.receiver && P.receiver.contact || '—')} · الهاتف: ${esc(P.receiver && P.receiver.phone || '—')}`)}
    ${row2('الوسيط', `<b>${esc(P.broker && P.broker.name)}</b>${(P.broker && P.broker.reg) ? '<br>السجل التجاري: ' + esc(P.broker.reg) : ''}${(P.broker && P.broker.tax) ? '<br>الرقم الضريبي: ' + esc(P.broker.tax) : ''}<br>المسؤول: ${esc(P.broker && P.broker.contact || '—')} · الهاتف: ${esc(P.broker && P.broker.phone || '—')}`,
      'الجهة المشغّلة (المسؤولة عن النقل)', `<b>${esc(P.operator && P.operator.name)}</b>${opCls === 'فرد' ? '' : ((P.operator && P.operator.tax_no) ? `<br>الرقم الضريبي: ${esc(P.operator.tax_no)}` : '') + ((P.operator && P.operator.transport_license) ? `<br>رخصة النقل البري: ${esc(P.operator.transport_license)}` : '')}`)}
    ${(P.agent && (P.agent.name || P.agent.code)) ? row2('الوكيل', `<b>${esc(P.agent.name || P.agent.code)}</b>${P.agent.ref ? '<br>مرجع العملية: ' + esc(P.agent.ref) + (P.agent.code ? '<br>كود الوكيل: ' + esc(P.agent.code) : '') : ''}${P.agent.phone ? '<br>الهاتف: ' + esc(P.agent.phone) : ''}`, '', '') : ''}
  </table>` + `<div class="cap"><span class="cap-h">قبل التوقيع — حدود مسؤولية ديزل</span><b>ديزل وسيط نقل بري وليست ناقلًا. تنفّذ النقل الجهة المشغّلة المذكورة في البوليصة، وهي وحدها المسؤولة عن البضاعة من الاستلام حتى التسليم.</b> <b>ولا يُخل ذلك بحق العميل في الرجوع على الناقل، وتتنازل له ديزل عن حقوقها قبله بقدر ما يلزم. ولا يسري أي حد للمسؤولية على ما لا يجيز القانون الاتفاق على استبعاده.</b><br><span class="cap-en" dir="ltr">Diziel is a land freight broker and is not a carrier. Carriage is performed by the operator named on this waybill, which alone is responsible for the goods from collection to delivery.</span><span class="cap-en" dir="ltr">This does not affect the customer's right of recourse against the carrier, and Diziel assigns to the customer its rights against the carrier to the extent necessary. No limitation of liability applies to anything the law does not permit to be excluded.</span></div>`));

  const tm = (t) => t || {};
  const LT = tm(R.load_times), UT = tm(R.unload_times);
  secs.push(section(N(), 'المسار والأوقات', `
    ${R.note ? `<div class="muted small">الطريق الذي يجب اتباعه: ${esc(R.note)}</div>` : ''}
    <div class="route">من: <b>${esc(R.from)}</b> &nbsp;←&nbsp; إلى: <b>${esc(R.to)}</b> &nbsp;·&nbsp; ${R.distance_km != null ? esc(R.distance_km + ' km' + (R.distance_source === 'offer' ? ' (حسب عرض السعر)' : '')) : ''}</div>
    <div class="muted small">من تطبيق السائق بالوقت والموقع</div>
    <table class="t times"><tr><th></th><th>وصل</th><th>بدأ</th><th>خلص</th><th>النتيجة</th></tr>
    <tr><th>التحميل</th><td>${dtm(LT.arrived)}</td><td>${dtm(LT.started)}${LT.source === 'يدوي' ? ' <span class="tag">يدوي</span>' : ''}</td><td>${dtm(LT.finished)}</td><td>${esc(LT.result || '—')}</td></tr>
    <tr><th>التفريغ</th><td>${dtm(UT.arrived)}</td><td>${dtm(UT.started)}${UT.source === 'يدوي' ? ' <span class="tag">يدوي</span>' : ''}</td><td>${dtm(UT.finished)}</td><td>${esc(UT.result || '—')}</td></tr></table>`));

  const LIVE = opts.live || null;
  if (LIVE && LIVE.stages && LIVE.stages.length) {
    secs.push(section(N(), 'مراحل الرحلة', `<table class="t stages"><tr><th style="width:7%">م</th><th style="width:43%">المرحلة</th><th style="width:29%">التاريخ والوقت</th><th style="width:21%">سجّلها</th></tr>
      ${LIVE.stages.map((x) => `<tr><td class="num" style="text-align:center">${x.n}</td><td>${esc(x.name)}${x.approx ? ' <span class="tag">تقريبي</span>' : ''}</td><td dir="ltr">${esc(fmtDt(x.at))}</td><td>${esc(x.by || '—')}</td></tr>`).join('')}</table>
      <div class="muted small">المراحل تُسجَّل من الشغل نفسه (تطبيق السائق والتشغيل). «تقريبي» = الوقت مسحوب من سجل التدقيق لا من جهاز.</div>`));
  }

  // 2026-12-15 (قرار main): قسم الشحنة per-copy بقائمة بيضاء — الحقل غير الموجود في القائمة لا يُطبع حتى لو كان ممتلئًا
  const CARGO_WHITE = {
    client: ['type', 'count', 'weight', 'condition', 'pack', 'declared_value', 'insurance', 'requirements', 'safety'],
    consignee: ['type', 'count', 'weight', 'condition', 'pack', 'declared_value', 'requirements', 'safety'],   //     consignee: ['type', 'count', 'weight', 'condition', 'pack', 'declared_value'],   // قرار محمد 2026-12-15: المستلم يمضي على التسليم، فقيمة البضاعة يجب أن تكون على الورقة التي مضى عليها
    carrier: ['type', 'count', 'weight', 'condition', 'pack', 'declared_value', 'requirements', 'safety'],   // قرار محمد 2026-12-15: قيمة البضاعة تظهر للسواق — المخفي أسرار تجارية بس (هامش/نولون/إدارية)
  };
  const _cw = CARGO_WHITE[copyKey] || CARGO_WHITE[LAY] || CARGO_WHITE.carrier;
  const _cargoPairs = [
    ['type', 'النوع', esc(CG.type || '—')],
    ['count', 'العدد', esc(CG.count || '—')],
    ['weight', 'الوزن', esc(CG.weight || '—')],
    ['condition', 'حالة البضاعة عند الشحن', esc(CG.condition || 'غير مسجّلة')],
    ['pack', 'كيفية الحزم', esc(CG.pack || 'غير مسجّلة')],
    ['declared_value', 'القيمة المعلنة', CG.declared_value != null ? num(CG.declared_value) + ' ج.م' : '—'],
    ['insurance', 'تأمين على البضاعة لحساب العميل', esc(CG.insurance || 'لا يوجد')],
    ['requirements', 'اشتراطات', esc(CG.requirements || '—')],
    ['safety', 'متطلبات أمان البضاعة', esc(CG.safety || '—')],
  ].filter((x) => _cw.includes(x[0]));
  // بند BOL-PRINT-FIELDS: الحاويات/الجمارك/البلد تتطبع لو موجودة (مش صفوف «—» على كل بوليصة)
  {
    const _ct = CG.container || {}, _in = CG.intl || {};
    if (_ct.no) _cargoPairs.push(['container_no', 'رقم الحاوية', esc(_ct.no)]);
    if (_ct.type) _cargoPairs.push(['container_type', 'نوع الحاوية', esc(_ct.type)]);
    if (_ct.weight != null) _cargoPairs.push(['container_weight', 'وزن الحاوية', num(_ct.weight) + ' كجم']);
    if (_in.country) _cargoPairs.push(['country', 'الدولة', esc(_in.country)]);
    if (_in.port) _cargoPairs.push(['customs_port', 'المنفذ الجمركي', esc(_in.port)]);
    if (_in.bearer) _cargoPairs.push(['customs_bearer', 'مين يتحمل التخليص', esc(_in.bearer)]);
    const _pm = CG.permit || {};   // BOL-PRINT-FIELDS: التصريح — يظهر بس لما فيه بيانات تصريح فعلية
    const _pmParts = [];
    if (_pm.type) _pmParts.push('نوع: ' + esc(_pm.type));
    if (_pm.no) _pmParts.push('رقم: ' + esc(_pm.no));
    if (_pm.exp) _pmParts.push('انتهاء: ' + esc(String(_pm.exp).slice(0, 10)));
    if (_pmParts.length) _cargoPairs.push(['permit', 'التصريح', _pmParts.join(' · ')]);
    else if (_pm.req && !/^لا\s*تصاريح/.test(String(_pm.req).trim())) _cargoPairs.push(['permit', 'التصريح', esc(String(_pm.req).trim())]);
    const _pms = CG.permits || {};   // BOL-PRINT-FIELDS (٢٩ ديسمبر): تصريح الشركة وتصريح المقاول
    if (_pms.company) _cargoPairs.push(['permit_company', 'تصريح الشركة', esc(_pms.company)]);
    if (_pms.contractor) _cargoPairs.push(['permit_contractor', 'تصريح المقاول', esc(_pms.contractor)]);
  }
  const _cargoRows = [];
  for (let _i = 0; _i < _cargoPairs.length; _i += 2) {
    const _a = _cargoPairs[_i], _b = _cargoPairs[_i + 1];
    _cargoRows.push(_b ? row2(_a[1], _a[2], _b[1], _b[2]) : row2(_a[1], _a[2], '', ''));
  }
  secs.push(section(N(), 'الشحنة', `<table class="t">${_cargoRows.join('')}</table>`));
  // بند BOL-PRINT-FIELDS: نقاط الرحلة (تحميل/تفريغ) موجودة في الداتا — تتطبع لو فيه أكتر من نقطتين أساسيتين
  if (Array.isArray(CG.stops) && CG.stops.length) {
    // BOL-PRINT-FIELDS: نقاط الرحلة — الشكل الفعلي من order-stops.js: {type, place, desc, lat, lng}؛ التاريخ اختياري
    const _stHasDate = CG.stops.some((x) => x && x.date);
    const _stRows = CG.stops.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x && x.type === 'load' ? 'تحميل' : 'تفريغ')}</td><td>${esc((x && x.place) || '—')}</td>${_stHasDate ? `<td>${esc((x && x.date) || '—')}</td>` : ''}<td>${esc((x && (x.desc || x.notes)) || '')}</td></tr>`).join('');
    secs.push(section(N(), 'نقاط الرحلة', `<table class="t"><tr><th>#</th><th>النوع</th><th>المكان</th>${_stHasDate ? '<th>التاريخ</th>' : ''}<th>ملاحظات</th></tr>${_stRows}</table>`));
  }

  // 2026-12-28 (قرار محمد): هاتف السائق ما بين أطراف مقدّمي الخدمة بس — ملاحظة للمطوّرين، مش بتتطبع على البوليصة.
  secs.push(section(N(), 'العربية والسائق', `<table class="t">
    ${row2('النوع', esc(T.type || '—'), 'اللوحة', `${esc(T.plate || '—')} · المقطورة: ${esc(T.trailer || '—')}`)}
    ${row2('السائق', esc((T.driver && T.driver.name) || '—'), 'الرخصة', `${esc((T.driver && T.driver.license_no) || '—')}${LAY === 'carrier' ? ' · الهاتف: ' + esc((T.driver && T.driver.phone) || '—') : ''}`)}
    ${T.license_unit ? row2('رخصة النقل', esc(T.license_unit), '', '') : ''}
    ${T.traffic_dept ? row2('وحدة المرور', esc(T.traffic_dept), '', '') : ''}
    ${T.head_exp ? row2('انتهاء رخصة العربية', esc(String(T.head_exp).slice(0, 10)), '', '') : ''}
    ${row2('تأمين الناقل', esc(INS.carrierLine({ insurance_policy_no: T.ins_policy_no, insurance_company: T.ins_company, insurance_exp: T.ins_exp }).text), '', '')}
  </table>`));

  // بند 508: تأمين المسؤولية المهنية للوسيط + نص صريح إن تأمين البضاعة على الناقل
  {
    const _pi = piLine();
    secs.push(section(N(), 'التأمين والمسؤولية', `<table class="t">
    ${row2('تأمين المسؤولية المهنية (ديزل)', esc(_pi.text), '', '')}
    ${row2('تأمين البضاعة', 'تأمين على البضاعة لحساب العميل — على الناقل (المزود): ديزل وسيط نقل بري وبتفرض على الناقل تأمين البضاعة على كل نقلة لحساب العميل، ولو رفض بيوقّع إقرار بتحمّله المسؤولية قبل الإسناد', '', '')}
  </table>`));
  }

  // UI-129 (٣١ ديسمبر ٢٠٢٦): سطر المستلم في «تسليم البضاعة» بيطبع وصف البضاعة
  secs.push(section(N(), 'تسليم البضاعة', `<table class="t">
    ${row2('الحالة', DL.received_full ? '✓ اتسلمت كاملة' : esc(DL.status || '—'), 'المستلم', `<b>${esc((P.receiver && P.receiver.name) || '—')}</b>${(P.receiver && P.receiver.phone) ? ' · ' + esc(P.receiver.phone) : ''}${(CG && (CG.type || CG.code)) ? ' · وصف البضاعة: ' + esc(CG.type || CG.code) : ''}`)}
    ${row2('الكمية المستلمة', `${esc(DL.count || '—')} · ${esc(DL.weight || '—')}`, 'صور التسليم', esc((DL.photos || []).join('، ') || '—'))}
    ${row2('العجز', esc(DL.shortage || 'لا يوجد'), '', '')}
    ${row2('ملاحظات', esc(DL.notes || '—'), '', '')}
  </table>`));

  // المدفوعات: المطلوب / المدفوع / الباقي — من الدفتر (تحصيل من عميل · سداد لمورد) + مدفوعات بوابة البوليصة
  const PAY = LIVE && LIVE.pay ? LIVE.pay : null;
  const payBlock = (side) => {
    if (!PAY) return '';
    const x = side === 'carrier' ? PAY.supplier : PAY.client;
    if (!x) return '';
    const rem = x.remaining;
    const remTxt = rem == null ? '—' : rem > 0 ? num(rem) + ' ج.م' : rem < 0 ? 'رصيد دائن ' + num(-rem) + ' ج.م' : 'مسدَّد بالكامل';
    return `<table class="t money payside"><tr><th>${side === 'carrier' ? 'مستحق الجهة المشغّلة' : 'إجمالي المطلوب'}</th><td class="num">${num(x.req)} ج.م</td></tr>
      <tr><th>المدفوع</th><td class="num">${num(x.paid)} ج.م</td></tr>
      <tr class="total"><th>${side === 'carrier' ? 'الباقي للجهة المشغّلة' : 'الباقي على العميل'}</th><td class="num"><b>${remTxt}</b></td></tr></table>
      ${(x.rows || []).length ? `<div class="muted small" style="margin:1mm 0 0">${x.rows.map((r) => `${esc(String(r.date || '').slice(0, 10))} · ${esc(r.method || r.type || '')}${r.ref_no ? ' · ' + esc(r.ref_no) : ''} · ${num(r.net)}`).join('<br>')}</div>` : ''}`;
  };

  // BOL-ADMIN-INTERNAL (٢٩ ديسمبر ٢٠٢٦): الإداري داخلي على النسخة الداخلية بس — بيتطبع على النسخة الداخلية،
  // ومابيتطبعش على نسخة العميل ولا الناقل ولا الوكيل ولا الستاف.
  // ٢٩ ديسمبر ٢٠٢٦ (قاعدة الفلوس — moneyrule): القسم بقى تفصيل القاعدة كلها (سعر العربية · الفرق · تأمينات · وكيل · ديزل).
  if (copyKey === 'internal') {
    const _rows = [];
    const _pc = (v) => Math.round((+v || 0) * 1000) / 10 + '%';
    const R = M.rule || null;
    if (R) {
      _rows.push('<tr><th>سعر العربية المتفق عليه</th><td class="num">' + num(R.truck) + ' ج.م</td></tr>');
      _rows.push('<tr><th>الفرق على العميل <span dir="ltr">' + _pc(R.pct.markup) + '</span></th><td class="num">' + num(R.diff) + ' ج.م</td></tr>');
      _rows.push('<tr><th>تأمينات محجوزة ' + (R.insurance_mode === 'fixed' ? '<span dir="ltr">(مبلغ ثابت)</span>' : '<span dir="ltr">' + _pc(R.pct.ins_reserve) + '</span> من سعر العربية') + '</th><td class="num">' + num(R.insurance_reserve) + ' ج.م</td></tr>');
      _rows.push('<tr><th>عمولة الوكيل <span dir="ltr">' + _pc(R.pct.agent) + '</span>' + (R.has_agent ? ' من سعر العربية' : ' — مفيش وكيل: النصيب راح لديزل') + '</th><td class="num">' + num(R.agent) + ' ج.م</td></tr>');
      _rows.push('<tr><th>عمولة ديزل (الباقي)</th><td class="num"><b>' + num(R.diesel) + ' ج.م</b></td></tr>');
    }
    if (M.admin3 != null) _rows.push('<tr><th>إداري' + (R ? ' <span dir="ltr">' + _pc(R.pct.admin) + '</span>' : '') + '</th><td class="num">' + num(M.admin3) + ' ج.م</td></tr>');
    if (M.margin != null) _rows.push('<tr><th>هامش</th><td class="num">' + num(M.margin) + ' ج.م</td></tr>');
    if (R && R.mismatch != null && Math.abs(+R.mismatch) > 0.01) _rows.push('<tr><th>فرق سعر النقلة عن القاعدة</th><td class="num">' + num(R.mismatch) + ' ج.م</td></tr>');
    if (_rows.length) secs.push(section(N(), 'داخلي — تكلفة ديزل', '<table class="t money">' + _rows.join('') + '</table>'));
  }
  if (LAY === 'client') {
    // 2026-12-07: نسخة العميل = السعر المتفق عليه في العرض فقط. لا أي معادلة داخلية (نولون/0.93 أو إدارية 3%) ولا هامش.
    secs.push(section(N(), 'الأجرة', `<table class="t money">
      <tr><th>قيمة النقل${M.offer_code ? ' <span dir="ltr">(' + esc(M.offer_code) + ')</span>' : ''}</th><td class="num"><b>${num(M.transport_value != null ? M.transport_value : M.client_base)} ج.م</b>${(M.transport_rate != null && M.transport_qty != null) ? `<div class="muted small" dir="rtl">(${num(M.transport_rate)} × ${num(M.transport_qty)} طن)</div>` : ''}</td></tr>
      ${+M.detention ? `<tr><th>عطلة / انتظار</th><td class="num">${num(M.detention)} ج.م</td></tr>` : ''}
      ${+M.overnight ? `<tr><th>مبيت</th><td class="num">${num(M.overnight)} ج.م</td></tr>` : ''}
      ${+M.permits ? `<tr><th>تصاريح</th><td class="num">${num(M.permits)} ج.م</td></tr>` : ''}
      ${+M.expenses_customer ? `<tr><th>مصروفات على العميل</th><td class="num">${num(M.expenses_customer)} ج.م</td></tr>` : ''}
      ${+M.admin_client ? `<tr><th>مصاريف إدارية${M.admin_client_pct != null ? ` <span dir="ltr">${Math.round(+M.admin_client_pct * 100)}%</span>` : ''}</th><td class="num">${num(M.admin_client)} ج.م</td></tr>` : ''}
      ${(M.vat_registered && M.vat_recorded != null) ? `<tr><th>ضريبة القيمة المضافة <span dir="ltr">${Math.round((M.vat_rate || 0) * 100)}%</span></th><td class="num">${num(M.vat_recorded)} ج.م</td></tr>` : ''}
      <tr class="total"><th>المطلوب من العميل</th><td class="num"><b>${num(M.client_total)} ج.م</b></td></tr>
    </table>${(M.vat_registered && M.vat_recorded == null) ? '<div class="muted small" style="margin:1mm 0 0">السعر المتفق عليه في العرض — ضريبة القيمة المضافة تُحتسب على الفاتورة الرسمية حسب الاتفاق الضريبي.</div>' : ''}${payBlock('client')}`));
  } else if (LAY === 'carrier') {
    secs.push(section(N(), 'الأجرة', `<table class="t money">
      <tr><th>سعر العربية المتفق عليه</th><td class="num">${num(M.C)} ج.م</td></tr>
      ${+M.permits ? `<tr><th>تصاريح</th><td class="num">${num(M.permits)} ج.م</td></tr>` : ''}
      <tr class="total"><th>مستحق الجهة المشغّلة</th><td class="num"><b>${num(M.supplier_total)} ج.م</b></td></tr>
    </table>${payBlock('carrier')}`));
  }

  const sigBox = (role, title) => {
    const g = sigOf(role);
    return `<div class="sig"><div class="sig-t">${esc(title)}</div>${g ? `<div class="sig-ok">✓ ${role === 'driver' ? 'اتأكدت' : 'اتوقعت'}</div><div class="sig-n">${esc(g.name)}</div><div class="sig-d"><span dir="ltr">${esc(fmtDt(g.at))}</span> · ${esc(g.method)}</div>` : '<div class="sig-pend">لم يتم بعد</div>'}</div>`;
  };
  secs.push(section(N(), 'التوقيعات الإلكترونية', `
    <div class="sigs">${sigBox('shipper', 'الشاحن')}${sigBox('driver', 'السائق')}${sigBox('receiver', 'المستلم')}${sigBox('delegate', 'المندوب (اختياري)')}</div>
    <div class="muted small">تسجيل موافقة إلكترونية، وليس صورة توقيع بخط اليد</div>
    <div class="ack" style="margin-top:2mm;padding:2mm;border:1px solid #999;border-radius:2mm">
      <b>إقرار العميل بمعرفة الناقل الفعلي:</b> أقر بأنني أعلم أن الناقل الفعلي الذي ينفّذ النقل هو الجهة المشغّلة المذكورة في هذه البوليصة، وأنها هي المسؤولة عن البضاعة من التحميل حتى التسليم، وأن ديزل وسيط نقل بري وليست ناقلًا. وأقر بأنني قرأت ما ورد في هذه البوليصة عن دور ديزل كوسيط نقل بري وأوافق عليه.
      <div style="margin-top:1mm">العميل: …………… · التوقيع: ………… · التاريخ: …………</div>
    </div>`));

  const jointSec = (section(N(), 'إقرار التضامن عند التحميل', `<table class="t">
    ${row2('السواق', 'أقر بأنني مسؤول بالتضامن مع مالك الوحدة عن البضاعة من التحميل حتى التسليم', 'الاسم', esc((sigOf('driver') || {}).name || '—'))}
    ${row2('توقيع السواق', sigOf('driver') ? '✓ موقّع' : '.....................', 'التاريخ', sigOf('driver') ? esc(fmtDt(sigOf('driver').at)) : '.....................')}
    ${row2('مالك الوحدة', '.............................................', 'التوقيع', '.....................')}
  </table>
  <div class="muted small">التضامن بين مالك الوحدة والسواق: ديزل تطالب أيهما بكامل المبلغ. توقيع السواق شرط للتحميل.</div>`));

  const CF = LIVE && LIVE.confirms ? LIVE.confirms : null;
  if (CF) {
    const party = (lbl, c) => `<tr><th>${esc(lbl)}</th><td>${c ? '<b>' + esc(c.name || '—') + '</b>' : '<span class="pend">لم يتم بعد</span>'}</td><td dir="ltr">${c ? esc(fmtDt(c.at)) : '—'}</td><td>${c ? esc(c.how || '') : '—'}</td></tr>`;
    secs.push(section(N(), 'تأكيد الأطراف', `<table class="t confs"><tr><th>الطرف</th><th>الاسم</th><th>الوقت</th><th>الطريقة</th></tr>
      ${party('المستلم', CF.receiver)}${party('السائق', CF.driver)}${party('العمليات', CF.ops)}</table>
      <div class="muted small">يؤكد كل طرف باسمه ووقت التأكيد من جهازه: المستلم على البوليصة، والسائق من تطبيقه، والتشغيل من شاشة العمليات. ومن لم يؤكد يظهر أمامه «لم يتم بعد».</div>`));
  }

  const footer = (page) => `<div class="foot"><span>شركة الشبكة العنكبوتية للنقل البري · ديزل</span><span>للتحقق والتتبع: <b dir="ltr">${esc(bol.verify_code)}</b> · <span dir="ltr">/b/${esc(bol.verify_code)}</span></span><span>صفحة ${page} من 2 · ${esc(C.chip)}</span></div>`;

  const gateHtml = opts.gate && reasons.length ? `<div class="gate screen-only"><b>الطباعة مقفولة الآن.</b> البوليصة ما تتطبعش لعميل قبل: ${reasons.map(esc).join('، ')}. البنود معروضة هنا للمراجعة بس</div>` : '';
  // قفل الطباعة الحقيقي: لو فيه بنود مفتوحة، النسخة المطبوعة (Ctrl+P / PDF) بتطلع صفحة أسباب القفل بس — جسم البوليصة نفسه ما يتطبعش
  const gatePrint = opts.gate && reasons.length ? `<div class="gate-print"><div class="gp-t">الطباعة مقفولة</div><p>البوليصة <b dir="ltr">${esc(bol.bol_no)}</b> لا تُطبع لعميل قبل قفل هذه البنود:</p><ul>${reasons.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><p class="gp-m">أي نسخة مطبوعة من البوليصة قبل قفل البنود دي مش صالحة للاستخدام. للتحقق: <b dir="ltr">${esc(bol.verify_code)}</b> · diziel.app/verify</p></div>` : '';
  const gatePrintCss = gatePrint ? '    .page{display:none !important}\n    .gate-print{display:block !important;max-width:170mm;margin:20mm auto;padding:8mm;border:2px solid #B00020;border-radius:3mm;background:#fff}\n    .gate-print .gp-t{font-size:18px;font-weight:700;color:#B00020;margin-bottom:4mm}\n    .gate-print ul{margin:3mm 6mm 3mm 0}\n    .gate-print li{margin-bottom:1.5mm}\n    .gate-print .gp-m{color:#5a6478;font-size:10px;margin-top:4mm}' : '';

  // 2026-12-07: تقسيم الصفحتين لضبط الطباعة على A4 × 2 بالظبط:
  // صفحة 1 = الأطراف/المسار/المراحل/الشحنة/العربية. صفحة 2 = التسليم/الأجرة/التأكيدات/التوقيعات + الشروط.
  // BOL-PRINT-PAGES (٢٩ ديسمبر ٢٠٢٦، أمر محمد): البوليصة ورقتين بالظبط، والتقسيم صريح:
  //   صفحة ١ = الأطراف · المسار والأوقات · مراحل الرحلة · الشحنة · نقاط الرحلة · العربية والسائق · التأمين
  //   صفحة ٢ = تسليم البضاعة · داخلي · الأجرة · التوقيعات · تأكيد الأطراف + الشروط وبيانات الوسيط
  //   قبل كده كان splitIdx بيتحسب ومش بيتستخدم، فكل الأقسام كانت في صفحة ١ ⇒ تفيض لورقة تالتة فاضية.
  // BOL-PRINT-SECTIONS-FIT (٢٩ ديسمبر ٢٠٢٦، أمر محمد): قسم ٥ «العربية والسائق» وقسم ٦ «التأمين والمسؤولية»
  // كانوا بيتقصّوا في آخر صفحة ١ (الصندوق ٢٩٠مم وoverflow:hidden). التقسيم بقى قبل «العربية والسائق»
  // فصفحة ١ = الأطراف · المسار والأوقات · مراحل الرحلة · الشحنة · نقاط الرحلة، وصفحة ٢ = العربية والسائق
  // والتأمين والتسليم وباقي الأقسام. ولو قسم مالقاش مكانه، بنقسّم على أول قسم بعد الرابعة.
  // BOL-2P-PAGEFIT (٣٠ ديسمبر ٢٠٢٦): نقطة التقسيم زي قرارها المثبّت — قبل «العربية والسائق» (بند ٥).
  // اللي اتغيّر للورقتين: ضغط المسافات والخطوط في الطباعة، مش مكان الفصل.
  let splitAt = secs.findIndex((h) => String(h).includes('العربية والسائق'));
  if (splitAt < 0) splitAt = secs.findIndex((h) => String(h).includes('تسليم البضاعة'));
  if (splitAt < 0) splitAt = Math.max(0, secs.length - 4);
  const page1Secs = secs.slice(0, splitAt);
  const page2Secs = secs.slice(splitAt);
  // BOL-PRINT-ORDER (٣٠ ديسمبر ٢٠٢٦): «إقرار التضامن» (١٠) كان بيترندر بعد «تأكيد الأطراف» (١١) — الترتيب بقى بالرقم.
  const page2SecsOrdered = (() => {
    const a = page2Secs.slice();
    const i = a.findIndex((h) => String(h).includes('تأكيد الأطراف'));
    if (i >= 0) a.splice(i, 0, jointSec); else a.push(jointSec);
    return a;
  })();

  // مسودة على الوجه: إن كانت البوابة مقفولة، فأي نسخة تُرى أو تُطبع يجب أن تقول إنها غير صالحة للشحن
  const DRAFT = (opts.gate && reasons.length) ? '<span class="draft">مسودة — غير صالحة للشحن</span>' : '';
  const TOC_TERMS = '<span class="strip-note">الشروط وبنود الاتفاق (' + esc(C.agr) + ') — صفحة ٢</span>';
  const page1 = `<div class="page" style="border-color:${C.color}">
    <div class="strip" style="background:${C.color};color:${C.onColor}"><span>${esc(C.label)}</span><span class="strip-r"><span class="strip-note" dir="ltr">${esc(C.doc)}</span>${DRAFT}${C.note ? `<span class="strip-note">${esc(C.note)}</span>` : ''}</span></div>
    <div class="head">
      <div class="brand"><div class="brand-t">شركة الشبكة العنكبوتية للنقل البري · معاً نحو نقل أذكى</div><div class="brand-b">بوليصة شحن إلكترونية</div><span class="chip" style="border-color:${C.color};color:${C.color === '#1f2a44' ? '#1f2a44' : '#8a5a00'}">${esc(C.chip)}</span></div>
      <div class="qrbox">${qrInline}<div class="qrc" dir="ltr">${esc(bol.verify_code)}</div><div class="qrs">${valid ? '✓ سارية — آخر إصدار' : '✕ ملغاة'}</div><div class="qrl">امسح الكود لتتبع الشحنة</div><div class="qru" dir="ltr">/b/${esc(bol.verify_code)}</div></div>
    </div>
    <table class="t ids"><tr><th>رقم البوليصة</th><td><b dir="ltr">${esc(bol.bol_no)}</b></td><th>كود النقلة</th><td><span dir="ltr">${esc(bol.op_code)}</span></td><th>أمر الشغل</th><td><span dir="ltr">${esc(bol.wo_code)}</span></td><th>التاريخ</th><td><span dir="ltr">${esc(fmtDt(bol.issued_at))}</span></td><th>رقم الختم</th><td><span dir="ltr">${esc(bol.seal_no)}</span></td><th>الإصدار</th><td><b dir="ltr">v${esc(bolVer(bol))}</b></td><th>رقم الطلب</th><td><span dir="ltr">${esc((M.offer_code) || (s.money && s.money.offer_code) || '—')}</span></td></tr><tr><th>رقم بوليصة العميل</th><td colspan="11">${s.client_no ? '<b dir="ltr">' + esc(s.client_no) + '</b>' : '<span style="color:#5b6b7c">— (اختياري: يتكتب لو العميل عنده بوليصة بتاعته)</span>'}</td></tr><tr><th>بوليصة المقاول</th><td colspan="11">${(s.contractor && (s.contractor.name || s.contractor.bol_no)) ? ((s.contractor.name ? '<b>' + esc(s.contractor.name) + '</b>' : '') + (s.contractor.bol_no ? ' — <span dir="ltr">' + esc(s.contractor.bol_no) + '</span>' : '')) : '<span style="color:#5b6b7c">— (يتكتب لو التحميل من مقاول)</span>'}</td></tr></table>
    ${page1Secs.join('')}
    ${footer(1)}
  </div>`;

  // 2026-12-14 (قرار محمد عبر main): حاويات صفحات صريحة — نحن من يقرر ما تحتويه الصفحة،
  // ورقم الصفحة يُكتب في الفوتر بالحساب، لا بدعم المتصفح.
  const page2 = `<div class="page" style="border-color:${C.color}">
    <div class="p2head">${esc(bol.bol_no)} · ${esc(C.label)} · تابع لصفحة ١</div>
    ${page2SecsOrdered.join('')}
    <div class="sec sec-flow"><div class="sec-h">الشروط وبنود الاتفاق · <span dir="ltr" style="font-size:11.5px">${esc(C.agr)}</span></div>
      <div class="agree">الاتفاق: <b dir="ltr">${esc(C.agr)}</b> (${LAY === 'carrier' ? 'الجهة المشغّلة' : 'العميل'}) · وافق عليه: ${esc(opts.agr_by || '—')} · الوقت: ${dtm(opts.agr_at)} · الطريقة: ${esc(opts.agr_method || 'كود على الإيميل')}</div>
      ${s.terms_version_date ? `<div class="agree">سريان الشروط: <b dir="ltr">${esc(s.terms_version_date)}</b> — بند ١٥ (الشروط والأحكام)</div>` : ''}
      ${s.special_terms ? `<div class="agree">شروط خاصة على هذا الطلب: <b>${esc(s.special_terms)}</b></div>` : ''}
      ${s.det_clause ? `<div class="agree">بند العطلة: أيام سماح ${esc(s.det_clause.free_load != null ? s.det_clause.free_load : '—')} (تحميل) / ${esc(s.det_clause.free_unload != null ? s.det_clause.free_unload : '—')} (تعتيق) — بعدها <b dir="ltr">${esc(s.det_clause.rate)}</b> لكل يوم (كسر اليوم بيُحسب يوم كامل)، يتحملها <b>${esc(s.det_clause.bearer || '—')}</b>${s.det_clause.on ? ' — تُحتسب في: ' + esc(s.det_clause.on) : ''}.</div>` : ''}
      ${refLineTxt ? `<div class="refbar" style="border:2px solid ${C.color};border-radius:6px;padding:6px 9px;margin:0 0 9px;font-weight:700;font-size:12.5px">${esc(refLineTxt)}</div>` : ''}
      <div class="terms">${terms.map((t, i) => `<div class="term"><b>${i + 1}. ${esc(t[0])}</b><p>${esc(t[1])}</p></div>`).join('')}</div>
    </div>
    <div class="sec"><div class="sec-h">بيانات الوسيط</div><table class="t">${row2('الاسم', 'شركة الشبكة العنكبوتية للنقل البري', 'العلامة التجارية', 'ديزل Diziel')}${row2('الصفة', 'وسيط نقل بري — ليست ناقلًا', 'الجهة المنفّذة للنقل', 'المذكورة في قسم الأطراف')}${(P.broker && P.broker.reg) ? row2('رقم التسجيل (السجل التجاري)', `<span dir="ltr">${esc(P.broker.reg)}</span>`, '', '') : ''}${(P.broker && P.broker.tax) ? row2('الرقم الضريبي', `<span dir="ltr">${esc(P.broker.tax)}</span>`, '', '') : ''}</table></div>
    ${termsReview().approved ? '' : '<div class="lawyer">نص مبدئي مبني على قرارات المالك (3 ديسمبر)، لازم المحامي يراجعه قبل الاستخدام، والبوليصة ما تتطبعش لعميل قبل مراجعته</div>'}
    ${footer(2)}
  </div>`;

  const TST_BAR = isTestDoc ? '<div class="tst-bar">بيانات اختبار — غير صالحة للشحن</div>' : '';
  const TST_WM = isTestDoc ? '<div class="tst-wm"><span>بيانات اختبار</span></div>' : '';
  const tstify = (h) => isTestDoc ? h.replace('<div class="page" style="', '<div class="page tst" style="').replace(/(<div class="page tst"[^>]*>)/, '$1' + TST_BAR + TST_WM) : h;
  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${esc(bol.bol_no)} — ${esc(C.chip)}</title><style>
  @font-face{font-family:Cairo;src:url('${opts.fontPath || '/fonts'}/Cairo-400-arabic.woff2') format('woff2');font-weight:100 900}
  @font-face{font-family:Cairo;src:url('${opts.fontPath || '/fonts'}/Cairo-700-arabic.woff2') format('woff2');font-weight:700}
  @font-face{font-family:Cairo;src:url('${opts.fontPath || '/fonts'}/Cairo-400-latin.woff2') format('woff2');font-weight:100 900;unicode-range:U+0000-00FF,U+2000-206F,U+20A0-20CF}
  @font-face{font-family:Cairo;src:url('${opts.fontPath || '/fonts'}/Cairo-700-latin.woff2') format('woff2');font-weight:700;unicode-range:U+0000-00FF,U+2000-206F,U+20A0-20CF}
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:Cairo,sans-serif;color:#1f2a44;font-size:10.4px;background:#e8eaf0}
  .page{width:210mm;min-height:290mm;background:#fff;border:2.5px solid;border-radius:3mm;margin:6mm auto;padding:0 0 12mm;position:relative;overflow:visible}
  .strip{padding:1.8mm 6mm;font-weight:700;font-size:11.5px;display:flex;justify-content:space-between;align-items:center}
  .strip-note{font-size:10px;font-weight:400}
  .head{display:flex;gap:5mm;padding:2.2mm 6mm;align-items:flex-start}
  .qrbox{border:1px solid #d7dae2;border-radius:2mm;padding:2mm;text-align:center;background:#fff}
  .qrc{font-weight:700;font-size:11px;margin-top:1mm}.qrs{font-size:10px;color:#1a7f37}
  .qrl{font-size:9px;color:#5a6478;margin-top:.5mm}
  .qru{font-size:8.5px;color:#5a6478}
  .pend{color:#B00020}
  table.confs th{width:20%}
  .brand{flex:1;text-align:center;padding-top:1mm}
  .brand-t{font-size:9px;color:#5a6478}.brand-b{font-size:16.5px;font-weight:700;margin:.6mm 0}
  .cap{margin:1mm 0 0;padding:.9mm 2mm;border:1px solid #D6E5E9;border-radius:2mm;background:#F7FBFC;font-size:8.7px;line-height:1.18}
.cap b{font-weight:700}
  .cap-line{margin:0 0 1mm;padding:.9mm 2mm;border:1.2px solid #0B3D4A;border-radius:1.5mm;background:#fff;font-size:8.9px;line-height:1.22}
  .cap-line b{font-weight:700}
  .cap-line span[dir="ltr"]{font-size:8.2px;line-height:1.15}
  .cap-en{display:block}
  .cap-h{display:block;font-weight:700;font-size:9.4px;margin-bottom:0.5mm;padding-bottom:0.3mm;border-bottom:1px solid #0B3D4A}
  .cap-cap{display:block;margin:0.7mm 0;padding:0.5mm 1.8mm;border-right:2.5px solid #0B3D4A;background:#fff}
  .cap span[dir="ltr"]{font-size:8.1px;line-height:1.12}
.chip{display:inline-block;border:1.5px solid;border-radius:5mm;padding:1mm 5mm;font-weight:700;font-size:12px}
  table.t{width:calc(100% - 12mm);margin:1.1mm 6mm;border-collapse:collapse}
  table.t th{background:#f4f6fa;text-align:right;padding:.72mm 2mm;border:1px solid #e3e6ee;font-size:9.4px;width:14%;vertical-align:top}
  table.t td{padding:.72mm 2mm;border:1px solid #e3e6ee;width:36%;vertical-align:top}
  table.ids th,table.ids td{width:auto;font-size:9.2px;text-align:center;padding:.7mm 1.2mm}
  table.t th:empty,table.t td:empty{border:none;background:none}
  .sec{margin:.85mm 6mm}
  .sec-h{font-weight:700;font-size:11px;border-right:3px solid ${C.color};padding-right:2mm;margin-bottom:.9mm}
  .sec-n{display:inline-block;background:${C.color};color:${C.onColor};border-radius:50%;width:4.6mm;height:4.6mm;line-height:4.6mm;text-align:center;font-size:8.6px;margin-left:1.2mm}
  .sec table.t{width:100%;margin:0}
  .route{padding:.7mm 0;font-size:11.4px}
  .muted{color:#5a6478}.small{font-size:9.5px}
  .tag{background:#fff3cd;border-radius:1mm;padding:0 1.5mm;font-size:10px}
  .money th{width:40%}.money td{width:60%}
  .money .num{text-align:left;font-weight:600}
  .money .total th,.money .total td{background:#fdf3f3;font-size:11px}
  .sigs{display:flex;gap:3mm}
  .sig{flex:1;border:1px solid #e3e6ee;border-radius:2mm;padding:1.2mm;text-align:center}
  .sig-t{font-weight:700;border-bottom:1px solid #eee;padding-bottom:1mm;margin-bottom:1mm}
  .sig-ok{color:#1a7f37;font-weight:700}.sig-n{font-size:11px}.sig-d{font-size:10px;color:#5a6478}
  .sig-pend{color:#B00020}
  .foot{position:absolute;bottom:2.5mm;left:6mm;right:6mm;display:flex;justify-content:space-between;align-items:center;gap:3mm;font-size:9px;line-height:1.5;color:#5a6478;border-top:1px solid #e3e6ee;padding-top:2.2mm;background:#fff}
  .p2head{padding:1.3mm 6mm;font-size:10.6px;color:#5a6478}
  .agree{font-size:10.2px;background:#f4f6fa;border-radius:2mm;padding:1.4mm;margin-bottom:1.3mm}
  .ack{font-size:9.2px;line-height:1.32;padding:1.6mm !important;margin-top:1.6mm !important}
  .terms{column-count:2;column-gap:5mm}
  .terms .term p{white-space:pre-line}
  .term{break-inside:avoid;margin-bottom:.85mm;font-size:8.4px}
  .term b{display:block;margin-bottom:.5mm}
  .term p{color:#333d52;line-height:1.36}
  .lawyer{margin:1.3mm 6mm;background:#FFF3E0;border:1px solid #FFB74D;border-radius:2mm;padding:1.1mm;font-size:9.1px;font-weight:600}
  .draft{background:#B00020;color:#fff;border-radius:1mm;padding:.5mm 3mm;font-weight:700;font-size:10px;white-space:nowrap}
  .strip-r{display:flex;gap:3mm;align-items:center}
  .gate{max-width:210mm;margin:4mm auto 0;background:#FFF3E0;border:2px solid #F57C00;border-radius:2mm;padding:3mm 4mm;font-size:12px}
  .gate-print{display:none}
  .pbar{max-width:210mm;margin:3mm auto 0;display:flex;gap:8px;justify-content:flex-start;direction:rtl}
  .pbar button{background:#1B2A31;color:#fff;border:0;border-radius:6px;padding:9px 16px;font:600 14px system-ui,sans-serif;cursor:pointer}
  .pbar span{align-self:center;color:#555;font:12px system-ui,sans-serif}
  @media print{
    body{background:#fff;font-size:9.6px}
    .page{margin:0;border-radius:0;border-width:0}
    .sec,table.t,.sigs,.money,.term{break-inside:avoid}
    /* UJ-BOL-2P: قسم الشروط بيتكمّل بين الصفحات بدل ما يتدفع كتلة واحدة (كان بيطلّع صفحة ٢ فاضية)،
       وكل بند لوحده لسه مايتقطعش. */
    .sec-flow{break-inside:auto;page-break-inside:auto}
    .sec{margin:.5mm 6mm}
    .strip{padding:1.3mm 6mm}
    .head{padding:1.5mm 6mm}
    /* UJ-PRINT-01: الجداول الكبيرة (المسار/المواعيد/الأجرة) كانت بتنزل كتلة واحدة لصفحة ٢
       وتسيب نص صفحة ١ فاضي — بقت تتكمّل بين الصفحتين وكل صف لوحده مايتقطعش. */
    table.t{break-inside:auto;page-break-inside:auto}
    table.t th,table.t td{padding:.35mm 2mm;font-size:9.2px}
    .terms{column-count:1;column-gap:0}   /* UJ-PRINT-01: عمود واحد — بعد ما الصفحات بقت حسب المحتوى، العمودين كانوا بيسيبوا نص صفحة ٢ فاضي */
    /* UJ-PRINT-01 (٣١ ديسمبر ٢٠٢٦): A4 كان بيطلع صفحة تالتة فيها سطر المحامي بس (المستند نفسه بيقول
       «صفحة ٢ من ٢»)، لأن بنود الاتفاق بحجمها القديم بتعدّي حد الصفحة. الحجم اتظبط شوية
       (١٢٫٨ ⇒ ١٢٫٢ والارتفاع ١٫٨ ⇒ ١٫٦٢) فالمستند كله بيقعد في صفحتين والمحامي جوّه التانية. */
    .term{font-size:11.6px;line-height:1.6;margin-bottom:1.2mm}
    .term p{line-height:1.62}
    /* 2026-12-14 (طلب محمد عبر main): الفوتر في حد الصفحة في كل صفحة، لا بعد آخر محتوى */
    /* UJ-PRINT-01 (٣١ ديسمبر ٢٠٢٦): الأقسام كانت break-inside:avoid فصفحة ١ تطلع نصها فاضي
       والقسم اللي بعدها ينطّ لصفحة ٢ — مستند قانوني بفراغ كبير بيبان ناقص. الأقسام بقت تكمّل
       بين الصفحتين، وكل صف/توقيع/بند لسه مايتقطعش (table.t tr, .sigs>div, .term). */
    .sec{break-inside:auto;page-break-inside:auto;position:static;overflow:visible}
    /* UJ-PRINT-01: min-height:297mm كان بيخلّي كل .page بيمسك صفحة كاملة حتى لو محتواه أقل
       ⇒ نص صفحة ١ فاضي. الارتفاع بقى حسب المحتوى، والفوتر بيفضل ملزوق بآخر المحتوى. */
    .page{height:auto !important;min-height:0;overflow:visible;position:relative;break-after:auto;page-break-after:auto;padding-bottom:8mm}   /* 2026-12-21: كان بيقص التوقيعات وبنود الأجرة عند الطباعة */
    .page:last-of-type{break-after:auto;page-break-after:auto;min-height:0 !important}   /* 2026-12-21: الصفحة الأخيرة كانت بتطلع صفحة بيضا زيادة (min-height:297mm) */
    .foot{position:absolute;bottom:4mm;left:8mm;right:8mm;margin:0;padding:2mm 0 0;background:#fff;border-top:1px solid #e3e6ee}
    .sec-h{break-after:avoid;page-break-after:avoid}
    table.t tr,.money tr,.sigs>div{break-inside:avoid;page-break-inside:avoid}
    .p2head{margin-top:2mm}
    .term p{line-height:1.3}
    .sec-h{font-size:10.6px;margin-bottom:.4mm}
    .p2head{display:none}
    .screen-only{display:none !important}
${gatePrintCss}
  }
  @media print{
    .strip{padding:.9mm 6mm;font-size:10.4px}
    .head{padding:.8mm 6mm;gap:3mm}
    .brand-t{font-size:8px}.brand-b{font-size:14px;margin:.2mm 0}
    .chip{font-size:10.6px;padding:.5mm 4mm}
    .qrbox{padding:1.1mm}.qrc{font-size:10px;margin-top:.3mm}.qrs{font-size:9px}.qrl{font-size:8px}.qru{font-size:7.6px}
    table.t th,table.t td{padding:.36mm 2mm;font-size:9.3px}
    .sec{margin:.35mm 6mm}
    .sec-h{font-size:10px;margin-bottom:.2mm}
    .route{font-size:10.6px;padding:.25mm 0}
    .money .total th,.money .total td{font-size:10.2px}
    .sig{padding:.4mm}.sig-t{padding-bottom:.3mm;margin-bottom:.3mm;font-size:9.2px}
    .sig-d{font-size:8.6px}.sig-n{font-size:10px}
    .agree{font-size:10.5px;padding:1mm;margin-bottom:.8mm}
    .term{font-size:8.2px;margin-bottom:.55mm}
    .ack{font-size:8.7px;line-height:1.2;padding:1mm !important;margin-top:1mm !important}
    .term p{line-height:1.3}
    .foot{margin-top:1mm;font-size:8.4px}
  }
  .page.tst{padding-top:6mm}
  .tst-bar{position:absolute;top:0;left:0;right:0;height:6mm;line-height:6mm;background:#B00020;color:#fff;text-align:center;font-weight:700;font-size:11.5px;z-index:12}
  .tst-wm{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:11}
  .tst-wm span{transform:rotate(-28deg);font-size:58px;font-weight:700;color:#B00020;opacity:.30;white-space:nowrap}
  @page{size:A4;margin:0}
  </style></head><body><div class="pbar screen-only"><button type="button" onclick="window.print()">طباعة / حفظ PDF</button><span>من نافذة الطباعة اختار «حفظ كـ PDF» — مقاس A4</span></div>${gateHtml}${gatePrint}${tstify(page1)}${tstify(page2)}</body></html>`;
}

// ==== 2026-12-07: مراحل الرحلة + المدفوعات + تأكيد الأطراف + صفحة التتبع العامة (التي يفتحها الـQR) ====
const STAGE_NAMES = ['التسجيل', 'طلب العرض', 'التسعير والتفاوض', 'أمر الشغل', 'الإسناد وموافقة العميل', 'التحميل', 'في الطريق', 'التسليم', 'العجز والنزاع والعهدة', 'التسوية والسداد', 'القفل المالي والتقارير', 'الموقع والأمان'];

// مراحل الشحنة المسجلة فعلاً من الشغل (op_stage_events)، مرة واحدة لكل مرحلة، بترتيب المراحل
function stagesOf(opCode) {
  const out = [], seen = new Set();
  try {
    for (const e of db.prepare("SELECT stage,event_at,by_user,by_role,approx FROM op_stage_events WHERE op=? AND COALESCE(void,0)=0 ORDER BY event_at, id").all(String(opCode || ''))) {
      const n = +e.stage; if (!(n >= 1 && n <= 12) || seen.has(n)) continue; seen.add(n);
      out.push({ n: n, name: STAGE_NAMES[n - 1], at: e.event_at, by: e.by_user, role: e.by_role, approx: !!e.approx });
    }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1405' });}
  return out.sort((a, b) => a.n - b.n);
}

// البيانات الحية التي تُرسم على البوليصة وقت الطباعة (غير متجمّدة في الـsnapshot): المراحل، المدفوعات، تأكيد كل طرف
function liveExtras(opCode, snapRaw, bolId, sigs) {
  const snap = typeof snapRaw === 'string' ? (function () { try { return JSON.parse(snapRaw); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1411' }); return {}; } })() : (snapRaw || {});
  const M = snap.money || {};
  const op = String(opCode || '');
  const r2 = (x) => Math.round(x * 100) / 100;
  const sumL = (type) => { try { return +(db.prepare("SELECT COALESCE(SUM(net),0) s FROM ledger WHERE 1=1" + D.noTest('ledger') + " AND operation=? AND type=? AND COALESCE(void,0)=0").get(op, type).s || 0); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1415' }); return 0; } };
  const rowsL = (type) => { try { return db.prepare("SELECT date,method,ref_no,net,currency FROM ledger WHERE 1=1" + D.noTest('ledger') + " AND operation=? AND type=? AND COALESCE(void,0)=0 ORDER BY date").all(op, type); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1416' }); return []; } };
  const cPaid = sumL('تحصيل من عميل'), sPaid = sumL('سداد لمورد');
  const cReq = M.client_total != null ? +M.client_total : null, sReq = M.supplier_total != null ? +M.supplier_total : null;
  const live = {
    stages: stagesOf(op),
    pay: {
      client: { req: cReq, paid: r2(cPaid), remaining: cReq == null ? null : r2(cReq - cPaid), rows: rowsL('تحصيل من عميل') },
      supplier: { req: sReq, paid: r2(sPaid), remaining: sReq == null ? null : r2(sReq - sPaid), rows: rowsL('سداد لمورد') },
    },
    confirms: { receiver: null, driver: null, ops: null },
    delivery: null,
  };
  try {
    const o0 = db.prepare('SELECT status,delivery_date,unload_weight FROM operations WHERE code=?').get(op);   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
    if (o0) live.delivery = { status: (o0.delivery_date ? 'تم التسليم' : (o0.status || null)), date: o0.delivery_date || null, weight: o0.unload_weight != null ? o0.unload_weight : null };
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1431' });}
  try {
    if (bolId) for (const c of db.prepare('SELECT role,signer_name,username,action,confirmed_at FROM bol_confirms WHERE bol_id=? ORDER BY id').all(bolId)) {
      const k = c.role === 'receiver' ? 'receiver' : c.role === 'driver' ? 'driver' : c.role === 'ops' ? 'ops' : null;
      if (k && !live.confirms[k]) live.confirms[k] = { name: c.signer_name || c.username, at: c.confirmed_at, how: c.action || 'تأكيد' };
    }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1437' });}
  for (const g of (sigs || [])) { const k = g.role === 'receiver' ? 'receiver' : g.role === 'driver' ? 'driver' : null; if (k && !live.confirms[k]) live.confirms[k] = { name: g.name, at: g.at, how: g.method }; }
  try {
    if (!live.confirms.driver) { const ev = db.prepare("SELECT event_at,by_user FROM op_stage_events WHERE op=? AND by_role='driver' AND COALESCE(void,0)=0 ORDER BY event_at DESC LIMIT 1").get(op); if (ev && ev.by_user) live.confirms.driver = { name: ev.by_user, at: ev.event_at, how: 'من تطبيق السائق' }; }
    const o = db.prepare('SELECT settled,settled_by,settled_at FROM operations WHERE code=?').get(op);   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
    if (!live.confirms.ops && o) {
      if (o.settled === 'نعم' && o.settled_by) live.confirms.ops = { name: o.settled_by, at: o.settled_at, how: 'القفل المالي' };
      else { const ev = db.prepare("SELECT event_at,by_user FROM op_stage_events WHERE op=? AND by_role NOT IN ('driver','system') AND COALESCE(void,0)=0 ORDER BY event_at DESC LIMIT 1").get(op); if (ev && ev.by_user) live.confirms.ops = { name: ev.by_user, at: ev.event_at, how: 'تحديث مرحلة' }; }
    }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1446' });}
  return live;
}

// صفحة تتبع الشحنة العامة (التي يفتحها الـQR): مسار + مراحل + صلاحية النسخة. من غير أي بيانات مالية أو بيانات تواصل.
// PUBLIC-TRACK-EXPIRY (٢٩ ديسمبر ٢٠٢٦، قرار محمد 300294246 · 300310331): اللينك العام بيفضل شغال
// لحد ما تصفية الحسابات تخلص على كل الأطراف، وبعدها الصفحة بترجّع «اللينك انتهى».
// الشرط بيتحققش إلا لما التلاتة مع بعض: (١) العميل مدفوع بالكامل (٢) المورد معتمد للصرف ومتبقيه صفر
// (٣) التسوية معتمدة (settled) — أقرب دليل متاح لحساب العربية/السواق؛ مفيش فلاج مستقل ليهم.
// أي حالة مش واضحة = اللينك فاضل شغال (مبنقتلش لينك مطبوع على بوليصة بالشك).
function publicLinkAlive(op) {
  if (!op) return true;
  const n = (v) => (v == null || v === '' ? 0 : (Number(v) || 0));
  const clientOk = n(op.invoiced) > 0 && n(op.balance) <= 0.009;
  const supOk = String(op.settle_status || '').trim() === 'معتمد للصرف' && n(op.srem) <= 0.009;
  const truckOk = !!op.settled;
  return !(clientOk && supOk && truckOk);
}
// BOL-VERSION-UNDEFINED (٢٩ ديسمبر ٢٠٢٦): صفحة التتبع كانت بتطبع «إصدار vundefined» لو الصف
// وصل من غير version (قراءة جزئية/كاش قديم). الإصدار بيبدأ من ١، والفاضي أو غير الرقمي = ١.
function bolVer(row) {
  const v = row && row.version;
  const n = (v == null || v === '') ? NaN : Number(v);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 1;
}
function trackPage(code) {
  const c = String(code || '').trim().toUpperCase();
  let row = null; try { row = c ? db.prepare('SELECT * FROM bols WHERE verify_code=?').get(c) : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1473' }); row = null; }   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
  const shell = (title, body) => `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><meta name="robots" content="noindex"><style>
  @font-face{font-family:Cairo;src:url('/fonts/Cairo-400-arabic.woff2') format('woff2');font-weight:100 900}
  @font-face{font-family:Cairo;src:url('/fonts/Cairo-700-arabic.woff2') format('woff2');font-weight:700}
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:Cairo,system-ui,sans-serif;background:#0f1a20;color:#e9eef2;padding:16px;line-height:1.7}
  .wrap{max-width:560px;margin:0 auto}
  .top{display:flex;align-items:center;gap:10px;margin-bottom:14px}
  .logo{width:38px;height:38px;border-radius:10px;background:#F5B301;color:#0f1a20;display:grid;place-items:center;font-weight:700}
  .top b{font-size:15px}.top small{display:block;color:#93a4ae;font-size:11px}
  .card{background:#16232b;border:1px solid #24333d;border-radius:14px;padding:14px;margin-bottom:12px}
  .k{color:#93a4ae;font-size:11px}.v{font-size:14px;font-weight:700}
  .badge{display:inline-block;border-radius:999px;padding:2px 10px;font-size:11px;font-weight:700}
  .ok{background:#0f3a24;color:#5ee39b}.bad{background:#3a1616;color:#ff8f8f}
  .route{display:flex;align-items:center;gap:8px;font-size:15px;font-weight:700;margin-top:6px}
  .arrow{color:#F5B301}
  .tl{list-style:none}
  .tl li{position:relative;padding:0 22px 14px 0;border-right:2px solid #24333d;margin-right:6px}
  .tl li:last-child{border-color:transparent;padding-bottom:0}
  .tl li::before{content:'';position:absolute;right:-6px;top:5px;width:10px;height:10px;border-radius:50%;background:#3b4d59}
  .tl li.done::before{background:#F5B301}
  .tl b{font-size:13px}.tl small{display:block;color:#93a4ae;font-size:11px}
  .foot{color:#6f8391;font-size:11px;text-align:center;margin-top:16px}
  </style></head><body><div class="wrap"><div class="top"><div class="logo">D</div><div><b>ديزل — تتبع شحنة</b><small>الشبكة العنكبوتية للنقل البري</small></div></div>${body}<div class="foot">هذا الكود للتحقق من صحة البوليصة ومن حالة الشحنة، ولا يعرض أي بيانات مالية.</div></div></body></html>`;
  if (!row) return shell('بوليصة غير موجودة', '<div class="card"><div class="v">البوليصة غير موجودة بهذا الكود</div><div class="k" style="margin-top:6px">اتأكد من الكود المطبوع على البوليصة أو امسح الـ QR تاني.</div></div>');
  let snap = {}; try { snap = JSON.parse(row.snapshot) || {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1498' }); snap = {}; }

  // PUBLIC-TRACK-EXPIRY: بعد تصفية الحسابات على كل الأطراف اللينك بيموت
  let _op = null; try { _op = row.op_code ? require('./compute').computeAll().maps.ops.get(String(row.op_code)) : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1501' }); _op = null; }
  if (!publicLinkAlive(_op)) return shell('اللينك انتهى', '<div class="card"><div class="v">اللينك انتهى</div><div class="k" style="margin-top:6px">تصفية حسابات الرحلة خلصت على كل الأطراف، فالتتبع العام بيقف هنا. للاستفسار كلّم الشركة.</div></div>');
  const R = snap.route || {}, T = snap.truck || {}, CG = snap.cargo || {};
  const st = stagesOf(row.op_code); const valid = row.status === 'valid';
  const maxN = st.length ? Math.max.apply(null, st.map((x) => x.n)) : 0;
  const last = st.length ? st[st.length - 1] : null;
  return shell('تتبع ' + row.bol_no, `
  <div class="card">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
      <div><div class="k">رقم البوليصة</div><div class="v" dir="ltr">${esc(row.bol_no)}</div></div>
      <span class="badge ${valid ? 'ok' : 'bad'}">${valid ? 'صالحة · آخر إصدار' : 'ملغاة / قديمة'}</span>
    </div>
    <div class="k" style="margin-top:8px">كود التحقق <b dir="ltr">${esc(row.verify_code)}</b> · إصدار v${esc(bolVer(row))} · ${esc(fmtDt(row.issued_at))}</div>
  </div>
  <div class="card">
    <div class="k">المسار</div>
    <div class="route"><span>${esc(R.from_place || '—')}</span><span class="arrow">←</span><span>${esc(R.to_place || '—')}</span></div>
    <div class="k" style="margin-top:6px">${esc(CG.desc || '')}${CG.tons ? ' · ' + esc(CG.tons) + ' طن' : ''}</div>
  </div>
  <div class="card">
    <div class="k">الشاحنة</div>
  </div>
  <div class="card">
    <div class="k" style="margin-bottom:8px">مراحل الشحنة${last ? ' — آخر مرحلة: ' + esc(last.name) : ''}</div>
    <ul class="tl">${STAGE_NAMES.map((nm, i) => { const e = st.find((x) => x.n === i + 1); return `<li class="${e ? 'done' : ''}"><b>${esc(nm)}</b><small>${e ? esc(fmtDt(e.at)) + (e.by ? ' · ' + esc(e.by) : '') : 'لم يتم بعد'}</small></li>`; }).join('')}</ul>
  </div>`);
}

// مسارات /api/bol/* — بتتنده من بلوك التفويض في server.js (post-auth، u = الموظف)
// UJ-ACC-05 (2026-12-22): تسجيل دفعة من سياق البوليصة — الجزء بتاع السيرفر
// البوليصة بتعرض المدفوع/المتبقي من الدفتر، بس مكان التسجيل كان #/ledger بس. الراوت ده بيدي للواجهة مسار موحّد
// وبيمرر لنفس موتور الدفعات (payments.addPayment) بنفس الحدود والفحوص.
const PAY_WRITE = ['admin', 'executive', 'accountant', 'acc_mgr', 'fin_mgr'];
function paymentBody(bol, side, input) {
  const b = input || {};
  const op = String((bol && bol.op_code) || b.op_code || '').trim();
  if (!op) throw Object.assign(new Error('البوليصة مش مربوطة بنقلة'), { status: 400 });
  const amount = +b.amount;
  if (!(amount > 0)) throw Object.assign(new Error('اكتب مبلغ الدفعة'), { status: 400 });
  return {
    bol_id: bol && bol.id != null ? Number(bol.id) : null,
    operation: op,
    amount,
    cur: String(b.cur || b.currency || 'جنيه'),
    paid_at: String(b.paid_at || b.date || new Date().toISOString()),
    status: String(b.status || 'مدفوعة'),
    ref: b.ref ? String(b.ref).slice(0, 80) : null,
    payer: b.payer ? String(b.payer).slice(0, 80) : null,
    note: b.note ? String(b.note).slice(0, 300) : ('دفعة من البوليصة — ' + (side === 'supplier' ? 'سداد لمورد' : 'تحصيل من عميل')),
  };
}
async function route({ res, p, method, u, send, bad, nf, req, readBody, forbid, HttpErr }) {
  if (p[0] !== 'bol') return false;
  // 2026-12-09: قراءة البوليصة للتشغيل والحسابات والإدارة بس — كانت مفتوحة لأي حساب مسجّل (عميل/سواق/متقدم) بأي رقم بوليصة
  const BOL_READ = ['admin', 'executive', 'operations', 'ops_mgr', 'accountant', 'acc_mgr', 'sales', 'sales_mgr', 'fleet_mgr', 'data'];
  const bolScopeOk = (row) => { try { const SC = require('./scope'); return !row || !row.op_code || SC.seeCode('operations', row.op_code, u); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1556' }); return false; } };
  // BOL-PRINT-CLIENT (٢٩ ديسمبر ٢٠٢٦): مسار الطباعة مسموح للعميل/المورد/السواق — الفرع بتاعه بيتحقق
  //   من ملكية البوليصة (bolScopeOk) قبل أي إخراج. باقي مسارات البوليصة زي ما هي.
  if (method === 'GET' && p[1] && p[1] !== 'list' && p[2] !== 'print' && (!u || !BOL_READ.includes(u.role))) throw forbid('البوليصة للتشغيل والحسابات والإدارة فقط');
  // UJ-ACC-05: POST /api/bols/<id|bol_no>/payments {side, amount, cur, paid_at, ref, payer, note}
  if (method === 'POST' && p[1] && p[2] === 'payments') {
    if (!u || !PAY_WRITE.includes(u.role)) throw forbid('تسجيل الدفعة من البوليصة للحسابات والإدارة');
    const key = String(decodeURIComponent(p[1]));
    const row = (function () { try { return db.prepare('SELECT * FROM bols WHERE bol_no=? OR id=?').get(key, Number(key) || 0); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1564' }); return null; } })();
    if (!row) throw nf('البوليصة غير موجودة');
    const b = (await readBody(req)) || {};
    const body = paymentBody(row, String(b.side || 'client'), b);
    const out = require('./payments').addPayment(u, body);
    const live = liveExtras(row.op_code, row.snapshot, row.id, null);
    return send(res, 200, { ok: true, payment: out, pay: live && live.pay }), true;
  }
  if (method === 'GET' && p[1] === 'list') {   // قايمة البوالص (لشاشة العمليات) — بترجّع الصفوف الأساسية بس
    if (!u || !require('./roles').roleIn(u, ['admin', 'executive', 'operations', 'ops_mgr'])) throw forbid('قايمة البوالص للتشغيل والإدارة فقط');   // GAP-03
    send(res, 200, db.prepare('SELECT bol_no,op_code,version,status,is_test,issued_by,issued_at FROM bols WHERE 1=1' + require('./db').noTest('bols') + ' ORDER BY id DESC').all());
    return true;
  }
  // BOL-JOINT-SIG-NO-OFFICE-ROUTE (٣٠/١٢/٢٠٢٦): رسالة بوابة التضامن بتقول «أو سجّله من شاشة النقلة» —
  //   ومكانش فيه راوت مكتب لتسجيل توقيع السواق بالنيابة (sign() كان بيتنادى من driver.js بس)، فالبوابة بتقف
  //   قصاد كل رحلة مش السواق اللي في التطبيق. الراوت ده بيسجّل التوقيع بالنيابة بسبب مكتوب + تدقيق باسم اللي سجّله.
  if (method === 'POST' && p[1] === 'driver-sign-onbehalf') {
    if (!u || !BOL_ISSUE_ROLES.includes(u.role)) throw forbid('تسجيل توقيع السواق بالنيابة للتشغيل والإدارة بس');
    const _b = await readBody(req);
    const _op = String((_b && _b.op_code) || '').trim();
    const _why = String((_b && (_b.reason || _b.note)) || '').trim();
    const _nm = String((_b && _b.signer_name) || '').trim();
    if (!_op) throw new HttpErr(400, 'op_code مطلوب');
    if (_why.length < 5) throw new HttpErr(400, 'سبب التسجيل بالنيابة لازم يكون مكتوب (٥ حروف على الأقل)');
    if (_nm.length < 2) throw new HttpErr(400, 'اسم الموقّع مطلوب');
    const _b0 = db.prepare('SELECT id FROM bols WHERE UPPER(op_code)=? ORDER BY version DESC LIMIT 1').get(_op.toUpperCase());
    if (!_b0) throw new HttpErr(400, 'لا توجد بوليصة للنقلة — أصدر البوليصة الأول');
    const _out = sign(_b0.id, { role: 'driver', signerName: _nm, method: 'المكتب بالنيابة' }, u.username);
    try { require('./db').audit(u.username, 'bol_driver_sign_onbehalf', 'bols', _op, { reason: _why, signer: _nm, bol_id: _b0.id }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1592' });}
    send(res, 200, { ok: true, bol_id: _b0.id, onbehalf: true, signer: _nm }); return true;
  }
  if (method === 'POST' && p[1] === 'issue') {   // الإصدار من الشاشة — مدير النظام أو المدير التنفيذي بس، وبوابة الطباعة مفعّلة على النقلات الحقيقية
    if (!u || !BOL_ISSUE_ROLES.includes(u.role)) throw forbid('إصدار البوليصة للتشغيل والإدارة فقط');   // bol-issue-flow
    const b = await readBody(req);
    const opCode = String((b && b.op_code) || '').trim();
    if (!opCode) throw new HttpErr(400, 'op_code مطلوب');
    const _tripRaw = db.prepare('SELECT * FROM operations WHERE code=?').get(opCode);   // TEST-FILTER: قراءة سجل واحد بالكود/الـid
    let trip = _mustRead('bol.issue.compute', () => { const _cr = require('./compute').computeAll().maps.ops.get(opCode); return _cr ? Object.assign({}, _tripRaw, _cr) : _tripRaw; }, HttpErr);   // EX-000032: الصف المحسوب فيه supplier_price (ليس عمودًا في القاعدة)   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
    if (!trip) throw nf('النقلة غير موجودة');
    { const _g = require('./truckauthority').gateFor(u, String(trip.truck || '')); if (!_g.ok) throw forbid(_g.reason); }
    const prev = listByOp(opCode);
    if (prev.length) return send(res, 409, { error: 'BOL_EXISTS', bol_no: prev[0].bol_no }), true;
    const st = {};
    for (const r of _mustRead('bol.issue.settings', () => db.prepare("SELECT k,v FROM settings WHERE k IN ('company_tax_id','company_cr','bol_vat_base_ready')").all(), HttpErr)) { try { st[r.k] = JSON.parse(r.v); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1607' }); st[r.k] = r.v; } }
    const snap = buildSnapshot(trip, {});
    try { global.__dzLossWarn = false; const _sp = trip.supplier_price != null ? +trip.supplier_price : null, _cp = trip.client_price != null ? +trip.client_price : null, _sr = trip.s_rate != null ? +trip.s_rate : null, _cr3 = trip.c_rate != null ? +trip.c_rate : (trip.price != null ? +trip.price : null);
      if ((_sp != null && _cp != null && _sp > _cp) || (_sp == null && _sr != null && _cr3 != null && _sr > _cr3)) snap.warnings = ['⚠ سعر المورد أعلى من سعر العميل — النقلة خاسرة (تحذير، وليس منعًا)']; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1610' });}
    // 2026-12-18 (بند ١٦٧): فرق سعر العطلة بين العميل والمورد ما يعديش صامت
    try { const _dw = require('./detcheck').detRateWarn(snap.detention && snap.detention.rate_c, snap.detention && snap.detention.rate_s); if (_dw) snap.warnings = (snap.warnings || []).concat([_dw]); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1612' });}
    const _tr = termsReview();   // bol-issue-flow: إقرار واحد على نموذج الشروط بدل شرط على كل رحلة
    const _gopts = { lawyer_draft: !_tr.approved, broker_reg_ready: !!(st.company_tax_id && st.company_cr), vat_base: (st.bol_vat_base_ready === true) ? true : vatBaseCheck(snap, opCode) };
    const reasons = gateReasons(snap, _gopts);
    const isTest = require('./db').isTestVal(trip.is_test) || !!process.env.DZOPS_TOKEN;   // D23: على نسخة التيست كل بوليصة تتحسب test حتى لو النقلة قديمة من غير is_test
    // p79 (قرار محمد 2026-12-04): القفل يمنع ويعرض الشروط الناقصة، والسوبر أدمن بس يقدر يتجاوز بسبب مكتوب
    const why = String((b && b.bol_override) || '').trim();
    const superOk = BOL_SUPER.includes(u.role);
    const _stallStage = String((b && b.stall_stage) || '').trim();
    const _stallReason = String((b && b.reason) || '').trim();
    const _manualOk = !!(_stallStage && _stallReason.length >= 10);   // v4: الإصدار اليدوي لما النقلة واقفة — بمرحلة وسبب مسجلين
    if (reasons.length && gateMode() === 'block' && !_manualOk && !(superOk && why.length >= 5)) { try { db.prepare('INSERT INTO audit(at,"user",action,entity,code,detail,ip) VALUES(?,?,?,?,?,?,?)').run(now(), u.username, 'bol_issue_blocked', 'bols', opCode, JSON.stringify({ reasons: reasons, mode: gateMode(), is_test: !!isTest, skipped: false, source: 'route' }), null); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1623' });}
    const _why3 = reasons.slice(0, 3).join(' · ') + (reasons.length > 3 ? ' · …' : '');   // أسباب القفل بالعربي (٣ أقرب)
    const _errAr = 'الطباعة مقفولة — ' + reasons.length + ' شرط ناقص: ' + _why3;
    const _errEn = 'Print gate closed — ' + reasons.length + ' missing condition(s): ' + reasons.slice(0, 3).join(' · ') + (reasons.length > 3 ? ' · …' : '');
    return send(res, 400, { error: _errAr, error_en: _errEn, code: 'PRINT_GATE', message: _errAr, warnings: snap.warnings || [], stall_required: true, stall_stages: BOL_STALL_STAGES, reasons, conditions: gateConditions(snap, _gopts), op_code: opCode, truck: trip.truck || null, can_override: superOk, can_fix: true, hint: superOk ? 'السوبر أدمن يستطيع التجاوز بكتابة سبب (٥ أحرف على الأقل) في bol_override' : 'تجاوز الشروط للسوبر أدمن بس' }), true;   // bol-issue-flow: الشاشة بتبني منها قايمة تحقق
    }
    let row;
    try { row = issue({ opCode, woCode: trip.wo_code, snapshot: snap, isTest, issueMode: _manualOk ? 'manual_stalled' : 'auto', stallStage: _stallStage || null, stallReason: _stallReason || null }, u.username); }
    catch (e) { if (e.message === 'BOL_EXISTS') return send(res, 409, { error: 'BOL_EXISTS', bol_no: e.bol && e.bol.bol_no }), true; throw e; }
    try { require('./public-api').emit('bol.issued', { client: trip.client, supplier: trip.supplier }, { bol_no: row.bol_no, seal_no: row.seal_no, op_code: opCode, version: row.version, issued_at: row.issued_at }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1628' });}   // API v1: إشعار بوليصة جديدة للـwebhooks
    try { db.prepare('INSERT INTO audit(at,"user",action,entity,code,detail,ip) VALUES(?,?,?,?,?,?,?)').run(now(), u.username, _manualOk ? 'bol_issue_manual_stalled' : ((gateMode() === 'warn' && reasons.length) ? 'bol_issue_warn' : (reasons.length ? 'bol_issue_override' : 'bol_issue')), 'bols', row.bol_no, JSON.stringify({ op_code: opCode, is_test: isTest, mode: gateMode(), stall_stage: _stallStage || null, stall_reason: _stallReason || null, manual_by: _manualOk ? u.username : null, manual_at: _manualOk ? now() : null, waived: reasons.length ? reasons : null, override_by: reasons.length ? u.username : null, override_reason: reasons.length ? why.slice(0, 300) : null, override_at: reasons.length ? now() : null }), 'ui'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1629' });}
    return send(res, 200, { bol_no: row.bol_no, version: row.version, is_test: isTest, waived: reasons, mode: gateMode(), missing: reasons, warnings: snap.warnings || [] }), true;
  }
  if (p[1] === 'control' && p[2] && method === 'GET') {   // DBOL-CONTROL-CENTER: خمس تابات على نفس الشحنة
    if (!u || !BOL_READ.includes(u.role)) throw forbid('مركز تحكم الشحنة للتشغيل والإدارة بس');
    const cc = require('./controlcenter'); const out = cc.data(decodeURIComponent(p[2]));
    if (!out) throw nf('الشحنة غير موجودة');
    return send(res, 200, out), true;
  }
  if (p[1] === 'gate' && !p[2] && method === 'GET') {   // 2026-12-14 (طلب محمد عبر main): فحص بوابة الإصدار لنقلة — قراءة بس
    if (!u || !BOL_READ.includes(u.role)) throw forbid('فحص بوابة البوليصة للتشغيل والإدارة فقط');
    const opCode = String(new URL(req.url, 'http://x').searchParams.get('op') || '').trim();
    if (!opCode) throw bad('كود النقلة مطلوب');
    const _tripRaw = db.prepare('SELECT * FROM operations WHERE code=?').get(opCode);
    if (!_tripRaw) throw nf('النقلة غير موجودة');
    let trip = _mustRead('bol.gate.compute', () => { const _cr = require('./compute').computeAll().maps.ops.get(opCode); return _cr ? Object.assign({}, _tripRaw, _cr) : _tripRaw; }, HttpErr);
    const st = {};
    for (const r of _mustRead('bol.gate.settings', () => db.prepare("SELECT k,v FROM settings WHERE k IN ('company_tax_id','company_cr','bol_vat_base_ready')").all(), HttpErr)) { try { st[r.k] = JSON.parse(r.v); } catch (e2) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1646' }); st[r.k] = r.v; } }
    const snap = buildSnapshot(trip, {});
    const _tr = termsReview();
    const _gopts = { lawyer_draft: !_tr.approved, broker_reg_ready: !!(st.company_tax_id && st.company_cr), vat_base: (st.bol_vat_base_ready === true) ? true : vatBaseCheck(snap, opCode) };
    const reasons = gateReasons(snap, _gopts);
    const prev = listByOp(opCode);
    return send(res, 200, { op_code: opCode, reasons: reasons, conditions: gateConditions(snap, _gopts), printable: reasons.length === 0, gate_mode: gateMode(), bol_no: prev.length ? prev[0].bol_no : null, truck: trip.truck || null, driver: trip.driver || null }), true;
  }
  if (p[1] === 'gate-status' && method === 'GET') { if (!u || !BOL_READ.includes(u.role)) throw forbid('حالة بوابة البوليصة للتشغيل والإدارة فقط'); send(res, 200, gateStatus()); return true; }   // bol-gate-mode: عدّاد البوابة
  if (p[1] === 'terms-review' && (method === 'GET' || method === 'POST')) {   // bol-issue-flow: إقرار نموذج الشروط مرة واحدة
    const cur = termsReview();
    if (method === 'GET') { send(res, 200, { approved: !!cur.approved, by: cur.by || null, at: cur.at || null, note: cur.note || null, can_approve: !!(u && BOL_TERMS_ROLES.includes(u.role)) }); return true; }
    if (!u || !BOL_TERMS_ROLES.includes(u.role)) throw forbid('اعتماد نموذج الشروط للإدارة فقط');
    const b = await readBody(req); const approved = b && b.approved !== false;
    const rec = { approved: approved, by: u.username, at: now(), note: String((b && b.note) || '').slice(0, 300) };
    db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run('bol_terms_review', JSON.stringify(rec));
    try { db.prepare('INSERT INTO audit(at,"user",action,entity,code,detail,ip) VALUES(?,?,?,?,?,?,?)').run(now(), u.username, approved ? 'bol_terms_approved' : 'bol_terms_unapproved', 'settings', 'bol_terms_review', JSON.stringify(rec), null); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1662' });}
    try { require('./db').bump(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1663' });}
    send(res, 200, rec); return true;
  }
  if (method === 'POST' && p[1] && p[2] === 'bump') {   // 2026-12-14 (قرار محمد عبر main): إصدار نسخة جديدة من بوليصة سارية
    if (!u || !BOL_ISSUE_ROLES.includes(u.role)) throw forbid('إصدار نسخة جديدة للتشغيل والإدارة فقط');
    const _row = db.prepare('SELECT * FROM bols WHERE bol_no=?').get(String(p[1]));
    if (!_row) throw nf('بوليصة غير موجودة');
    if (_row.status === 'canceled') throw bad('البوليصة ملغاة — لا يمكن إصدار نسخة منها');
    const _b = await readBody(req);
    const _note = String((_b && _b.change_note) || '').trim();
    if (_note.length < 5) throw bad('اكتب سبب النسخة الجديدة (٥ أحرف على الأقل) — يُسجَّل في سجل إصدارات البوليصة');
    const _tr2 = db.prepare('SELECT * FROM operations WHERE code=?').get(_row.op_code);
    if (!_tr2) throw nf('النقلة غير موجودة');
    let _trip = _tr2; try { const _cr2 = require('./compute').computeAll().maps.ops.get(_row.op_code); if (_cr2) _trip = Object.assign({}, _tr2, _cr2); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1676' });}
    const _snap = buildSnapshot(_trip, {});
    const _out = bumpVersion(_row.id, { snapshot: _snap, changeNote: _note }, u.username);
    try { db.prepare('INSERT INTO audit(at,"user",action,entity,code,detail,ip) VALUES(?,?,?,?,?,?,?)').run(now(), u.username, 'bol_bump', 'bols', _row.bol_no, JSON.stringify({ version: _out.version, note: _note }), 'ui'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1679' });}
    return send(res, 200, { bol_no: _out.bol_no, version: _out.version }), true;
  }
  if (method === 'POST' && p[1] && p[2] === 'sign') {   // قرار محمد 2026-12-12: توقيع المندوب (وأي دور) حركة اختيارية جوه التطبيق — بتتسجل في أي وقت بعد الإصدار، ومش بوابة على الإصدار ولا على الطباعة
    if (!u || !BOL_SIGN_ROLES.includes(u.role)) throw forbid('تسجيل التوقيع للتشغيل والإدارة فقط');
    const _key = decodeURIComponent(p[1]);
    const row = getByNo(_key) || getByOp(_key);   // BOL-SIGN-BY-OP: بيقبل رقم البوليصة أو كود النقلة
    if (!row) throw nf('بوليصة غير موجودة');
    if (!bolScopeOk(row)) throw nf('بوليصة غير موجودة');
    if (row.status !== 'valid') return send(res, 409, { error: 'BOL_NOT_VALID', status: row.status }), true;
    const b = await readBody(req);
    const role = String((b && b.role) || '').trim();
    const method = String((b && b.method) || 'app').trim().slice(0, 60);   // EX-000065: التوقيع من التطبيق يُسجل app لا كود إيميل
    const signerName = String((b && (b.signerName || b.name)) || '').trim().slice(0, 120);
    if (signerName.length < 2) throw new HttpErr(400, 'اسم الموقّع مطلوب');
    let upd;
    try { upd = sign(row.id, { role, signerName, method }, u.username); }
    catch (e) { if (e.message === 'BAD_ROLE') throw new HttpErr(400, 'الدور غلط — المسموح: شاحن، سائق، مستلم، مندوب'); throw e; }
    try { db.prepare('INSERT INTO audit(at,"user",action,entity,code,detail,ip) VALUES(?,?,?,?,?,?,?)').run(now(), u.username, 'bol_signed', 'bols', row.bol_no, JSON.stringify({ role, signerName, method }), null); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1696' });}
    try { require('./db').bump(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1697' });}
    send(res, 200, { bol_no: row.bol_no, role, signerName, status: row.status, version: row.version, signatures: (upd.signatures || []).filter(x => x.version === row.version).map(x => ({ role: x.role, name: x.signer_name, at: x.signed_at, method: x.method, by: x.signed_by || null })) });
    return true;
  }
  if (method === 'POST' && p[1] && p[2] === 'receiver-link') {   // BOL-RECEIVER-LINK: زر «رابط المستلم» للتشغيل والستاف
    if (!u || !BOL_READ.includes(u.role)) throw forbid('رابط المستلم للتشغيل والإدارة بس');
    const _row = getByNo(decodeURIComponent(p[1]));
    if (!_row) throw nf('بوليصة غير موجودة');
    if (!bolScopeOk(_row)) throw nf('بوليصة غير موجودة');
    const _out = require('./bolrecv').create(_row.bol_no, u.username, { days: (req && req.body && req.body.days) || undefined });
    return send(res, 200, _out), true;
  }
  if (method === 'GET' && p[1] && p[2] === 'print') {
    const copy = p[3] || 'client';
    const _key = decodeURIComponent(p[1]);
    const row = getByNo(_key) || getByOp(_key);   // BOL-SIGN-BY-OP: بيقبل رقم البوليصة أو كود النقلة
    if (!row) throw nf('بوليصة غير موجودة');
    if (!bolScopeOk(row)) throw nf('بوليصة غير موجودة');
    // 2026-12-15 (قرار main): بوليصة ملغاة لا تُطبع — مسار الطباعة لم يكن يفحص الحالة أصلًا
    if (row.status !== 'valid') { send(res, 409, { error: 'BOL_NOT_VALID', status: row.status, bol_no: row.bol_no }); return true; }
    const st = {};
    for (const r of _mustRead('bol.print.settings', () => db.prepare("SELECT k,v FROM settings WHERE k IN ('company_tax_id','company_cr','bol_vat_base_ready')").all(), HttpErr)) { try { st[r.k] = JSON.parse(r.v); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1717' }); st[r.k] = r.v; } }
    const _gopts = { lawyer_draft: !!row.lawyer_draft, broker_reg_ready: !!(st.company_tax_id && st.company_cr), vat_base: (st.bol_vat_base_ready === true) ? true : vatBaseCheck(row.snapshot, row.op_code) };
    const _gr = gateReasons(row.snapshot, Object.assign({}, _gopts, { reprint: true }));   // إعادة طباعة بوليصة موجودة متتقفلش ببوابة القيمة المعلنة
    const _isPrev = /[?&]preview=1/.test(String((req && req.url) || ''));   // المعاينة داخل الكونسول بتفضل 200 HTML
    if (_gr.length && gateMode() === 'block' && !_isPrev) {   // bol-print-409 (بند ٦١): الطباعة المقفولة ترجع 409 بكود خطأ لا 200
      try { db.prepare('INSERT INTO audit(at,"user",action,entity,code,detail,ip) VALUES(?,?,?,?,?,?,?)').run(now(), (u && u.username) || 'anon', 'bol_print_blocked', 'bols', row.bol_no, JSON.stringify({ reasons: _gr, gate: 'block' }), null); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1722' });}
      send(res, 409, { error: 'الطباعة مقفولة', code: 'PRINT_GATE', reason: _gr.join('، '), reasons: _gr, bol_no: row.bol_no });
      return true;
    }
    const sigs = (row.signatures || []).filter(x => x.version === row.version).map(x => ({ role: x.role, name: x.signer_name, at: x.signed_at, by: x.signed_by || null, method: (x.method === 'driver_app' || x.method === 'app') ? 'من التطبيق' : 'كود على الإيميل' }));
    const host = String((req && req.headers && req.headers.host) || 'diziel.app').replace(/[^\w.:-]/g, '');
    const html = printHtml(Object.assign({}, row, { signatures: sigs }), copy, { gate: true, lawyer_draft: !!row.lawyer_draft, broker_reg_ready: !!(st.company_tax_id && st.company_cr), vat_base: (st.bol_vat_base_ready === true) ? true : vatBaseCheck(row.snapshot, row.op_code), fontPath: '/fonts', baseUrl: 'https://' + host, live: liveExtras(row.op_code, row.snapshot, row.id, sigs) });
    // قرار محمد ١٠ ديسمبر: وضع warn ما يرجّعش ٢٠٠ ساكت وهو مخبّي البوليصة. الرد بيقول إن الطباعة مقفولة، والحالة ٤٠٩.
    const _closed = _gr.length > 0 && !_isPrev;
    // 2026-12-15 (قرار main): الطباعة الناجحة كانت ساكتة — بقى ليها صف في audit زي الرفض
    if (!_closed) {
      try {
        db.prepare('INSERT INTO audit(at,"user",action,entity,code,detail,ip) VALUES(?,?,?,?,?,?,?)')
          .run(now(), (u && u.username) || 'anon', 'bol_printed', 'bols', row.bol_no,
            JSON.stringify({ op_code: row.op_code, version: row.version, copy: copy, preview: _isPrev, source: 'print', gate: 'open' }), null);
      } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1737' });}
    }
    const _h = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' };
    if (_gr.length) { _h['X-BOL-Print-Gate'] = 'closed'; _h['X-BOL-Print-Reasons'] = String(_gr.length); _h['Warning'] = '199 diziel "print gate closed"'; }
    res.writeHead(_closed ? 409 : 200, _h);
    res.end(html);
    return true;
  }
  if (method === 'GET' && p[1] && p[2] === 'gate') {
    const _key = decodeURIComponent(p[1]);
    const row = getByNo(_key) || getByOp(_key);   // BOL-SIGN-BY-OP: بيقبل رقم البوليصة أو كود النقلة
    if (!row) throw nf('بوليصة غير موجودة');
    if (!bolScopeOk(row)) throw nf('بوليصة غير موجودة');
    const st = {};
    for (const r of _mustRead('bol.gate.settings', () => db.prepare("SELECT k,v FROM settings WHERE k IN ('company_tax_id','company_cr','bol_vat_base_ready')").all(), HttpErr)) { try { st[r.k] = JSON.parse(r.v); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1750' }); st[r.k] = r.v; } }
    const gopts = { lawyer_draft: !!row.lawyer_draft, broker_reg_ready: !!(st.company_tax_id && st.company_cr), vat_base: (st.bol_vat_base_ready === true) ? true : vatBaseCheck(row.snapshot, row.op_code) };
    let decs = []; try { decs = db.prepare('SELECT decision,reason,username,at,version FROM bol_decisions WHERE bol_no=? ORDER BY id DESC').all(row.bol_no); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1752' }); decs = []; }
    const gReasons = gateReasons(row.snapshot, Object.assign({}, gopts, { reprint: true }));
    send(res, 200, { bol_no: row.bol_no, version: row.version, status: row.status, reasons: gReasons, printable: gReasons.length === 0, conditions: gateConditions(row.snapshot, gopts), decisions: decs });
    return true;
  }
  if (method === 'GET' && p[1]) {
    const _key = decodeURIComponent(p[1]);
    const row = getByNo(_key) || getByOp(_key);   // BOL-SIGN-BY-OP: بيقبل رقم البوليصة أو كود النقلة
    if (!row) throw nf('بوليصة غير موجودة');
    if (!bolScopeOk(row)) throw nf('بوليصة غير موجودة');
    try { row.decisions = db.prepare('SELECT decision,reason,username,at,version FROM bol_decisions WHERE bol_no=? ORDER BY id DESC').all(row.bol_no); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1761' }); row.decisions = []; }
    // 2026-12-18 (بند ١٧١): التحفظ المسجل على البوليصة بيتقرا بتسميته — إخطار صحيح للناقل
    try { row.decisions = row.decisions.map((d) => Object.assign({}, d, { label: require('./vocab').bolDecisionLabel(d.decision, 'ar') })); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1763' });}   // 2026-12-06: قرار العميل (موافقة/اعتراض) يظهر للشركة
    send(res, 200, row);
    return true;
  }
  return false;
}

// bol-gate-mode (قرار محمد ١٠ ديسمبر ٢٠٢٦): بوابة على مرحلتين — warn بتصدر مع تنبيه، block بتمنع.
const BOL_GATE_MODES = ['warn', 'block'];
// bol-v4: صلاحية البوليصة + مراحل الوقوف + تحويل المنتهي لمسودة
const BOL_STALL_STAGES = ['السواق مأكدش', 'مستند ناقص', 'تأكيد الطرف متأخر', 'التحميل متأخر', 'التفريغ متأخر', 'تسوية مالية معلقة', 'أخرى'];
function bolValidDays() { try { const r = db.prepare("SELECT v FROM settings WHERE k='bol_valid_days'").get(); if (r && r.v != null) { let n = r.v; try { n = JSON.parse(n); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1774' });} n = +n; if (n > 0 && n <= 365) return n; } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1774' });} return 30; }   // افتراضي ٣٠ يوم — قابل للتعديل من الإعدادات
function bolCols() { try { return new Set(db.prepare("SELECT name FROM pragma_table_info('bols')").all().map((r) => r.name)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1775' }); return new Set(); } }
function expireBols() {   // البوليصة المنتهية تتحول مسودة — لا تختفي ولا تبقى سارية
  const c = bolCols(); if (!c.has('valid_until')) return 0;
  let rows = [];
  try { rows = db.prepare("SELECT id,bol_no,valid_until FROM bols WHERE 1=1" + D.noTest('bols') + " AND status='valid' AND ifnull(valid_until,'')<>'' AND date(valid_until) < date('now')").all(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1779' }); return 0; }
  let n = 0;
  for (const b of rows) {
    try {
      db.prepare("UPDATE bols SET status='draft' WHERE id=?").run(b.id);
      db.prepare('INSERT INTO audit(at,"user",action,entity,code,detail,ip) VALUES(?,?,?,?,?,?,?)').run(now(), 'النظام (تلقائي)', 'bol_expired_to_draft', 'bols', b.bol_no, JSON.stringify({ valid_until: b.valid_until, at: now() }), 'auto');
      n++;
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1786' });}
  }
  if (n) { try { require('./db').bump(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1788' });} }
  return n;
}
// 2026-12-22 (قرار محمد): boolean مش نص، والافتراضي منع — البوليصة ماتطلعش من غير تأمين الناقل.
// مفيش وضع «off» للبوليصة: القيمتين المقبولتين warn وblock، وأي حاجة تانية (بما فيها false/off) = block.
function gateMode() {
  try { const r = db.prepare("SELECT v FROM settings WHERE k='bol_gate_mode'").get(); if (r && r.v != null) { let v = r.v; try { v = JSON.parse(v); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1794' });} v = String(v || '').trim(); if (BOL_GATE_MODES.includes(v)) return v; } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1794' });}
  const env = String(process.env.BOL_GATE_MODE || '').trim(); if (BOL_GATE_MODES.includes(env)) return env;
  return 'block';   // قرار محمد ٢٥ ديسمبر: bol_gate بوابة دفع ⇒ منع. فرع DATA_DIR اتشال (كان بيسلّك برود على warn بالسكوت)
}
function gateStatus() {   // عدّاد البوابة: الأرقام التي تتحرك حتى تصل صفرًا
  const one = (q) => { try { const r = db.prepare(q).get(); return r ? r.n : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1799' }); return null; } };   // null = العمود غير موجود على هذه القاعدة
  const tr = termsReview();
  return {
    mode: gateMode(),
    terms_approved: !!tr.approved, terms_by: tr.by || null, terms_at: tr.at || null,
    trips_total: one("SELECT count(*) n FROM operations WHERE status<>'ملغاة'" + require('./db').noTest('operations')),
    trips_missing_distance: one("SELECT count(*) n FROM operations WHERE status<>'ملغاة' AND ifnull(distance_km,'')=''" + require('./db').noTest('operations')),
    trips_missing_truck_license: one("SELECT count(*) n FROM operations WHERE status<>'ملغاة' AND ifnull(truck,'')<>'' AND truck IN (SELECT code FROM trucks WHERE ifnull(license_unit,'')='')" + require('./db').noTest('operations')),
    trucks_total: one('SELECT count(*) n FROM trucks WHERE 1=1' + require('./db').noTest('trucks')),
    trucks_missing_license: one("SELECT count(*) n FROM trucks WHERE ifnull(license_unit,'')=''" + require('./db').noTest('trucks')),   // 2026-12-14: بيانات الاختبار ليست من أرقام البوابة
  };
}

// BOL-BLOCKED-AUDIT-DEDUP (١ يناير ٢٠٢٧، أمر main): كل تِك بيحاول يصدر بول لنفس النقلة، البوابة بترفض،
//   بيتكتب صف audit، ويعيد المحاولة في التِك اللي بعده — ٢٢٨٠ مسحة = ٥٤٠٥٣٤ صف (٩٥٪ من جدول audit كله،
//   ~١٦ صف في الثانية)، وكل صف commit بيسقّط كاش compute (٦ ثواني) ⇒ السيرفر يقع تحت أي كتابة.
//   البصمة: (النقلة + أسباب الرفض مرتبة). نفس البصمة ⇒ **مفيش صف جديد**. أسباب مختلفة ⇒ صف جديد.
//   وسقف زمني: نفس الأسباب بتتسجل مرة كل ٥ دقايق للنقلة كحد أقصى (نبضة، مش ١٦ صف في الثانية).
const _blockedSeen = new Map();          // opCode -> { fp, at }
const BLOCKED_MIN_GAP_MS = 5 * 60 * 1000;
function _blockedShouldLog(opCode, reasons) {
  const code = String(opCode || '');
  const fp = (reasons || []).slice().sort().join('|');
  const t = Date.now();
  const prev = _blockedSeen.get(code);
  if (prev && prev.fp === fp && (t - prev.at) < BLOCKED_MIN_GAP_MS) return false;
  if (_blockedSeen.size > 5000) _blockedSeen.clear();
  _blockedSeen.set(code, { fp, at: t });
  return true;
}
function _resetBlockedSeen() { _blockedSeen.clear(); }
// BOL-BLOCKED-ROWS-LAST-SWEEP (١ يناير ٢٠٢٧، طلب main): رقم واحد في /api/health يقول الصفوف اللي
//   اتكتبت في آخر نافذة مسحة (٦٠ ثانية — نفس إيقاع BOL_TICK). لو بقى ٢٣٧ كل مسحة بدل مرة واحدة،
//   يبقى البصمة مش شغالة — من غير ما حد يقيس حاجة.
const _blockedStat = { total: 0, window_at: 0, window: 0, last_sweep: 0 };
function _blockedCount() {
  const t = Date.now();
  if (!_blockedStat.window_at || t - _blockedStat.window_at >= 60000) {
    if (_blockedStat.window_at) _blockedStat.last_sweep = _blockedStat.window;
    _blockedStat.window = 0; _blockedStat.window_at = t;
  }
  _blockedStat.window++; _blockedStat.total++;
}
function blockedStats() { return { rows_total: _blockedStat.total, rows_last_sweep: _blockedStat.last_sweep, rows_current_window: _blockedStat.window }; }

// bol-auto (قرار محمد ١٠ ديسمبر ٢٠٢٦): البوليصة بتتولد تلقائي من بيانات النقلة.
// في وضع block: لا إصدار إن كان هناك شرط ناقص. في وضع warn: تخرج، والنقص يُسجَّل في audit.
function autoIssue(opCode, opts) {
  opts = opts || {};
  try {
    const _tripRaw2 = db.prepare('SELECT * FROM operations WHERE code=?').get(String(opCode || ''));   // TEST-FILTER: قراءة سجل واحد
    let trip = _tripRaw2; try { const _cr2 = require('./compute').computeAll().maps.ops.get(String(opCode || '')); if (_cr2) trip = Object.assign({}, _tripRaw2, _cr2); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1818' }); _bolReadNote('bol.autoissue.compute', e); return { issued: false, why: 'READ_FAILED', where: 'bol.autoissue.compute', message: String((e && e.message) || e) }; }   // EX-000032   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
    if (!trip) return { issued: false, why: 'NO_OP' };
    if (String(trip.status || '') === 'ملغاة') return { issued: false, why: 'CANCELED' };
    const dup = db.prepare("SELECT bol_no FROM bols WHERE 1=1" + D.noTest('bols') + " AND op_code=? AND status='valid'").get(trip.code);
    if (dup) return { issued: false, why: 'EXISTS', bol_no: dup.bol_no };
    const st = {};
    try { for (const r of _mustRead('bol.autoissue.settings', () => db.prepare("SELECT k,v FROM settings WHERE k IN ('company_tax_id','company_cr','bol_vat_base_ready')").all())) { try { st[r.k] = JSON.parse(r.v); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1824' }); st[r.k] = r.v; } } }
    catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1825' }); return { issued: false, why: 'READ_FAILED', where: 'bol.autoissue.settings', message: String((e && e.message) || e) }; }
    const snap = buildSnapshot(trip, {});
    const tr = termsReview();
    const gopts = { lawyer_draft: !tr.approved, broker_reg_ready: !!(st.company_tax_id && st.company_cr), vat_base: (st.bol_vat_base_ready === true) ? true : vatBaseCheck(snap, trip.code) };
    const reasons = gateReasons(snap, gopts);
    const mode = gateMode();
    if (reasons.length && mode === 'block') { try { if (_blockedShouldLog(trip.code, reasons)) { _blockedCount(); db.prepare('INSERT INTO audit(at,"user",action,entity,code,detail,ip) VALUES(?,?,?,?,?,?,?)').run(now(), opts.username || 'النظام (تلقائي)', 'bol_issue_blocked', 'bols', trip.code, JSON.stringify({ reasons: reasons, mode: mode, is_test: !!trip.is_test, skipped: false, source: 'autoIssue' }), null); } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1831' });} return { issued: false, why: 'GATE', mode: mode, reasons: reasons, conditions: gateConditions(snap, gopts) }; }
    const isTest = require('./db').isTestVal(trip.is_test) || !!process.env.DZOPS_TOKEN;
    const who = opts.username || 'النظام (تلقائي)';
    const source = opts.source === 'auto-backfill' ? 'auto-backfill' : 'auto';
    const row = issue({ opCode: trip.code, woCode: trip.wo_code, snapshot: snap, isTest: isTest }, who);
    try { db.prepare('INSERT INTO audit(at,"user",action,entity,code,detail,ip) VALUES(?,?,?,?,?,?,?)').run(now(), who, reasons.length ? 'bol_issue_auto_warn' : 'bol_issue_auto', 'bols', row.bol_no, JSON.stringify({ op_code: trip.code, is_test: isTest, trigger: opts.trigger || 'op', status: trip.status || null, source: source, mode: mode, missing: reasons.length ? reasons : null }), 'auto'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1836' });}
    try { require('./public-api').emit('bol.issued', { client: trip.client, supplier: trip.supplier }, { bol_no: row.bol_no, seal_no: row.seal_no, op_code: trip.code, version: row.version, issued_at: row.issued_at }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1837' });}
    return { issued: true, bol_no: row.bol_no, version: row.version, source: source, mode: mode, missing: reasons };
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'bol.js:1839' }); return { issued: false, why: 'ERR', message: (e && e.message) || 'ERR' }; }
}

// نفس الواجهة القديمة: كل من ينادي printHtml يأخذ الـHTML بالعناوين
function printHtml(bol, copyKey, opts) { return addDataLabels(printHtmlRaw(bol, copyKey, opts)); }

module.exports = { publicLinkAlive, jointSigOk, autoIssue, _blockedShouldLog, _resetBlockedSeen, blockedStats, gateMode, gateStatus, expireBols, bolValidDays, BOL_STALL_STAGES, termsReview, issue, get, getByNo, listByOp, bumpVersion, versions, reviseFromLive, sign, verify, verifyPublic, verifyPublicSafe, buildSnapshot, printHtml, gateReasons, gateConditions, vatBaseCheck, route, trackPage, liveExtras, stagesOf, piLine, BOL_COPIES: COPIES, BOL_COPY_SET, BOL_TERMS: TERMS , paymentBody, PAY_WRITE};
