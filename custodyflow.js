'use strict';
/* ============================================================================
   custodyflow.js — WP-13 «العهدة في التحميل: مكان ووقت وإقرارات»
   ----------------------------------------------------------------------------
   البنود الأربعة + العرض:
   1) مكان العهدة ووقتها على سجل العهدة (custody.custody_place / custody_at)
      مربوطين بمرحلة «الوصول للتحميل» — التعبئة التلقائية من حدث المرحلة.
   2) إقرار جهة العميل على دفع العهدة جنب إقرار السواق (جدول custody_acks).
   3) تفويض بالنيابة (اسم / صفة / وقت / مستند) في مسار العهدة.
   4) «إقرار العميل» شرط خامس لبوابة التحرك من التحميل.
   5) حالة العهدة والإقرارات في شاشة النقلة للطرفين (summary).

   القرار (٧) لسه عند محمد: إقرار العميل إلكتروني من التطبيق ولا ورقي، ومين يقر.
   عشان كده المسارين شغالين كإعدادات في قاعدة البيانات (مش أرقام محروقة في الكود)،
   والمسار الافتراضي معلّم «مؤقت» لحد ما محمد يقرر — العلامة: custody_client_ack_decided=false.
   ============================================================================ */
const D = require('./db');
const AL = require('./actionlog');

const PARTIES = ['driver', 'client'];
const MODES = ['electronic', 'paper', 'both'];                 // إلكتروني | ورقي | الاتنين
const SIGNERS = ['client', 'delegate', 'either'];              // العميل نفسه | المفوَّض | الاتنين
const CUST_STAGES = ['قبل التحرك', 'بعد التحميل'];
// قبول كل صيغ «نعم» (ويب عربي + تطبيقات 1/true/yes)
const YES = (v) => { const x = String(v == null ? '' : v).trim().toLowerCase(); return x === 'نعم' || x === '1' || x === 'true' || x === 'yes' || x === 'y'; };              // نفس مراحل تأكيد السواق المعتمدة (driver.js)
const MODE_AR = { electronic: 'إلكتروني من التطبيق (الأساس)', paper: 'ورقي — بطلب العميل بس', both: 'إلكتروني من التطبيق (الأساس) + ورقي لو العميل طلبه' };
// قرار محمد ٢٠٢٨-١٢-٢٨ (عبر main): «إلكتروني في التطبيق هو الأساس، والورقي متاح بس لما العميل يطلبه».
// يعني: إعداد المسار مابقاش بيقفل الإلكتروني، ومابقاش بيخلي الورقي بديل دائم — الورقي مشروط
// بطلب مسجّل من العميل (جدول custody_paper_requests). الرفض على السيرفر مش على الشاشة.
const DECISION = {
  no: 7, at: '2026-12-28', by: 'محمد',
  text: 'إلكتروني في التطبيق هو الأساس، والورقي متاح بس لما العميل يطلبه.',
  source: 'قرار محمد ٢٨ ديسمبر ٢٠٢٦ (عبر main)',
};
const SIGNER_AR = { client: 'العميل نفسه', delegate: 'المفوَّض بالنيابة', either: 'العميل أو المفوَّض' };

// الافتراضيات: بتتقرأ من الإعدادات كل مرة (مفيش كاش) — تعديلها من شاشة الإعدادات بدون كود.
const DEFAULTS = {
  custody_client_ack_mode: 'electronic',
  custody_client_ack_signer: 'either',
  custody_client_ack_gate: true,
  // ٢٠٢٨-١٢-٢٨: القرار (٧) اتقرر — إلكتروني في التطبيق هو الأساس، والورقي بطلب العميل بس.
  custody_client_ack_decided: true,
};

// 2026-12-23: قيمة إعداد غلط كانت بترجع الافتراضي **بصمت** — يعني مسار الإقرار يتغيّر
// من غير ما حد يعرف. بقت (١) تتسجل في سجل الحركة مرة واحدة لكل قيمة، و(٢) ترجع في
// cfg().invalid، و(٣) الحفظ نفسه بيرفضها (server.js). الافتراضي لسه بيتقرأ عشان
// البوابة ما تقعش، بس مش بصمت.
const _cfgLogged = new Set();
function cfg() {
  const S = (() => { try { return D.getSettings() || {}; } catch (e) { return {}; } })();
  const bad = [];
  const pick = (k, ok, def) => {
    const v = S[k];
    if (v == null || v === '') return ok.includes(def) ? def : ok[0];
    if (ok.includes(v)) return v;
    bad.push({ key: k, value: String(v), allowed: ok.slice() });
    return ok.includes(def) ? def : ok[0];
  };
  const mode = pick('custody_client_ack_mode', MODES, DEFAULTS.custody_client_ack_mode);
  const signer = pick('custody_client_ack_signer', SIGNERS, DEFAULTS.custody_client_ack_signer);
  // 2026-12-23: `!!S.custody_client_ack_gate` كان بيقرا 'false' و'0' كـtrue — اللي بيطفي
  // البوابة من قيمة محفوظة كنص فاكرها مطفية وهي شغالة. بقت قراءة صريحة لكل صيغة.
  const _boolSetting = (k, def) => {
    const v = S[k];
    if (v === true || v === 1 || v === '1' || v === 'true' || v === 'نعم' || v === 'on') return true;
    if (v === false || v === 0 || v === '0' || v === 'false' || v === 'لا' || v === 'off') return false;
    if (v == null || v === '') return def;
    bad.push({ key: k, value: String(v), allowed: ['true', 'false'] });
    return def;
  };
  const gateOn = _boolSetting('custody_client_ack_gate', DEFAULTS.custody_client_ack_gate);
  const decided = _boolSetting('custody_client_ack_decided', DEFAULTS.custody_client_ack_decided);
  for (const b of bad) {
    const sig = b.key + '=' + b.value;
    if (_cfgLogged.has(sig)) continue; _cfgLogged.add(sig);
    // 2026-12-28 (بند CUSTODYACK-SWALLOWED-AUDIT): catch فاضي كان بيبلع فشل التدقيق — بقى auditfail.
    try { AL.log({ surface: 'settings', action: 'custody_setting_invalid', entity: 'settings', entity_id: b.key, before: b.value, after: null, detail: 'قيمة إعداد عهدة غير صالحة — اتقرأ الافتراضي (' + b.allowed.join(' / ') + ')', request_id: 'custody_cfg_invalid_' + b.key }); } catch (e) { try { require('./auditfail').write({ action: 'custody_setting_invalid:log', entity: 'settings', entity_id: b.key, detail: { value: b.value, allowed: b.allowed } }, e); } catch (x) { } }
    try { D.audit('system', 'custody_setting_invalid', 'settings', b.key, { value: b.value, allowed: b.allowed }); } catch (e) { try { require('./auditfail').write({ action: 'custody_setting_invalid', entity: 'settings', entity_id: b.key, detail: { value: b.value, allowed: b.allowed } }, e); } catch (x) { } }
  }
  return {
    mode, signer, gate: gateOn, decided, invalid: bad,
    mode_ar: MODE_AR[mode], signer_ar: SIGNER_AR[signer],
    // ٢٠٢٨-١٢-٢٨: الإلكتروني مابقاش بيتقفل بإعداد، والورقي مابقاش بديل — بطلب العميل بس.
    electronic_always: true, paper_on_request: true,
    // علامة «مؤقت»: القرار لسه معلّق، أو الإعداد مش متحفوظ من شاشة الإعدادات
    temporary: !decided,
    decision: DECISION,
    pending_decision: decided ? null : {
      no: 7,
      question: 'إقرار العميل على العهدة: إلكتروني من التطبيق ولا ورقي موقّع؟ ومين يقر — العميل نفسه ولا مفوَّض عنه؟',
      default_mode: mode, default_signer: signer,
      note: 'المسار الافتراضي الحالي مؤقت لحد قرار محمد. المسارين شغالين، والتبديل من الإعدادات بدون كود.',
    },
  };
}

