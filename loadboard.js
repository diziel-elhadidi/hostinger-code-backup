'use strict';
// ============================================================================
// loadboard.js — لوحة أحمال للملاك (بند «لوحة أحمال للملاك»)
//
// المشكلة اللي بيحلها: الحمل اللي عند ديزل بيتنشر على الموردين كنص، والمالك مايشوفش
// غير اللي عربيته تنفع له. اللوحة بتخلي الحمل كيان معلن (من · إلى · بضاعة · وزن ·
// سعر معلن · موعد) وبتفلتره على عربيات المالك نفسه، و«خد الحمل» بيدخل دورة الموافقة
// العادية (طلب جديد + موافقة الأوبريشن) — مش بيتخطاها.
//
// قواعد مقصودة (قرار محمد: «المالك مايشوفش أحمال مش مطابقة لعربيته» و«متوسّعش صلاحية حد»):
//   - المالك يشوف حمل واحد بس لو فيه عربية *بتاعته* ومطابقة له. غير كده الحمل مش موجود في عينه.
//   - المطابقة: النوع + الجسم + الحمولة المسجلة للعربية. حمولة غير مسجلة = مش مطابقة (مفيش تخمين).
//   - «خد الحمل» مابيعملش طلب بنفسه: بيعمل طلب ربط (claim) مستني موافقة الأوبريشن،
//     والموافقة هي اللي بتعمل الطلب من المسار المركزي (D.insert('offers')) بنفس دورة أي طلب.
//   - عربية مش معتمدة أو مش متاحة = مش مطابقة، ومفيش استثناء.
//
//   GET  /api/load-board                    قايمة الأحمال (ستاف)
//   GET  /api/load-board/mine               شاشة المالك: أحمال مطابقة لعربياته بس (حساب بوابة)
//   GET  /api/load-board/claims             طلبات الأخذ (ستاف) — المعلّق الأول
//   POST /api/load-board                    نشر حمل { from_place, to_place, cargo?, tons, price?, ready_at?, deadline_at?, truck_type?, body_type?, client?, trucks_needed? }
//   POST /api/load-board/:code/close        قفل الحمل { reason? }
//   POST /api/load-board/:code/claim        المالك ياخد الحمل { truck }
//   POST /api/load-board/claims/:code/approve|reject   قرار الأوبريشن { reason? }
// ============================================================================
const D = require('./db');
const NT = require('./notify');
const { todayISO } = require('./cairoday');

const PUBLISH = ['admin', 'executive', 'operations', 'ops_mgr', 'sales'];   // مين ينشر حمل
const DECIDE = ['admin', 'executive', 'operations', 'ops_mgr'];              // مين يوافق على الأخذ
const READ = PUBLISH.concat(['reviewer', 'fleet_mgr', 'reports', 'data']);
const LOAD_OPEN = 'منشور';
const LOAD_STATUS = ['منشور', 'مقفول', 'منتهي', 'ملغي'];
const CLAIM_PENDING = 'بانتظار الموافقة';
const CLAIM_STATUS = [CLAIM_PENDING, 'مقبول', 'مرفوض', 'منسحب'];
const OWNER_KINDS = ['owner'];   // المالك بس. الوكيل والمورد ليهم مساراتهم ومش بياخدوا أحمال من هنا

const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 300);
const num = (v) => { if (v === '' || v == null) return null; const n = Number(String(v).replace(/,/g, '')); return Number.isFinite(n) ? n : null; };
const who = (u) => (u && (u.name || u.username)) || '';
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
// الصلاحية بتتحقق هنا كمان مش في المسار بس — أي مستدعي تاني مايعديش من غير الدور
const need = (u, roles, msg) => { if (!u || !roles.includes(u.role)) throw forbid(msg); };

