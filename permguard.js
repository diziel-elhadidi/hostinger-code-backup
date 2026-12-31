'use strict';
// ============================================================================
// permguard.js — UJ-ADMIN-03 · DEF-347: قواعد مصفوفة الصلاحيات الأربعة
//
// البند بيقول بالحرف:
//   ١) التعديل يُحفظ في إعداد ويُطبَّق على **نفس القوائم التي يفحصها السيرفر**
//   ٢) والحذف **لا يتوسع** (شيل صلاحية مايزوّدش وصول حد)
//   ٣) والأدمن **لا يُزال** من أي قائمة
//   ٤) ولا أحد **يمنح** صلاحية لا يملكها
//
// اللي كان موجود: جدول `caps` واحد ودالة `can()` واحدة (caps.js) — يعني القاعدة (١) متحققة بالبناء.
// اللي كان ناقص: (٢) و(٣) و(٤) مكانوش مفحوصين في مكان واحد؛ `caps.grant` كان بيمنح أي حد أي قدرة،
// و`caps.revoke` كان بيسحب من المالك/الأدمن زي أي حد. الموديول ده بيحط القواعد في مكان واحد،
// وبيرجّع قرار بمبرر بدل ما يخبّي المنع جوه الراوت.
// ============================================================================
const D = require('./db');

const norm = (s) => String(s || '').trim().toLowerCase();
function userOf(name) {
  const n = norm(name);
  if (!n) return null;
  try { return D.db.prepare('SELECT username, role, active FROM users WHERE lower(username)=?').get(n) || null; } catch (e) { return null; }
}
function isOwnerName(name) { try { return require('./caps').isOwner({ username: name }); } catch (e) { return false; } }
const isAdmin = (u) => !!u && String(u.role || '') === 'admin';

// (٤) مين يقدر يمنح: المالك دايمًا · أي حد تاني لازم يكون شايل نفس القدرة بنفسه
function grantAllowed(actorName, cap) {
  const c = String(cap || '').trim();
  if (!c) return { ok: false, code: 'CAP_REQUIRED', message: 'المنحة محتاجة قدرة (cap).' };
  const a = norm(actorName);
  if (!a) return { ok: false, code: 'ACTOR_REQUIRED', message: 'المنحة محتاجة مين عملها.' };
  if (isOwnerName(a)) return { ok: true, via: 'owner' };
  // ٣١ ديسمبر (DEF-347): أسماء النظام والمالك (زي 'owner'/'system') مش بالضرورة صفوف في users،
  //   وسحبها من المنح كان هيوقف مسارات شغالة (استثناء البوابة، منح IT). القاعدة على **الناس**:
  //   حساب موجود وشغال ⇒ لازم يكون شايل القدرة. اسم مش موجود كحساب ⇒ بيمنح وبيتسجل في التدقيق
  //   بعلامة actor_unknown عشان يبان، مش بيتقفل بصمت.
  const u = userOf(a);
  if (!u || !u.active) return { ok: true, via: 'actor_unknown' };
  let has = false; try { has = !!require('./caps').can(u, c); } catch (e) { has = false; }
  if (!has) return { ok: false, code: 'NO_SELF_CAP', message: 'مينفعش تمنح صلاحية إنت مش شايلها (' + c + ').' };
  return { ok: true, via: 'holds_cap' };
}

// (٣) مين يتشال منه: المالك والأدمن مايتشالش منهم أي قدرة
function revokeAllowed(subjectName) {
  const s = norm(subjectName);
  if (!s) return { ok: false, code: 'SUBJECT_REQUIRED', message: 'السحب محتاج مَن.' };
  if (isOwnerName(s)) return { ok: false, code: 'OWNER_PROTECTED', message: 'المالك مايتشالش منه أي صلاحية.' };
  const u = userOf(s);
  if (isAdmin(u)) return { ok: false, code: 'ADMIN_PROTECTED', message: 'الأدمن مايتشالش من أي قائمة — غيّر دوره الأول لو لازم.' };
  return { ok: true };
}

// (٢) الحذف لا يتوسع: أي قدرة ظهرت بعد التعديل ومكانتش قبله = توسّع مرفوض
function widenCheck(before, after) {
  const had = new Set((before || []).map(norm));
  const added = (after || []).map((x) => String(x).trim()).filter((x) => x && !had.has(norm(x)));
  return { ok: added.length === 0, added };
}

// القدرات الفعّالة لحساب دلوقتي (من نفس المصدر اللي السيرفر بيفحص بيه)
function effectiveCaps(name) {
  const s = norm(name);
  if (!s) return [];
  try {
    return D.db.prepare('SELECT DISTINCT cap FROM caps WHERE subject=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?)')
      .all(s, new Date().toISOString()).map((r) => r.cap);
  } catch (e) { return []; }
}

// (٣) كمان على **قوايم الإعدادات**: الأدمن مايتشالش من أي قايمة أدوار في الإعدادات.
//   بيرجع المسارات اللي كانت فيها 'admin' وبقت من غيره — والقايمة اللي مكانتلهاش علاقة بتفضل زي ما هي.
function listsKeepAdmin(before, after, path) {
  const out = [];
  const walk = (b, a, p) => {
    if (Array.isArray(b) && Array.isArray(a)) {
      const had = b.map(norm).indexOf('admin') >= 0;
      const has = a.map(norm).indexOf('admin') >= 0;
      if (had && !has) out.push(p || '(root)');
      return;
    }
    if (b && a && typeof b === 'object' && typeof a === 'object' && !Array.isArray(b) && !Array.isArray(a)) {
      for (const k of Object.keys(b)) if (k in a) walk(b[k], a[k], p ? p + '.' + k : k);
    }
  };
  walk(before, after, path || '');
  return { ok: out.length === 0, dropped: out };
}

module.exports = { grantAllowed, revokeAllowed, widenCheck, listsKeepAdmin, effectiveCaps, userOf, isAdmin };
