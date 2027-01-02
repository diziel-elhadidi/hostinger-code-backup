'use strict';
/* ============================================================================
   orgteam.js — فريق الوكيل والمالك: الأدوار والصلاحيات وسجل التدقيق
   بنود: UJ-ORG-16 · UJ-ORG-18 · UJ-ORG-19 · UJ-ORG-20 · UJ-ORG-21 · UJ-ORG-22

   المشكلة اللي بيحلها: portal.js كان فيه حساب لكل عضو (users.role='portal' + perms.member)
   وصلاحيات تشغيل (طلب/موافقة/حسابات)، لكن مفيش:
     • صلاحية «يوافق على الشحنة» مستقلة عن «يطلب شحنة»
     • دور محاسب (يسجّل) ودور مراجع (يقرا بس)
     • منع صريح لتسجيل قيد/مصروف/دفعة صيانة من غير صلاحية محاسب
     • سجل تدقيق لأفعالهم في لوحة الوكيل/المالك

   القاعدة: الملف ده هو المصدر الوحيد لمعنى الأدوار دي. أي راوت بيعدّل فلوس أو
   بيوافق على شحنة لازم يعدّي من gate() هنا — مش من فحص صلاحية مكتوب بالإيد.

   صاحب الحساب (principal) عنده كل حاجة. العضو (member) بياخد اللي المفوَّض فعّله له بس.
   ============================================================================ */
const D = require('./db');

const LABELS = {
  request: 'يطلب شحنة',
  approve_shipment: 'يوافق على الشحنة (بدء الرحلة)',
  accountant: 'محاسب: يسجل قيود ومصروفات ودفعات صيانة',
  finance_read: 'مراجع: يقرا كل الماليات بدون أي كتابة',
  accounts: 'رؤية الحسابات والأسعار',
};

// دور العضو ← المفاتيح اللي بياخدها. صاحب الحساب مش هنا (كل حاجة).
const ROLE_KEYS = {
  member: ['request'],
  accountant: ['accountant', 'finance_read', 'accounts'],
  reviewer: ['finance_read', 'accounts'],
};
const ROLES = ['principal', 'member', 'accountant', 'reviewer'];
const ROLE_LABELS = { principal: 'صاحب الحساب', member: 'عضو فريق', accountant: 'محاسب', reviewer: 'مراجع' };

D.db.exec(`CREATE TABLE IF NOT EXISTS org_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  actor TEXT NOT NULL,
  actor_name TEXT,
  role TEXT,
  action TEXT NOT NULL,
  ref_type TEXT,
  ref_code TEXT,
  detail TEXT,
  at TEXT NOT NULL
)`);
D.db.exec('CREATE INDEX IF NOT EXISTS org_actions_party ON org_actions(party, at)');

const raw = (u) => { let p = {}; try { p = JSON.parse((u && u.perms) || '{}') || {}; } catch (e) { p = {}; } return p; };
const isMember = (u) => {
  const m = raw(u).member === true;
  // 2026-12-21: warngate — off = نفس السلوك القديم بالحرف.
  const g = require('./warngate').gate('orgteam', !m, (u && u.username) || '', { member: m });
  if (g.ok === false) return false;
  // منع دائم — قرار محمد ٢٥ ديسمبر: في وضع warn كان `m || would_block` بيرجّع true،
  // يعني غير العضو بيتعامل كعضو فريق (تغيير صلاحية في وضع «تحذير»). التحذير مش بيغيّر العضوية.
  return m;
};
// قرار main (٢٠ ديسمبر): المراجع بيشوف أرقام مجمعة ونقلة بعينها — مش كشف بكل سطر
const isReviewerOnly = (u) => { const p = raw(u); return p.member === true && p.finance_read === true && p.accountant !== true; };

// الدور من الصلاحيات المخزنة (مش من نص حر)
function roleOf(u) {
  const p = raw(u);
  if (p.member !== true) return 'principal';
  if (p.accountant === true) return 'accountant';
  if (p.finance_read === true) return 'reviewer';
  return 'member';
}