D.db.exec(`CREATE TABLE IF NOT EXISTS load_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  from_place TEXT NOT NULL,
  to_place TEXT NOT NULL,
  cargo TEXT,
  tons REAL,
  price REAL,
  currency TEXT,
  ready_at TEXT,
  deadline_at TEXT,
  truck_type TEXT,
  body_type TEXT,
  client TEXT,
  trucks_needed INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'منشور',
  notes TEXT,
  published_by TEXT,
  published_at TEXT,
  closed_at TEXT,
  closed_by TEXT,
  close_reason TEXT,
  claims_count INTEGER NOT NULL DEFAULT 0,
  is_test INTEGER NOT NULL DEFAULT 0,
  created_at TEXT,
  updated_at TEXT
)`);
D.db.exec('CREATE INDEX IF NOT EXISTS load_posts_status ON load_posts(status)');
D.db.exec(`CREATE TABLE IF NOT EXISTS load_claims (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  load TEXT NOT NULL,
  party TEXT NOT NULL,
  truck TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'بانتظار الموافقة',
  offer TEXT,
  reason TEXT,
  decided_by TEXT,
  decided_at TEXT,
  created_at TEXT,
  updated_at TEXT
)`);
D.db.exec('CREATE INDEX IF NOT EXISTS load_claims_load ON load_claims(load, status)');
D.db.exec('CREATE INDEX IF NOT EXISTS load_claims_party ON load_claims(party)');

function nextCode(table, prefix) {
  const r = D.db.prepare(`SELECT code FROM ${table} WHERE code LIKE '${prefix}-%' ORDER BY id DESC LIMIT 1`).get();
  const n = r ? (parseInt(String(r.code).slice(prefix.length + 1), 10) || 0) + 1 : 1;
  return prefix + '-' + String(n).padStart(4, '0');
}

// ---------- المطابقة (منطق نقي — بيختبر لوحده) ----------
// بترجّع { ok, why[] } — أي سبب واحد = مش مطابقة.
function matchTruck(load, truck) {
  const why = [];
  if (!load || !truck) return { ok: false, why: ['بيانات ناقصة'] };
  if (String(truck.status || '') !== 'متاحة') why.push('العربية مش متاحة');
  if (truck.approval != null && String(truck.approval) !== 'معتمد') why.push('العربية مش معتمدة');
  if (load.truck_type && String(truck.type || '') !== String(load.truck_type)) why.push('نوع العربية مختلف');
  if (load.body_type && String(truck.body_type || '') !== String(load.body_type)) why.push('مواصفات الجسم مختلفة');
  const tons = Number(load.tons) || 0;
  if (tons > 0) {
    const cap = Number(truck.payload_tons || truck.tons || 0);
    if (!cap) why.push('حمولة العربية غير مسجلة');
    else if (cap < tons) why.push('حمولة العربية أقل من المطلوب');
  }
  return { ok: why.length === 0, why };
}

function ownerTrucks(party) {
  if (!party) return [];
  try {
    return D.db.prepare('SELECT code, head_plate, type, body_type, tons, payload_tons, status, approval FROM trucks WHERE (supplier=? OR owner1=? OR owner2=?) ORDER BY code').all(party, party, party);
  } catch (e) {
    try { return D.db.prepare('SELECT code, head_plate, type, body_type, tons, status FROM trucks WHERE (supplier=? OR owner1=? OR owner2=?) ORDER BY code').all(party, party, party); } catch (e2) { return []; }
  }
}
// TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
// 2026-12-22 (build/SCHEMA-COLS-TRUTH): جدول parties ملهاش عمود kind — التصنيف بيتحسب من type
// بنفس دالة partyroles.kindOfParty اللي بتحوّل «مالك فرد» → owner. عمود فاضي كان بيخلّي كل مالك ياخد 403.
function partyOf(code) {
  try {
    const p = D.db.prepare('SELECT code, name, type, approval, status FROM parties WHERE code=?').get(String(code || '')) || null;
    // 2026-12-22 (build/SCHEMA-COLS-TRUTH): parties ملهاش عمود kind — التصنيف بيتحسب من type
    // بنفس partyroles.kindOfParty («مالك فرد» → owner). عمود فاضي كان بيخلّي كل مالك ياخد 403.
    if (p) { try { p.kind = require('./partyroles').kindOfParty(p.type); } catch (e) { p.kind = ''; } }
    return p;
  } catch (e) { return null; }
}

