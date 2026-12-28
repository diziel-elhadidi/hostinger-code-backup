'use strict';
// roles.js — 2026-12-15 (قرار محمد): الكيان الواحد له أدوار متعددة.
// • party_role = الدور الحقيقي: client / supplier / owner / agent / broker
// • kind بقي كما هو (توافق) — الوكيل ما زال kind=supplier حتى لا يُكسر أي فحص قديم.
// • roles[] = كل أدوار الحساب مشتقة من الهوية (الطرف المربوط + نفس رقم الموبايل + سجل الوكيل + سجل السواق).
// • الدور النشط يُحفظ على الجلسة (sessions.active_party) — لا على الحساب.
const D = require('./db');

// ---- مصفوفة الصلاحيات لكل دور طرف (WP-01 / UJ-ORG-10) ----
// المصدر الوحيد لصلاحيات الطرف: الدور النشط بيحدد الافتراضي، وusers.perms بيقفل أو يفتح في حدوده.
// owner (المفوَّض) وtrusted (الائتمان) وaccounts (الفلوس) مش في المصفوفة عن قصد: دول على مستوى الحساب مش الدور.
// UJ-ORG-16/18/19/20 (٢٠ ديسمبر ٢٠٢٦): مفاتيح فريق الوكيل والمالك:
//   request (يطلب شحنة) · approve_shipment (يوافق على الشحنة) · accountant (محاسب) · finance_read (مراجع).
//   المالك بقى يقدر يطلب شحنة من حسابه (UJ-OWNER-14) — كان ممنوع في المصفوفة.
const MATRIX = {
  client: { driver_phone: true, map: true, request: true, approve_truck: true, fleet: false, quote: false, offers: true, fuel_wallet: false, approve_shipment: false, accountant: false, finance_read: false },
  owner: { driver_phone: true, map: true, request: true, approve_truck: false, fleet: true, quote: false, offers: false, fuel_wallet: true, approve_shipment: true, accountant: true, finance_read: true },
  // UJ-SEC-PARTYROLES (قرار محمد ٢١ ديسمبر ٢٠٢٦): المورد كان ساقط من المصفوفة، فكان بيرجع لمصفوفة العميل
  // وfleet=false — يعني مايقدرش يضيف عربية ولا سواق. الصف ده بيرجّع له صلاحيات الأسطول اللي كانت شغالة على برود،
  // من غير صلاحيات العميل (approve_truck / offers)، والاعتماد مربوط بالعربية في opsaccept.approveAuthority.
  supplier: { driver_phone: false, map: true, request: true, approve_truck: false, fleet: true, quote: true, offers: false, fuel_wallet: true, approve_shipment: true, accountant: true, finance_read: true },
  // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد عبر main): مزود الخدمة (parties.supplier_class='خدمة') دور مستقل.
  // قبل كده كان بيرث صف المورد كامل — يعني مزود قطع غيار/كاوتش يقدر يوافق على شحنة (approve_shipment)
  // ويشوف الماليات (finance_read · accountant) ويدخل سوق النقل (quote). الصف ده أقل ما يمكن:
  // خريطة + عربياته المربوطة (providerscope.truckInScope) + طلباته + كشفه هو. مفيش اعتماد ومفيش فلوس ومفيش أسطول.
  service_provider: { driver_phone: false, map: true, request: false, approve_truck: false, fleet: false, quote: false, offers: false, fuel_wallet: false, approve_shipment: false, accountant: false, finance_read: false },
  agent: { driver_phone: true, map: true, request: true, approve_truck: false, fleet: true, quote: true, offers: true, fuel_wallet: true, approve_shipment: true, accountant: true, finance_read: true },
  broker: { driver_phone: true, map: true, request: true, approve_truck: false, fleet: false, quote: true, offers: true, fuel_wallet: false, approve_shipment: false, accountant: false, finance_read: false },
  driver: { driver_phone: false, map: true, request: false, approve_truck: false, fleet: false, quote: false, offers: false, fuel_wallet: false, approve_shipment: false, accountant: false, finance_read: false },
};
const ROLE_LABELS = { client: { ar: 'عميل', en: 'Client' }, owner: { ar: 'مالك', en: 'Owner' }, supplier: { ar: 'مورد', en: 'Supplier' }, service_provider: { ar: 'مزود خدمة', en: 'Service provider' }, agent: { ar: 'وكيل', en: 'Agent' }, broker: { ar: 'بروكر', en: 'Broker' }, driver: { ar: 'سائق', en: 'Driver' } };
// أي صلاحية بتخص الدور ده؟ (المصفوفة + اللي على مستوى الحساب)
// ٢٢ ديسمبر ٢٠٢٦: الـfallback القديم كان بيرجّع true لـaccounts/trusted/owner لأي دور —
// يعني roleHas('driver','accounts') === true. المفاتيح دي على مستوى الحساب مش الدور.
const ACCOUNT_LEVEL = {
  accounts: { client: true, owner: true, supplier: true, agent: true, broker: true, driver: false, service_provider: true },   // مزود الخدمة: كشفه هو بس (والمنح صريح زي المورد)
  trusted: { client: true },
  owner: { owner: true, agent: true },
};
const roleHas = (role, key) => {
  const m = MATRIX[role]; if (!m) return false;
  if (key in m) return m[key] === true;
  const a = ACCOUNT_LEVEL[key]; return !!(a && a[role] === true);
};

