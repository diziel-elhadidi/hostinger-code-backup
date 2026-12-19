'use strict';
// roles.js — 2026-12-15 (قرار محمد): الكيان الواحد له أدوار متعددة.
// • party_role = الدور الحقيقي: client / supplier / owner / agent / broker
// • kind بقي كما هو (توافق) — الوكيل ما زال kind=supplier حتى لا يُكسر أي فحص قديم.
// • roles[] = كل أدوار الحساب مشتقة من الهوية (الطرف المربوط + نفس رقم الموبايل + سجل الوكيل + سجل السواق).
// • الدور النشط يُحفظ على الجلسة (sessions.active_party) — لا على الحساب.
const D = require('./db');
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
const kindOfParty = (type) => String(type || '').startsWith('عميل') ? 'client' : type === 'مورد' ? 'supplier' : type === 'مالك فرد' ? 'owner' : 'broker';
const isAgentParty = (code) => { try { return !!D.db.prepare('SELECT 1 AS x FROM agents WHERE own_party=? LIMIT 1').get(String(code || '')); } catch (e) { return false; } };
function partyRoleOf(p) { if (!p) return null; const k = kindOfParty(p.type); return k === 'supplier' && isAgentParty(p.code) ? 'agent' : k; }
const digits = (s) => String(s == null ? '' : s).replace(/[^0-9]/g, '').replace(/^20/, '').replace(/^0+/, '');
const partyOf = (code) => { try { return D.db.prepare('SELECT code,name,name_en,type,status FROM parties WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } };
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
  // لو الحساب نفسه سواق (party = كود السواق)
  if (u.role === 'driver' && u.party) {
    const d = (() => { try { return D.db.prepare('SELECT code,name FROM drivers WHERE code=?').get(String(u.party)); } catch (e) { return null; } })();
    if (d) push(d.code, 'driver', d.name || d.code);
  }
  for (const r of out) if (r.party_role !== 'driver' && r.party_role !== 'client') r.trucks = truckCount(r.party);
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
  const roles = listFor(u).map((r) => Object.assign({}, r, { active: r.party === ap }));
  return { active_party: ap, roles };
}

module.exports = { ensure, kindOfParty, partyRoleOf, listFor, activeParty, activeRole, setActive, view };
