'use strict';
// رخصة العربية: رقم + تواريخ + GVW + حمولة + وزن فارغ + تركيب محاور + صورة المستند + اعتماد.
// قرار محمد 2026-12-15: الرخصة شرط تشغيل المركبة، والرخصة هي التي تكسب على كتالوج المحاور.
// الاعتماد: operations · ops_mgr · admin. الرفض بسبب مكتوب إجباري ويظهر للوكيل بنصه.
const D = require('./db');
const AL = require('./actionlog');

const STATUSES = ['none', 'pending', 'approved', 'rejected'];
const LABEL = { none: 'غير مسجلة', pending: 'تحت المراجعة', approved: 'معتمدة', rejected: 'مرفوضة' };
const APPROVE_ROLES = ['operations', 'ops_mgr', 'admin'];
const UPLOAD_ROLES = ['agent', 'portal'];
// 2026-12-15 (قرار محمد): ملف العربية ٤ أنواع — رخصة (وش وضهر) · ٤ صور · توكيل · إثبات ملكية.
const DOC_KINDS = ['رخصة عربية', 'رخصة عربية — وش', 'رخصة عربية — ضهر', 'صورة العربية — أمامي', 'صورة العربية — خلفي', 'صورة العربية — جانب', 'صورة العربية — لوحة', 'توكيل', 'إثبات ملكية'];
const U = (v) => String(v == null ? '' : v).toUpperCase();
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
const num = (v) => (v == null || v === '' || !isFinite(Number(v))) ? null : Number(v);
const now = () => new Date().toISOString();
const alog = (o) => { try { AL.log(o); } catch (e) { console.error('ALOG truck_licences:', e && e.message); } };
const bump = () => { try { if (typeof D.bump === 'function') D.bump(); } catch (e) {} };

let ready = false;
function addCol(table, name, type) {
  try {
    const has = D.db.prepare('PRAGMA table_info(' + table + ')').all().some((c) => c.name === name);
    if (!has) D.db.exec('ALTER TABLE ' + table + ' ADD COLUMN ' + name + ' ' + type);
  } catch (e) { console.error('addCol ' + table + '.' + name + ':', e.message); }
}
function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS truck_licences (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    truck TEXT NOT NULL,
    number TEXT, issued_at TEXT, expires_at TEXT,
    gvw_kg INTEGER, payload_kg INTEGER, tare_tons REAL,
    axle_config TEXT,
    doc_id INTEGER,
    status TEXT NOT NULL DEFAULT 'none',
    reject_reason TEXT,
    uploaded_by TEXT, uploaded_at TEXT,
    reviewed_by TEXT, reviewed_at TEXT,
    version INTEGER NOT NULL DEFAULT 1,
    is_test INTEGER DEFAULT 0,
    created_at TEXT, updated_at TEXT)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS ix_truck_licences_truck ON truck_licences(truck, version DESC)');
  // 2026-12-15 (قرار محمد): اعتماد الرخصة بيعتمد باقي ملف العربية، مع إمكانية رفض مستند واحد بسبب.
  D.db.exec(`CREATE TABLE IF NOT EXISTS truck_doc_status (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    truck TEXT NOT NULL, kind TEXT NOT NULL, state TEXT NOT NULL,
    doc_id INTEGER, reason TEXT, reviewed_by TEXT, reviewed_at TEXT,
    UNIQUE(truck, kind))`);
  //   2026-12-15 (مراجعة وكيل التطبيق): التحقق من تطابق الأوزان يُسجَّل على الرخصة وقت الاعتماد.
  addCol('truck_licences', 'gvw_diff_kg', 'INTEGER');
  addCol('truck_licences', 'gvw_warning', 'TEXT');
  // 2026-12-15 (قرار محمد): الشاسيه والموتور لا يتكرران على عربيتين — index جزئي حتى لا تتعارض الصفوف الفاضية.
  // البيانات الحالية: صفر تكرار، 15 شاسيه متسجل، صفر موتور — فالإنشاء آمن.
  try { D.db.exec("CREATE UNIQUE INDEX IF NOT EXISTS uq_trucks_chassis ON trucks(chassis) WHERE chassis IS NOT NULL AND chassis <> ''"); } catch (e) { console.error('uq chassis:', e.message); }
  try { D.db.exec("CREATE UNIQUE INDEX IF NOT EXISTS uq_trucks_motor ON trucks(motor) WHERE motor IS NOT NULL AND motor <> ''"); } catch (e) { console.error('uq motor:', e.message); }
  ready = true;
}
ensure();