// ---- الجدول: إقرارات العهدة (سواق + عميل) — صف واحد ساري لكل طرف على النقلة ----
function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS custody_acks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL,
    custody TEXT,
    party TEXT NOT NULL,              -- driver | client
    mode TEXT,                        -- electronic | paper | both
    signer_kind TEXT,                 -- client | delegate | driver
    signer_name TEXT,
    signer_role TEXT,
    stage TEXT,                       -- مرحلة إقرار السواق
    place TEXT, lat REAL, lng REAL,
    at TEXT NOT NULL,
    by_user TEXT, ip TEXT, note TEXT, doc_no TEXT, attachment_id INTEGER,
    void INTEGER NOT NULL DEFAULT 0, void_reason TEXT, void_by TEXT, void_at TEXT,
    created_at TEXT NOT NULL
  )`);
  D.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS custody_acks_one ON custody_acks(operation, party) WHERE void=0');
  // ٢٠٢٨-١٢-٢٨ (قرار محمد): الورقي مابقاش بديل دائم — بيتسجل الإقرار الورقي بس لو العميل طلب ورقي
  // الأول. الطلب نفسه بيتسجل هنا (مين طلبه، إمتى، ومنين) — والبوابة بتقراه، مش الشاشة.
  D.db.exec(`CREATE TABLE IF NOT EXISTS custody_paper_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL,
    requested_by TEXT,
    requested_user TEXT,
    source TEXT,
    note TEXT,
    at TEXT NOT NULL,
    ip TEXT,
    void INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`);
  D.db.exec('CREATE INDEX IF NOT EXISTS custody_paper_requests_op ON custody_paper_requests(operation, id)');
  // أعمدة سجل العهدة (مكان/وقت + تفويض) — إضافة فقط، والقاعدة الجديدة بتاخدها من meta
  try {
    const have = new Set(D.db.prepare('PRAGMA table_info("custody")').all().map((r) => r.name));
    for (const [c, t] of [['custody_place', 'TEXT'], ['custody_at', 'TEXT'], ['custody_place_source', 'TEXT'], ['delegate_name', 'TEXT'], ['delegate_role', 'TEXT'], ['delegate_at', 'TEXT'], ['delegate_doc', 'TEXT'], ['delegate_by', 'TEXT']]) {
      if (have.size && !have.has(c)) D.db.exec(`ALTER TABLE "custody" ADD COLUMN "${c}" ${t}`);
    }
  } catch (e) { console.error('custodyflow ensure custody cols: ' + (e && e.message)); }
}

// ---- مرحلة الوصول للتحميل: وقتها ومكانها (مصدر واحد للتعبئة التلقائية) ----
function arrival(op) {
  const code = String(op || '').trim().toUpperCase();
  const out = { at: null, lat: null, lng: null, place: null, source: null };
  if (!code) return out;
  try {
    const r = D.db.prepare("SELECT MIN(captured_at) AS t FROM driver_stage_events WHERE trip_code=? AND stage='arrive_load' AND action='tap'").get(code);
    if (r && r.t) { out.at = String(r.t); out.source = 'مرحلة الوصول للتحميل (تطبيق السواق)'; }
  } catch (e) { /* الجدول مش موجود على قاعدة قديمة قبل أول حدث — بنكمّل */ }
  try {
    const r = D.db.prepare('SELECT event_at, lat, lng FROM op_stage_events WHERE op=? AND stage=7 AND COALESCE(void,0)=0 ORDER BY id LIMIT 1').get(code);
    if (r) { if (!out.at && r.event_at) { out.at = String(r.event_at); out.source = 'سجل مراحل الرحلة'; } if (r.lat != null) out.lat = r.lat; if (r.lng != null) out.lng = r.lng; }
  } catch (e) { /* نفس السبب */ }
  // مكان التحميل: من مكان النقلة المسجّل (from_place_id)، وإلا من مكان الطلب (offers.from_place) بالاسم.
  // ملاحظة: عمود from_place مش موجود على operations — بيتحسب في العرض من الطلب/الأماكن.
  try {
    // TEST-FILTER: قراءة صف نقلة واحد بكوده (بعد فحص الملكية/الصلاحية فوق) — مش قايمة ولا عدّاد
    const o = D.db.prepare('SELECT from_place_id, offer FROM operations WHERE code=?').get(code);
    if (o) {
      let p = null, pname = null;
      // TEST-FILTER: قراءة مكان/طلب واحد بالكود للعرض — مش قايمة
      if (o.from_place_id) { try { p = D.db.prepare('SELECT name, lat, lng FROM places WHERE code=?').get(String(o.from_place_id)); } catch (e) { p = null; } }
      if (!p && o.offer) { try { const of = D.db.prepare('SELECT from_place FROM offers WHERE code=?').get(String(o.offer)); pname = of && of.from_place ? String(of.from_place) : null; } catch (e) { pname = null; } }
      if (!p && pname) { try { p = D.db.prepare('SELECT name, lat, lng FROM places WHERE name=? LIMIT 1').get(pname); } catch (e) { p = null; } }
      out.place = (p && p.name) || pname || null;
      if (out.lat == null && p && p.lat != null) out.lat = p.lat;
      if (out.lng == null && p && p.lng != null) out.lng = p.lng;
    }
  } catch (e) { /* مكان النقلة مش متاح — الشرط هيفشل بسبب مكتوب */ }
  return out;
}

// ---- سجلات العهدة السارية على النقلة ----
function custodyRows(op) {
  const code = String(op || '').trim().toUpperCase();
  try {
    return D.db.prepare("SELECT * FROM custody WHERE 1=1" + D.noTest('custody') + " AND operation=? AND COALESCE(void,'')<>'نعم' AND COALESCE(review,'')<>'مرفوض' ORDER BY id").all(code);
  } catch (e) { throw new Error('custodyflow: قراءة صفوف العهدة فشلت — مش هرجّع فاضي تبان «مفيش عهدة»: ' + ((e && e.message) || e)); }
}

/* التعبئة التلقائية: السجل اللي مكانه أو وقته فاضي بياخده من مرحلة الوصول للتحميل.
   مش بنكتب فوق أي قيمة اتسجلت بإيد — بنسجّل المصدر بس. */
function sync(op) {
  const code = String(op || '').trim().toUpperCase(); if (!code) return { updated: 0 };
  const arr = arrival(code); const rows = custodyRows(code); let n = 0; let failed = 0; let lastErr = null;
  for (const r of rows) {
    const patch = {};
    if (!String(r.custody_at || '').trim() && arr.at) patch.custody_at = arr.at;
    if (!String(r.custody_place || '').trim() && arr.place) patch.custody_place = arr.place;
    if (!String(r.custody_place_source || '').trim() && arr.source) patch.custody_place_source = arr.source;
    if (Object.keys(patch).length) { try { D.db.prepare('UPDATE custody SET ' + Object.keys(patch).map((k) => k + '=?').join(', ') + ', updated_at=? WHERE id=?').run(...Object.values(patch), D.now(), r.id); n++; } catch (e) { failed++; lastErr = e; } }
  }
  // 2026-12-22: الكتابة فوق خام (مش D.update) — من غير bump كاش computeAll بيفضل يرجّع مكان/وقت العهدة القديم
  if (n) { try { D.bump(); } catch (e) { try { require('./procsafe').note('bump_failed', e, { where: 'custodyflow.js:sync' }); } catch (x) { console.error('custodyflow: D.bump() فشل بعد تحديث العهدة — الكاش ممكن يفضل قديم: ' + ((e && e.message) || e)); } } }
  if (failed) throw new Error('custodyflow: فشل تحديث ' + failed + ' صف عهدة — المكان/الوقت مش متزامن: ' + ((lastErr && lastErr.message) || lastErr));
  return { updated: n, arrival: arr };
}

// ---- سجل العهدة التلقائي ----
// 2026-12-23 (قرار محمد): «هل توجد عهدة قبل التحرك؟ = نعم» معناها النقلة دي فيها عهدة،
// فالسجل بيتخلق **تلقائي** — من غير أي مبلغ (مفيش التزام مالي على حد)، والإقرار نفسه
// بيفضل بإيد السواق والعميل بالنص والبصمة. الهدف: موظف التشغيل مايتقفلش بـ«مفيش سجل
// عهدة ساري» وهو مش عارف إنه لازم يعمل سجل تاني.
function ensureRecord(op, u) {
  const code = String(op || '').trim().toUpperCase(); if (!code) return null;
  const o = (() => { try { return D.db.prepare('SELECT code, status, has_custody, from_place_id FROM operations WHERE code=?').get(code); } catch (e) { return null; } })();
  if (!o || String(o.has_custody || '') !== 'نعم') return null;
  let rows = []; try { rows = custodyRows(code); } catch (e) { rows = []; }
  if (rows.length) return null;   // فيه سجل ساري — مفيش حاجة نضيفها
  // مكان العهدة = مكان التحميل على النقلة (والوقت بيتسجل من وصول السواق للتحميل في sync)
  let place = String(o.from_place || '').trim() || null;
  if (o.from_place_id) { try { const p = D.db.prepare('SELECT name FROM places WHERE code=?').get(String(o.from_place_id)); if (p && p.name) place = String(p.name); } catch (e) {} }
  const by = (u && (u.username || u)) || 'system';
  const id = D.insert('custody', {
    date: (require('./cairoday').todayISO ? require('./cairoday').todayISO() : new Date().toISOString().slice(0, 10)),
    operation: code,
    side: 'العميل فقط',
    amount: 0,
    notes: 'عهدة معلنة تلقائيًا عند تفعيل «هل توجد عهدة قبل التحرك؟» — مفيش مبلغ مسجل.',
    custody_place: place,
    custody_place_source: place ? 'النقلة' : null,
  }, by);
  try { D.audit(by, 'custody_record_auto', 'operations', code, { custody: id, place, amount: 0 }); } catch (e) { try { require('./auditfail').write({ action: 'custody_record_auto', entity: 'operations', entity_id: code, username: by, detail: { custody: id, place: place } }, e); } catch (x) { } }
  return id;
}

// ---- الإقرارات ----
function ackOf(op, party) {
  const code = String(op || '').trim().toUpperCase();
  try { return D.db.prepare('SELECT * FROM custody_acks WHERE operation=? AND party=? AND void=0 ORDER BY id DESC LIMIT 1').get(code, party) || null; } catch (e) { return null; }
}
function acksOf(op) {
  const code = String(op || '').trim().toUpperCase();
  try { return D.db.prepare('SELECT * FROM custody_acks WHERE operation=? AND void=0 ORDER BY party').all(code); } catch (e) { throw new Error('custodyflow: قراءة إقرارات العهدة فشلت — مش هرجّع فاضي تبان «مفيش إقرارات»: ' + ((e && e.message) || e)); }
}

// ---- طلب الورقي: العميل يطلبه (من التطبيق) أو الستاف يسجّله بعد ما العميل يطلبه ----
function paperRequest(op) {
  const code = String(op || '').trim().toUpperCase();
  if (!code) return null;
  try { ensure(); return D.db.prepare('SELECT * FROM custody_paper_requests WHERE operation=? AND COALESCE(void,0)=0 ORDER BY id DESC LIMIT 1').get(code) || null; } catch (e) { return null; }
}
function requestPaper(op, o) {
  o = o || {};
  ensure();
  const code = String(op || '').trim().toUpperCase();
  if (!code) throw err('اكتب كود النقلة.');
  if (!custodyRows(code).length) throw err('مفيش سجل عهدة ساري على النقلة دي — الطلب الورقي مالوش معنى من غير عهدة.');
  const by = String(o.requested_by || '').trim();
  if (!by) throw err('اكتب اسم العميل اللي طلب الإقرار الورقي.');
  const prev = paperRequest(code);
  if (prev) return prev;   // الطلب واحد لكل نقلة — مفيش تكرار
  const row = { operation: code, requested_by: by.slice(0, 120), requested_user: String(o.user || '') || null, source: String(o.source || 'client-app'), note: String(o.note || '').trim().slice(0, 300) || null, at: o.at || D.now(), ip: o.ip || null, created_at: D.now() };
  const id = Number(D.db.prepare('INSERT INTO custody_paper_requests(operation,requested_by,requested_user,source,note,at,ip,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(row.operation, row.requested_by, row.requested_user, row.source, row.note, row.at, row.ip, row.created_at).lastInsertRowid);
  try { D.audit(row.requested_user || 'system', 'custody_paper_request', 'operations', code, { requested_by: row.requested_by, source: row.source }); } catch (e) { /* التدقيق هنا مش شرط لتسجيل الطلب — مش إقرار */ }
  return Object.assign({ id }, row);
}

function writeAck(op, party, d) {
  ensure();
  const code = String(op || '').trim().toUpperCase();
  const prev = ackOf(code, party);
  const row = {
    operation: code, custody: d.custody || (custodyRows(code)[0] || {}).code || null, party,
    mode: d.mode || null, signer_kind: d.signer_kind || null, signer_name: d.signer_name || null, signer_role: d.signer_role || null,
    stage: d.stage || null, place: d.place || null, lat: d.lat != null ? +d.lat : null, lng: d.lng != null ? +d.lng : null,
    at: d.at || D.now(), by_user: d.by_user || null, ip: d.ip || null, note: d.note || null, doc_no: d.doc_no || null,
    attachment_id: d.attachment_id != null ? +d.attachment_id : null, created_at: D.now(),
  };
  // CUSTODY-ACK-OVERWRITE: الإقرار الموقّع مايتكتبش فوقه. إقرار تاني على نفس الطرف = 409،
  // والأول يفضل زي ما هو بالحرف. (نفس حماية custodyack.clientAck — مصدر واحد للقاعدة.)
  // الاستبدال المتعمد بس بـ d.replace === true (مسار إداري صريح)، وبيسجل سبب.
  // DEF-042 (٣١ ديسمبر ٢٠٢٦): كان أي إقرار تاني على نفس الطرف بيترمي ٤٠٩ «فيه إقرار ساري بالفعل»،
  // فإقرار إلكتروني بعد ورقي (أو العكس) ماكانش بيتسجل أبدًا، والبوابة تفضل مقفولة على دليل قديم.
  // القاعدة بقت: (١) نفس الإقرار بالحرف (وضع + نوع الموقّع + اسمه) = تكرار ⇒ بيرجّع الساري من غير صف جديد.
  // (٢) إقرار مختلف ⇒ الجديد بيتسجل والقديم يفضل في الجدول **ملغي بسببه** (void + void_reason + void_at) — مفيش حذف ولا كتابة فوق.
  // (٣) d.replace === true = استبدال إداري صريح زي الأول.
  if (prev && d.replace !== true) {
    const pm = String(prev.mode || ''), nm = String(row.mode || '');
    const ps = String(prev.signer_kind || '') + '|' + String(prev.signer_name || ''), ns = String(row.signer_kind || '') + '|' + String(row.signer_name || '');
    if (pm === nm && ps === ns) return prev;   // نفس الإقرار بالحرف (دبل-تاب) — مفيش صف تاني ومفيش خطأ
    // CUSTODY-ACK-OVERWRITE (محمي بتيست g3a): الإقرار الإلكتروني الموقّع مايتكتبش فوقه إقرار إلكتروني
    // لشخص تاني — ده توقيع، مش تصحيح. أي حالة تانية (تغيير الوضع ورقي↔إلكتروني، أو مستند ورقي جديد)
    // استبدال مشروع: القديم يفضل في الجدول ملغي بسببه، ومفيش حذف ولا كتابة فوق.
    if (pm === nm && nm === 'electronic' && String(prev.signer_kind || '') === String(row.signer_kind || '') && String(prev.signer_name || '') !== String(row.signer_name || '')) {
      const e = new Error('فيه إقرار إلكتروني ساري بالفعل للطرف «' + party + '» على النقلة ' + code + ' بتاريخ ' + (prev.at || '—') + ' باسم «' + (prev.signer_name || '—') + '». الإقرار الموقّع مايتغيّرش — لو محتاج تصحيح، لازم استبدال صريح بموافقة.');
      e.status = 409; e.code = 'CUSTODY_ACK_EXISTS'; throw e;
    }
    D.db.prepare('UPDATE custody_acks SET void=1, void_reason=?, void_by=?, void_at=? WHERE id=?')
      .run('استبدال بإقرار أحدث (' + (nm || '—') + ' بدل ' + (pm || '—') + ')', row.by_user || 'system', D.now(), prev.id);
  } else if (prev && d.replace === true) { // استبدال إداري صريح: القديم يفضل في الجدول ملغي بسبب (مفيش حذف)
    D.db.prepare('UPDATE custody_acks SET void=1, void_reason=?, void_by=?, void_at=? WHERE id=?').run('استبدال بإقرار أحدث', row.by_user || 'system', D.now(), prev.id);
  }
  const id = Number(D.db.prepare(`INSERT INTO custody_acks(operation,custody,party,mode,signer_kind,signer_name,signer_role,stage,place,lat,lng,at,by_user,ip,note,doc_no,attachment_id,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(row.operation, row.custody, row.party, row.mode, row.signer_kind, row.signer_name, row.signer_role, row.stage, row.place, row.lat, row.lng, row.at, row.by_user, row.ip, row.note, row.doc_no, row.attachment_id, row.created_at).lastInsertRowid);
  D.audit(row.by_user || 'system', 'custody_ack', 'operations', code, { party, mode: row.mode, signer_kind: row.signer_kind, signer_name: row.signer_name, stage: row.stage || undefined, doc_no: row.doc_no || undefined });
  return Object.assign({ id }, row);
}

// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): «خلي السواق يستلم عهده» — استلام العهدة صلاحية يوزّعها المالك.
// عضو فريق بيسجّل استلام عهدة على نقلة لازم يكون عنده تفويض custody_receive (مرة واحدة أو دائم).
// السواق نفسه وصاحب الحساب مش محتاجين تفويض.
function custodyGate(byUser, opCode) {
  const un = String(byUser || '').trim().toLowerCase();
  if (!un) return;
  let u = null;
  try { u = D.db.prepare('SELECT * FROM users WHERE lower(username)=?').get(un) || null; } catch (e) { u = null; }
  if (!u) return;
  let p = {}; try { p = JSON.parse(u.perms || '{}') || {}; } catch (e) { p = {}; }
  if (p.member !== true) return;   // صاحب الحساب أو حساب سواق — مش عضو فريق
  require('./ownerdelegation').need(u, 'custody_receive', { trip: opCode, consume: true }, 'custody:' + String(opCode || ''));
}

// إقرار السواق: بيكتب نفس صف custody_confirms القديم (توافق خلفي) + صف في custody_acks
function recordDriverAck(op, o) {
  o = o || {};
  const code = String(op || '').trim().toUpperCase();
  custodyGate(o.by_user, code);
  const arr = arrival(code);
  const ack = writeAck(code, 'driver', {
    mode: 'electronic', signer_kind: 'driver', signer_name: o.name || o.by_user || null, signer_role: 'سائق',
    stage: o.stage || null, place: o.place || arr.place, lat: o.lat != null ? o.lat : arr.lat, lng: o.lng != null ? o.lng : arr.lng,
    at: o.at || D.now(), by_user: o.by_user || null, ip: o.ip || null, note: o.note || null,
  });
  // DRIVER-CUSTODY-ACK-MISSING: نفس التزامن للسواق — العمود اللي driver.js بيقراه.
  try {
    try { require('./custodyack').ensure(); } catch (e) { /* الأعمدة بتتضاف في ensure بتاع custodyack */ }
    const rec = { at: ack.at, by: ack.by_user || '', by_name: ack.signer_name || '' };
    D.db.prepare('UPDATE operations SET custody_driver_ack=? WHERE code=?').run(JSON.stringify(rec), code);
    D.bump();
  } catch (e) { throw new Error('إقرار السواق اتسجل بس كتابته على النقلة فشلت: ' + ((e && e.message) || e)); }
  return ack;
}

