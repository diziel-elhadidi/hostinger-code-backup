'use strict';
const SETTLE_EN = { 'بانتظار الطرفين': 'Awaiting both parties', 'مخالصة': 'Settled' };
const settleI18n = (v) => ({ ar: String(v || ''), en: SETTLE_EN[String(v || '').trim()] || '' });
// 2026-12-15 (قرار main): طبقة الربط — مالك ↔ عربية ↔ وكيل ↔ سواق + المستندات + المخالصة بزرين.
// قواعد: موافقة المالك شرط لأي ربط عربية ملك غيره · تغيير الوكيل بموافقة الوكيل الحالي ومقفول لحد ما المستحقات تتصفر ·
// السائق يُربط بأكثر من عربية · المستندات مربوطة بالعربية/السائق لا بمن رفعها · كل كتابة action_log (before/after + request_id).
const D = require('./db');
const AL = require('./actionlog');

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS truck_owner_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL, owner_party TEXT NOT NULL,
    share_pct REAL NOT NULL DEFAULT 100, status TEXT NOT NULL DEFAULT 'مطلوب',
    requested_by_side TEXT, requested_by_user TEXT, requested_at TEXT,
    decided_by_user TEXT, decided_at TEXT, ended_by TEXT, ended_at TEXT, end_reason TEXT, note TEXT,
    created_at TEXT, created_by TEXT, is_test INTEGER NOT NULL DEFAULT 0)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS truck_agent_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL, agent_party TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'ملك غيره', status TEXT NOT NULL DEFAULT 'مطلوب',
    requested_by_side TEXT, requested_by_user TEXT, requested_at TEXT,
    decided_by_user TEXT, decided_at TEXT, ended_by TEXT, ended_at TEXT, end_reason TEXT, note TEXT,
    created_at TEXT, created_by TEXT, is_test INTEGER NOT NULL DEFAULT 0)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS link_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, kind TEXT NOT NULL, truck TEXT, driver TEXT,
    from_party TEXT, to_party TEXT, side TEXT, status TEXT NOT NULL DEFAULT 'مطلوب',
    reason TEXT, decided_by TEXT, decided_at TEXT, decision_note TEXT, link_table TEXT, link_id INTEGER,
    created_at TEXT, created_by TEXT, request_id TEXT, is_test INTEGER NOT NULL DEFAULT 0)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS settlements (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, truck TEXT, owner_party TEXT, agent_party TEXT,
    amount REAL NOT NULL DEFAULT 0, currency TEXT NOT NULL DEFAULT 'EGP',
    status TEXT NOT NULL DEFAULT 'بانتظار الطرفين',
    owner_signed_by TEXT, owner_signed_at TEXT, agent_signed_by TEXT, agent_signed_at TEXT,
    net_snapshot TEXT, agent_change_id INTEGER, note TEXT,
    created_at TEXT, created_by TEXT, is_test INTEGER NOT NULL DEFAULT 0)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS settlement_signs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, settlement INTEGER NOT NULL, side TEXT NOT NULL,
    user_id INTEGER, username TEXT, at TEXT, amount REAL, ip TEXT, note TEXT)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS truck_manager_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL, manager_party TEXT, manager_user_id INTEGER,
    manager_name TEXT, scope TEXT NOT NULL DEFAULT 'both', status TEXT NOT NULL DEFAULT 'نشط',
    granted_by TEXT, granted_at TEXT, revoked_by TEXT, revoked_at TEXT, note TEXT,
    created_at TEXT, created_by TEXT, is_test INTEGER NOT NULL DEFAULT 0)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS doc_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT, doc_id INTEGER NOT NULL, subject_type TEXT NOT NULL, subject_code TEXT NOT NULL,
    kind TEXT, visible_to TEXT, created_at TEXT, created_by TEXT, is_test INTEGER NOT NULL DEFAULT 0)`);
  for (const s of [
    "CREATE UNIQUE INDEX IF NOT EXISTS tol_active ON truck_owner_links(truck, owner_party) WHERE status IN ('مطلوب','نشط')",
    "CREATE UNIQUE INDEX IF NOT EXISTS tal_active ON truck_agent_links(truck, agent_party) WHERE status IN ('مطلوب','نشط')",
    'CREATE INDEX IF NOT EXISTS lr_status ON link_requests(status, kind)',
    'CREATE INDEX IF NOT EXISTS docl_subject ON doc_links(subject_type, subject_code)',
    "CREATE UNIQUE INDEX IF NOT EXISTS tml_active ON truck_manager_links(truck, COALESCE(manager_party,''), scope) WHERE status='نشط'",
  ]) { try { D.db.exec(s); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:54' });} }
  // قرار main 2026-12-15: السائق يُربط بأكثر من عربية — القيد القديم يُزال
  try { D.db.exec('DROP INDEX IF EXISTS driver_links_one_active_driver'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:56' });}
  // أعمدة تغيير الوكيل على الجدول الموجود (إضافة بس)
  try {
    const cols = new Set(D.db.prepare('PRAGMA table_info(supplier_change_requests)').all().map(c => c.name));
    for (const [c, t] of [['settle_required', 'INTEGER'], ['settle_snapshot', 'TEXT'], ['settle_id', 'INTEGER'], ['settled_at', 'TEXT']]) {
      if (!cols.has(c)) D.db.exec(`ALTER TABLE supplier_change_requests ADD COLUMN ${c} ${t}`);
    }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:63' });}
  // 2026-12-15 (قرار main): مين بعت طلب الربط — الاسم والنوع. from_party كان بيتكتب بالطرف التاني فمصدر الطلب بيضيع.
  try {
    const lrc = new Set(D.db.prepare('PRAGMA table_info(link_requests)').all().map((c) => c.name));
    for (const c of ['requested_by_name', 'requested_by_type']) if (!lrc.has(c)) D.db.exec(`ALTER TABLE link_requests ADD COLUMN ${c} TEXT`);
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:68' });}
  ready = true;
  // بند 47: ربط السائق بالمورد في الإسناد — أي ربط نشط بياخد مورد العربية لو السائق مش عليه مورد
  try {
    D.db.exec(`CREATE TRIGGER IF NOT EXISTS driver_supplier_from_truck_ins AFTER INSERT ON driver_links
      WHEN NEW.status='active' AND (SELECT COALESCE(supplier,'') FROM trucks WHERE code=NEW.truck) <> ''
      BEGIN UPDATE drivers SET supplier=(SELECT supplier FROM trucks WHERE code=NEW.truck)
        WHERE code=NEW.driver AND COALESCE(supplier,'')=''; END`);
    D.db.exec(`CREATE TRIGGER IF NOT EXISTS driver_supplier_from_truck_upd AFTER UPDATE OF status ON driver_links
      WHEN NEW.status='active' AND (SELECT COALESCE(supplier,'') FROM trucks WHERE code=NEW.truck) <> ''
      BEGIN UPDATE drivers SET supplier=(SELECT supplier FROM trucks WHERE code=NEW.truck)
        WHERE code=NEW.driver AND COALESCE(supplier,'')=''; END`);
  } catch (e) { console.error('linking driver_supplier trigger: ' + (e && e.message)); }
}

const now = () => D.now();
const nextCode = (tbl, prefix) => {
  const year = new Date().getFullYear();
  const like = prefix + '-' + year + '-%';
  const r = D.db.prepare(`SELECT code FROM "${tbl}" WHERE code LIKE ? ORDER BY CAST(substr(code, length(?)+2) AS INTEGER) DESC LIMIT 1`).get(like, prefix + '-' + year);
  const n = r && r.code ? (parseInt(String(r.code).split('-').pop(), 10) || 0) + 1 : 1;
  return prefix + '-' + year + '-' + String(n).padStart(3, '0');
};
const partyOf = (code) => { try { return D.db.prepare('SELECT code,name,type FROM parties WHERE code=?').get(code) || null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:91' }); return null; } };
const truckOf = (code) => { try { return D.db.prepare('SELECT code,owner1,owner2,supplier,agent,head_plate FROM trucks WHERE code=?').get(code) || null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:92' }); return null; } };
// 2026-12-15 (قرار main): نوع الطالب على طلب الربط — مالك / وكيل / سواق / عميل / موظف
const PARTY_KIND_AR = { 'مالك فرد': 'مالك', 'مورد': 'وكيل', 'عميل مباشر': 'عميل' };
function requesterType(kind, truck, driver, user) {
  const role = String((user && user.role) || '');
  try {
    if (role && !['portal', 'driver', 'agent'].includes(role)) return 'موظف';
    if (truck && isRealOwner(truck, user)) return 'مالك';
    const ag = truck ? activeAgentOf(truck) : '';
    if (ag && user && String(user.party || '') === String(ag)) return 'وكيل';
    if (role === 'driver') return 'سواق';
    const p = partyOf(user && user.party);
    const t = p ? PARTY_KIND_AR[String(p.type || '')] : '';
    if (t) return t;
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:106' });}
  return role === 'portal' ? 'عميل' : (role || '');
}
// 2026-12-15: الوكيل الفعّال على الشاحنة — عمود trucks أولاً، وبعده الربط المفعّل في truck_agents (المسار الجديد)
function activeAgentOf(truck) {
  // 2026-12-15 (قرار محمد): عمود trucks.agent فيه أسماء أشخاص لا أكواد وكلاء — اسم شخص لا يُتعامل معه كأنه كود وكيل
  try {
    const t = truckOf(truck); if (!t) return '';
    const isAgent = (v) => { const c = String(v || '').trim(); if (!c) return ''; try { return D.db.prepare('SELECT code FROM agents WHERE code=?').get(c) ? c : ''; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:114' }); return ''; } };
    const direct = isAgent(t.supplier) || isAgent(t.agent);
    if (direct) return direct;
    const ta = D.db.prepare("SELECT agent FROM truck_agents WHERE truck=? AND status='active' ORDER BY id DESC LIMIT 1").get(String(truck));
    const viaAssign = ta ? isAgent(ta.agent) : '';
    if (viaAssign) return viaAssign;
    const tl = D.db.prepare("SELECT agent_party FROM truck_agent_links WHERE truck=? AND status IN ('نشط','active') ORDER BY id DESC LIMIT 1").get(String(truck));
    return tl ? isAgent(tl.agent_party) : '';
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:122' }); return ''; }
}

// الصافي بين طرفين على عربية: من القيود (ledger) + العهد (custody) — «مستحقات مفتوحة من غير مخالصة»
// 2026-12-15 (قرار محمد): لا تحويل عملات ولا سعر صرف — كل قيد يُقرأ بعملته كما هي،
// والصافي بيتجمع لكل عملة لوحدها. عملة واحدة → رقم واحد؛ أكتر من عملة → MIXED مع تفصيل.
function netBetween(owner, agent, truck) {
  const items = [];
  const by = {};
  try {
    const rows = D.db.prepare(`SELECT l.code, l.date, l.net, l.currency, l.type, l.operation FROM ledger l
      WHERE COALESCE(l.void,'')<>'نعم' AND (l.party=? OR l.party=?)`).all(agent, owner);
    for (const r of rows) {
      const cur = String(r.currency || '').trim() || 'EGP';
      const v = Number(r.net) || 0;
      by[cur] = Math.round(((by[cur] || 0) + v) * 100) / 100;
      items.push({ code: r.code, date: r.date, net: v, currency: cur, type: r.type, operation: r.operation, src: 'ledger' });
    }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:140' });}
  try {
    const c = D.db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM custody WHERE COALESCE(void,'')<>'نعم' AND operation IN (SELECT code FROM operations WHERE truck=? AND ${require('./opsfilter').active()})`).get(truck);   // CANCELLED-TRIP-NOT-FILTERED: عهدة نقلة ملغاة مش مديونية على العربية
    if (c && c.s) { const v = Number(c.s) || 0; by['EGP'] = Math.round(((by['EGP'] || 0) + v) * 100) / 100; items.push({ src: 'custody', net: v, currency: 'EGP' }); }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:144' });}
  const curs = Object.keys(by).filter((k) => by[k] !== 0);
  const single = curs.length <= 1;
  const currency = single ? (curs[0] || 'EGP') : 'MIXED';
  const amount = single ? (by[currency] || 0) : Math.round(Object.values(by).reduce((s, v) => s + v, 0) * 100) / 100;
  return { amount, currency, by_currency: by, mixed: !single, open_items: items };
}

