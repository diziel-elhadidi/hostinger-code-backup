'use strict';
// PERMS-17 (٣٠ ديسمبر ٢٠٢٦) — حدود وصول صاحب العربية والوكيل في مكان واحد.
// القاعدة: حساب المالك/الوكيل بيشوف عربياته هو بس، ومش بياخد صلاحية ستاف.
//   · المالك: عربياته من مصدر الملكية الواحد (linking.ownerTruckSet) + الأعمدة القديمة.
//   · الوكيل: عربياته من truck_agent_links (نشط) + طرفه الخاص.
// أي بند في دفعة الـPERMS-17 بيستعمل الدوال دي بدل ما يكتب شرطه بالإيد.
const D = require('./db');

function partyOf(u) { return String((u && (u.party || u.client)) || '').trim(); }

function ownerTrucks(u) {
  const p = partyOf(u); if (!p) return new Set();
  try { return new Set([...require('./linking').ownerTruckSet(p)].map(String)); } catch (e) { return new Set(); }
}

function agentTrucks(u) {
  const p = partyOf(u); if (!p) return new Set();
  const s = new Set();
  try {
    for (const r of D.db.prepare("SELECT truck FROM truck_agent_links WHERE agent_party=? AND status='نشط'").all(p)) if (r && r.truck) s.add(String(r.truck));
  } catch (e) { }
  for (const t of ownerTrucks(u)) s.add(String(t));
  return s;
}

// نوع الحساب من الملكية نفسها، مش من اسم الدور
function sideOf(u) {
  if (!u) return null;
  const role = String(u.role || '');
  if (role === 'agent') return 'agent';
  const own = ownerTrucks(u); if (own.size) return 'owner';
  // 2026-12-30 (قرار محمد): مالك من غير ربط عربيات في الداتا لسه مالك — طرفه OW-% في parties.
  // الفجوة إن ٥ من ٢٥ مالك مالهمش صف نشط في truck_owner_links؛ ده بند بيانات منفصل، مش سبب يمنع الشاشة.
  if (/^OW-/i.test(partyOf(u))) return 'owner';
  const ag = agentTrucks(u); if (ag.size) return 'agent';
  if (role === 'owner') return 'owner';
  return null;
}

function trucks(u) { const s = sideOf(u); return s === 'agent' ? agentTrucks(u) : s === 'owner' ? ownerTrucks(u) : new Set(); }

// هل العربية دي على حساب صاحبها/الوكيل ده؟
function hasTruck(u, code) {
  const c = String(code || '').trim(); if (!c) return false;
  return trucks(u).has(c);
}

// حساب طرف (مالك/وكيل) — للبوابات اللي بتفتح للطرف على عربيته
function isSideAccount(u) { return !!sideOf(u); }

module.exports = { partyOf, ownerTrucks, agentTrucks, sideOf, trucks, hasTruck, isSideAccount };