/* إقرار العميل: المسار الإلكتروني بيتسجل من جلسة العميل بس، والورقي من الستاف بس.
   الاثنين بيمرّوا من هنا عشان القواعد تتحقق في مكان واحد. */
function recordClientAck(op, o) {
  o = o || {};
  const code = String(op || '').trim().toUpperCase();
  const c = cfg();
  const mode = o.mode === 'paper' ? 'paper' : 'electronic';
  // قرار محمد ٢٠٢٨-١٢-٢٨: إلكتروني في التطبيق هو الأساس — إعداد المسار مابقاش بيقفل الإلكتروني
  // (قبل كده mode='paper' كان بيرفض الإقرار الإلكتروني ⇒ الورقي كان شرط).
  // والورقي مابقاش بديل دائم: لازم طلب من العميل مسجّل الأول (paperRequest).
  const preq = mode === 'paper' ? paperRequest(code) : null;
  if (mode === 'paper' && !preq) throw err('الإقرار الإلكتروني من التطبيق هو الأساس — الورقي بس لما العميل يطلبه. مفيش طلب ورقي مسجّل على النقلة دي.');
  const kind = o.signer_kind === 'delegate' ? 'delegate' : 'client';
  if (kind === 'client' && !['client', 'either'].includes(c.signer)) throw err('الإعدادات بتقول الإقرار من المفوَّض بالنيابة بس.');
  if (kind === 'delegate' && !['delegate', 'either'].includes(c.signer)) throw err('الإعدادات بتقول الإقرار من العميل نفسه بس.');
  const name = String(o.signer_name || '').trim();
  if (!name) throw err('اكتب اسم اللي بيقر (العميل أو المفوَّض).');
  const role = String(o.signer_role || '').trim() || (kind === 'delegate' ? '' : 'العميل');
  if (kind === 'delegate' && !role) throw err('اكتب صفة المفوَّض (مدير / محاسب / مندوب…).');
  const docNo = String(o.doc_no || '').trim();
  const att = o.attachment_id != null && +o.attachment_id > 0 ? +o.attachment_id : null;
  if (mode === 'paper' && !docNo && !att) throw err('الإقرار الورقي لازم معاه رقم المستند الموقّع أو صورة مرفقة.');
  const rows = custodyRows(code);
  if (!rows.length) throw err('مفيش سجل عهدة ساري على النقلة دي — سجّل العهدة الأول.');
  const arr = arrival(code);
  const ack = writeAck(code, 'client', {
    custody: (o.custody || rows[0].code), mode, signer_kind: kind, signer_name: name, signer_role: role,
    place: o.place || rows[0].custody_place || arr.place, lat: arr.lat, lng: arr.lng,
    at: o.at || D.now(), by_user: o.by_user || null, ip: o.ip || null, note: o.note || null, doc_no: docNo || null, attachment_id: att,
    // ٣١/١٢: الاستبدال المتعمد (d.replace === true) كان مذكور في writeAck بس مش بيتنقل من هنا —
    // فالمسار الإداري كان مقفول عمليًا وأي إقرار تاني بيرمي 409 حتى لو الطالب مفوّض.
    replace: o.replace === true,
  });
  // CUSTODY-ACK-SCREEN: نفس الإقرار بيتكتب كمان في operations.custody_client_ack — العمود اللي
  // driver.js بيقراه في بوابة التحرك. مصدرين لنفس الحقيقة كان أصل العيب؛ بقوا متزامنين من هنا.
  try {
    try { require('./custodyack').ensure(); } catch (e) { /* الأعمدة بتتضاف في ensure بتاع custodyack */ }
    const rec = { at: ack.at, by: ack.by_user || '', by_name: ack.signer_name || '', delegate: ack.signer_kind === 'delegate', delegate_name: ack.signer_kind === 'delegate' ? ack.signer_name : null, note: ack.note || null, photo_id: ack.attachment_id || null };
    D.db.prepare('UPDATE operations SET custody_client_ack=? WHERE code=?').run(JSON.stringify(rec), code);
    D.bump();
  } catch (e) { throw new Error('إقرار العميل اتسجل بس كتابته على النقلة فشلت — مش هنسيبه نص-مسجل: ' + ((e && e.message) || e)); }
  // إخطار غرفة التشغيل: الإقرار وصل، والبوابة اتفتحت لو ده آخر شرط
  try {
    const NT = require('./notify');
    const g = gate(code);
    NT.safe(() => NT.notify(NT.staffExact(['ops_mgr', 'operations', 'admin']), {
      title: 'إقرار العميل على العهدة', title_en: 'Client custody acknowledgement',
      body: `النقلة ${code}: ${name} أقر بدفع العهدة (${mode === 'paper' ? 'ورقي' : 'إلكتروني'}). ${g.ok ? 'بوابة التحرك من التحميل مفتوحة.' : 'البوابة لسه مقفولة على: ' + g.blocked.join('، ')}`,
      body_en: `Trip ${code}: ${name} acknowledged the custody payment (${mode}).`, url: '/staff/#/operations/' + code, tag: 'custack-' + code,
    type: 'billing' }));
  } catch (e) { /* الإشعار مش شرط لصحة الإقرار */ }
  return ack;
}