// الصلاحيات الفعلية: صاحب الحساب كل حاجة، العضو اللي اتمنح له بس.
// ---- مفاتيح الحساب من دوره (٢٢ ديسمبر ٢٠٢٦، قرار محمد) --------------------
// القاعدة القديمة: member !== true = كل الصلاحيات. الغياب كان معناه «كل حاجة»،
// و٢٦١ حساب من ٢٦٢ على برود كانوا شايفين الخمس مفاتيح. دلوقتي: الدور بيحدد، والغياب معناه «مفيش».
const PRINCIPAL_ROLES = ['owner', 'partner_owner'];
function isPrincipal(u) {
  const p = raw(u);
  // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): عضو الفريق مايورثش صاحب الحساب — حتى لو users.perms فيه owner=true
  // من صف قديم. العضوية بتسبق العلم: عضو = مفاتيح دوره + تفويضه بس (ownerdelegation).
  if (p.member === true) return false;
  if (p.owner === true) return true;
  return PRINCIPAL_ROLES.includes(String((u && u.role) || ''));
}
// null = كل المفاتيح. أي دور مش هنا = مفيش مفاتيح (المنع هو الافتراضي).
const STAFF_KEYS = {
  admin: null, executive: null, agent: null,
  operations: ['request', 'approve_shipment', 'finance_read'],
  ops_mgr: ['request', 'approve_shipment', 'finance_read'],
  fleet_mgr: ['request', 'approve_shipment', 'finance_read'],
  accountant: ['accountant', 'finance_read', 'accounts'],
  acc_mgr: ['accountant', 'finance_read', 'accounts'],
  reviewer: ['finance_read', 'accounts'],
  sales: ['request', 'accounts'],
  sales_mgr: ['request', 'accounts'],
  data: ['finance_read', 'accounts'],
  driver: [],                                          // partyroles.MATRIX.driver: ولا مفتاح من الخمسة
  applicant: ['request'],
  seed: [],
  client: ['request', 'accounts'],
};
// دور الطرف المرتبط بالحساب (client/supplier/owner/agent/broker) — من parties.type
function partyRoleFor(u) {
  const code = String((u && u.party) || '').trim();
  if (!code) return null;
  try {
    const row = D.db.prepare('SELECT code,name,type,status FROM parties WHERE code=?').get(code) || null;
    return require('./partyroles').partyRoleOf(row);
  } catch (e) { return null; }
}
// مفاتيح الحساب: صاحب الحساب كل حاجة · حساب بوابة = مصفوفة دوره من partyroles (بتحترم منح المفوَّض)
// · موظف = مفاتيح دوره من STAFF_KEYS · دور مش معروف أو حساب بوابة بلا طرف = مفيش حاجة.
// الدور بيسبق users.perms عن قصد: المخزّن مابيوسّعش فوق الدور.
// ٢٢ ديسمبر ٢٠٢٦: «مفيش صلاحية» رفض عادي، لكن «مش عارف الصلاحية» **خطأ** لازم يتسجل —
// مش يتحول لرفض صامت فمحدش يعرف إن فيه عطل. تسجيل مقيّد (مرة كل ٥ دقايق لكل مستخدم+موضع).
const _unresolved = new Map();
function logUnresolved(u, where, detail) {
  // 2026-12-22: مسجّل الأخطاء ما يرميش أبدًا — حتى قراءة الاسم من كائن تالف (Proxy) بتفشل،
  // والرمي هنا كان بيطلع من غير try/catch بره الحراس فيتحوّل لعطل بدل ما يتسجل.
  const W = String(where || '');
  const pick = (f, d) => { try { const v = f(); return (v === undefined || v === null) ? d : v; } catch (e) { return d; } };
  try {
    const name = String(pick(() => u.username, '-') || '-');
    const key = name + '|' + W;
    const now = Date.now(); const prev = _unresolved.get(key);
    if (prev && now - prev < 300000) return false;
    _unresolved.set(key, now);
    const d = Object.assign({ where: W || null, role: pick(() => u.role, null), party: pick(() => u.party, null) }, detail || {});
    try { require('./db').audit(name, 'perm_unresolved', 'perms', W, d); } catch (e) {}
    try { console.error('[perm] مش قادر أحدد الصلاحية — ' + key + ' ' + JSON.stringify(d)); } catch (e) {}
    return true;
  } catch (e) {
    try { console.error('[perm] فشل تسجيل خطأ الصلاحية (' + String(where || '') + ')'); } catch (_) {}
    return false;
  }
}
function keysForAccount(u) {
  const all = Object.keys(LABELS);
  if (isPrincipal(u)) return all;
  const p = raw(u);
  const role = String((u && u.role) || '');
  if (role === 'portal') {
    const pr = partyRoleFor(u);
    if (!pr) { logUnresolved(u, 'keysForAccount:portal', {}); return []; }
    try {
      const x = require('./partyroles').permsFor(pr, p);
      // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): مفاتيح عضو الفريق = مفاتيح دوره + اللي المالك فوّضه صراحة
      // (ownerdelegation — مرة واحدة أو دائم). التفويض بيوسّع في حدود الدور، ومابيعديش المصفوفة.
      let dk = [];
      try { dk = require('./ownerdelegation').accountKeys(u); } catch (e2) { dk = []; }
      return all.filter((k) => x[k] === true || dk.indexOf(k) >= 0);
    } catch (e) { return []; }
  }
  if (Object.prototype.hasOwnProperty.call(STAFF_KEYS, role)) {
    const set = STAFF_KEYS[role];
    return set === null ? all : set.slice();
  }
  logUnresolved(u, 'keysForAccount', {});   // دور مش معروف = خطأ مسجل + صفر مفاتيح
  return [];
}
function permsOf(u) {
  const p = raw(u);
  const keys = new Set(keysForAccount(u));
  const out = {};
  for (const k of Object.keys(LABELS)) out[k] = keys.has(k);
  out.member = p.member === true;
  out.role = roleOf(u);
  return out;
}
const can = (u, key) => {
  try { return permsOf(u)[key] === true; }
  catch (e) { logUnresolved(u, 'can:' + String(key), { error: String((e && e.message) || e).slice(0, 160) }); return false; }
};