const latest = (truck) => D.db.prepare('SELECT * FROM truck_licences WHERE UPPER(truck)=? ORDER BY version DESC, id DESC LIMIT 1').get(U(truck)) || null;
const forTrucks = (codes) => {
  const out = new Map();
  for (const c of codes) { const r = latest(c); if (r) out.set(U(c), r); }
  return out;
};

// حمولة الرخصة هي الحد الصافي: payload_kg لو مسجل، وإلا gvw − الوزن الفارغ
function payloadOf(row) {
  if (!row) return null;
  if (Number(row.payload_kg) > 0) return Math.round(Number(row.payload_kg));
  const g = Number(row.gvw_kg), t = Number(row.tare_tons);
  if (g > 0 && t > 0) return Math.round(g - t * 1000);
  return null;
}

function view(row, catalog) {
  if (!row) return { status: 'none', status_label: LABEL.none, number: null, issued_at: null, expires_at: null, gvw_kg: null, payload_kg: null, tare_tons: null, axle_config: null, axle_config_title: null, limit_source: null, doc_id: null, reject_reason: null, uploaded_by: null, uploaded_at: null, reviewed_by: null, reviewed_at: null, gvw_diff_kg: null, gvw_warning: null };
  const p = payloadOf(row);
  const cat = catalog && row.axle_config ? (catalog[row.axle_config] || null) : null;
  return {
    status: row.status || 'none', status_label: LABEL[row.status] || row.status,
    number: row.number || null, issued_at: row.issued_at || null, expires_at: row.expires_at || null,
    gvw_kg: row.gvw_kg == null ? null : Number(row.gvw_kg),
    payload_kg: p, tare_tons: row.tare_tons == null ? null : Number(row.tare_tons),
    axle_config: row.axle_config || null, axle_config_title: cat ? (cat.title || row.axle_config) : (row.axle_config || null),
    limit_source: (row.status === 'approved' && p) ? 'licence' : null,
    doc_id: row.doc_id || null,
    reject_reason: row.reject_reason || null,
    uploaded_by: row.uploaded_by || null, uploaded_at: row.uploaded_at || null,
    reviewed_by: row.reviewed_by || null, reviewed_at: row.reviewed_at || null,
    gvw_diff_kg: row.gvw_diff_kg == null ? null : Number(row.gvw_diff_kg),
    gvw_warning: row.gvw_warning || null
  };
}

// 2026-12-15: المرفق يجب أن يكون تابعًا لنفس العربية ونوعه من أنواع ملف العربية — لا أي attachment_id في النظام.
function docOf(truckCode, docId) {
  const id = Number(docId);
  if (!id) return { ok: false, err: 'لا مستند مرفوع' };
  const a = D.db.prepare('SELECT id, entity, ref_code, kind, name, mime FROM attachments WHERE id=?').get(id);
  if (!a) return { ok: false, err: 'المستند غير موجود في النظام' };
  if (String(a.entity || '') !== 'trucks') return { ok: false, err: 'المستند غير تابع لمركبة' };
  if (U(a.ref_code) !== U(truckCode)) return { ok: false, err: 'هذا المستند تابع لمركبة أخرى' };
  if (DOC_KINDS.indexOf(String(a.kind || '')) === -1) return { ok: false, err: 'نوع المستند ليس من أنواع ملف المركبة' };
  return { ok: true, a: a };
}

function save(truckCode, body, actor) {
  const t = D.getRow('trucks', String(truckCode || '')); if (!t) return null;
  const cur = latest(t.code);
  const v = cur ? Number(cur.version) + 1 : 1;
  const ts = now();
  const isTest = Number(t.is_test) === 1 ? 1 : 0;
  if (body.doc_id != null && body.doc_id !== '') { const chk = docOf(t.code, body.doc_id); if (!chk.ok) { const e = new Error(chk.err); e.code = 'DOC_INVALID'; throw e; } }
  D.db.prepare(`INSERT INTO truck_licences(truck,number,issued_at,expires_at,gvw_kg,payload_kg,tare_tons,axle_config,doc_id,status,reject_reason,uploaded_by,uploaded_at,version,is_test,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,'pending',NULL,?,?,?,?,?,?)`)
    .run(t.code, clip(body.number, 40) || null, clip(body.issued_at, 10) || null, clip(body.expires_at, 10) || null,
      num(body.gvw_kg), num(body.payload_kg), num(body.tare_tons), clip(body.axle_config, 40) || null,
      body.doc_id == null ? null : Number(body.doc_id), actor.role === 'agent' ? 'agent' : 'owner', ts, v, isTest, ts, ts);
  const row = latest(t.code);
  alog({ action: 'truck_licence_upload', entity: 'trucks', entity_id: t.code, after: { version: v, status: 'pending', number: row.number, doc_id: row.doc_id }, username: actor.username, role: actor.role, surface: actor.surface || 'app' });
  bump();
  return row;
}