function recordDelegation(op, o) {
  o = o || {};
  const code = String(op || '').trim().toUpperCase();
  custodyGate(o.by_user, code);
  const rows = custodyRows(code); if (!rows.length) throw err('مفيش سجل عهدة ساري على النقلة دي — سجّل العهدة الأول.');
  const name = String(o.name || '').trim(), role = String(o.role || '').trim();
  if (!name) throw err('اكتب اسم المفوَّض.');
  if (!role) throw err('اكتب صفة المفوَّض.');
  const at = String(o.at || '').trim() || D.now();
  if (isNaN(Date.parse(at))) throw err('وقت التفويض مش تاريخ صحيح.');
  const target = o.custody && rows.some((r) => r.code === o.custody) ? rows.find((r) => r.code === o.custody) : rows[0];
  D.db.prepare('UPDATE custody SET delegate_name=?, delegate_role=?, delegate_at=?, delegate_doc=?, delegate_by=?, updated_at=? WHERE id=?')
    .run(name, role, at, String(o.doc || '').trim() || null, o.by_user || null, D.now(), target.id);
  // 2026-12-22: custody جدول داخل في computeAll — الكتابة الخام لازم bump، وإلا الشاشة تقرا «مفيش مفوَّض» بعد التفويض
  try { D.bump(); } catch (e) { }
  D.audit(o.by_user || 'system', 'custody_delegate', 'custody', target.code, { operation: code, name, role, at, doc: o.doc || undefined });
  return { custody: target.code, name, role, at, doc: String(o.doc || '').trim() || null };
}