const ERR = {
  request: 'صلاحية «يطلب شحنة» مش على حسابك. كلّم صاحب الحساب يفعّلها لك من شاشة الفريق.',
  approve_shipment: 'الموافقة على بدء الرحلة محتاجة صلاحية «يوافق على الشحنة» — مش أي عضو فريق.',
  accountant: 'تسجيل قيد أو مصروف أو دفعة صيانة محتاج صلاحية «محاسب».',
  finance_read: 'قراءة الماليات محتاجة صلاحية «مراجع» أو «محاسب».',
  accounts: 'رؤية الحسابات محتاجة صلاحية «رؤية الحسابات والأسعار».',
};
// null = مسموح، وإلا رسالة الرفض
const gate = (u, key) => (can(u, key) ? null : (ERR[key] || 'الصلاحية غير متاحة على حسابك.'));
function need(u, key) { const m = gate(u, key); if (m) { const e = new Error(m); e.status = 403; throw e; } return true; }

// توحيد الصلاحيات عند الحفظ: المحاسب بياخد القراءة، والمراجع مالوش كتابة،
// وعضو من غير أي صلاحية بياخد «يطلب شحنة» (أقل دور مفيد) — عشان مفيش عضو بلا دور.
function normalizePerms(src, base) {
  const o = Object.assign({}, base || {}, src || {});
  if (o.accountant === true) o.finance_read = true;
  if (o.finance_read === true && o.accountant !== true) o.accountant = false;
  const any = o.request || o.approve_shipment || o.accountant || o.finance_read;
  if (o.member === true && !any) o.request = true;
  return o;
}

