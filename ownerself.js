'use strict';
// ownerself.js — هل الحساب «مالك عربية» من الداتا مش من الدور؟
// 2026-12-30 (قرار محمد عبر main): كل حسابات المالكين الحقيقية role='portal' (٢٥ من ٢٥)،
//   فالحارس المبني على الدور بيقفل شاشات المالك. المصدر الصح هو الربط في الداتا:
//   ١) صف نشط في truck_owner_links لطرف الحساب، أو
//   ٢) طرف الحساب موجود في parties بكود OW-% (fallback لما مفيش ربط عربيات).
// مفيش توسيع لأي دور تاني: الدالة بترجّع true للمالك بس، والنداء بيحصل في نقاط محددة.
const D = require('./db');

function partyOf(u) {
  const p = String((u && u.party) || '').trim();
  return p || '';
}

function hasActiveLink(party) {
  if (!party) return false;
  try { return !!D.db.prepare("SELECT 1 AS x FROM truck_owner_links WHERE owner_party=? AND status='نشط' LIMIT 1").get(party); } catch (e) { return false; }
}

function isOwnerParty(party) {
  if (!party || !/^OW-/i.test(party)) return false;
  try { return !!D.db.prepare("SELECT 1 AS x FROM parties WHERE code=? LIMIT 1").get(party); } catch (e) { return false; }
}

function ownerSelf(u) {
  const party = partyOf(u);
  if (!party) return false;
  if (hasActiveLink(party)) return true;
  return isOwnerParty(party);
}

module.exports = { ownerSelf, hasActiveLink, isOwnerParty, partyOf };