// ---------- القراءة ----------
function list(q) {
  const o = q || {};
  let rows = D.db.prepare('SELECT * FROM load_posts ORDER BY id DESC LIMIT 500').all();
  if (o.status) rows = rows.filter((r) => r.status === o.status);
  return rows;
}
function get(code) { return D.db.prepare('SELECT * FROM load_posts WHERE code=?').get(String(code || '')) || null; }

// شاشة المالك: الحمل يظهر بس لو فيه عربية بتاعته مطابقة. ومعاه كود العربية اللي طابق.
function boardFor(party) {
  const p = partyOf(party);
  if (!p) throw nf('الطرف المرتبط بالحساب غير موجود');
  if (!OWNER_KINDS.includes(String(p.kind || ''))) throw forbid('لوحة الأحمال للملاك بس');
  const trucks = ownerTrucks(party);
  const rows = D.db.prepare("SELECT * FROM load_posts WHERE status=? ORDER BY id DESC LIMIT 300").all(LOAD_OPEN);
  const out = [];
  for (const l of rows) {
    const hits = trucks.map((t) => ({ truck: t.code, plate: t.head_plate || '', ...matchTruck(l, t) })).filter((x) => x.ok);
    if (!hits.length) continue;                       // مش مطابقة لعربيته = مايشوفهاش
    const mine = D.db.prepare('SELECT code, status, truck FROM load_claims WHERE load=? AND party=? ORDER BY id DESC LIMIT 1').get(l.code, party) || null;
    out.push(Object.assign({}, l, { matching_trucks: hits.map((x) => x.truck), matching_plates: hits.map((x) => x.plate).filter(Boolean), my_claim: mine }));
  }
  return out;
}

function claimRow(code) { return D.db.prepare('SELECT * FROM load_claims WHERE code=?').get(String(code || '')) || null; }
function claims(q) {
  const o = q || {};
  let rows = D.db.prepare('SELECT * FROM load_claims ORDER BY CASE WHEN status=? THEN 0 ELSE 1 END, id DESC LIMIT 300').all(CLAIM_PENDING);
  if (o.status) rows = rows.filter((r) => r.status === o.status);
  if (o.load) rows = rows.filter((r) => String(r.load) === String(o.load));
  return rows.map((r) => { const p = partyOf(r.party); return Object.assign({}, r, { party_name: (p && p.name) || null }); });
}