// سجل التدقيق: بيتكتب مرة واحدة هنا، وبيروح كمان لسجل النظام العام.
function log({ party, u, action, ref_type, ref_code, detail }) {
  const actor = String((u && u.username) || 'system');
  const role = u ? roleOf(u) : null;
  try {
    D.db.prepare('INSERT INTO org_actions(party,actor,actor_name,role,action,ref_type,ref_code,detail,at) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(String(party || ''), actor, (u && (u.name || u.username)) || actor, role, String(action), ref_type || null, ref_code ? String(ref_code) : null, detail ? JSON.stringify(detail) : null, D.now());
  } catch (e) { /* السجل ما يوقفش العملية */ }
  try { D.audit(actor, 'org_' + action, ref_type || 'org', ref_code || party, Object.assign({ party, role }, detail || {})); } catch (e) {}
  return true;
}

function auditList({ party, limit, action, actor } = {}) {
  const w = ['party=?'], a = [String(party || '')];
  if (action) { w.push('action=?'); a.push(String(action)); }
  if (actor) { w.push('actor=?'); a.push(String(actor)); }
  const rows = D.db.prepare('SELECT * FROM org_actions WHERE ' + w.join(' AND ') + ' ORDER BY id DESC LIMIT ?').all(...a, Math.min(Math.max(+limit || 100, 1), 500));
  return rows.map((r) => ({ id: r.id, actor: r.actor, actor_name: r.actor_name || r.actor, role: r.role || '', role_label: ROLE_LABELS[r.role] || '', action: r.action, ref_type: r.ref_type || '', ref_code: r.ref_code || '', detail: (() => { try { return r.detail ? JSON.parse(r.detail) : null; } catch (e) { return null; } })(), at: r.at }));
}

// تعيين دور عضو فريق: بيضبط users.perms من مصدر واحد (ROLE_KEYS) وبيسجل في التدقيق.
function setRole({ username, party, role, by, extra }) {
  const un = String(username || '').toLowerCase();
  const r = String(role || 'member');
  if (!ROLES.includes(r) || r === 'principal') return { err: 'دور غير معروف — الأدوار: member / accountant / reviewer' };
  const t = D.db.prepare("SELECT * FROM users WHERE username=? AND role='portal' AND party=?").get(un, String(party || ''));
  if (!t) return { err: 'العضو مش موجود في فريق المؤسسة' };
  const cur = raw(t);
  if (cur.member !== true) return { err: 'ده صاحب الحساب نفسه — صلاحياته كاملة ولا تُحدَّد' };
  const keys = Object.keys(LABELS);
  const next = Object.assign({}, cur);
  for (const k of keys) next[k] = ROLE_KEYS[r].includes(k);
  for (const [k, v] of Object.entries(extra || {})) if (keys.includes(k)) next[k] = !!v;
  if (next.accountant) next.finance_read = true;
  D.db.prepare('UPDATE users SET perms=? WHERE id=?').run(JSON.stringify(next), t.id);
  // ٢٠٢٦-١٢-٣١ (277 SESSION-REVOKE-ON-MEMBER-REMOVAL): تغيير الصلاحيات لازم يقفل الجلسات القديمة —
  //   من غير كده العضو بيفضل شغال بالجلسة القديمة وصلاحياته القديمة لحد ما يقفل بنفسه.
  const killed = (() => { try { return require('./sessionkill').killAll(D, t.id, 'team_role_change'); } catch (e) { return null; } })();
  log({ party, u: { username: by || 'system', name: by || 'system' }, action: 'team_role', ref_type: 'users', ref_code: un, detail: { role: r, perms: next, sessions_killed: (killed && killed.sessions) || 0 } });
  return { ok: true, username: un, role: r, perms: next, sessions_killed: (killed && killed.sessions) || 0 };
}

// ٢٠٢٦-١٢-٣١ (277): **شيل عضو** — ماكانش له مسار خالص. التعطيل مش الحذف: بنشيل العضوية والصلاحيات
//   وبنوقف الحساب (active=0) وبنقفل كل جلساته وتوكناته، وبنسجّل الحدث. صاحب الحساب نفسه مبيتشالش.
function removeMember({ username, party, by }) {
  const un = String(username || '').toLowerCase();
  const t = D.db.prepare("SELECT * FROM users WHERE username=? AND role='portal' AND party=?").get(un, String(party || ''));
  if (!t) return { err: 'العضو مش موجود في فريق المؤسسة' };
  const cur = raw(t);
  if (cur.member !== true) return { err: 'ده صاحب الحساب نفسه — مبيتشالش' };
  const next = Object.assign({}, cur, { member: false });
  for (const k of Object.keys(LABELS)) next[k] = false;
  D.db.prepare('UPDATE users SET perms=?, active=0 WHERE id=?').run(JSON.stringify(next), t.id);
  const killed = (() => { try { return require('./sessionkill').killAll(D, t.id, 'team_remove'); } catch (e) { return null; } })();
  log({ party, u: { username: by || 'system', name: by || 'system' }, action: 'team_remove', ref_type: 'users', ref_code: un, detail: { active: 0, sessions_killed: (killed && killed.sessions) || 0 } });
  return { ok: true, username: un, active: 0, sessions_killed: (killed && killed.sessions) || 0 };
}

// دور الحساب الحقيقي من الطرف نفسه (مش من نوع الطرف المختصر).
// owner/agent/client/broker: partyroles.partyRoleOf هي المصدر — نفس مصدر باقي الصلاحيات.
function accountRole(x) {
  const r = x && x.role;
  if (r === 'agent' || r === 'owner') return r;   // حساب وكيل/مالك بنفسه (مش عضو فريق)
  try { const pr = require('./partyroles').partyRoleOf(x && x.p); if (pr === 'agent' || pr === 'owner') return pr; } catch (e) { /* الموديول مش متاح */ }
  return (x && (x.role || x.kind)) || null;
}
// الصلاحيات الفعلية للحساب على الطرف ده (الدور الصح + اللي المفوَّض فعّله للعضو)
function permsForAccount(u, x) {
  // حساب الوكيل/المالك نفسه (مش عضو فريق) = صاحب الحساب: كل الصلاحيات.
  if (u && u.role && u.role !== 'portal') return permsOf(u);   // ٢٢ ديسمبر ٢٠٢٦: مفاتيح الموظف من دوره مش «كل حاجة»
  const role = accountRole(x);
  try { return require('./partyroles').permsFor(role, raw(u)); } catch (e) { return permsOf(u); }
}
function needAccount(u, x, key) {
  const p = permsForAccount(u, x);
  if (p[key] === true) return true;
  const e = new Error(ERR[key] || 'الصلاحية غير متاحة على حسابك.'); e.status = 403; throw e;
}

// UJ-ORDER-20 (٢٠ ديسمبر ٢٠٢٦): الطلب بيتسجل بمصدره (عميل / وكيل / مالك) على العرض نفسه،
// عشان شاشة العمليات تفرّقه بشروطه. العمودين مش من الفورم — بيتكتبوا هنا.
function stampRequester(code, x, partyCode, u) {
  try {
    const cols = new Set(D.db.prepare('PRAGMA table_info(offers)').all().map((c) => c.name));
    if (!cols.has('requester_role')) D.db.exec('ALTER TABLE offers ADD COLUMN requester_role TEXT');
    if (!cols.has('requester_party')) D.db.exec('ALTER TABLE offers ADD COLUMN requester_party TEXT');
    const role = accountRole(x) || 'client';
    D.db.prepare('UPDATE offers SET requester_role=?, requester_party=? WHERE code=?').run(role, String(partyCode || ''), String(code));
    if (role === 'agent' || role === 'owner') {
      const lbl = role === 'agent' ? 'تطبيق (وكيل)' : 'تطبيق (مالك)';
      try { D.db.prepare('UPDATE offers SET source=? WHERE code=? AND (source IS NULL OR source=? OR source=?)').run(lbl, String(code), 'تطبيق', 'موظف'); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'orgteam.js:stampRequester-source' }); } catch (e2) {} }
      try { D.audit(u && u.username, 'request_source', 'offers', String(code), { requester_role: role, party: partyCode }); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'orgteam.js:stampRequester-audit' }); } catch (e2) {} }
    }
    return { ok: true, role };
  } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'orgteam.js:stampRequester' }); } catch (e2) {} return { ok: false, role: null }; }
}