// الصلاحيات الفعلية = افتراضي الدور، وملف الحساب (users.perms) بيقفل أو يفتح في حدود الدور.
// العضو (member) بياخد اللي المفوَّض فعّله له بس، ومش أكتر من الدور. صاحب الحساب بياخد افتراضي الدور إلا اللي متقفّل صريح.
// ٢٢ ديسمبر ٢٠٢٦ (قرار محمد): الدور اللي مش معروف = صفر صلاحية، مش «عميل» بالافتراضي.
// ده كان أخطر fail-open في الملف: `MATRIX[role] ? role : 'client'` كان بيدي أي دور جديد صلاحيات عميل كاملة.
function denyPerms(p) {
  const out = {};
  for (const k of Object.keys(MATRIX.client)) out[k] = false;
  out.accounts = false; out.trusted = false; out.owner = false;
  out.member = !!(p && p.member === true); out.pending = !!(p && p.pending === true); out.role = null;
  return out;
}
const EXPLICIT_GRANT = ['offers', 'fleet'];   // مع accounts: التلاتة اللي مش بتتفتح بالافتراضي
function permsFor(role, raw) {
  const p = raw || {}; if (!MATRIX[role]) return denyPerms(p); const r = role; const member = p.member === true; const base = MATRIX[r]; const out = {};
  for (const k of Object.keys(base)) out[k] = member ? (p[k] === true && base[k] === true) : (p[k] === false ? false : base[k]);
  out.accounts = p.accounts === true && r !== 'driver';   // 2026-12-17 (قرار محمد): الفلوس صريحة — الغياب = ممنوع
  // ٢٢ ديسمبر ٢٠٢٦ (قرار محمد): offers وfleet منح صريح لصاحب الحساب كمان، مش افتراضي من المصفوفة.
  // مع accounts دول التلاتة اللي بيقفلوا افتراضيًا على الكل: سعر الطلب · إضافة عربية · الكشف.
  for (const k of EXPLICIT_GRANT) out[k] = p[k] === true && base[k] === true;
  out.trusted = r === 'client' && (p.trusted === true || p.trusted === 1 || p.trusted === '1' || p.trusted === 'نعم');
  out.owner = !member && p.owner !== false;
  out.member = member; out.pending = p.pending === true; out.role = r;
  return out;
}

let ready = false;
function ensure() {
  if (ready) return;
  try {
    const cols = new Set(D.db.prepare('PRAGMA table_info(sessions)').all().map((r) => r.name));
    if (!cols.has('active_party')) D.db.exec('ALTER TABLE sessions ADD COLUMN active_party TEXT');
    if (!cols.has('active_role')) D.db.exec('ALTER TABLE sessions ADD COLUMN active_role TEXT');
  } catch (e) {}
  ready = true;
}
// ٢٨ ديسمبر ٢٠٢٦: التصنيف بيفرّق مزود الخدمة عن المورد الناقل — نفس نوع «مورد» وتصنيف مختلف.
const kindOfParty = (type, supplierClass) => String(type || '').startsWith('عميل') ? 'client' : type === 'مورد' ? (String(supplierClass == null ? '' : supplierClass).trim() === 'خدمة' ? 'service_provider' : 'supplier') : type === 'مالك فرد' ? 'owner' : 'broker';
const isAgentParty = (code) => { try { return !!D.db.prepare('SELECT 1 AS x FROM agents WHERE own_party=? LIMIT 1').get(String(code || '')); } catch (e) { return false; } };
function partyRoleOf(p) { if (!p) return null; const k = kindOfParty(p.type, p.supplier_class); return k === 'supplier' && isAgentParty(p.code) ? 'agent' : k; }
const digits = (s) => String(s == null ? '' : s).replace(/[^0-9]/g, '').replace(/^20/, '').replace(/^0+/, '');
// ٢٨ ديسمبر ٢٠٢٦: صف الطرف كامل (D.getRow) بدل SELECT بأعمدة مختارة — محتاجين supplier_class عشان نفرّق مزود الخدمة عن المورد الناقل.
const partyOf = (code) => { try { return D.getRow('parties', String(code || '')) || null; } catch (e) { return null; } };
function truckCount(code) { try { return D.db.prepare('SELECT count(*) c FROM trucks WHERE owner1=? OR owner2=? OR supplier=? OR agent=?').get(String(code), String(code), String(code), String(code)).c; } catch (e) { return 0; } }