function voidAck(op, party, o) {
  o = o || {};
  const code = String(op || '').trim().toUpperCase();
  const a = ackOf(code, party); if (!a) throw err('مفيش إقرار ساري للطرف ده.');
  const why = String(o.reason || '').trim(); if (why.length < 3) throw err('اكتب سبب إلغاء الإقرار.');
  D.db.prepare('UPDATE custody_acks SET void=1, void_reason=?, void_by=?, void_at=? WHERE id=?').run(why, o.by_user || 'system', D.now(), a.id);
  D.audit(o.by_user || 'system', 'custody_ack_void', 'operations', code, { party, reason: why });
  return { ok: true, void: a.id };
}

// ---- البوابة: خمس شروط للتحرك من التحميل ----
function gate(op) {
  const code = String(op || '').trim().toUpperCase();
  // ملاحظة: c_custody / s_custody أعمدة محسوبة مش مخزّنة — العهدة بتتقرا من سجلها (custodyRows).
  // TEST-FILTER: صف النقلة الواحدة بكودها (بوابة التحرك) — مش قايمة ولا عدّاد
  const o = (() => { try { return D.db.prepare('SELECT code, status, has_custody FROM operations WHERE code=?').get(code); } catch (e) { return null; } })();
  if (!o) return { ok: false, required: false, conditions: [], blocked: ['النقلة غير موجودة'], code: 'no_operation' };
  const rows = custodyRows(code);
  // CUSTODYFLOW-STRING-FALSE: المقارنة الحرفية === 'نعم' كانت بترجّع false لأي قيمة تانية
  // (1 / true / yes — اللي التطبيقات والبوابة بيبعتوها)، فالنقلة تتحسب «مفيش عهدة» والبوابة تتخطى.
  const required = YES(o.has_custody) || rows.length > 0;
  if (!required) return { ok: true, required: false, conditions: [], blocked: [], code: 'no_custody' };
  sync(code);
  const c = cfg();
  const fresh = custodyRows(code);
  const head = fresh[0] || {};
  const arr = arrival(code);
  const place = String(head.custody_place || '').trim() || String(arr.place || '').trim();
  const at = String(head.custody_at || '').trim() || String(arr.at || '').trim();
  // قرار محمد ٢٠٢٦-١٢-٢٣: الباب الخلفي legacyOk اتشال — صف قديم في custody_confirms ماكانش
  // إقرار بالسواق، وكان بيعدّي البوابة كأنه أقر. الرقم اللي أكّد القرار: ١٢٨ صف في operations،
  // كلهم custody_confirms = NULL، و custody_acks = ٠ صف ⇒ مفيش إقرار قديم محتاج المسامحة.
  const dAck = ackOf(code, 'driver');
  const cAck = ackOf(code, 'client');
  const delegation = { name: head.delegate_name || '', role: head.delegate_role || '', at: head.delegate_at || '', doc: head.delegate_doc || '' };
  const needsDelegation = !!(cAck && cAck.signer_kind === 'delegate');
  const delegationOk = !needsDelegation || (!!delegation.name && !!delegation.role && !!delegation.at);
  // UJ-EXP-01-7: الإعداد بيحكم **تسجيل** إقرار جديد (recordClientAck بيرفض أي مسار غير المضبوط)،
  // ومايبطّلش إقرار صحيح اتسجل قبل كده برقم مستنده — وإلا تغيير الإعداد بيقفل نقلات عليها عهدة
  // وهي متوقفة على التحميل، والإقرار موجود ومتسجل.
  const modeOk = !!cAck && ['electronic', 'paper'].includes(String(cAck.mode || ''));
  // ٢٠٢٨-١٢-٢٨: الورقي مايقفلش البوابة إلا لو العميل طلبه فعلاً (طلب مسجّل) — ومعاه مستنده.
  const cPaperReq = cAck && cAck.mode === 'paper' ? paperRequest(code) : null;
  const paperReqOk = !cAck || cAck.mode !== 'paper' || !!cPaperReq;
  const paperOk = !cAck || cAck.mode !== 'paper' || !!(String(cAck.doc_no || '').trim() || cAck.attachment_id);
  const signerOk = !!cAck && (c.signer === 'either' ? ['client', 'delegate'].includes(cAck.signer_kind) : cAck.signer_kind === c.signer);

  const conditions = [
    { key: 'custody_record', no: 1, ok: rows.length > 0, label: 'سجل عهدة ساري على النقلة', reason: rows.length ? null : 'مفيش سجل عهدة ساري على النقلة (كل السجلات ملغاة أو مرفوضة)' },
    { key: 'place_time', no: 2, ok: !!(place && at), label: 'مكان العهدة ووقتها مسجلين', reason: place && at ? null : 'مكان العهدة أو وقتها مش مسجلين — بيتاخدوا من مرحلة «الوصول للتحميل» أو يتكتبوا على سجل العهدة' },
    { key: 'driver_ack', no: 3, ok: !!dAck, label: 'إقرار السواق باستلام العهدة', reason: dAck ? null : 'السواق ما أقرش باستلام العهدة' },
    { key: 'delegation', no: 4, ok: delegationOk, label: 'تفويض بالنيابة (لو اللي أقر مفوَّض)', reason: delegationOk ? null : 'الإقرار من مفوَّض من غير تفويض مكتوب (اسم / صفة / وقت)' },
    { key: 'client_ack', no: 5, ok: !!(cAck && modeOk && paperOk && paperReqOk && signerOk), label: 'إقرار العميل بدفع العهدة', reason: clientAckReason(cAck, c, modeOk, paperOk, paperReqOk, signerOk) },
  ];
  if (!c.gate) conditions[4] = Object.assign(conditions[4], { ok: true, disabled: true, reason: null, label: conditions[4].label + ' — الشرط متوقف من الإعدادات' });
  const blocked = conditions.filter((x) => !x.ok).map((x) => x.label + (x.reason ? ' (' + x.reason + ')' : ''));
  return { ok: conditions.every((x) => x.ok), required: true, conditions, blocked, code: conditions.every((x) => x.ok) ? 'ok' : conditions.find((x) => !x.ok).key, mode: c.mode, signer: c.signer, gate_on: c.gate, temporary: c.temporary };
}