function review(truckCode, action, reason, actor) {
  if (APPROVE_ROLES.indexOf(String(actor.role || '')) === -1) { const IE = require('./itperms'); if (!IE.isOwner(actor)) throw new Error('اعتماد الرخصة للتشغيل والأدمن بس'); }
  const row = latest(truckCode); if (!row) throw new Error('لا رخصة مرفوعة لهذه المركبة');
  const st = action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : null;
  if (!st) throw new Error('الإجراء لازم يكون approve أو reject');
  const why = clip(reason, 300);
  if (st === 'rejected' && why.length < 3) throw new Error('الرفض محتاج سبب مكتوب — الوكيل هيشوف السبب بنصه');
  let chk = { diff: null, ratio: null, verdict: 'unknown' };
  if (st === 'approved') {
    chk = gvwCheck(row);
    if (chk.verdict === 'refuse') throw new Error('الحمولة + الوزن الفارغ لازم يساووا الإجمالي المسموح — الفرق ' + chk.diff + ' كجم');
  }
  const warn = st === 'approved' ? gvwWarnText(chk) : null;
  const ts = now();
  D.db.prepare('UPDATE truck_licences SET status=?, reject_reason=?, reviewed_by=?, reviewed_at=?, updated_at=?, gvw_diff_kg=?, gvw_warning=? WHERE id=?')
    .run(st, st === 'rejected' ? why : null, actor.username, ts, ts, chk.diff, warn, row.id);
  if (st === 'approved') {
    try { D.db.prepare('UPDATE trucks SET license_unit=?, head_exp=? WHERE UPPER(code)=?').run(row.number || null, row.expires_at || null, U(truckCode)); } catch (e) {}
    try { approveRest(truckCode, actor); } catch (e) { console.error('approveRest:', e && e.message); }
  }
  alog({ action: 'truck_licence_review', entity: 'trucks', entity_id: U(truckCode), before: { status: row.status }, after: { status: st, reason: st === 'rejected' ? why : null, gvw_diff_kg: chk.diff, gvw_warning: warn }, username: actor.username, role: actor.role, surface: 'dashboard' });
  bump();
  return latest(truckCode);
}

// فرق بين حمولة الرخصة وكتالوج المحاور — يُسجَّل على المركبة، والرخصة هي التي تمشي
// المقارنة الصحيحة: الوزن الإجمالي في الرخصة (GVW) مقابل إجمالي الكتالوج للتركيب — لا الحمولة الصافية،
// لأن الكتالوج بيحسب العربية + البضاعة. الحمولة الصافية = GVW − وزن فارغ.
function catTotal(cat) {
  if (!cat) return null;
  const t = Number(cat.printed_tons != null ? cat.printed_tons : cat.tons);
  return t > 0 ? Math.round(t * 1000) : null;
}
function gvwOf(row) {
  if (!row) return null;
  if (Number(row.gvw_kg) > 0) return Math.round(Number(row.gvw_kg));
  const p = payloadOf(row), t = Number(row.tare_tons);
  if (p > 0 && t > 0) return Math.round(p + t * 1000);
  return null;
}
// قرار محمد 2026-12-15 (مراجعة وكيل التطبيق): السيرفر يتحقق من الأوزان وقت الاعتماد، لا الشاشة.
// الحمولة + الوزن الفارغ لازم يساووا الإجمالي المسموح. فرق صفر = اعتماد عادي · أقل من ٥٪ = اعتماد بتحذير مسجّل · أكتر من ٥٪ = رفض.
const GVW_TOL = 0.05;
function gvwCheck(row) {
  if (!row) return { diff: null, ratio: null, verdict: 'unknown' };
  const g = Number(row.gvw_kg), p = payloadOf(row), t = Number(row.tare_tons);
  if (!(g > 0) || !(p > 0) || !(t > 0)) return { diff: null, ratio: null, verdict: 'unknown' };
  const diff = Math.round(p + t * 1000 - g);
  const ratio = Math.abs(diff) / g;
  const verdict = diff === 0 ? 'exact' : (ratio > GVW_TOL ? 'refuse' : 'warn');
  return { diff: diff, ratio: ratio, verdict: verdict };
}
function gvwWarnText(chk) {
  if (!chk || chk.verdict !== 'warn') return null;
  const pct = Math.round((chk.ratio || 0) * 1000) / 10;
  return 'الفرق ' + chk.diff + ' كجم (' + pct + '٪ من الإجمالي) — اعتماد بتحذير';
}