// كل أدوار الحساب
function listFor(u) {
  ensure();
  const out = [], seen = new Set();
  const push = (partyCode, role, name, extra, nameEn) => {
    if (!partyCode || !role) return;
    const key = role + ':' + partyCode;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(Object.assign({ party_role: role, kind: role === 'agent' ? 'supplier' : role, party: partyCode, name: name || partyCode, name_en: nameEn || name || partyCode, trucks: 0, active: false }, extra || {}));
  };
  const own = partyOf(u.party);
  if (own) push(own.code, partyRoleOf(own), own.name, null, own.name_en);
  // نفس رقم الموبايل = نفس الشخص بأدوار تانية
  const ph = digits(((() => { try { return (D.db.prepare('SELECT phone FROM users WHERE id=?').get(u.id) || {}).phone; } catch (e) { return null; } })()) || u.phone);   // 2026-12-15: رقم الموبايل من users (غير موجود في كائن الجلسة)
  if (ph && ph.length >= 8) {
    try {
      for (const p of D.db.prepare('SELECT code,name,type,phone,phone2 FROM parties WHERE COALESCE(is_archived,0)=0').all()) {
        const a = digits(p.phone), b = digits(p.phone2);
        if ((a && a === ph) || (b && b === ph)) push(p.code, partyRoleOf(p), p.name, null, p.name_en);
      }
    } catch (e) {}
  }
  // سجل وكيل مربوط بالحساب
  try {
    for (const a of D.db.prepare('SELECT code,own_party,name_ar,name FROM agents WHERE user_id=?').all(u.id)) {
      const pc = a.own_party || u.party;
      const pp = partyOf(pc);
      push(pc, 'agent', (pp && pp.name) || a.name_ar || a.name || a.code);
    }
  } catch (e) {}
  // سجل سواق مربوط بالحساب
  try {
    const d = D.db.prepare('SELECT code,name FROM drivers WHERE user_id=?').get(u.id);
    if (d) push(d.code, 'driver', d.name || d.code);
  } catch (e) {}
  // لو الحساب نفسه سواق (party = كود السائق)
  if (u.role === 'driver' && u.party) {
    const d = (() => { try { return D.db.prepare('SELECT code,name FROM drivers WHERE code=?').get(String(u.party)); } catch (e) { return null; } })();
    if (d) push(d.code, 'driver', d.name || d.code);
  }
  // ٢٨ ديسمبر: عدّ عربيات مزود الخدمة من جدول الربط، مش من عمود المورد (هو مش ناقل).
  for (const r of out) if (r.party_role === 'service_provider') { try { r.trucks = require('./providerscope').providerTruckSet(r.party).size; } catch (e) { r.trucks = 0; } } else if (r.party_role !== 'driver' && r.party_role !== 'client') r.trucks = truckCount(r.party);
  return out;
}

// الدور النشط على الجلسة (إن لم يكن موجودًا أو لم يبقَ صالحًا → الطرف المربوط بالحساب)
function activeParty(u) {
  ensure();
  let ap = null;
  try { ap = (D.db.prepare('SELECT active_party FROM sessions WHERE token=?').get(String(u.token || '')) || {}).active_party || null; } catch (e) { ap = null; }
  if (!ap) return u.party;
  const roles = listFor(u);
  const ok = roles.some((r) => r.party === ap);
  if (!ok) { try { D.db.prepare('UPDATE sessions SET active_party=NULL, active_role=NULL WHERE token=?').run(String(u.token || '')); } catch (e) {} return u.party; }
  return ap;
}

function activeRole(u) {
  const ap = activeParty(u);
  const roles = listFor(u);
  const hit = roles.find((r) => r.party === ap);
  return hit ? hit.party_role : null;
}

function setActive(u, party, role) {
  ensure();
  const roles = listFor(u);
  const hit = roles.find((r) => r.party === String(party || '') && (!role || r.party_role === String(role)));
  if (!hit) {
    const e = new Error('هذا الدور ليس على حسابك. اختر دورًا من القائمة الراجعة في roles.');
    e.status = 403; throw e;
  }
  try { D.db.prepare('UPDATE sessions SET active_party=?, active_role=? WHERE token=?').run(hit.party, hit.party_role, String(u.token || '')); } catch (e) {}
  try { D.audit(u.username, 'role_switch', 'sessions', hit.party, { party_role: hit.party_role }); } catch (e) {}
  return hit;
}

function view(u) {
  const ap = activeParty(u);
  const roles = listFor(u).map((r) => Object.assign({}, r, { active: r.party === ap, label: ROLE_LABELS[r.party_role] || null }));
  return { active_party: ap, active_role: activeRole(u), roles };
}

// دور الحساب من غير مسح كامل: الدور النشط المحفوظ على الجلسة، وإلا دور الطرف المربوط بالحساب
function roleOfUser(u) {
  ensure();
  try { if (u && u.token) { const r = D.db.prepare('SELECT active_role, active_party FROM sessions WHERE token=?').get(String(u.token)); if (r && r.active_role && r.active_party) return String(r.active_role); } } catch (e) {}
  try { const p = partyOf(u && u.party); return p ? partyRoleOf(p) : null; } catch (e) { return null; }
}

module.exports = { EXPLICIT_GRANT, denyPerms, ensure, kindOfParty, partyRoleOf, listFor, activeParty, activeRole, setActive, view, roleOfUser, permsFor, roleHas, MATRIX, ROLE_LABELS };