function logIt(o) {
  try { AL.log(Object.assign({ surface: 'api', role: 'system', ip: '-' }, o)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:153' });}
}

// ---------- عمليات الربط ----------
function requestLink({ kind, truck, driver, to_party, side, note, user, ip }) {
  ensure();
  const t = truck ? truckOf(truck) : null;
  if ((kind === 'owner_truck' || kind === 'agent_truck') && !t) throw Object.assign(new Error('العربية غير موجودة'), { status: 404 });
  if (kind === 'driver_truck' && !driver) throw Object.assign(new Error('حدد السواق'), { status: 400 });
  if (kind === 'agent_truck' && t) {
    const adm1 = ['admin', 'executive'].includes(String((user && user.role) || ''));
    if (!adm1 && !isRealOwner(truck, user)) throw Object.assign(new Error('تعيين الوكيل من مالك العربية بس'), { status: 403 });
  }
  // 2026-12-19 (مراجعة أمنية — بند ١١): ملكية العربية كانت بلا أي فحص — أي حساب يطلب ملكية أي عربية ويوافق لنفسه.
  //   الطلب: مالك حقيقي مسجّل على العربية، أو الإدارة. (العربية اللي بلا مالك = الإدارة بس.)
  if (kind === 'owner_truck' && t) {
    const adm2 = ['admin', 'executive'].includes(String((user && user.role) || ''));
    const target = String(to_party || (user && user.party) || '');
    const selfTarget = !!(user && user.party && target && String(user.party) === target);
    if (!adm2 && !(selfTarget && isRealOwner(truck, user))) throw Object.assign(new Error('طلب ربط ملكية العربية من مالكها المسجّل عليها أو الإدارة بس'), { status: 403 });
  }
  const code = nextCode('link_requests', 'LK');
  const at = now();
  const rid = 'linkreq-' + code;
  // 2026-12-15 (قرار main): from_party = الطرف الذي أرسل الطلب (كان يُكتب بالطرف الآخر)، والاسم والنوع يُحفظان مع الطلب
  const reqParty = user && user.party ? String(user.party) : null;
  const reqName = String((user && (user.name || user.username)) || '').replace(/^\s*\[[^\]]*\]\s*/, '').trim().slice(0, 120);   // الاسم نضيف — الشارة حقل مستقل
  const reqType = requesterType(kind, truck, driver, user);
  const id = Number(D.db.prepare(`INSERT INTO link_requests(code,kind,truck,driver,from_party,to_party,side,status,reason,created_at,created_by,request_id,requested_by_name,requested_by_type)
    VALUES(?,?,?,?,?,?,?,'مطلوب',?,?,?,?,?,?)`).run(code, kind, truck || null, driver || null, reqParty, to_party || null, side || null, String(note || '').slice(0, 300), at, user.username, rid, reqName, reqType).lastInsertRowid);
  logIt({ action: 'link_request', entity: 'link_requests', entity_id: String(id), before: null, after: { code, kind, truck: truck || null, driver: driver || null, status: 'مطلوب', from_party: reqParty, requested_by: reqName, requested_by_type: reqType }, detail: 'طلب ربط ' + kind, username: user.username, role: user.role, ip: ip || '-', request_id: rid });
  //   2026-12-15 (عيب من شاشة الإشعارات): النص من الاسم والپليت — لا كود ولا مفتاح داخلي
  const _NT = require('./notifytext');
  const _actor = _NT.cleanName(user.name || user.username) || 'مستخدم';
  const _kindAr = KIND_AR[kind] || 'ربط', _kindEn = KIND_EN[kind] || 'link';
  const _plate = (t && t.head_plate) || '';
  notifySide(kind, truck, driver, to_party, 'طلب ربط جديد', `${_actor} بعت طلب ${_kindAr}${_plate ? ' للعربية ' + _plate : ''}.`, 'New link request', `${_actor} sent a ${_kindEn} request${_plate ? ' for truck ' + _plate : ''}.`, { kind: 'link_request', ref_type: 'link_request', ref_code: code });
  return { ok: true, id, code, status: 'مطلوب', at };
}

function notifySide(kind, truck, driver, party, title, body, titleEn, bodyEn, extra) {
  try {
    const NT = require('./notify');
    const ids = [];
    const push = (p) => { try { D.db.prepare("SELECT id FROM users WHERE active=1 AND party=?").all(p).forEach(r => ids.push(r.id)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:197' });} };
    if (party) push(party);
    if (truck) { const t = truckOf(truck); if (t) { [t.owner1, t.owner2, t.supplier, t.agent].filter(Boolean).forEach(push); } }
    if (driver) { try { D.db.prepare('SELECT user_id FROM drivers WHERE code=?').all(driver).forEach(r => { if (r.user_id) ids.push(r.user_id); }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:200' });} }
    const uniq = [...new Set(ids)];
    if (uniq.length) NT.safe(() => NT.notify(uniq, Object.assign({ title, body, title_en: titleEn || null, body_en: bodyEn || null, url: '/app/partner/#/links', tag: 'link-' + Date.now() }, extra || {})));
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:203' });}
}

function decideLink({ id, ok, note, user, ip }) {
  ensure();
  const r = D.db.prepare('SELECT * FROM link_requests WHERE id=?').get(Number(id) || 0);
  if (!r) throw Object.assign(new Error('الطلب غير موجود'), { status: 404 });
  if (r.status !== 'مطلوب') throw Object.assign(new Error('الطلب غير مفتوح'), { status: 400 });
  const t = r.truck ? truckOf(r.truck) : null;
  // قاعدة ١: ربط عربية ملك غيره لازم موافقة المالك
  if (r.kind === 'owner_truck' && t) {
    // 2026-12-19 (مراجعة أمنية — بند ١١): قرار الملكية كان مفتوح لأي حساب — نفس قاعدة الوكيل بالظبط.
    const isOwnerO = isRealOwner(r.truck, user);
    const isAdmO = ['admin', 'executive'].includes(String(user.role || ''));
    const isTargetO = !!r.to_party && String(user.party || '') === String(r.to_party);
    if (!isOwnerO && !isAdmO && !isTargetO) { try { D.audit(user.username, 'owner_link_denied', 'link_requests', String(r.id), { truck: r.truck, ip: ip || '-' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:218' });} throw Object.assign(new Error('قرار ملكية العربية من مالكها المسجّل عليها أو الطرف المطلوب ربطه أو الإدارة بس'), { status: 403 }); }
  }
  if (r.kind === 'agent_truck' && t) {
    // 2026-12-15 (قرار main): الصلاحية بالهوية — مالك العربية أو الوكيل المعيّن أو الإدارة. لا بناء صلاحية على حقل يرسله العميل.
    const isOwner = isRealOwner(r.truck, user);
    const isAdm = ['admin', 'executive'].includes(String(user.role || ''));
    const isTargetAgent = !!r.to_party && String(user.party || '') === String(r.to_party);
    if (!ok && !isOwner && !isAdm && !isTargetAgent) throw Object.assign(new Error('الرفض من مالك العربية أو الوكيل المعيّن لها أو الإدارة. وأنت لست من هؤلاء الثلاثة على الشاحنة ' + r.truck + '.'), { status: 403 });
    if (ok && !isOwner && !isAdm && !isTargetAgent) throw Object.assign(new Error('الموافقة على تعيين الوكيل من مالك العربية ' + r.truck + ' أو الوكيل المعيّن لها أو الإدارة. اطلب منهم يوافقوا.'), { status: 403 });
  }
  const at = now();
  const status = ok ? 'مقبول' : 'مرفوض';
  let linkTable = null, linkId = null;
  if (ok) {
    if (r.kind === 'agent_truck') {
      linkTable = 'truck_agent_links';
      // 2026-12-15 (عيب من تطبيق الشريك): التعيين المتكرر idempotent — الربط النشط موجود بالفعل، لا صف جديد ولا خطأ
      const existing = D.db.prepare("SELECT * FROM truck_agent_links WHERE truck=? AND agent_party=? AND status IN ('نشط','مطلوب') ORDER BY id DESC LIMIT 1").get(r.truck, r.to_party);
      if (existing) {
        linkId = existing.id;
        D.db.prepare('UPDATE link_requests SET status=?, decided_by=?, decided_at=?, decision_note=?, link_table=?, link_id=? WHERE id=?')
          .run('مقبول', user.username, at, 'الوكيل مربوط بالعربية بالفعل — اتقفل الطلب من غير صف جديد', linkTable, linkId, r.id);
        logIt({ action: 'link_accept_idempotent', entity: 'link_requests', entity_id: String(r.id), before: { status: 'مطلوب' }, after: { status: 'مقبول', link_id: linkId }, detail: 'تعيين مكرر — الربط موجود', username: user.username, role: user.role, ip: ip || '-', request_id: 'linkreq-' + r.code });
        return { ok: true, id: r.id, code: r.code, status: 'مقبول', link_table: linkTable, link_id: linkId, already: true, message: 'هذا الوكيل مربوط بالعربية ' + r.truck + ' بالفعل. لا قرار مطلوب — أُغلق الطلب كمقبول.' };
      }
      linkId = Number(D.db.prepare(`INSERT INTO truck_agent_links(truck,agent_party,kind,status,requested_by_side,requested_by_user,requested_at,decided_by_user,decided_at,created_at,created_by)
        VALUES(?,?,?,'نشط',?,?,?,?,?,?,?)`).run(r.truck, r.to_party, (t && [t.owner1, t.owner2].filter(Boolean).includes(r.to_party)) ? 'ملكه' : 'ملك غيره', r.side, r.created_by, r.created_at, user.username, at, at, r.created_by).lastInsertRowid);
      try { D.update('trucks', r.truck, { supplier: r.to_party }, user.username); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:245' });}
    } else if (r.kind === 'owner_truck') {
      linkTable = 'truck_owner_links';
      const existingOwner = D.db.prepare("SELECT * FROM truck_owner_links WHERE truck=? AND owner_party=? AND status IN ('نشط','مطلوب') ORDER BY id DESC LIMIT 1").get(r.truck, r.to_party);
      if (existingOwner) {
        linkId = existingOwner.id;
        D.db.prepare('UPDATE link_requests SET status=?, decided_by=?, decided_at=?, decision_note=?, link_table=?, link_id=? WHERE id=?')
          .run('مقبول', user.username, at, 'المالك مربوط بالعربية بالفعل — اتقفل الطلب من غير صف جديد', linkTable, linkId, r.id);
        logIt({ action: 'link_accept_idempotent', entity: 'link_requests', entity_id: String(r.id), before: { status: 'مطلوب' }, after: { status: 'مقبول', link_id: linkId }, detail: 'تعيين مكرر — الملكية موجودة', username: user.username, role: user.role, ip: ip || '-', request_id: 'linkreq-' + r.code });
        return { ok: true, id: r.id, code: r.code, status: 'مقبول', link_table: linkTable, link_id: linkId, already: true, message: 'هذا المالك مربوط بالعربية ' + r.truck + ' بالفعل. لا قرار مطلوب — أُغلق الطلب كمقبول.' };
      }
      linkId = Number(D.db.prepare(`INSERT INTO truck_owner_links(truck,owner_party,share_pct,status,requested_by_side,requested_by_user,requested_at,decided_by_user,decided_at,created_at,created_by)
        VALUES(?,?,100,'نشط',?,?,?,?,?,?,?)`).run(r.truck, r.to_party, r.side, r.created_by, r.created_at, user.username, at, at, r.created_by).lastInsertRowid);
      try { const tt = truckOf(r.truck); if (tt && !tt.owner1) D.update('trucks', r.truck, { owner1: r.to_party }, user.username); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:258' });}
    } else if (r.kind === 'driver_truck') {
      linkTable = 'driver_links';
      const existingDriver = D.db.prepare("SELECT * FROM driver_links WHERE driver=? AND truck=? AND status='active' ORDER BY id DESC LIMIT 1").get(r.driver, r.truck);
      if (existingDriver) {
        linkId = existingDriver.id;
        D.db.prepare('UPDATE link_requests SET status=?, decided_by=?, decided_at=?, decision_note=?, link_table=?, link_id=? WHERE id=?')
          .run('مقبول', user.username, at, 'السواق مربوط بالعربية بالفعل — اتقفل الطلب من غير صف جديد', linkTable, linkId, r.id);
        logIt({ action: 'link_accept_idempotent', entity: 'link_requests', entity_id: String(r.id), before: { status: 'مطلوب' }, after: { status: 'مقبول', link_id: linkId }, detail: 'ربط سواق مكرر', username: user.username, role: user.role, ip: ip || '-', request_id: 'linkreq-' + r.code });
        return { ok: true, id: r.id, code: r.code, status: 'مقبول', link_table: linkTable, link_id: linkId, already: true, message: 'السواق مربوط بالعربية ' + r.truck + ' بالفعل. لا قرار مطلوب — أُغلق الطلب كمقبول.' };
      }
      linkId = Number(D.db.prepare(`INSERT INTO driver_links(driver,truck,party,status,note,requested_by,requested_at,decided_by,decided_at)
        VALUES(?,?,?,'active',?,?,?,?,?)`).run(r.driver, r.truck, r.to_party || null, r.reason || null, r.created_by, r.created_at, user.username, at).lastInsertRowid);
    }
  }
  D.db.prepare('UPDATE link_requests SET status=?, decided_by=?, decided_at=?, decision_note=?, link_table=?, link_id=? WHERE id=?')
    .run(status, user.username, at, String(note || '').slice(0, 300), linkTable, linkId, r.id);
  logIt({ action: ok ? 'link_accept' : 'link_reject', entity: 'link_requests', entity_id: String(r.id), before: { status: 'مطلوب' }, after: { status, link_table: linkTable, link_id: linkId }, detail: r.kind, username: user.username, role: user.role, ip: ip || '-', request_id: 'linkreq-' + r.code });
  //   2026-12-15 (عيب من شاشة الإشعارات): پليت ونص مفهوم — لا كود الطلب
  const _dKindAr = KIND_AR[r.kind] || 'ربط', _dKindEn = KIND_EN[r.kind] || 'link';
  const _dPlate = (t && t.head_plate) || '';
  notifySide(r.kind, r.truck, r.driver, r.from_party, ok ? 'تم قبول طلب الربط' : 'تم رفض طلب الربط', `${_dKindAr}${_dPlate ? ' للعربية ' + _dPlate : ''} — ${ok ? 'اتقبل' : 'اترفض'}.`, ok ? 'Link request approved' : 'Link request rejected', `${_dKindEn}${_dPlate ? ' for truck ' + _dPlate : ''} — ${ok ? 'approved' : 'rejected'}.`, { kind: 'link_request', ref_type: 'link_request', ref_code: r.code });
  return { ok: true, id: r.id, code: r.code, status, link_table: linkTable, link_id: linkId };
}

function endLink({ linkTable, id, reason, user, ip }) {
  ensure();
  const map = { truck_agent_links: 'agent_party', truck_owner_links: 'owner_party', driver_links: 'driver' };
  const key = map[linkTable];
  if (!key) throw Object.assign(new Error('نوع ربط غير معروف'), { status: 400 });
  const r = D.db.prepare(`SELECT * FROM "${linkTable}" WHERE id=?`).get(Number(id) || 0);
  if (!r) throw Object.assign(new Error('الربط غير موجود'), { status: 404 });
  // 2026-12-19 (مراجعة أمنية — بند ١٢): الإنهاء كان بالـid بس — أي حساب ينهي ربط أي عربية.
  //   المسموح: طرف الربط نفسه (وكيل/مالك/سواق) أو مالك العربية الحقيقي أو الإدارة.
  { const _isAdm = ['admin', 'executive'].includes(String((user && user.role) || ''));
    const _mine = !!(user && user.party) && ((linkTable === 'truck_agent_links' && String(user.party) === String(r.agent_party || '')) || (linkTable === 'truck_owner_links' && String(user.party) === String(r.owner_party || '')) || (linkTable === 'driver_links' && (String(user.party) === String(r.party || '') || String(driverCodeOf(user) || '') === String(r.driver || ''))));
    const _truckOwner = !!(r.truck && isRealOwner(r.truck, user));
    if (!_isAdm && !_mine && !_truckOwner) { try { D.audit(user && user.username, 'link_end_denied', linkTable, String(r.id), { truck: r.truck || null, ip: ip || '-' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:295' });} throw Object.assign(new Error('إنهاء الربط من طرفيه أو مالك العربية أو الإدارة بس'), { status: 403 }); } }
  const at = now();
  const before = { status: r.status };
  if (linkTable === 'driver_links') {
    D.db.prepare("UPDATE driver_links SET status='ended', ended_by=?, ended_at=?, end_reason=? WHERE id=?").run(user.username, at, String(reason || '').slice(0, 200), r.id);
  } else {
    D.db.prepare(`UPDATE "${linkTable}" SET status='منتهي', ended_by=?, ended_at=?, end_reason=? WHERE id=?`).run(user.username, at, String(reason || '').slice(0, 200), r.id);
  }
  // 2026-12-15: إنهاء ربط وكيل لازم يشيل أثره على الشاحنة — supplier كان فاضل بيشاور على الوكيل القديم
  if (linkTable === 'truck_agent_links') {
    try {
      const t = D.getRow('trucks', r.truck) || {};
      if (String(t.supplier || '') === String(r.agent_party || '')) {
        const other = D.db.prepare("SELECT agent_party FROM truck_agent_links WHERE truck=? AND status='نشط' AND id<>? ORDER BY id DESC LIMIT 1").get(r.truck, r.id);
        D.update('trucks', r.truck, { supplier: other ? other.agent_party : null }, user.username);
      }
    } catch (e) { try { console.error('endLink supplier revert fail: ' + e.message); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:311' });} }
  }
  logIt({ action: 'link_end', entity: linkTable, entity_id: String(r.id), before, after: { status: 'منتهي', reason: String(reason || '') }, detail: 'إنهاء ربط', username: user.username, role: user.role, ip: ip || '-', request_id: 'linkend-' + linkTable + '-' + r.id });
  return { ok: true, id: r.id, status: 'منتهي' };
}

// 2026-12-15 (قرار محمد): إدارة الوكيل للملاك — قايمة الملاك المربوطين بعربيات الوكيل وكيلها،
// وكل مالك يُفتح منه عربياته وسائقيه وطلباته. المصدر truck_agent_links + truck_owner_links (لا قائمة بيد).
function agentOwners(agentParty) {
  ensure();
  const party = String(agentParty || '');
  const out = { agent: party, owners: [], trucks: 0, drivers: 0, requests: 0 };
  if (!party) return out;
  let trucks = [];
  try { trucks = D.db.prepare("SELECT truck FROM truck_agent_links WHERE agent_party=? AND status='نشط'").all(party).map(r => String(r.truck)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:325' }); trucks = []; }
  trucks = [...new Set(trucks)];
  out.trucks = trucks.length;
  const byOwner = new Map();
  const push = (code) => { if (!code) return null; const k = String(code); if (!byOwner.has(k)) byOwner.set(k, { party: k, name: '', phone: null, trucks: [], drivers: [], requests: [], credit: null }); return byOwner.get(k); };
  for (const t of trucks) {
    const row = truckOf(t) || {};
    let owners = ownersOfTruck(t);
    if (!owners.length && row.supplier) owners = [String(row.supplier)];
    for (const o of owners) { const rec = push(o); if (rec && !rec.trucks.includes(t)) rec.trucks.push(t); }
    // السواقين الشغالين على الشاحنة
    let drv = [];
    try { drv = D.db.prepare("SELECT driver FROM driver_links WHERE truck=? AND status='active'").all(t).map(r => String(r.driver)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:337' }); drv = []; }
    for (const o of owners) { const rec = push(o); for (const d of drv) if (rec && !rec.drivers.includes(d)) rec.drivers.push(d); }
  }
  // أسماء وأرقام الملاك + طلبات الربط المفتوحة
  for (const rec of byOwner.values()) {
    try { const p = D.db.prepare('SELECT code,name,phone,status FROM parties WHERE code=?').get(rec.party); if (p) { rec.name = p.name; rec.phone = p.phone || null; rec.status = p.status || null; } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:342' });}
    try {
      rec.requests = enrichRequests(D.db.prepare("SELECT id,code,kind,truck,driver,from_party,to_party,status,created_at FROM link_requests WHERE status='مطلوب' AND (from_party=? OR to_party=?) ORDER BY id DESC LIMIT 20").all(rec.party, rec.party));
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:345' }); rec.requests = []; }
    out.drivers += rec.drivers.length;
    out.requests += rec.requests.length;
  }
  out.owners = [...byOwner.values()].sort((a, b) => String(a.name || a.party).localeCompare(String(b.name || b.party), 'ar'));
  return out;
}
const KIND_AR = { owner_truck: 'ملكية عربية', agent_truck: 'وكالة عربية', driver_truck: 'ربط سواق', agent_change: 'تغيير وكيل' };
// 2026-12-15: الاسم الإنجليزي منفصل عن الكود الثابت
const KIND_EN = { owner_truck: 'ownership link', agent_truck: 'truck link to an agent', driver_truck: 'driver link', agent_change: 'agent change' };
function enrichRequests(rows) {
  const pc = new Map(), tc = new Map(), dc = new Map();
  const pname = (code) => { const k = String(code || ''); if (!k) return ''; if (!pc.has(k)) { let n = ''; try { const p = D.db.prepare('SELECT name FROM parties WHERE code=?').get(k); n = p ? (p.name || '') : ''; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:357' }); n = ''; } pc.set(k, n); } return pc.get(k); };
  const dname = (code) => { const k = String(code || ''); if (!k) return ''; if (!dc.has(k)) { let n = ''; try { const d = D.db.prepare('SELECT name FROM drivers WHERE code=?').get(k); n = d ? (d.name || '') : ''; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:358' }); n = ''; } dc.set(k, n); } return dc.get(k); };
  const unames = new Map();
  const who = (username) => { const k = String(username || ''); if (!k) return null; if (!unames.has(k)) { let r = null; try { r = D.db.prepare('SELECT username,name,role,is_test,party FROM users WHERE username=?').get(k) || null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:360' }); r = null; } unames.set(k, r); } return unames.get(k); };
  const tinfo = (code) => {
    const k = String(code || ''); if (!k) return { head_plate: '', trailer_plate: '' };
    if (!tc.has(k)) {
      let h = '', tp = '';
      try { const t = D.db.prepare('SELECT head_plate,trailer FROM trucks WHERE code=?').get(k); if (t) { h = t.head_plate || ''; if (t.trailer) { const tl = D.db.prepare('SELECT plate FROM trailers WHERE code=?').get(t.trailer); tp = tl ? (tl.plate || '') : ''; } } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:365' });}
      tc.set(k, { head_plate: h, trailer_plate: tp });
    }
    return tc.get(k);
  };
  return (rows || []).map((r) => {
    // 2026-12-15 (قرار main): الطالب في الرد — المخزّن أولاً، وبعده احتياطي من created_by للصفوف القديمة
    const w = who(r.created_by) || {};
    // 2026-12-15 (قرار main): الاسم نضيف من غير شارة الوسم، والوسم في حقل مستقل
    const rawName = String(r.requested_by_name || w.name || w.username || r.created_by || '').trim();
    const rbName = rawName.replace(/^\s*\[[^\]]*\]\s*/, '').trim();
    const staffSide = String(r.side || '') === 'staff';
    const rbType = String(r.requested_by_type || '') || (staffSide ? 'موظف' : (w.role && !['portal', 'driver', 'agent'].includes(String(w.role)) ? 'موظف' : ''));
    return Object.assign({}, r, { party_name: pname(r.from_party), to_party_name: pname(r.to_party), driver_name: dname(r.driver), kind_label: KIND_AR[r.kind] || r.kind || '', head_plate: tinfo(r.truck).head_plate, trailer_plate: tinfo(r.truck).trailer_plate,
      requested_by_name: rbName, requested_by_type: rbType, requested_by_test: require('./db').isTestVal(w.is_test), requested_by: rbName ? (rbName + (rbType ? ' · ' + rbType : '')) : '' });
  });
}
function myLinks(user) {
  ensure();
  const party = user.party || '';
  const out = { owner: [], agent: [], driver: [], requests: [], settlements: [] };
  try { out.owner = D.db.prepare('SELECT * FROM truck_owner_links WHERE owner_party=? ORDER BY id DESC').all(party); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:386' });}
  try { out.agent = D.db.prepare('SELECT * FROM truck_agent_links WHERE agent_party=? ORDER BY id DESC').all(party); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:387' });}
  try {
    const d = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(user.id);
    if (d) out.driver = D.db.prepare('SELECT * FROM driver_links WHERE driver=? ORDER BY id DESC').all(d.code);
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:391' });}
  try { out.requests = enrichRequests(D.db.prepare('SELECT * FROM link_requests WHERE from_party=? OR to_party=? OR created_by=? ORDER BY id DESC LIMIT 100').all(party, party, user.username)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:392' });}
  try { out.settlements = D.db.prepare('SELECT * FROM settlements WHERE owner_party=? OR agent_party=? ORDER BY id DESC LIMIT 100').all(party, party); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:393' });}
  return out;
}



// ---------- تفويض مدير العربية (قرار محمد 2026-12-15) ----------
// المالك هو مدير العربية افتراضيًا؛ يقدر يفوّض واحد للرحلات وواحد للمدفوعات (أو واحد للاتنين).
// التفويض من المالك بس، الشيل فوري، والمفوّض ميقدرش يفوّض غيره.
function ownersOfTruck(truck) {
  const t = truckOf(truck) || {};
  const out = new Set([t.owner1, t.owner2].filter(Boolean));
  try { D.db.prepare("SELECT owner_party FROM truck_owner_links WHERE truck=? AND status='نشط'").all(truck).forEach(r => { if (r.owner_party) out.add(r.owner_party); }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:405' });}
  return [...out];
}
// 2026-12-15 (قرار محمد): مصدر واحد لملكية العربية — جدول الربط (truck_owner_links) + الأعمدة القديمة owner1/owner2.
// كل مسار مالك يمر من هنا: لا مقارنة مباشرة بـowner1/owner2 خارج هاتين الدالتين.
function ownerTruckSet(ownerParty) {
  const p = String(ownerParty || '').trim(); const out = new Set();
  if (!p) return out;
  try { for (const r of D.db.prepare("SELECT truck FROM truck_owner_links WHERE owner_party=? AND status='نشط'").all(p)) if (r && r.truck) out.add(String(r.truck)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:413' });}
  try { for (const r of D.db.prepare('SELECT code FROM trucks WHERE owner1=? OR owner2=?').all(p, p)) if (r && r.code) out.add(String(r.code)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:414' });}
  return out;
}
function ownsTruck(truck, ownerParty) {
  const p = String(ownerParty || '').trim(), k = String(truck || '').trim();
  if (!p || !k) return false;
  try { if (D.db.prepare("SELECT 1 FROM truck_owner_links WHERE truck=? AND owner_party=? AND status='نشط' LIMIT 1").get(k, p)) return true; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:420' });}
  const t = truckOf(k) || {}; return t.owner1 === p || t.owner2 === p;
}
function isOwnerOf(truck, user) {
  if (!user) return false;
  if (['admin', 'executive'].includes(String(user.role || ''))) return true;
  const own = !!user.party && ownersOfTruck(truck).includes(String(user.party));
  // 2026-12-21: warngate — off = نفس السلوك القديم بالحرف.
  const g = require('./warngate').gate('linking_owner', !own, String(truck || ''), { user: user.username || '', party: user.party || '' });
  if (g.ok === false) return false;
  return own || !!g.would_block;
}
// 2026-12-15 (قرار محمد): التفويض باسم المالك فقط — لا سلسلة تفويض، والإزالة فورية.
function isRealOwner(truck, user) { return !!(user && user.party && ownersOfTruck(truck).includes(String(user.party))); }
function driverCodeOf(user) { try { const r = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(user && user.id); return r ? String(r.code) : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:434' }); return null; } }
// المالك مدير افتراضيًا. أي طرف تاني (مالك تاني/وكيل/سواق/أي طرف) بيبقى مدير بنطاق محدد من صف نشط.
function managerScopes(truck, user) {
  if (!user) return [];
  if (isRealOwner(truck, user)) return ['trips', 'payments'];
  const out = new Set();
  try {
    const rows = D.db.prepare("SELECT * FROM truck_manager_links WHERE truck=? AND status='نشط'").all(truck);
    for (const r of rows) {
      const mine = (user.party && r.manager_party && String(r.manager_party) === String(user.party)) || (r.manager_user_id && Number(r.manager_user_id) === Number(user.id));
      if (!mine) continue;
      if (r.scope === 'both') { out.add('trips'); out.add('payments'); } else out.add(r.scope);
    }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:447' });}
  // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): تفويض المالك على العربية (ownerdelegation) بيفتح نفس النطاقين
  try {
    const OD = require('./ownerdelegation');
    if (OD.canOn(user, 'trip_manage', { truck: truck }).ok) out.add('trips');
    if (OD.canOn(user, 'accounts_manager', { truck: truck }).ok || OD.canOn(user, 'settle_full', { truck: truck }).ok) out.add('payments');
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:453' });}
  return [...out];
}
function canManage(truck, user, scope) { return managerScopes(truck, user).includes(scope); }
// فصل المهام: السواق المفوّض مدير مدفوعات ما يعتمدش مدفوعاته هو نفسه — القرار بيروح للمالك.
function canApprovePayment(trip, user, opts) {
  if (!trip) return { ok: false, why: 'لا رحلة' };
  const dc = driverCodeOf(user);
  const self = !!(dc && String(trip.driver || '') === dc);
  // ٣١ ديسمبر ٢٠٢٦: المسار اللي عنده بوابة دور عامة على الفلوس (scope.acctApprove) بيمرر authority:'role' —
  //   ساعتها «لازم أكون مدير مدفوعات على العربية» ملك البوابة، واللي هنا بيفضل فصل المهام: السواق مايعتمدش نفسه.
  const roleAuth = !!(opts && opts.authority === 'role');
  const notMgr = !roleAuth && !canManage(trip.truck, user, 'payments');
  // 2026-12-21: warngate — off = نفس السلوك القديم بالحرف.
  const g = require('./warngate').gate('linking_pay', self || notMgr, String(trip.code || trip.truck || ''), { driver: trip.driver || '', user: (user && user.username) || '', self: self, not_manager: notMgr });
  if (g.ok === false) {
    if (self) return { ok: false, why: 'فصل المهام: السواق ما يعتمدش مدفوعاته هو نفسه — القرار للمالك', code: 'self_approve' };
    return { ok: false, why: 'لست مدير مدفوعات على هذه العربية', code: 'not_manager' };
  }
  return { ok: true, mode: g.mode, would_block: !!g.would_block };
}
// المالك يربط نفسه سائقًا على عربيته من غير موافقة أحد (هو الأصيل). سجل السائق نفسه يُعمل من البوابة.
function selfDriverLink({ truck, user, ip }) {
  ensure();
  if (!truckOf(truck)) throw Object.assign(new Error('العربية غير موجودة'), { status: 404 });
  if (!isRealOwner(truck, user)) throw Object.assign(new Error('الربط الذاتي لمالك العربية بس'), { status: 403 });
  const dc = driverCodeOf(user);
  if (!dc) throw Object.assign(new Error('اعمل سجل سائق من البوابة الأول (وضع السائق) وبعدها اربط نفسك'), { status: 400 });
  const act = D.db.prepare("SELECT * FROM driver_links WHERE truck=? AND status='active'").get(truck);
  if (act && act.driver === dc) return { ok: true, id: act.id, already: true, driver: dc, truck };
  if (act) throw Object.assign(new Error('العربية عليها سواق شغال (' + act.driver + ') — افك الربط الأول'), { status: 409 });
  const at = now();
  const id = Number(D.db.prepare("INSERT INTO driver_links(driver,truck,party,status,note,requested_by,requested_at,decided_by,decided_at) VALUES(?,?,?,'active',?,?,?,?,?)")
    .run(dc, truck, null, 'ربط ذاتي — المالك سايق عربيته', user.username, at, user.username, at).lastInsertRowid);
  logIt({ action: 'driver_self_link', entity: 'driver_links', entity_id: dc + ':' + truck, before: null, after: { driver: dc, truck, status: 'active' }, detail: 'ربط ذاتي للمالك (من غير موافقة)', username: user.username, role: user.role, ip: ip || '-', request_id: 'dsl-' + id });
  return { ok: true, id, driver: dc, truck, status: 'active', at };
}
function grantManager({ truck, manager_party, manager_user_id, manager_name, scope, note, user, ip }) {
  ensure();
  if (!truckOf(truck)) throw Object.assign(new Error('العربية غير موجودة'), { status: 404 });
  // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): المالك أو اللي المالك فوّضه بإدارة العربية كاملة.
  // عضو الفريق اللي على نفس حساب المالك مش «المالك»: isRealOwner بيطابق كود الطرف، فعضو الفريق
  // كان بيطابق كمان — والتفويض هو اللي بيديله الصلاحية.
  const _odTruck = (() => { try { return require('./ownerdelegation').canOn(user, 'truck_manage', { truck: truck }).ok; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:496' }); return false; } })();
  const _member = (() => { try { return (JSON.parse((user && user.perms) || '{}') || {}).member === true; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:497' }); return false; } })();
  if ((_member || !isRealOwner(truck, user)) && !_odTruck) throw Object.assign(new Error('التفويض من مالك العربية أو اللي المالك فوّضه بإدارتها'), { status: 403 });
  const sc = ['trips', 'payments', 'both'].includes(String(scope)) ? String(scope) : 'both';
  if (!manager_party && !manager_user_id) throw Object.assign(new Error('حدد المدير (كود طرف أو حساب)'), { status: 400 });
  const at = now();
  const isT = D.isTestVal((D.db.prepare('SELECT is_test FROM trucks WHERE code=?').get(truck) || {}).is_test) ? 1 : 0;   // IS-TEST-TRUTHINESS: trucks.is_test نص   // صف تجريبي يبقى معرّفًا من داخل الصف (truckOf يرجع من الكومبيوت من غير العمود)
  const id = Number(D.db.prepare(`INSERT INTO truck_manager_links(truck,manager_party,manager_user_id,manager_name,scope,status,granted_by,granted_at,note,created_at,created_by,is_test)
    VALUES(?,?,?,?,?,'نشط',?,?,?,?,?,?)`).run(truck, manager_party || null, manager_user_id || null, String(manager_name || '').slice(0, 80) || null, sc, user.username, at, String(note || '').slice(0, 200), at, user.username, isT).lastInsertRowid);
  logIt({ action: 'truck_manager_grant', entity: 'truck_manager_links', entity_id: String(id), before: null, after: { truck, manager_party: manager_party || null, manager_user_id: manager_user_id || null, scope: sc }, detail: 'تفويض مدير عربية', username: user.username, role: user.role, ip: ip || '-', request_id: 'tml-' + id });
  notifySide('manager', truck, null, manager_party, 'اتفوّضت مدير عربية', 'العربية ' + truck + ' — النطاق: ' + sc, 'You were delegated as truck manager', 'Truck ' + truck + ' — scope: ' + sc);
  return { ok: true, id, truck, scope: sc, status: 'نشط', granted_at: at };
}
function revokeManager({ id, reason, user, ip }) {
  ensure();
  const r = D.db.prepare('SELECT * FROM truck_manager_links WHERE id=?').get(Number(id) || 0);
  if (!r) throw Object.assign(new Error('التفويض غير موجود'), { status: 404 });
  const _member2 = (() => { try { return (JSON.parse((user && user.perms) || '{}') || {}).member === true; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:513' }); return false; } })();
  const _odTruck2 = (() => { try { return require('./ownerdelegation').canOn(user, 'truck_manage', { truck: r.truck }).ok; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:514' }); return false; } })();
  if ((_member2 || !isRealOwner(r.truck, user)) && !_odTruck2) throw Object.assign(new Error('الشيل من مالك العربية أو اللي المالك فوّضه بإدارتها'), { status: 403 });
  if (r.status !== 'نشط') throw Object.assign(new Error('التفويض غير نشط'), { status: 400 });
  const at = now();
  D.db.prepare("UPDATE truck_manager_links SET status='ملغي', revoked_by=?, revoked_at=? WHERE id=?").run(user.username, at, r.id);
  logIt({ action: 'truck_manager_revoke', entity: 'truck_manager_links', entity_id: String(r.id), before: { status: 'نشط', scope: r.scope }, after: { status: 'ملغي' }, detail: String(reason || '').slice(0, 200), username: user.username, role: user.role, ip: ip || '-', request_id: 'tml-' + r.id });
  return { ok: true, id: r.id, status: 'ملغي' };
}

// ---------- تغيير الوكيل (فض الشباك) ----------
function agentChangeRequest({ truck, new_agent, reason, user, ip }) {
  ensure();
  const t = truckOf(truck);
  if (!t) throw Object.assign(new Error('العربية غير موجودة'), { status: 404 });
  const ownerSide = [t.owner1, t.owner2].filter(Boolean);
  // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): عضو الفريق مش المالك — تغيير الوكيل محتاج تفويض «إدارة العربية كاملة».
  const _mem3 = (() => { try { return (JSON.parse((user && user.perms) || '{}') || {}).member === true; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:530' }); return false; } })();
  const _od3 = (() => { try { return require('./ownerdelegation').canOn(user, 'truck_manage', { truck: truck }).ok; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:531' }); return false; } })();
  if ((_mem3 || !ownerSide.includes(user.party)) && !_od3 && !['admin', 'executive'].includes(user.role)) throw Object.assign(new Error('تغيير الوكيل من المالك أو اللي المالك فوّضه بإدارة العربية'), { status: 403 });
  const oldAgent = activeAgentOf(truck);
  if (!oldAgent) throw Object.assign(new Error('العربية غير مربوطة بوكيل حاليًا'), { status: 400 });
  const net = netBetween(ownerSide[0] || user.party || '', oldAgent, truck);
  const at = now();
  const scrId = Number(D.db.prepare(`INSERT INTO supplier_change_requests(truck,old_supplier,new_supplier,reason,status,requested_by,created_at,created_by,settle_required,settle_snapshot)
    VALUES(?,?,?,?,?,?,?,?,?,?)`).run(truck, oldAgent, new_agent, String(reason || '').slice(0, 300), 'قيد المراجعة', user.username, at, user.username, net.amount !== 0 ? 1 : 0, JSON.stringify(net)).lastInsertRowid);
  const code = nextCode('link_requests', 'LK');
  const rid = 'agentchg-' + scrId;
  const lrId = Number(D.db.prepare(`INSERT INTO link_requests(code,kind,truck,from_party,to_party,side,status,reason,created_at,created_by,request_id,link_table,link_id,requested_by_name,requested_by_type)
    VALUES(?,?,?,?,?,?,'مطلوب',?,?,?,?,'supplier_change_requests',?,?,?)`).run(code, 'agent_change', truck, oldAgent, new_agent, 'owner', String(reason || '').slice(0, 300), at, user.username, rid, scrId, String((user.name || user.username) || '').trim().slice(0, 120), requesterType('agent_change', truck, null, user)).lastInsertRowid);
  logIt({ action: 'agent_change_request', entity: 'supplier_change_requests', entity_id: String(scrId), before: { agent: oldAgent }, after: { new_agent, net: net.amount, settle_required: net.amount !== 0 }, detail: 'طلب تغيير وكيل', username: user.username, role: user.role, ip: ip || '-', request_id: rid });
  notifySide('agent_change', truck, null, oldAgent, 'طلب تغيير وكيل', 'العربية ' + truck + ': طلب تغيير الوكيل. لازم تفضل الشباك.', 'Agent change request', 'Truck ' + truck + ': agent change requested — keep the link window open.');
  return { ok: true, id: scrId, request_id: lrId, code, net: net.amount, settle_required: net.amount !== 0, status: 'قيد المراجعة' };
}

function agentChangeDecide({ id, ok, note, user, ip }) {
  ensure();
  const r = D.db.prepare('SELECT * FROM supplier_change_requests WHERE id=?').get(Number(id) || 0);
  if (!r) throw Object.assign(new Error('الطلب غير موجود'), { status: 404 });
  if (r.status !== 'قيد المراجعة') throw Object.assign(new Error('الطلب غير مفتوح'), { status: 400 });
  if (String(user.party || '') !== String(r.old_supplier || '') && !['admin', 'executive'].includes(user.role)) throw Object.assign(new Error('القرار للوكيل الحالي بس'), { status: 403 });
  const net = netBetween(String(r.truck || ''), String(r.old_supplier || ''), r.truck);
  const snap = (() => { try { return JSON.parse(r.settle_snapshot || '{}'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:555' }); return {}; } })();
  const amount = Number(net.amount) || 0;
  const signed = D.db.prepare("SELECT status FROM settlements WHERE agent_change_id=? ORDER BY id DESC LIMIT 1").get(r.id);
  if (ok && amount !== 0 && (!signed || signed.status !== 'مخالصة')) {
    throw Object.assign(new Error('مستحقات مفتوحة (' + amount + ' ج.م) — مينفعش التحويل قبل سداد مسجّل أو مخالصة بزرين'), { status: 409, extra: { amount, currency: 'EGP' } });
  }
  const at = now();
  const status = ok ? 'موافق عليه' : 'مرفوض';
  if (ok) {
    // 2026-12-15: القرار يحدّث الجدولين (truck_agent_links و truck_agents) و trucks.supplier في معاملة واحدة. أي فشل = رجوع كامل والطلب يبقى «قيد المراجعة»،
    // وما بقاش فيه try/catch بيبلع الخطأ ويسيب الجدولين مختلفين. المخالصة لازم تكون على نفس الطلب وموقّعة من الطرفين فعلًا.
    const stl = D.db.prepare("SELECT * FROM settlements WHERE agent_change_id=? ORDER BY id DESC LIMIT 1").get(r.id);
    if (amount !== 0) {
      const sg = stl ? D.db.prepare('SELECT side FROM settlement_signs WHERE settlement=?').all(stl.id).map((x) => x.side) : [];
      if (!stl || String(stl.truck) !== String(r.truck) || String(stl.agent_party) !== String(r.old_supplier) || !sg.includes('owner') || !sg.includes('agent') || !stl.owner_signed_by || !stl.agent_signed_by) {
        throw Object.assign(new Error('المخالصة غير مطابقة للطلب أو ناقصة توقيع أحد الطرفين (العربية والوكيل الحالي وتوقيعين: المالك والوكيل)'), { status: 409, extra: { amount, settlement: stl ? stl.code : null } });
      }
    }
    const t0 = truckOf(r.truck); const ownerParty = (t0 && (t0.owner1 || t0.owner2)) || '';
    D.tx(() => {
      D.db.prepare("UPDATE truck_agent_links SET status='منتهي', ended_by=?, ended_at=?, end_reason=? WHERE truck=? AND status IN ('نشط','active','مطلوب','pending')").run(user.username, at, 'تغيير وكيل #' + r.id, r.truck);
      D.db.prepare("INSERT INTO truck_agent_links(truck,agent_party,kind,status,requested_by_side,requested_by_user,requested_at,decided_by_user,decided_at,created_at,created_by,is_test) VALUES(?,?,?,'نشط','owner',?,?,?,?,?,?,?)").run(r.truck, r.new_supplier, 'ملك غيره', r.requested_by, at, user.username, at, at, user.username, (t0 && t0.is_test) ? 1 : 0);
      D.db.prepare("UPDATE truck_agents SET status='ended', decided_at=? WHERE truck=? AND status IN ('active','pending')").run(at, r.truck);
      D.db.prepare("INSERT INTO truck_agents(truck,agent,party,status,created_at,decided_at) VALUES(?,?,?,'active',?,?)").run(r.truck, r.new_supplier, ownerParty, at, at);
      D.update('trucks', r.truck, { supplier: r.new_supplier }, user.username);
    });
  }
  D.db.prepare('UPDATE supplier_change_requests SET status=?, decided_by=?, decided_at=?, settled_at=? WHERE id=?').run(status, user.username, at, ok ? at : null, r.id);
  try { D.db.prepare("UPDATE link_requests SET status=?, decided_by=?, decided_at=?, decision_note=? WHERE link_table='supplier_change_requests' AND link_id=?").run(ok ? 'مقبول' : 'مرفوض', user.username, at, String(note || '').slice(0, 300), r.id); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:583' });}
  logIt({ action: ok ? 'agent_change_accept' : 'agent_change_reject', entity: 'supplier_change_requests', entity_id: String(r.id), before: { status: 'قيد المراجعة', agent: r.old_supplier }, after: { status, new_agent: r.new_supplier, net: amount }, detail: 'قرار فض الشباك', username: user.username, role: user.role, ip: ip || '-', request_id: 'agentchg-' + r.id });
  notifySide('agent_change', r.truck, null, r.requested_by, ok ? 'تم تغيير الوكيل' : 'رفض تغيير الوكيل', 'العربية ' + r.truck + ' — ' + status, ok ? 'Agent changed' : 'Agent change rejected', 'Truck ' + r.truck + ' — ' + (ok ? 'changed' : 'rejected'));
  return { ok: true, id: r.id, status, net: amount };
}

// ---------- المخالصة بزرين ----------
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): «يصفي تصفية كاملة» — عضو الفريق محتاج تفويض settle_full،
// وصاحب الحساب مش محتاج. التفويض «مرة واحدة» بيتستهلك عند أول تصفية.
function settleGate(user, truck, ref) {
  let p = {}; try { p = JSON.parse((user && user.perms) || '{}') || {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:593' }); p = {}; }
  if (!user || p.member !== true) return;
  require('./ownerdelegation').need(user, 'settle_full', { truck: truck, consume: true }, ref);
}

function createSettlement({ truck, agent_change_id, amount, currency, note, user, ip }) {
  ensure();
  settleGate(user, truck, 'settlement:' + String(truck || ''));
  const t = truckOf(truck);
  if (!t) throw Object.assign(new Error('العربية غير موجودة'), { status: 404 });
  const owner = t.owner1 || t.owner2 || '';
  const agent = activeAgentOf(truck);
  if (agent_change_id) {
    // 2026-12-15: المخالصة المربوطة بطلب تغيير يجب أن تبقى على نفس العربية ونفس الوكيل الحالي والطلب لا يزال مفتوحًا
    const _r = D.db.prepare('SELECT * FROM supplier_change_requests WHERE id=?').get(Number(agent_change_id) || 0);
    if (!_r || String(_r.truck) !== String(truck) || String(_r.old_supplier) !== String(agent) || _r.status !== 'قيد المراجعة') throw Object.assign(new Error('طلب تغيير الوكيل غير مطابق للعربية والوكيل الحالي أو غير مفتوح'), { status: 409 });
  }
  if (!agent) throw Object.assign(new Error('العربية غير مربوطة بوكيل مفعّل — اربط وكيلًا أولًا أو حدّد الوكيل'), { status: 400 });
  const net = netBetween(owner, agent, truck);
  if (net.mixed && (amount == null || amount === '')) throw Object.assign(new Error('المستحقات بأكتر من عملة — حدد العملة والمبلغ'), { status: 409, extra: { by_currency: net.by_currency } });
  const amt = amount != null && amount !== '' ? Number(amount) : net.amount;
  if (!isFinite(amt)) throw Object.assign(new Error('المبلغ غير صالح'), { status: 400 });
  const code = nextCode('settlements', 'ST');
  const at = now();
  const id = Number(D.db.prepare(`INSERT INTO settlements(code,truck,owner_party,agent_party,amount,currency,status,net_snapshot,agent_change_id,note,created_at,created_by)
    VALUES(?,?,?,?,?,?,'بانتظار الطرفين',?,?,?,?,?)`).run(code, truck, owner, agent, amt, (net.mixed ? String(currency || 'EGP') : (net.currency || 'EGP')), JSON.stringify(net), agent_change_id || null, String(note || '').slice(0, 300), at, user.username).lastInsertRowid);
  if (agent_change_id) { try { D.db.prepare('UPDATE supplier_change_requests SET settle_id=?, settle_required=1 WHERE id=?').run(id, agent_change_id); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:619' });} }
  logIt({ action: 'settlement_create', entity: 'settlements', entity_id: String(id), before: null, after: { code, truck, owner, agent, amount: amt, currency: net.currency }, detail: 'إنشاء مخالصة', username: user.username, role: user.role, ip: ip || '-', request_id: 'stl-' + id });
  notifySide('settlement', truck, null, agent, 'مخالصة بانتظار توقيعك', 'مخالصة ' + code + ' بمبلغ ' + amt + ' — محتاجة ضغطتك.', 'Settlement awaiting your signature', 'Settlement ' + code + ' for ' + amt + ' — needs your signature.');
  return { ok: true, id, code, amount: amt, currency: net.currency, status: 'بانتظار الطرفين', status_i18n: settleI18n('بانتظار الطرفين') };
}

function signSettlement({ id, side, note, user, ip }) {
  ensure();
  const s = D.db.prepare('SELECT * FROM settlements WHERE id=?').get(Number(id) || 0);
  if (!s) throw Object.assign(new Error('المخالصة غير موجودة'), { status: 404 });
  settleGate(user, s.truck, 'settlement-sign:' + String(s.code || s.id));
  if (s.status === 'مخالصة') throw Object.assign(new Error('المخالصة موقّعة من الطرفين بالفعل'), { status: 400 });
  // 2026-12-15: صفة الموقّع من حسابه هو (طرف المالك أو طرف الوكيل). الجانب في الطلب (side) كان بيسمح لأي حساب يوقّع باسم طرف، فبقى للأدمن والمدير التنفيذي بس.
  const _adm = ['admin', 'executive'].includes(user.role);
  const mySide = String(user.party || '') === String(s.owner_party) ? 'owner' : (String(user.party || '') === String(s.agent_party) ? 'agent' : (_adm && (side === 'owner' || side === 'agent') ? side : null));
  if (!mySide) throw Object.assign(new Error('أنت لست طرفًا في هذه المخالصة'), { status: 403 });
  if (D.db.prepare('SELECT 1 FROM settlement_signs WHERE settlement=? AND side=?').get(s.id, mySide)) throw Object.assign(new Error('هذا الجانب وقّع بالفعل'), { status: 409 });
  const at = now();
  D.db.prepare('INSERT INTO settlement_signs(settlement,side,user_id,username,at,amount,ip,note) VALUES(?,?,?,?,?,?,?,?)').run(s.id, mySide, user.id, user.username, at, s.amount, ip || null, String(note || '').slice(0, 200));
  const cols = mySide === 'owner' ? ['owner_signed_by', 'owner_signed_at'] : ['agent_signed_by', 'agent_signed_at'];
  D.db.prepare(`UPDATE settlements SET ${cols[0]}=?, ${cols[1]}=? WHERE id=?`).run(user.username, at, s.id);
  const after = D.db.prepare('SELECT * FROM settlements WHERE id=?').get(s.id);
  const done = !!(after.owner_signed_by && after.agent_signed_by);
  if (done) D.db.prepare("UPDATE settlements SET status='مخالصة' WHERE id=?").run(s.id);
  logIt({ action: 'settlement_sign', entity: 'settlements', entity_id: String(s.id), before: { owner_signed_by: s.owner_signed_by, agent_signed_by: s.agent_signed_by }, after: { owner_signed_by: after.owner_signed_by, agent_signed_by: after.agent_signed_by, status: done ? 'مخالصة' : s.status }, detail: 'ضغطة ' + mySide + ' بمبلغ ' + s.amount, username: user.username, role: user.role, ip: ip || '-', request_id: 'stl-' + s.id });
  return { ok: true, id: s.id, side: mySide, status: done ? 'مخالصة' : 'بانتظار الطرفين', status_i18n: settleI18n(done ? 'مخالصة' : 'بانتظار الطرفين'), owner_signed_by: after.owner_signed_by, agent_signed_by: after.agent_signed_by };
}

// ---------- المستندات ----------
function linkDoc({ doc_id, subject_type, subject_code, kind, user }) {
  ensure();
  const d = D.db.prepare('SELECT id,code,name FROM documents WHERE id=?').get(Number(doc_id) || 0);
  if (!d) throw Object.assign(new Error('المستند غير موجود'), { status: 404 });
  if (!['truck', 'driver', 'party'].includes(String(subject_type))) throw Object.assign(new Error('نوع الموضوع غير معروف'), { status: 400 });
  const id = Number(D.db.prepare('INSERT INTO doc_links(doc_id,subject_type,subject_code,kind,visible_to,created_at,created_by) VALUES(?,?,?,?,?,?,?)').run(d.id, subject_type, String(subject_code), String(kind || '').slice(0, 40), 'all_linked', now(), user.username).lastInsertRowid);
  logIt({ action: 'doc_link', entity: 'doc_links', entity_id: String(id), before: null, after: { doc: d.code, subject_type, subject_code, kind }, detail: 'ربط مستند', username: user.username, role: user.role, ip: '-', request_id: 'doclink-' + id });
  return { ok: true, id, doc: d.code };
}

function docsOf(subject_type, subject_code) {
  ensure();
  try {
    return D.db.prepare(`SELECT dl.id AS link_id, dl.kind AS doc_kind, d.id, d.code, d.name, d.mime, d.size, d.section, d.uploaded_at
      FROM doc_links dl JOIN documents d ON d.id = dl.doc_id
      WHERE dl.subject_type=? AND dl.subject_code=? AND COALESCE(d.deleted_at,'')='' ORDER BY dl.id DESC`).all(subject_type, subject_code);
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:664' }); return []; }
}


// كل شيء للموظف/الإدارة في شاشة واحدة
function allLinks() {
  ensure();
  const q = (sql) => { try { return D.db.prepare(sql).all(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:671' }); return []; } };
  return {
    owner_links: q('SELECT * FROM truck_owner_links ORDER BY id DESC LIMIT 500'),
    agent_links: q('SELECT * FROM truck_agent_links ORDER BY id DESC LIMIT 500'),
    driver_links: q("SELECT * FROM driver_links ORDER BY id DESC LIMIT 500"),
    requests: enrichRequests(q('SELECT * FROM link_requests ORDER BY id DESC LIMIT 200')),
    settlements: q('SELECT * FROM settlements ORDER BY id DESC LIMIT 200'),
    signs: q('SELECT * FROM settlement_signs ORDER BY id DESC LIMIT 500'),
    agent_changes: q('SELECT * FROM supplier_change_requests ORDER BY id DESC LIMIT 200'),
    manager_links: q('SELECT * FROM truck_manager_links ORDER BY id DESC LIMIT 500')
  };
}

async function route({ req, res, p, method, send, readBody, bad, forbid, nf, HttpErr, u, ip }) {
  if (p[0] !== 'links') return false;
  ensure();
  if (!u) throw new HttpErr(401, 'سجّل الدخول الأول.');
  const body = async (n) => (await readBody(req, n || 8192)) || {};
  const staff = !['portal', 'driver', 'agent', 'applicant'].includes(String(u.role || ''));

  if (method === 'GET' && !p[1]) return send(res, 200, { ok: true, links: myLinks(u) }), true;
  if (method === 'GET' && p[1] === 'all') {
    if (['portal', 'driver', 'agent'].includes(String(u.role || ''))) throw forbid('الشاشة الكاملة للموظفين');
    return send(res, 200, { ok: true, data: allLinks() }), true;
  }

  if (method === 'POST' && p[1] === 'request') {
    const b = await body();
    if (!b.kind) throw bad('حدد نوع الربط');
    const r = requestLink({ kind: b.kind, truck: b.truck, driver: b.driver, to_party: b.to_party || u.party, side: b.side || (staff ? 'staff' : 'party'), note: b.note, user: u, ip });
    return send(res, 200, r), true;
  }
  if (method === 'POST' && p[1] === 'decide') {
    const b = await body();
    return send(res, 200, decideLink({ id: b.id, ok: b.ok === true, note: b.note, user: u, ip })), true;
  }
  if (method === 'POST' && p[1] === 'end') {
    const b = await body();
    return send(res, 200, endLink({ linkTable: b.link_table, id: b.id, reason: b.reason, user: u, ip })), true;
  }
  if (method === 'GET' && p[1] === 'can') {   // صلاحياتي على الشاحنة: مالك؟ مدير رحلات؟ مدير مدفوعات؟
    const qs = new URLSearchParams(String(req.url || '').split('?')[1] || '');
    const truck = String(qs.get('truck') || '').trim();
    if (!truck) throw Object.assign(new Error('حدد العربية'), { status: 400 });
    const scopes = managerScopes(truck, u);
    return send(res, 200, { truck, owner: isRealOwner(truck, u), manager: scopes.length > 0, scopes, driver_code: driverCodeOf(u) }), true;
  }
  if (method === 'POST' && p[1] === 'driver' && p[2] === 'self') {
    const b = await readBody(req);
    return send(res, 200, selfDriverLink({ truck: String(b.truck || '').trim(), user: u, ip })), true;
  }
  if (method === 'POST' && p[1] === 'managers' && p[2] === 'grant') {
    const b = await body();
    if (!b.truck) throw bad('حدد العربية');
    return send(res, 200, grantManager({ truck: b.truck, manager_party: b.manager_party, manager_user_id: b.manager_user_id, manager_name: b.manager_name, scope: b.scope, note: b.note, user: u, ip })), true;
  }
  if (method === 'POST' && p[1] === 'managers' && p[2] === 'revoke') {
    const b = await body();
    return send(res, 200, revokeManager({ id: b.id, reason: b.reason, user: u, ip })), true;
  }
  if (method === 'POST' && p[1] === 'agent-change' && p[2] === 'request') {
    const b = await body();
    if (!b.truck || !b.new_agent) throw bad('حدد العربية والوكيل الجديد');
    return send(res, 200, agentChangeRequest({ truck: b.truck, new_agent: b.new_agent, reason: b.reason, user: u, ip })), true;
  }
  if (method === 'POST' && p[1] === 'agent-change' && p[2] === 'decide') {
    const b = await body();
    return send(res, 200, agentChangeDecide({ id: b.id, ok: b.ok === true, note: b.note, user: u, ip })), true;
  }
  if (method === 'POST' && p[1] === 'settlement' && !p[2]) {
    const b = await body();
    if (!b.truck) throw bad('حدد العربية');
    return send(res, 200, createSettlement({ truck: b.truck, agent_change_id: b.agent_change_id, amount: b.amount, currency: b.currency, note: b.note, user: u, ip })), true;
  }
  if (method === 'POST' && p[1] === 'settlement' && p[2] === 'sign') {
    const b = await body();
    return send(res, 200, signSettlement({ id: b.id, side: b.side, note: b.note, user: u, ip })), true;
  }
  if (method === 'POST' && p[1] === 'docs') {
    const b = await body();
    return send(res, 200, linkDoc({ doc_id: b.doc_id, subject_type: b.subject_type, subject_code: b.subject_code, kind: b.kind, user: u })), true;
  }
  if (method === 'GET' && p[1] === 'docs') {
    const url3 = new URL(req.url, 'https://x');
    return send(res, 200, { ok: true, docs: docsOf(url3.searchParams.get('subject_type') || 'truck', url3.searchParams.get('subject_code') || '') }), true;
  }
  if (method === 'GET' && p[1] === 'net') {
    const url2 = new URL(req.url, 'https://x');
    const owner = url2.searchParams.get('owner') || u.party || '';
    const agent = url2.searchParams.get('agent') || '';
    const truck = url2.searchParams.get('truck') || '';
    if (!agent) throw bad('حدد الطرف التاني');
    // 2026-12-19 (مراجعة أمنية — بند ١٣): كان أي حساب داخل يقرا حركة حساب أي طرفين.
    //   المسموح: الطرفان نفسيهما، مالك العربية، أو المالية/الإدارة.
    { const _p = String(u.party || '');
      const _partySide = !!_p && (_p === String(owner) || _p === String(agent));
      const _fin = ['admin', 'executive', 'accountant', 'acc_mgr', 'fin_mgr'].includes(String(u.role || ''));
      const _tOwner = !!truck && isRealOwner(truck, u);
      if (!_partySide && !_fin && !_tOwner) { try { D.audit(u.username, 'link_net_denied', 'parties', String(owner) + '|' + String(agent), { truck: truck || null, ip: ip || '-' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'linking.js:769' });} throw forbid('حركة الحساب بين طرفين لطرفيها أو مالك العربية أو المالية بس'); } }
    return send(res, 200, { ok: true, owner, agent, truck, net: netBetween(owner, agent, truck) }), true;
  }
  throw bad('مسار غير معروف.');
}

module.exports = { enrichRequests, activeAgentOf, agentOwners, route, ensure, netBetween, requestLink, decideLink, endLink, myLinks, allLinks, agentChangeRequest, agentChangeDecide, createSettlement, signSettlement, linkDoc, docsOf, grantManager, revokeManager, ownersOfTruck, ownerTruckSet, ownsTruck, isOwnerOf, isRealOwner, managerScopes, canManage, canApprovePayment, selfDriverLink, driverCodeOf };