function mismatchOf(truckCode, catalog) {
  const row = latest(truckCode);
  if (!row || row.status !== 'approved') return null;
  const g = gvwOf(row);
  if (!g || !row.axle_config || !catalog) return null;
  const catTons = catTotal(catalog[row.axle_config]);
  if (!catTons) return null;
  if (Math.abs(catTons - g) <= 200) return null;
  return { licence_gvw_kg: g, catalog_kg: catTons, diff_kg: g - catTons, config: row.axle_config };
}

// ملف العربية: حالة كل مستند + أسوأ حالة — للشاشة وعدّاد «Z ملفها كامل»
// 2026-12-22 (أمر main): التأمين اتضاف لملف العربية — كان مفيش أي مسار في التطبيق يعتمد مستند التأمين
// (reviewDoc كان بيرفض أي نوع برّا القايمة)، وبوابة المستندات بتطلب تأمين معتمد، فالبوابة كانت هتفضل قافلة كل عربية للأبد.
const FILE_KINDS = ['رخصة عربية — وش', 'رخصة عربية — ضهر', 'صورة العربية — أمامي', 'صورة العربية — خلفي', 'صورة العربية — جانب', 'صورة العربية — لوحة', 'إثبات ملكية', 'التأمين', 'رخصة مقطورة', 'رخصة عربية'];
const FILE_RANK = { approved: 0, uploaded: 1, pending: 2, missing: 3, rejected: 4 };
// اعتماد أو رفض مستند واحد من ملف العربية. الرفض يحتاج سببًا.
function reviewDoc(truckCode, kind, action, reason, actor) {
  const code = U(truckCode), k = String(kind || '').trim();
  if (FILE_KINDS.indexOf(k) === -1 && k !== 'رخصة عربية') { const e = new Error('نوع المستند ليس من ملف المركبة'); e.code = 'DOC_KIND'; throw e; }
  // 2026-12-15: الرفض ليس أبديًا — المستند لو أُصلح واستُبدل، من يعتمد يقدر على رفع الرفض بزرار واضح
  if (action === 'clear') {
    D.db.prepare('DELETE FROM truck_doc_status WHERE truck=? AND kind=?').run(code, k);
    alog({ action: 'truck_doc_cleared', entity: 'trucks', entity_id: code, after: { kind: k }, username: actor && actor.username, role: actor && actor.role, surface: 'dashboard' });
    bump();
    return fileBlock(code);
  }
  const st = action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : null;
  if (!st) { const e = new Error('الإجراء لازم يكون approve أو reject أو clear'); e.code = 'DOC_ACTION'; throw e; }
  const why = clip(reason, 300);
  if (st === 'rejected' && why.length < 3) { const e = new Error('رفض المستند محتاج سبب مكتوب'); e.code = 'DOC_REASON'; throw e; }
  const cur = D.db.prepare("SELECT id FROM attachments WHERE entity='trucks' AND UPPER(ref_code)=? AND kind=? ORDER BY id DESC LIMIT 1").get(code, k);
  const ts = now();
  D.db.prepare('INSERT INTO truck_doc_status(truck,kind,state,doc_id,reason,reviewed_by,reviewed_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(truck,kind) DO UPDATE SET state=excluded.state, doc_id=excluded.doc_id, reason=excluded.reason, reviewed_by=excluded.reviewed_by, reviewed_at=excluded.reviewed_at')
    .run(code, k, st, cur ? cur.id : null, st === 'rejected' ? why : null, actor && actor.username, ts);
  alog({ action: 'truck_doc_' + st, entity: 'trucks', entity_id: code, after: { kind: k, state: st, reason: st === 'rejected' ? why : null }, username: actor && actor.username, role: actor && actor.role, surface: 'dashboard' });
  bump();
  return fileBlock(code);
}