function clientAckReason(a, c, modeOk, paperOk, paperReqOk, signerOk) {
  if (!a) return 'العميل ما أقرش بدفع العهدة لسه';
  if (!modeOk) return 'الإقرار مسجّل بمسار (' + (MODE_AR[a.mode] || a.mode || '-') + ') مش معروف';
  if (!paperReqOk) return 'الإقرار الورقي من غير طلب مسجّل من العميل — الورقي بس لما العميل يطلبه';
  if (!paperOk) return 'الإقرار الورقي من غير رقم مستند أو صورة مرفقة';
  if (!signerOk) return 'اللي أقر (' + (SIGNER_AR[a.signer_kind] || a.signer_kind || '-') + ') مش مطابق للإعداد (' + c.signer_ar + ')';
  return null;
}

// ---- العرض للطرفين ----
function summary(op) {
  const code = String(op || '').trim().toUpperCase();
  sync(code);
  const c = cfg();
  const rows = custodyRows(code);
  const head = rows[0] || {};
  const arr = arrival(code);
  const d = ackOf(code, 'driver'), cl = ackOf(code, 'client');
  const g = gate(code);
  const fmt = (a) => (a ? { at: a.at, mode: a.mode, mode_ar: MODE_AR[a.mode] || a.mode, signer_kind: a.signer_kind, signer_name: a.signer_name, signer_role: a.signer_role, stage: a.stage || null, place: a.place || null, doc_no: a.doc_no || null, attachment_id: a.attachment_id || null, note: a.note || null, by_user: a.by_user || null } : null);
  return {
    operation: code,
    mode: c.mode, mode_ar: c.mode_ar, signer: c.signer, signer_ar: c.signer_ar, gate_on: c.gate,
    temporary: c.temporary, pending_decision: c.pending_decision,
    custody: rows.length ? {
      code: head.code, amount: head.amount ?? null, side: head.side || null,
      place: String(head.custody_place || '').trim() || arr.place || null,
      at: String(head.custody_at || '').trim() || arr.at || null,
      place_source: head.custody_place_source || (arr.source || null),
      delegation: head.delegate_name ? { name: head.delegate_name, role: head.delegate_role || '', at: head.delegate_at || '', doc: head.delegate_doc || '' } : null,
    } : null,
    driver_ack: fmt(d), client_ack: fmt(cl),
    paper_request: (() => { const q = paperRequest(code); return q ? { at: q.at, requested_by: q.requested_by, source: q.source } : null; })(),
    gate: { ok: g.ok, required: g.required, blocked: g.blocked, conditions: g.conditions },
    can: {
      client_ack_electronic: true,                 // ٢٠٢٨-١٢-٢٨: الأساس — مابقاش بيتقفل بإعداد
      client_ack_paper: !!paperRequest(code),     // الورقي بس بعد طلب مسجّل من العميل
      signer_client: !!(c.signer !== 'delegate'), signer_delegate: !!(c.signer !== 'client'),
    },
  };
}

