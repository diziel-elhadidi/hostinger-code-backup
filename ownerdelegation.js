'use strict';
/* ============================================================================
   ownerdelegation.js — تفويض المالك لصلاحياته على فريقه (قرار محمد ٢٨ ديسمبر ٢٠٢٦)
   ----------------------------------------------------------------------------
   نص القرار (تليجرام 281786750، ٢٨ ديسمبر ٢٠٢٦ ٢:٥٥ ص):
     • «مالك العربية هوا صاحب حساب العربية طبعا» — مفيش حالة «مالك عربية مش صاحب الحساب».
     • «المالك يحدد مدير العمليات ومدير للحسابات ويقدر يوزعهم علي الفريق
        ويقدر يعمل مره واحده او دائم»
     • «وفي الفلوس يقدر يخلي السواق يستلم عهده أو يصفي تصفية كاملة
        ويدير رحلة أو يدير العربية كاملة يوزع صلاحيات من عنده»

   القواعد اللي الملف ده بينفذها:
     ١) التفويض بيتعمل من المالك (صاحب الحساب) أو من عضو عنده «إدارة الفريق» —
        وبحدود صلاحياته هو بس: مفيش تفويض بيتعدى صلاحيات اللي فوّض.
     ٢) كل تفويض ليه نطاق: الحساب كله · عربية بعينها · رحلة بعينها.
     ٣) كل تفويض إما «مرة واحدة» (بينتهي بعد أول استخدام) أو «دائم».
     ٤) مفيش تفويض بيفتح صلاحية على حساب تاني — النطاق هو حساب المالك.
     ٥) كل منح/سحب/استخدام بيتكتب في org_actions وفي audit العام.

   الجدول owner_delegations هو المصدر الوحيد للتفويضات دي. partyroles/orgteam
   بياخدوا منها المفاتيح الفعلية، ومش بيعملوا حساب تاني من عندهم.
   ============================================================================ */
const D = require('./db');

const TABLE = 'owner_delegations';
const SCOPES = ['account', 'truck', 'trip'];
const MODES = ['once', 'permanent'];
const STATES = { active: 'ساري', used: 'اتستخدم', revoked: 'مسحوب', expired: 'منتهي', review: 'محتاج مراجعة' };
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): التفويض «الدائم» بيتعرض على المالك كل ٩٠ يوم.
// بعد ٩٠ يوم بيبقى «محتاج مراجعة» ومابيبقاش فعّال غير لما المالك يجدده — مش بيمتد لوحده.
const REVIEW_DAYS = 90;

/* ---- كتالوج التفويضات: مفتاح التفويض ← المفاتيح اللي بيفتحها + النطاقات المسموحة ----
   grants: المفاتيح اللي بتتقرا بعد كده في partyroles/orgteam/portal/opsaccept/linking/custodyflow.
   المفاتيح القديمة (request · approve_shipment · accounts · accountant · finance_read · fleet)
   موجودة أصلًا؛ والمفاتيح الجديدة (team_manage · trip_manage · truck_manage · custody_receive ·
   settle_full) بتتقرا من هنا بس، ومحدش بيحسبها لوحده. */