// ---------- النشر ----------
function create(b, u) {
  need(u, PUBLISH, 'نشر حمل للتشغيل والمبيعات والإدارة');
  const from = clip(b && b.from_place, 160), to = clip(b && b.to_place, 160);
  if (!from) throw err('اكتب مكان التحميل');
  if (!to) throw err('اكتب مكان التفريغ');
  const tons = num(b && b.tons);
  if (tons == null || tons <= 0) throw err('اكتب وزن البضاعة بالطن (أكبر من صفر)');
  const price = num(b && b.price);
  if (price != null && price < 0) throw err('السعر المعلن مايكونش بالسالب');
  const ready = clip(b && b.ready_at, 10);
  if (ready && !/^\d{4}-\d{2}-\d{2}$/.test(ready)) throw err('موعد التحميل لازم يكون YYYY-MM-DD');
  const needed = Math.max(1, Math.trunc(num(b && b.trucks_needed) || 1));
  const client = clip(b && b.client, 40) || null;
  if (client && !partyOf(client)) throw err('كود العميل ' + client + ' مش موجود');
  const code = nextCode('load_posts', 'LD');
  D.db.prepare(`INSERT INTO load_posts(code,from_place,to_place,cargo,tons,price,currency,ready_at,deadline_at,truck_type,body_type,client,trucks_needed,status,notes,published_by,published_at,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(code, from, to, clip(b && b.cargo, 120) || null, tons, price,
    clip(b && b.currency, 8) || null, ready || null, clip(b && b.deadline_at, 10) || null,
    clip(b && b.truck_type, 80) || null, clip(b && b.body_type, 80) || null, client, needed, LOAD_OPEN,
    clip(b && b.notes, 400) || null, (u && u.username) || null, D.now(), D.now(), D.now());
  const load = get(code);
  try { D.audit((u && u.username) || 'system', 'load_publish', 'load_posts', code, { from, to, tons, price }); } catch (e) { }
  notifyMatchingOwners(load, u);
  return load;
}

// إشعار الملاك اللي عربياتهم مطابقة بس — مش كل الملاك
function notifyMatchingOwners(load, u) {
  try {
    const trucks = D.db.prepare('SELECT code, head_plate, type, body_type, tons, payload_tons, status, supplier, owner1, owner2 FROM trucks WHERE 1=1' + D.noTest('trucks')).all();
    const parties = new Set();
    for (const t of trucks) { if (matchTruck(load, t).ok) { for (const k of ['supplier', 'owner1', 'owner2']) if (t[k]) parties.add(String(t[k])); } }
    for (const pc of parties) {
      const ids = NT.party(pc);
      if (!ids.length) continue;
      NT.safe(() => NT.notify(ids, {
        title: 'حمل متاح لعربيتك: ' + load.from_place + ' → ' + load.to_place,
        title_en: 'A load is available for your truck: ' + load.from_place + ' → ' + load.to_place,
        body: load.code + ' • ' + (load.cargo || 'بضاعة') + ' • ' + (load.tons || 0) + ' طن' + (load.price != null ? ' • معلن ' + load.price : '') + '. افتح «الأحمال المتاحة» وأخده.',
        body_en: load.code + ' • ' + (load.cargo || 'cargo') + ' • ' + (load.tons || 0) + ' t' + (load.price != null ? ' • listed ' + load.price : '') + '. Open Available loads to take it.',
        url: '/owner/#/loads/' + encodeURIComponent(load.code), type: 'loadboard', tag: 'ld-' + load.code,
      }), { module: 'loadboard.owners', ref: 'ld-' + load.code, recipients: ids.length });
    }
  } catch (e) { require('./notifyfail').record({ module: 'loadboard.owners', ref: (load && load.code) || '' }, e); try { require('./procsafe').note('swallowed_write', e, { where: 'loadboard.js:notifyMatchingOwners' }); } catch (x) { } }
}

function closeLoad(code, b, u) {
  need(u, PUBLISH, 'قفل حمل للتشغيل والمبيعات والإدارة');
  const r = get(code); if (!r) throw nf('الحمل غير موجود');
  if (String(r.status) !== LOAD_OPEN) throw err('الحمل ' + r.code + ' حالته «' + r.status + '» — مقفول خلاص');
  const why = clip(b && b.reason, 300) || null;
  D.db.prepare("UPDATE load_posts SET status='مقفول', closed_at=?, closed_by=?, close_reason=?, updated_at=? WHERE code=?").run(D.now(), (u && u.username) || null, why, D.now(), r.code);
  try { D.audit((u && u.username) || 'system', 'load_close', 'load_posts', r.code, { reason: why }); } catch (e) { }
  return get(r.code);
}

// ---------- المالك ياخد الحمل ----------
function claim(code, party, b, u) {
  need(u, ['portal'], 'أخذ الحمل من حساب المالك بس');
  const load = get(code); if (!load) throw nf('الحمل غير موجود');
  if (String(load.status) !== LOAD_OPEN) throw err('الحمل ' + load.code + ' مش متاح للأخذ (حالته «' + load.status + '»)');
  const p = partyOf(party);
  if (!p) throw nf('الطرف المرتبط بالحساب غير موجود');
  if (!OWNER_KINDS.includes(String(p.kind || ''))) throw forbid('أخذ الحمل للملاك بس');
  const truckCode = clip(b && b.truck, 40);
  if (!truckCode) throw err('اختر العربية اللي هتشيل الحمل');
  const truck = ownerTrucks(party).find((t) => String(t.code) === truckCode);
  if (!truck) throw forbid('العربية ' + truckCode + ' مش مسجلة باسمك — مش هينفع تاخد الحمل بيها');
  const m = matchTruck(load, truck);
  if (!m.ok) throw err('العربية ' + truckCode + ' مش مطابقة للحمل: ' + m.why.join('، '));
  const dup = D.db.prepare('SELECT code, status FROM load_claims WHERE load=? AND party=? AND status IN (?,?)').get(load.code, party, CLAIM_PENDING, 'مقبول');
  if (dup) throw err('فيه طلب أخذ على الحمل ده منك (' + dup.code + ') — حالته «' + dup.status + '»');
  const cc = nextCode('load_claims', 'LC');
  D.db.prepare('INSERT INTO load_claims(code,load,party,truck,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').run(cc, load.code, party, truckCode, CLAIM_PENDING, D.now(), D.now());
  D.db.prepare('UPDATE load_posts SET claims_count=claims_count+1, updated_at=? WHERE code=?').run(D.now(), load.code);
  try { D.audit((u && u.username) || 'system', 'load_claim', 'load_posts', load.code, { claim: cc, party, truck: truckCode }); } catch (e) { }
  try {
    const ids = NT.staff(DECIDE);
    if (ids && ids.length) NT.safe(() => NT.notify(ids, {
      title: 'طلب أخذ حمل: ' + load.code,
      title_en: 'Load claim: ' + load.code,
      body: (p.name || party) + ' طلب حمل ' + load.code + ' (' + load.from_place + ' → ' + load.to_place + ') بعربية ' + (truck.head_plate || truckCode) + ' — محتاج موافقة.',
      body_en: (p.name || party) + ' requested load ' + load.code + ' with truck ' + (truck.head_plate || truckCode) + ' — needs approval.',
      url: '/staff/#/load-board', type: 'loadboard', tag: 'lc-' + cc + '-req',
    }));
  } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'loadboard.js:claim' }); } catch (x) { } }
  return claimRow(cc);
}

// ---------- قرار الأوبريشن ----------
function decide(cc, action, b, u) {
  need(u, DECIDE, 'قرار طلب أخذ الحمل للأوبريشن والإدارة');
  const c = claimRow(cc); if (!c) throw nf('طلب أخذ الحمل غير موجود');
  if (String(c.status) !== CLAIM_PENDING) throw err('الطلب ' + c.code + ' حالته «' + c.status + '» — اتقرر خلاص');
  const load = get(c.load); if (!load) throw nf('الحمل غير موجود');
  if (action === 'reject') {
    const why = clip(b && b.reason, 300);
    if (!why) throw err('اكتب سبب الرفض');
    D.db.prepare("UPDATE load_claims SET status='مرفوض', reason=?, decided_by=?, decided_at=?, updated_at=? WHERE code=?").run(why, (u && u.username) || null, D.now(), D.now(), c.code);
    notifyParty(c.party, 'طلب أخذ الحمل اترفض', 'Load claim rejected', 'حمل ' + load.code + ' (' + load.from_place + ' → ' + load.to_place + '): ' + why, 'Load ' + load.code + ': ' + why);
    try { D.audit((u && u.username) || 'system', 'load_claim_reject', 'load_posts', load.code, { claim: c.code, reason: why }); } catch (e) { }
    return claimRow(c.code);
  }
  if (action !== 'approve') throw nf('إجراء غير معروف: ' + action);
  // الموافقة = طلب حقيقي من المسار المركزي، بحالة «جديد» — يعني بيدخل دورة الموافقة العادية
  // (تسعير → اتفاق → فتح نقلة). مفيش أي تخطي هنا.
  const truck = ownerTrucks(c.party).find((t) => String(t.code) === String(c.truck)) || { code: c.truck, head_plate: '' };
  const p = partyOf(c.party);
  let offerCode = null;
  try {
    require('./createguard').guard(load.client || '', u || {}, load || {}, { value: 0, where: 'loadboard.approve' });   // CREATE-GUARD-PATHS: بلا طرف ⇒ تدقيق credit_gate_no_party
    offerCode = D.insert('offers', {
      date: todayISO(), client: load.client || null,
      from_place: load.from_place, to_place: load.to_place,
      cargo: load.cargo || null, tons: load.tons || null,
      truck_type: load.truck_type || truck.type || null,
      calc: 'بالوزن (طن)', unit: 'طن', weigh_tol: 0.003,
      status: 'جديد',
      notes: 'لوحة الأحمال ' + load.code + ' — المالك ' + (p && p.name || c.party) + ' — عربية ' + (truck.head_plate || truck.code),
    }, (u && u.username) || 'system');
  } catch (e) { throw err('مقدرتش أفتح الطلب من الحمل: ' + (e && e.message)); }
  D.db.prepare("UPDATE load_claims SET status='مقبول', offer=?, decided_by=?, decided_at=?, updated_at=? WHERE code=?").run(offerCode, (u && u.username) || null, D.now(), D.now(), c.code);
  const accepted = D.db.prepare("SELECT COUNT(*) c FROM load_claims WHERE load=? AND status='مقبول'").get(load.code).c;
  const neededCount = Math.max(1, Number(load.trucks_needed) || 1);
  if (accepted >= neededCount) D.db.prepare("UPDATE load_posts SET status='مقفول', closed_at=?, closed_by=?, close_reason=?, updated_at=? WHERE code=?").run(D.now(), (u && u.username) || null, 'اتغطى بـ' + accepted + ' عربية', D.now(), load.code);
  else D.db.prepare('UPDATE load_posts SET updated_at=? WHERE code=?').run(D.now(), load.code);
  notifyParty(c.party, 'تم قبول طلبك على الحمل', 'Your load claim was accepted', 'حمل ' + load.code + ': اتفتح طلب ' + offerCode + ' — كمّل مع الأوبريشن في دورة الطلب العادية.', 'Load ' + load.code + ': request ' + offerCode + ' opened.');
  try { D.audit((u && u.username) || 'system', 'load_claim_approve', 'load_posts', load.code, { claim: c.code, offer: offerCode }); } catch (e) { }
  return Object.assign(claimRow(c.code), { offer: offerCode });
}

function notifyParty(party, title, titleEn, body, bodyEn) {
  try {
    const ids = NT.party(party);
    if (ids && ids.length) return NT.safe(() => NT.notify(ids, { title, title_en: titleEn, body, body_en: bodyEn, url: '/owner/#/loads', type: 'loadboard', tag: 'ldp-' + party }), { module: 'loadboard.party', ref: 'ldp-' + party, recipients: ids.length });
    // DEF-358 (٣١ ديسمبر ٢٠٢٦، أمر main): مفيش مستخدم بوابة نشط مربوط بالطرف ⇒ الإشعار كان بيتخطى في صمت
    // (مفيش إشعار · مفيش صف في notifyfail · مفيش تدقيق). السكوت أسوأ من الخطأ المسجل.
    require('./notifyfail').record({ module: 'loadboard.party', ref: String(party || ''), recipients: 0, dept: 'التشغيل' }, 'no_portal_user: مفيش حساب بوابة نشط مربوط بالطرف — إشعار المالك ماتبعتش');
    try {
      const desk = NT.staff(['operations', 'ops_mgr']);
      if (desk && desk.length) NT.safe(() => NT.notify(desk, { title: 'مالك بلا حساب بوابة — إشعار ما وصلش', title_en: 'Owner without a portal account — notification not delivered', body: (title || '') + ' — الطرف ' + party + ' مالوش حساب بوابة نشط، فالإشعار ماقدروش يستلموه.', body_en: 'Party ' + party + ' has no active portal user, so the owner notification was not delivered.', url: '/staff/#/loads', type: 'loadboard', tag: 'ldp-noportal-' + party }), { module: 'loadboard.party.desk', ref: String(party || ''), recipients: desk.length, dept: 'التشغيل' });
    } catch (e2) { require('./notifyfail').record({ module: 'loadboard.party.desk', ref: String(party || ''), recipients: 0, dept: 'التشغيل' }, e2); }
    try { D.audit('system', 'loadboard_party_no_portal', 'load_posts', String(party || ''), { title }); } catch (e3) { }
    return 0;
  } catch (e) { require('./notifyfail').record({ module: 'loadboard.party', ref: String(party || '') }, e); try { require('./procsafe').note('swallowed_write', e, { where: 'loadboard.js:notifyParty' }); } catch (x) { } }
}

// ---------- المسارات ----------
async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'load-board') return false;
  if (!u) throw forbid('محتاج تسجيل دخول');

  // حساب بوابة (مالك): شاشة الأحمال بتاعته بس
  if (u.role === 'portal') {
    if (method === 'GET' && p[1] === 'mine' && !p[2]) { send(ctx.res, 200, { rows: boardFor(String(u.party || '')) }); return true; }
    if (method === 'POST' && p[1] && p[2] === 'claim') { send(ctx.res, 200, claim(decodeURIComponent(p[1]), String(u.party || ''), await readBody(ctx.req), u)); return true; }
    throw forbid('لوحة الأحمال للحساب ده: عرض الأحمال وأخذها بس');
  }

  if (p[1] === 'mine' && !p[2]) throw forbid('مسار «الأحمال بتاعتي» لبوابة المالك بس');
  if (!READ.includes(u.role)) throw forbid('لوحة الأحمال للتشغيل والمبيعات والإدارة');
  if (method === 'GET' && !p[1]) { const q = ctx.url && ctx.url.searchParams; send(ctx.res, 200, { rows: list({ status: q && q.get('status') }) }); return true; }
  if (method === 'GET' && p[1] === 'claims' && !p[2]) { const q = ctx.url && ctx.url.searchParams; send(ctx.res, 200, { rows: claims({ status: q && q.get('status'), load: q && q.get('load') }) }); return true; }
  if (method === 'GET' && p[1] && !p[2]) { const r = get(decodeURIComponent(p[1])); if (!r) throw nf('الحمل غير موجود'); send(ctx.res, 200, r); return true; }
  if (method === 'POST' && !p[1]) { if (!PUBLISH.includes(u.role)) throw forbid('نشر حمل للتشغيل والمبيعات والإدارة'); send(ctx.res, 200, create(await readBody(ctx.req), u)); return true; }
  if (method === 'POST' && p[1] && p[2] === 'close') { if (!PUBLISH.includes(u.role)) throw forbid('قفل حمل للتشغيل والمبيعات والإدارة'); send(ctx.res, 200, closeLoad(decodeURIComponent(p[1]), await readBody(ctx.req), u)); return true; }
  if (method === 'POST' && p[1] === 'claims' && p[2] && ['approve', 'reject'].includes(String(p[3]))) {
    if (!DECIDE.includes(u.role)) throw forbid('قرار طلب أخذ الحمل للأوبريشن والإدارة');
    send(ctx.res, 200, decide(decodeURIComponent(p[2]), String(p[3]), await readBody(ctx.req), u)); return true;
  }
  return false;
}

module.exports = { route, matchTruck, create, closeLoad, claim, decide, boardFor, list, claims, get, ownerTrucks, LOAD_OPEN, LOAD_STATUS, CLAIM_PENDING, CLAIM_STATUS, PUBLISH, DECIDE, READ };