// UJ-ORDER-20 (٢ يناير ٢٠٢٧): مسارات الإنشاء اللي مش بوابة (المكتب · التشغيل · العقود · المناقصات)
// مبتعرفش الدور من الحساب — بتقوله بنفسها. نفس العمودين، ونفس المكان الواحد.
function stampRole(code, role, partyCode) {
  try {
    const cols = new Set(D.db.prepare('PRAGMA table_info(offers)').all().map((c) => c.name));
    if (!cols.has('requester_role')) D.db.exec('ALTER TABLE offers ADD COLUMN requester_role TEXT');
    if (!cols.has('requester_party')) D.db.exec('ALTER TABLE offers ADD COLUMN requester_party TEXT');
    const r = String(role || 'ops');
    // مابيغيّرش دور مسجّل: اللي اتكتب الأول هو الصح
    D.db.prepare("UPDATE offers SET requester_role=?, requester_party=COALESCE(?, requester_party) WHERE code=? AND (requester_role IS NULL OR requester_role='')").run(r, partyCode == null ? null : String(partyCode), String(code));
    return { ok: true, role: r };
  } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'orgteam.js:stampRole' }); } catch (e2) {} return { ok: false, role: null }; }
}

// عرض الأدوار للمفوَّض (شاشة الفريق)
const rolesView = () => ROLES.filter((r) => r !== 'principal').map((r) => ({ key: r, label: ROLE_LABELS[r], perms: ROLE_KEYS[r].map((k) => ({ key: k, label: LABELS[k] })) }));

module.exports = { stampRole, logUnresolved, STAFF_KEYS, keysForAccount, partyRoleFor, isPrincipal, PRINCIPAL_ROLES, isReviewerOnly, LABELS, ERR, ROLE_KEYS, ROLES, ROLE_LABELS, raw, isMember, roleOf, permsOf, can, gate, need, normalizePerms, log, auditList, setRole, removeMember, rolesView, accountRole, permsForAccount, needAccount, stampRequester };