function err(msg) { const e = new Error(msg); e.status = 400; return e; }
function isStaff(u) { return !!u && ['admin', 'executive', 'operations', 'ops_mgr', 'accountant'].includes(String(u.role || '')); }

// ---- مسارات الستاف ----
async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (p[0] === 'operations' && p[1] && p[2] === 'custody-state' && method === 'GET') {
    if (!u) throw forbid('محتاج تسجيل دخول');
    const canSee = isStaff(u) || (M_canView(u));
    if (!canSee) throw forbid('غير مسموح');
    return send(res, 200, summary(decodeURIComponent(p[1]))), true;
  }
  if (p[0] === 'custody' && p[1] && p[2] === 'paper-request' && method === 'POST') {
    // ٢٠٢٨-١٢-٢٨: الورقي بطلب العميل — العميل صاحب النقلة يطلبه من التطبيق، أو الستاف
    // يسجّل الطلب بعد ما العميل يطلبه (ويسمّي مين طلبه). الورقي نفسه بيتسجل من مسار الستاف تحت.
    if (!u) throw forbid('محتاج تسجيل دخول');
    const code = decodeURIComponent(p[1]);
    const b = (await readBody(req, 4000)) || {};
    const staff = isStaff(u);
    if (!staff && !clientOwnsTrip(u, code)) throw forbid('طلب الإقرار الورقي من حق العميل صاحب النقلة أو الستاف');
    if (staff && !String(b.requested_by || '').trim()) throw bad('اكتب اسم العميل اللي طلب الإقرار الورقي — الطلب مالوش معنى من غير صاحبه');
    const q = requestPaper(code, { requested_by: b.requested_by || (u && u.name) || (u && u.username), user: u.username, source: staff ? 'staff' : 'client-app', note: b.note, ip: clientIp(req) });
    return send(res, 200, { ok: true, paper_request: q, custody_state: summary(code) }), true;
  }
  if (p[0] === 'custody' && p[1] && p[2] === 'client-ack' && method === 'POST') {
    if (!isStaff(u)) throw forbid('تسجيل الإقرار الورقي للأوبريشن والحسابات والإدارة');
    const b = (await readBody(req, 6000)) || {};
    const ack = recordClientAck(decodeURIComponent(p[1]), Object.assign({}, b, { mode: 'paper', by_user: u.username, ip: clientIp(req) }));
    return send(res, 200, { ok: true, ack: summary(decodeURIComponent(p[1])).client_ack, gate: summary(decodeURIComponent(p[1])).gate }), true;
  }
  if (p[0] === 'custody' && p[1] && p[2] === 'delegation' && method === 'POST') {
    if (!isStaff(u)) throw forbid('تسجيل التفويض للأوبريشن والحسابات والإدارة');
    const b = (await readBody(req, 4000)) || {};
    const d = recordDelegation(decodeURIComponent(p[1]), Object.assign({}, b, { by_user: u.username }));
    return send(res, 200, { ok: true, delegation: d }), true;
  }
  if (p[0] === 'custody' && p[1] && p[2] === 'client-ack' && method === 'DELETE') {
    if (!u || !['admin', 'executive'].includes(String(u.role || ''))) throw forbid('إلغاء الإقرار للإدارة فقط');
    const b = (await readBody(req, 2000)) || {};
    return send(res, 200, voidAck(decodeURIComponent(p[1]), 'client', { reason: b.reason, by_user: u.username })), true;
  }
  return false;
}

function M_canView(u) { try { const M = require('./meta'); const e = M.entities && M.entities.operations; return !!(e && e.read && e.read.includes(u.role)); } catch (e) { return false; } }
// العميل صاحب النقلة؟ (نفس منطق بوابة العميل: العميل المحسوب على النقلة = party الحساب)
function clientOwnsTrip(u, code) {
  try { const K = require('./compute'); const c = K.computeAll(); const x = c.maps.ops.get(String(code || '').trim().toUpperCase()); return !!x && String(x.client || '') === String((u && u.party) || ''); } catch (e) { return false; }
}
function clientIp(req) { try { return require('./netip').clientIp(req); } catch (e) { return null; } }

module.exports = {
  DEFAULTS, MODES, SIGNERS, MODE_AR, SIGNER_AR, CUST_STAGES, DECISION,
  ensure, cfg, arrival, custodyRows, sync, ensureRecord, ackOf, acksOf, paperRequest, requestPaper,
  recordDriverAck, recordClientAck, recordDelegation, voidAck,
  gate, summary, route, custodyGate,
};
try { ensure(); } catch (e) { console.error('custodyflow ensure: ' + (e && e.message)); }