// اعتماد الرخصة بيعتمد باقي المستندات ما لم تكن مرفوضة صراحة
function approveRest(truckCode, actor) {
  const code = U(truckCode);
  const ts = now();
  for (const k of FILE_KINDS) {
    const cur = D.db.prepare("SELECT id FROM attachments WHERE entity='trucks' AND UPPER(ref_code)=? AND kind=? ORDER BY id DESC LIMIT 1").get(code, k);
    if (!cur) continue;
    const st = D.db.prepare('SELECT state FROM truck_doc_status WHERE truck=? AND kind=?').get(code, k);
    if (st && st.state === 'rejected') continue;
    D.db.prepare('INSERT INTO truck_doc_status(truck,kind,state,doc_id,reason,reviewed_by,reviewed_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(truck,kind) DO UPDATE SET state=excluded.state, doc_id=excluded.doc_id, reviewed_by=excluded.reviewed_by, reviewed_at=excluded.reviewed_at')
      .run(code, k, 'approved', cur.id, null, actor && actor.username, ts);
  }
  bump();
}

function fileBlock(truckCode) {
  const code = U(truckCode);
  const lic = latest(code);
  const att = D.db.prepare("SELECT id, kind, created_by, created_at FROM attachments WHERE entity='trucks' AND UPPER(ref_code)=? ORDER BY id DESC").all(code);
  const byKind = new Map();
  for (const a of att) { const k = String(a.kind || ''); if (!byKind.has(k)) byKind.set(k, a); }
  const docs = [];
  for (const k of FILE_KINDS) {
    const isLicence = k.indexOf('رخصة عربية') === 0;
    const a = byKind.get(k) || (isLicence ? byKind.get('رخصة عربية') : null);
    let st = a ? 'uploaded' : 'missing';
    let docId = a ? a.id : null, by = a ? a.created_by : null, at = a ? a.created_at : null, why = null;
    if (isLicence && lic) {
      st = lic.status === 'approved' ? 'approved' : lic.status === 'rejected' ? 'rejected' : lic.status === 'pending' ? 'pending' : st;
      docId = lic.doc_id || docId;
      by = lic.uploaded_by || by;
      at = lic.uploaded_at || at;
      why = lic.reject_reason || null;
    }
    try {
      const ds = D.db.prepare('SELECT state, doc_id, reason FROM truck_doc_status WHERE truck=? AND kind=?').get(code, k);
      if (ds && (!ds.doc_id || !docId || Number(ds.doc_id) === Number(docId))) { st = ds.state; why = ds.reason || why; }
    } catch (e) {}
    docs.push({ kind: k, state: st, doc_id: docId, uploaded_by: by, uploaded_at: at, reject_reason: why });
  }
  let worst = 'approved';
  for (const d of docs) if (FILE_RANK[d.state] > FILE_RANK[worst]) worst = d.state;
  return { state: worst, complete: worst === 'approved' || worst === 'uploaded', docs: docs };
}

function mismatchCount() {
  const rows = D.db.prepare("SELECT truck, payload_kg, gvw_kg, tare_tons, axle_config FROM truck_licences WHERE status='approved' AND axle_config IS NOT NULL").all();
  let n = 0;
  try {
    const AX = require('./axleload'); const all = AX.all ? AX.all() : [];
    const cat = {}; for (const c of all) cat[c.code] = c;
    for (const r of rows) { const g = gvwOf(r); const t = catTotal(cat[r.axle_config]); if (!g || !t) continue; if (Math.abs(t - g) > 200) n++; }
  } catch (e) { return null; }
  return n;
}