const CATALOG = {
  team_manage: { ar: 'إدارة الفريق', en: 'Manage team', money: false, grants: ['team_manage'], scopes: ['account'] },
  ops_manager: { ar: 'مدير العمليات', en: 'Operations manager', money: false, grants: ['approve_shipment', 'request', 'trip_manage'], scopes: ['account', 'truck'] },
  accounts_manager: { ar: 'مدير الحسابات', en: 'Accounts manager', money: true, grants: ['accounts', 'accountant', 'finance_read', 'settle_full'], scopes: ['account', 'truck'] },
  custody_receive: { ar: 'استلام عهدة', en: 'Receive custody', money: true, grants: ['custody_receive'], scopes: ['account', 'truck', 'trip'] },
  settle_full: { ar: 'تصفية كاملة', en: 'Full settlement', money: true, grants: ['settle_full'], scopes: ['account', 'truck'] },
  trip_manage: { ar: 'إدارة رحلة', en: 'Manage trip', money: false, grants: ['trip_manage', 'approve_shipment'], scopes: ['truck', 'trip'] },
  truck_manage: { ar: 'إدارة العربية كاملة', en: 'Manage the whole truck', money: false, grants: ['fleet', 'truck_manage'], scopes: ['truck'] },
};
const PERMS = Object.keys(CATALOG);
// كل المفاتيح اللي ممكن تطلع من التفويض — دي اللي بتتضاف فوق مفاتيح الدور
const ALL_KEYS = (() => { const s = new Set(); for (const k of PERMS) for (const g of CATALOG[k].grants) s.add(g); return [...s]; })();

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS ${TABLE} (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    party TEXT NOT NULL,
    delegate_username TEXT NOT NULL,
    delegate_user INTEGER,
    delegate_name TEXT,
    perm TEXT NOT NULL,
    scope TEXT NOT NULL DEFAULT 'account',
    scope_code TEXT,
    mode TEXT NOT NULL DEFAULT 'permanent',
    state TEXT NOT NULL DEFAULT 'active',
    granted_by TEXT NOT NULL,
    granted_at TEXT NOT NULL,
    expires_at TEXT,
    used_at TEXT,
    used_ref TEXT,
    revoked_by TEXT,
    revoked_at TEXT,
    note TEXT
  )`);
  // عمود المراجعة (٩٠ يوم للدائم) — يتضاف على قاعدة قديمة كمان، مش بس على الجديدة
  try {
    const cols = new Set(D.db.prepare('PRAGMA table_info(' + TABLE + ')').all().map((c) => c.name));
    if (!cols.has('review_due_at')) D.db.exec('ALTER TABLE ' + TABLE + ' ADD COLUMN review_due_at TEXT');
  } catch (e) { /* الجدول لسه بيتعمل */ }
  D.db.exec(`CREATE INDEX IF NOT EXISTS od_party_user ON ${TABLE}(party, delegate_username, state)`);
  D.db.exec(`CREATE INDEX IF NOT EXISTS od_user ON ${TABLE}(delegate_username, state)`);
}
try { ensure(); } catch (e) { console.error('ownerdelegation ensure: ' + (e && e.message)); }

const now = () => (typeof D.now === 'function' ? D.now() : new Date().toISOString());
const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
const rawPerms = (u) => { let p = {}; try { p = JSON.parse((u && u.perms) || '{}') || {}; } catch (e) { p = {}; } return p; };

function audit(u, action, row, detail) {
  const who = str((u && u.username) || 'system', 60);
  try { D.audit(who, 'owner_' + action, TABLE, String((row && row.id) || (row && row.party) || ''), detail || {}); } catch (e) {}
}

/* ---------------- الصلاحيات الفعلية للمستخدم ----------------
   مفاتيح الدور من partyroles (بيحترم member = منح صريح بس) + مفاتيح التفويض السارية.
   نفس الدالة اللي orgteam.keysForAccount وportal.context بيعتمدوا عليها. */
function partyKeys(u) {
  try {
    const PR = require('./partyroles');
    const role = PR.roleOfUser(u);
    const p = PR.permsFor(role, rawPerms(u));
    return { role: role, perms: p };
  } catch (e) { return { role: null, perms: {} }; }
}

function sweep() {
  // مرة واحدة: اللي عدّى تاريخه يبقى منتهي. الدائم (expires_at فاضي) ما بينتهيش بالوقت.
  try {
    D.db.prepare(`UPDATE ${TABLE} SET state='expired' WHERE state='active' AND expires_at IS NOT NULL AND expires_at<=?`).run(now());
  } catch (e) {}
  // الدائم اللي عدّى ٩٠ يوم من آخر منح/تجديد: «محتاج مراجعة» — بيقف لحد ما المالك يجدده
  try {
    D.db.prepare(`UPDATE ${TABLE} SET state='review' WHERE state='active' AND mode='permanent' AND review_due_at IS NOT NULL AND review_due_at<=?`).run(now());
  } catch (e) {}
}

function activeRows(q) {
  ensure(); sweep();
  const where = ["state='active'"];
  const args = [];
  if (q && q.party) { where.push('party=?'); args.push(str(q.party, 40)); }
  if (q && q.username) { where.push('delegate_username=?'); args.push(String(q.username).toLowerCase()); }
  if (q && q.perm) { where.push('perm=?'); args.push(str(q.perm, 40)); }
  if (q && q.scope) { where.push('scope=?'); args.push(str(q.scope, 12)); }
  if (q && q.scopeCode !== undefined) {
    if (q.scopeCode === null) where.push('COALESCE(scope_code,\'\')=\'\'');
    else { where.push('UPPER(COALESCE(scope_code,\'\'))=UPPER(?)'); args.push(str(q.scopeCode, 60)); }
  }
  try { return D.db.prepare(`SELECT * FROM ${TABLE} WHERE ${where.join(' AND ')} ORDER BY id`).all(...args); }
  catch (e) { return []; }
}

// المفاتيح الممنوحة لعضو على مستوى الحساب (بتتضاف على مفاتيح دوره)
function accountKeys(u) {
  if (!u || !u.username) return [];
  const out = new Set();
  for (const r of activeRows({ username: u.username, scope: 'account' })) {
    const c = CATALOG[r.perm]; if (!c) continue;
    for (const g of c.grants) out.add(g);
  }
  return [...out];
}

// كل مفاتيح التفويض لأي نطاق (للعرض والدمج العام — النطاق بيتحقق في canOn)
function allKeys(u) {
  if (!u || !u.username) return [];
  const out = new Set();
  for (const r of activeRows({ username: u.username })) {
    const c = CATALOG[r.perm]; if (!c) continue;
    for (const g of c.grants) out.add(g);
  }
  return [...out];
}

/* ---------------- التحقق من حدود المفوِّض ----------------
   المالك (صاحب الحساب) بيملك صلاحيات حسابه كلها. العضو بيملك مفاتيحه + اللي اتفوّض له.
   التفويض ما يتعداش اللي المفوِّض نفسه قادر يعمله. */
function isPrincipal(u, party) {
  try {
    if (!u || String(u.party || '') !== String(party || '')) return false;
    const p = partyKeys(u).perms;
    if (p.owner === true) return true;                       // صاحب الحساب
    const OT = require('./orgteam');
    if (OT.isPrincipal(u)) return true;                      // أدوار إدارية داخلية
    return false;
  } catch (e) { return false; }
}

function delegatorKeys(u, party) {
  const { perms } = partyKeys(u);
  const set = new Set(Object.keys(perms).filter((k) => perms[k] === true));
  for (const k of allKeys(u)) set.add(k);
  if (isPrincipal(u, party)) {
    // صاحب الحساب: كل مفاتيح الكتالوج اللي دوره بيسمح بها.
    // القاعدة من partyroles: صاحب الحساب مش محدود بـmember، لكن المصفوفة بتمنع مفاتيح مش من دوره.
    for (const k of ALL_KEYS) {
      if (k === 'team_manage' || k === 'trip_manage' || k === 'truck_manage' || k === 'custody_receive' || k === 'settle_full') { set.add(k); continue; }
      if (perms[k] === true) set.add(k);
    }
    // الأسطول والفلوس: صاحب الحساب بيدير عربيته وفلوسه — دي حدود دوره نفسه مش منح عضو.
    if (perms.owner === true) { set.add('fleet'); set.add('accounts'); set.add('accountant'); set.add('finance_read'); }
  }
  return set;
}

function partyOwnsTruck(party, truck) {
  const p = str(party, 40), t = str(truck, 40).toUpperCase();
  if (!p || !t) return false;
  try {
    const r = D.db.prepare('SELECT owner1, owner2, supplier FROM trucks WHERE UPPER(code)=?').get(t);
    if (r && [r.owner1, r.owner2, r.supplier].map((x) => String(x || '')).indexOf(p) >= 0) return true;
  } catch (e) {}
  try {
    if (D.db.prepare("SELECT 1 AS x FROM truck_owner_links WHERE UPPER(truck)=? AND owner_party=? AND status='نشط'").get(t, p)) return true;
  } catch (e) {}
  return false;
}

function tripOnTruck(truck, trip) {
  if (!truck || !trip) return false;
  try {
    const o = D.db.prepare('SELECT truck FROM operations WHERE code=?').get(str(trip, 60).toUpperCase());
    return !!(o && String(o.truck || '').toUpperCase() === str(truck, 40).toUpperCase());
  } catch (e) { return false; }
}

function truckOfTrip(trip) {
  try { const o = D.db.prepare('SELECT truck FROM operations WHERE code=?').get(str(trip, 60).toUpperCase()); return o ? String(o.truck || '') : ''; }
  catch (e) { return ''; }
}

// الهدف لازم يكون من رجالة المالك: عضو فريق على نفس الحساب، أو سواق مربوط بعربية النطاق
function targetAllowed(party, target, scope, scopeCode) {
  if (!target) return { ok: false, why: 'مفيش حساب بالاسم ده' };
  if (!target.active) return { ok: false, why: 'الحساب موقوف — مش ينفع يتفوّض' };
  if (String(target.party || '') === String(party || '')) return { ok: true, kind: 'team' };
  if (String(target.role || '') === 'driver') {
    const truck = scope === 'trip' ? truckOfTrip(scopeCode) : (scope === 'truck' ? scopeCode : '');
    if (!truck) return { ok: false, why: 'تفويض السواق لازم يكون على عربية أو رحلة بعينها' };
    let code = '';
    try { const d = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(Number(target.id)); code = d ? String(d.code || '') : ''; } catch (e) { code = ''; }
    if (!code) return { ok: false, why: 'الحساب ده مش سجل سواق' };
    if (!partyOwnsTruck(party, truck)) return { ok: false, why: 'العربية مش على حسابك' };
    const onTruck = (() => {
      try { if (D.db.prepare("SELECT 1 AS x FROM truck_manager_links WHERE UPPER(truck)=? AND status='نشط' AND (manager_user_id=? OR manager_party=?)").get(str(truck, 40).toUpperCase(), Number(target.id), String(target.party || ''))) return true; } catch (e) {}
      try { if (D.db.prepare("SELECT 1 AS x FROM operations WHERE UPPER(truck)=? AND driver=?").get(str(truck, 40).toUpperCase(), code)) return true; } catch (e) {}
      try { if (D.db.prepare("SELECT 1 AS x FROM drivers WHERE code=? AND (supplier=? OR agent=?)").get(code, String(party), String(party))) return true; } catch (e) {}
      return false;
    })();
    if (!onTruck) return { ok: false, why: 'السواق مش مربوط بالعربية دي' };
    return { ok: true, kind: 'driver', driver: code };
  }
  return { ok: false, why: 'التفويض لفريق المؤسسة أو سواق على عربيتك بس' };
}

/* ---------------- المنح ---------------- */
function grant(o) {
  ensure();
  o = o || {};
  const party = str(o.party, 40);
  const perm = str(o.perm, 40);
  const scope = SCOPES.includes(String(o.scope)) ? String(o.scope) : 'account';
  const scopeCode = scope === 'account' ? null : str(o.scopeCode || o.scope_code, 60);
  const mode = MODES.includes(String(o.mode)) ? String(o.mode) : 'permanent';
  const username = String(o.username || '').toLowerCase();
  const u = o.u || null;
  const err = (m) => Object.assign(new Error(m), { status: 400 });
  const forbid = (m) => Object.assign(new Error(m), { status: 403 });

  if (!CATALOG[perm]) throw err('نوع التفويض غير معروف: ' + (perm || '-'));
  if (!party) throw err('حدد حساب المالك');
  if (!username) throw err('حدد عضو الفريق اللي هياخد التفويض');
  if (!CATALOG[perm].scopes.includes(scope)) throw err('«' + CATALOG[perm].ar + '» مش بيتفوّض على النطاق ده');
  if (scope !== 'account' && !scopeCode) throw err('حدد ' + (scope === 'truck' ? 'العربية' : 'الرحلة'));

  // المفوِّض: صاحب الحساب أو عضو عنده إدارة الفريق — وجوه الحساب نفسه
  if (u) {
    if (String(u.party || '') !== party) throw forbid('التفويض من جوّه حسابك بس');
    const keys = delegatorKeys(u, party);
    if (!isPrincipal(u, party) && !keys.has('team_manage')) throw forbid('التفويض لصاحب الحساب أو مدير الفريق اللي المالك عيّنه');
    const grants = CATALOG[perm].grants.filter((k) => k !== 'trip_manage' && k !== 'truck_manage' && k !== 'custody_receive' && k !== 'settle_full' && k !== 'team_manage');
    const missing = grants.filter((k) => !keys.has(k));
    if (missing.length) throw forbid('مش من حقك تفوّض صلاحية مش عندك: ' + missing.join(' · '));
    if (!keys.has(perm) && !isPrincipal(u, party) && !(perm === 'team_manage')) {
      // مدير الفريق مايفوّضش تفويض مش عنده هو نفسه (الاستثناء: إدارة الفريق نفسها للتحت)
      throw forbid('مش من حقك تفوّض «' + CATALOG[perm].ar + '» — مش على حسابك');
    }
  }

  // النطاق لازم يكون بتاع المالك
  if (scope === 'truck' && !partyOwnsTruck(party, scopeCode)) throw forbid('العربية ' + scopeCode + ' مش على حسابك');
  if (scope === 'trip') {
    const tr = truckOfTrip(scopeCode);
    if (!tr) throw err('الرحلة ' + scopeCode + ' مش موجودة');
    if (!partyOwnsTruck(party, tr)) throw forbid('الرحلة ' + scopeCode + ' مش على عربية على حسابك');
  }

  // الهدف من رجالة المالك
  const target = (() => { try { return D.db.prepare('SELECT * FROM users WHERE lower(username)=?').get(username) || null; } catch (e) { return null; } })();
  const tCheck = targetAllowed(party, target, scope, scopeCode);
  if (!tCheck.ok) throw err(tCheck.why);

  // منع تكرار ساري لنفس التفويض
  const dup = activeRows({ party: party, username: username, perm: perm, scope: scope, scopeCode: scopeCode })[0];
  if (dup) return { ok: true, id: dup.id, duplicate: true, row: dup };

  const at = now();
  let expires = null;
  const reviewDue = mode === 'permanent' ? new Date(Date.parse(at) + REVIEW_DAYS * 864e5).toISOString() : null;
  if (o.expiresAt) {
    const t = Date.parse(String(o.expiresAt));
    if (isNaN(t)) throw err('تاريخ الانتهاء مش تاريخ صحيح');
    if (t <= Date.parse(at)) throw err('تاريخ الانتهاء يجب أن يكون بعد النهارده');
    expires = new Date(t).toISOString();
  }
  const id = Number(D.db.prepare(`INSERT INTO ${TABLE}(party,delegate_username,delegate_user,delegate_name,perm,scope,scope_code,mode,state,granted_by,granted_at,expires_at,review_due_at,note)
    VALUES(?,?,?,?,?,?,?,?,'active',?,?,?,?,?)`).run(party, username, target ? Number(target.id) : null, str(target && (target.name || target.username), 80) || username,
    perm, scope, scopeCode, mode, str((u && u.username) || o.grantedBy || 'system', 60), at, expires, reviewDue, str(o.note, 300) || null).lastInsertRowid);
  const row = D.db.prepare(`SELECT * FROM ${TABLE} WHERE id=?`).get(id);
  audit(u || { username: o.grantedBy }, 'delegation_grant', row, { perm, scope, scope_code: scopeCode, mode, username: username, expires_at: expires });
  try { require('./orgteam').log({ party: party, u: u || { username: o.grantedBy || 'system' }, action: 'delegation_grant', ref_type: TABLE, ref_code: String(id), detail: { perm, scope, scope_code: scopeCode, mode, delegate: username } }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return { ok: true, id: id, row: row };
}

function revoke(o) {
  ensure();
  o = o || {};
  const u = o.u || null;
  const id = Number(o.id) || 0;
  const r = (() => { try { return D.db.prepare(`SELECT * FROM ${TABLE} WHERE id=?`).get(id) || null; } catch (e) { return null; } })();
  if (!r) throw Object.assign(new Error('التفويض غير موجود'), { status: 404 });
  if (r.state !== 'active') throw Object.assign(new Error('التفويض ' + (STATES[r.state] || r.state) + ' — مفيش حاجة تتسحب'), { status: 400 });
  if (u) {
    if (String(u.party || '') !== String(r.party)) throw Object.assign(new Error('التفويض على حساب تاني'), { status: 403 });
    const keys = delegatorKeys(u, r.party);
    if (!isPrincipal(u, r.party) && !keys.has('team_manage')) throw Object.assign(new Error('السحب لصاحب الحساب أو مدير الفريق'), { status: 403 });
  }
  const at = now();
  D.db.prepare(`UPDATE ${TABLE} SET state='revoked', revoked_by=?, revoked_at=? WHERE id=?`).run(str((u && u.username) || o.by || 'system', 60), at, id);
  audit(u || { username: o.by }, 'delegation_revoke', r, { perm: r.perm, delegate: r.delegate_username, reason: str(o.reason, 200) || null });
  try { require('./orgteam').log({ party: r.party, u: u || { username: o.by || 'system' }, action: 'delegation_revoke', ref_type: TABLE, ref_code: String(id), detail: { perm: r.perm, delegate: r.delegate_username } }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return { ok: true, id: id, state: 'revoked' };
}

// تجديد المالك للتفويض الدائم بعد المراجعة (٩٠ يوم): بيرجع ساري وبيبدأ دورة جديدة
function renew(o) {
  ensure();
  o = o || {};
  const u = o.u || null;
  const id = Number(o.id) || 0;
  const r = (() => { try { return D.db.prepare(`SELECT * FROM ${TABLE} WHERE id=?`).get(id) || null; } catch (e) { return null; } })();
  if (!r) throw Object.assign(new Error('التفويض غير موجود'), { status: 404 });
  if (r.mode !== 'permanent') throw Object.assign(new Error('التفويض «مرة واحدة» مايتجددش — اعمله منح جديد'), { status: 400 });
  if (r.state === 'revoked') throw Object.assign(new Error('التفويض مسحوب — اعمله منح جديد'), { status: 400 });
  if (u) {
    if (String(u.party || '') !== String(r.party)) throw Object.assign(new Error('التفويض على حساب تاني'), { status: 403 });
    const keys = delegatorKeys(u, r.party);
    if (!isPrincipal(u, r.party) && !keys.has('team_manage')) throw Object.assign(new Error('التجديد لصاحب الحساب أو مدير الفريق'), { status: 403 });
  }
  const at = now();
  const due = new Date(Date.parse(at) + REVIEW_DAYS * 864e5).toISOString();
  D.db.prepare(`UPDATE ${TABLE} SET state='active', review_due_at=? WHERE id=?`).run(due, id);
  audit(u || { username: o.by }, 'delegation_renew', r, { perm: r.perm, delegate: r.delegate_username, review_due_at: due });
  try { require('./orgteam').log({ party: r.party, u: u || { username: o.by || 'system' }, action: 'delegation_renew', ref_type: TABLE, ref_code: String(id), detail: { perm: r.perm, review_due_at: due } }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return { ok: true, id: id, state: 'active', review_due_at: due };
}

function list(o) {
  ensure(); sweep();
  o = o || {};
  const where = ['party=?']; const args = [str(o.party, 40)];
  if (o.username) { where.push('delegate_username=?'); args.push(String(o.username).toLowerCase()); }
  if (o.include_closed !== true) where.push("state IN ('active','used','review')");
  const rows = D.db.prepare(`SELECT * FROM ${TABLE} WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT ?`).all(...args, Math.min(Math.max(Number(o.limit) || 200, 1), 500));
  const t = Date.parse(now());
  return rows.map((r) => Object.assign({}, r, {
    perm_ar: (CATALOG[r.perm] || {}).ar || r.perm, state_ar: STATES[r.state] || r.state, money: !!(CATALOG[r.perm] || {}).money,
    review_days_left: r.review_due_at ? Math.max(0, Math.ceil((Date.parse(r.review_due_at) - t) / 864e5)) : null,
  }));
}

/* ---------------- التحقق عند الاستخدام ----------------
   canOn: بيقول مسموح ولا لأ على نطاق معيّن، ومن غير ما يستهلك «مرة واحدة».
   consume: نفس التحقق + استهلاك التفويض لو mode='once'. أي فعل بيفوّض لازم يعدّي من هنا. */
function ctxOf(o) {
  o = o || {};
  const scope = SCOPES.includes(String(o.scope)) ? String(o.scope) : (o.truck ? 'truck' : (o.trip ? 'trip' : 'account'));
  const code = scope === 'trip' ? (o.trip || o.scopeCode || o.code) : (scope === 'truck' ? (o.truck || o.scopeCode) : null);
  return { scope: scope, code: code ? str(code, 60) : null };
}

// النطاق لازم يكون بتاع حساب المالك اللي فوّض — وإلا تفويض على «الحساب كله» يفتح عربيات ملاك تانيين
function scopeOwnedByParty(row, ctx) {
  if (row.scope === 'account') {
    if (ctx.scope === 'truck') return partyOwnsTruck(row.party, ctx.code);
    if (ctx.scope === 'trip') return partyOwnsTruck(row.party, truckOfTrip(ctx.code));
    return true;
  }
  return true;   // النطاق المحدد اتفحص وقت المنح، وmatchScope بيطابقه بالكود
}

function matchScope(row, ctx) {
  if (row.scope === 'account') return scopeOwnedByParty(row, ctx);   // الحساب كله بيغطي نطاقات المالك بس
  if (row.scope !== ctx.scope) return false;
  if (row.scope === 'truck') return String(row.scope_code || '').toUpperCase() === String(ctx.code || '').toUpperCase();
  if (row.scope === 'trip') return String(row.scope_code || '').toUpperCase() === String(ctx.code || '').toUpperCase();
  return false;
}

function canOn(u, perm, o) {
  if (!u || !u.username) return { ok: false, why: 'مفيش مستخدم' };
  if (!CATALOG[perm]) return { ok: false, why: 'تفويض غير معروف' };
  const ctx = ctxOf(o);
  // التفويض بيتقرا بالمفتاح اللي بيفتحه، مش باسمه: «مدير العمليات» بيفتح trip_manage وapprove_shipment،
  // و«مدير الحسابات» بيفتح settle_full وaccounts. البحث بالمفتاح هو اللي بيخلّي الراوتات تسأل سؤال واحد.
  const rows = activeRows({ username: u.username })
    .filter((r) => { const c = CATALOG[r.perm]; return !!c && (r.perm === perm || c.grants.indexOf(perm) >= 0); })
    .filter((r) => matchScope(r, ctx));
  if (!rows.length) return { ok: false, why: 'مفيش تفويض ساري لـ«' + CATALOG[perm].ar + '» على ' + (ctx.scope === 'account' ? 'الحساب' : (ctx.code || ctx.scope)) };
  const row = rows[0];
  return { ok: true, row: row, once: row.mode === 'once', scope: ctx.scope, code: ctx.code };
}

function consume(u, perm, o, ref) {
  const r = canOn(u, perm, o);
  if (!r.ok) return r;
  const row = r.row;
  if (row.mode !== 'once') return r;
  const at = now();
  const upd = D.db.prepare(`UPDATE ${TABLE} SET state='used', used_at=?, used_ref=? WHERE id=? AND state='active'`).run(at, str(ref, 120) || null, row.id);
  if (!upd || !upd.changes) return { ok: false, why: 'التفويض ده اتستخدم بالفعل', used: true };
  audit(u, 'delegation_use', row, { perm: perm, ref: str(ref, 120) || null, scope: row.scope, scope_code: row.scope_code });
  try { require('./orgteam').log({ party: row.party, u: u, action: 'delegation_use', ref_type: TABLE, ref_code: String(row.id), detail: { perm: perm, ref: str(ref, 120) || null } }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return { ok: true, row: row, once: true, consumed: true, used_at: at };
}

/* بوابة للراوتر: بترمي 403 برسالة عربية واضحة */
function need(u, perm, o, ref) {
  const r = o && o.consume ? consume(u, perm, o, ref) : canOn(u, perm, o);
  if (!r.ok) {
    const e = new Error(r.why || 'التفويض مش ساري');
    e.status = 403; e.code = 'NO_DELEGATION';
    throw e;
  }
  return r;
}

// للعرض في شاشة الفريق: الكتالوج + تفويضات كل عضو
function view(o) {
  ensure(); sweep();
  o = o || {};
  const party = str(o.party, 40);
  const rows = list({ party: party, include_closed: o.include_closed === true });
  const byUser = {};
  for (const r of rows) {
    const k = r.delegate_username;
    (byUser[k] = byUser[k] || { username: k, name: r.delegate_name || k, grants: [] }).grants.push({ id: r.id, perm: r.perm, perm_ar: r.perm_ar, scope: r.scope, scope_code: r.scope_code, mode: r.mode, state: r.state, state_ar: r.state_ar, expires_at: r.expires_at, granted_by: r.granted_by, granted_at: r.granted_at, used_at: r.used_at });
  }
  return {
    catalog: PERMS.map((k) => ({ key: k, label: CATALOG[k].ar, label_en: CATALOG[k].en, money: CATALOG[k].money, grants: CATALOG[k].grants.slice(), scopes: CATALOG[k].scopes.slice() })),
    modes: [{ key: 'once', label: 'مرة واحدة' }, { key: 'permanent', label: 'دائم (مراجعة كل ' + REVIEW_DAYS + ' يوم)' }],
    review_days: REVIEW_DAYS,
    scopes: SCOPES.slice(),
    members: Object.keys(byUser).map((k) => byUser[k]),
  };
}

module.exports = {
  TABLE, CATALOG, PERMS, ALL_KEYS, SCOPES, MODES, STATES,
  ensure, sweep, activeRows, accountKeys, allKeys, delegatorKeys, isPrincipal,
  partyOwnsTruck, targetAllowed, grant, revoke, renew, list, canOn, consume, need, view, REVIEW_DAYS,
  ctxOf, matchScope, partyKeys,
};