// ---------- المسارات ----------
// POST /api/truck-licences/<truck>            رفع/استبدال الرخصة (وكيل أو مالك)
// GET  /api/truck-licences/<truck>            قراءة الرخصة
// POST /api/truck-licences/<truck>/review     اعتماد أو رفض (operations · ops_mgr · admin)
async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (!p || p[0] !== 'truck-licences') return false;
  if (!u) throw forbid('سجّل الدخول');
  const truckCode = p[1] ? decodeURIComponent(p[1]) : null;
  if (!truckCode) throw nf();

  if (method === 'GET' && !p[2]) {
    const row = latest(truckCode); if (!row) throw nf('لا رخصة لهذه المركبة');
    const AX = require('./axleload'); const cat = {}; for (const c of AX.all()) cat[c.code] = c;
    return send(res, 200, view(row, cat)), true;
  }

  if (method === 'POST' && !p[2]) {
    if (UPLOAD_ROLES.indexOf(String(u.role || '')) === -1) throw forbid('رفع الرخصة من حساب الوكيل أو المالك');
    const b = await readBody(req, 8e6);
    // 2026-12-17 (قرار main): إزالة شرط ميت — require('./linking').agentTruckSet غير موجودة (الدالة في links.js)، والشرط كان يرجع true دائمًا.
    //     بند منفصل: فلتر agentTruckSet يحتاج قرارًا عندما يوجد وكلاء فعليون.
    let docId = b.doc_id == null ? null : Number(b.doc_id);
    if (docId) { const chk = docOf(truckCode, docId); if (!chk.ok) throw bad(chk.err); }
    if (!docId && b.photo && b.photo.data) {
      // 2026-12-15 (قرار محمد): مستندات العربية — كل صورة تقول مصدرها، والرخصة/التأمين كاميرا بس
      const SRC0 = require('./imgsrc'); const _sm0 = SRC0.meta(b.photo); SRC0.check(String(b.kind || 'رخصة عربية'), _sm0.source);
      const EXP = require('./extras');
      const files = EXP.storeUpload(String(b.photo.name || 'licence.jpg'), String(b.photo.data).replace(/^data:[^,]*,/, ''), bad, ['.jpg', '.jpeg', '.png', '.webp', '.pdf']);
      const f = Array.isArray(files) ? files[0] : files;
      docId = Number(D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by,source,shot_at,lat,lng) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run('trucks', U(truckCode), String(b.kind || 'رخصة عربية'), String(b.photo.name || 'licence.jpg'), String(b.photo.mime || 'image/jpeg'), Number(b.photo.size) || null, typeof f === 'string' ? f : (f && f.stored) || null, null, now(), u.username, _sm0.source, _sm0.shot_at, _sm0.lat, _sm0.lng).lastInsertRowid);
    }
    if (!docId && !b.number) throw bad('ارفع صورة الرخصة أو اكتب رقمها على الأقل');
    const row = save(truckCode, Object.assign({}, b, { doc_id: docId }), { username: u.username, role: u.role, surface: 'app' });
    if (!row) throw nf('العربية غير موجودة');
    const AX = require('./axleload'); const cat = {}; for (const c of AX.all()) cat[c.code] = c;
    return send(res, 200, view(row, cat)), true;
  }

  if (method === 'POST' && p[2] === 'doc-review') {
    // 2026-12-19 (مراجعة أمنية — بند ٢): مسار اعتماد/رفض مستند العربية كان بلا أي فحص دور — أي حساب داخل يعتمد مستندات أي عربية.
    //   نفس قائمة اعتماد الرخصة (APPROVE_ROLES) بالظبط.
    if (APPROVE_ROLES.indexOf(String(u.role || '')) === -1) { try { D.audit(u.username, 'truck_doc_review_denied', 'trucks', truckCode, { ip: '-' }); } catch (e) {} throw forbid('اعتماد أو رفض مستندات العربية للتشغيل ومدير التشغيل والإدارة بس'); }
    const b = await readBody(req);
    let outF = null;
    try { outF = reviewDoc(truckCode, b.kind, String(b.action || ''), b.reason, { username: u.username, role: u.role }); } catch (e) { throw bad(e.message); }
    return send(res, 200, outF), true;
  }
  if (method === 'POST' && p[2] === 'review') {
    const b = await readBody(req);
    const row = review(truckCode, String(b.action || ''), b.reason, { username: u.username, role: u.role });
    const AX = require('./axleload'); const cat = {}; for (const c of AX.all()) cat[c.code] = c;
    return send(res, 200, view(row, cat)), true;
  }

  throw nf();
}

module.exports = { route, ensure, latest, forTrucks, view, save, review, payloadOf, gvwCheck, gvwOf, mismatchOf, mismatchCount, docOf, fileBlock, reviewDoc, approveRest, FILE_KINDS, DOC_KINDS, STATUSES, LABEL, APPROVE_ROLES, UPLOAD_ROLES };
