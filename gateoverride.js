'use strict';
// ============================================================================
// gateoverride.js — أمر-٢٧٧: استثناء بوابة الدفع صلاحية **مستقلة على حساب واحد بعينه**.
//
// القاعدة (قرار محمد):
//   • مفيش صلاحية تلقائية لأي دور — **لا أدمن ولا مالك ولا أي دور**.
//     لازم صف منحة صريح في جدول caps، بيده المالك لشخص **بالاسم**.
//   • المالك وحده يمنح ويسحب.
//   • كل استخدام: سبب مكتوب (٥ حروف على الأقل) + تسجيل كامل (مين · إمتى · النقلة · المبلغ الناقص).
//   • استثناء الشركات (CLIENT_EXEMPT) في البوابة **يفضل زي ما هو** — ده مش استثناء صلاحية.
//
// ملاحظة مهمة: مش بنستخدم caps.can هنا، لأنها بترجّع true للمالك تلقائيًا.
// الصلاحية دي لازم صف صريح، حتى للمالك نفسه.
// ============================================================================
const D = require('./db');

const CAP = 'money:gate_override';
const LABEL = 'استثناء بوابة الدفع (صلاحية شخصية — يمنحها المالك لشخص بالاسم)';
const MIN_REASON = 5;
const nowISO = () => new Date().toISOString();
const norm = (v) => String(v == null ? '' : v).trim().toLowerCase();

// كل الصلاحيات الشغالة دلوقتي
function rows() {
  try {
    return D.db.prepare(
      "SELECT subject, granted_by, granted_at, expires_at, note FROM caps WHERE cap=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?) ORDER BY id DESC"
    ).all(CAP, nowISO());
  } catch (e) { return []; }
}

// هل الحساب ده شايل الصلاحية **بصف صريح**؟ (مفيش استثناء للمالك)
function has(u) {
  const un = norm(u && u.username);
  if (!un) return false;
  try {
    return !!D.db.prepare(
      "SELECT 1 FROM caps WHERE subject=? AND cap=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?) LIMIT 1"
    ).get(un, CAP, nowISO());
  } catch (e) { return false; }
}

// حالة الصلاحية دلوقتي لشخص بالاسم — للعرض في شاشة البوابات (أمر-٢٧٧):
// استثناء اتمنح واتشال لازم يبان «اتسحبت»، مش يبان كأنه مفتوح.
// status: active (شغالة) · revoked (اتسحبت) · expired (انتهت) · none (مفيش منحة) · unknown (تعذّر القراءة)
function stateOf(username) {
  const un = norm(username);
  if (!un) return { active: false, status: 'unknown' };
  try {
    const r = D.db.prepare('SELECT granted_at, revoked_at, expires_at FROM caps WHERE subject=? AND cap=? ORDER BY id DESC LIMIT 1').get(un, CAP);
    if (!r) return { active: false, status: 'none' };
    if (r.revoked_at) return { active: false, status: 'revoked', at: r.revoked_at };
    if (r.expires_at && String(r.expires_at) <= nowISO()) return { active: false, status: 'expired', at: r.expires_at };
    return { active: true, status: 'active', at: r.granted_at || null };
  } catch (e) { return { active: false, status: 'unknown' }; }
}

function bad(msg, status) { const e = new Error(msg); e.status = status || 400; return e; }

// المنح: المالك وحده، لحساب موجود بالاسم، بسبب مكتوب
function grant({ actor, username, reason, until }) {
  let owner = false;
  try { owner = require('./caps').isOwner(actor); } catch (e) { owner = false; }
  if (!owner) throw bad('منح استثناء البوابة بإيد المالك وحده.', 403);
  const un = norm(username);
  if (!un) throw bad('اسم الحساب مطلوب — الصلاحية بتتمنح لشخص بالاسم.');
  const why = String(reason == null ? '' : reason).trim();
  if (why.length < MIN_REASON) throw bad('سبب المنح لازم يكون مكتوب (' + MIN_REASON + ' حروف على الأقل).');
  let exists = null;
  try { exists = D.db.prepare('SELECT username FROM users WHERE lower(username)=? LIMIT 1').get(un); } catch (e) { exists = null; }
  if (!exists) throw bad('الحساب ' + un + ' مش موجود — الصلاحية بتتمنح لحساب مسجّل.');
  require('./caps').grant({ subject: un, cap: CAP, by: (actor && actor.username) || null, until: until || null, note: 'أمر-٢٧٧: ' + why.slice(0, 200) });
  try { D.audit((actor && actor.username) || 'system', 'gate_override_grant', 'caps', un, { reason: why.slice(0, 300), until: until || null }); } catch (e) { }
  return { ok: true, username: un };
}

// السحب: المالك وحده، بسبب مكتوب
function revoke({ actor, username, reason }) {
  let owner = false;
  try { owner = require('./caps').isOwner(actor); } catch (e) { owner = false; }
  if (!owner) throw bad('سحب استثناء البوابة بإيد المالك وحده.', 403);
  const un = norm(username);
  if (!un) throw bad('اسم الحساب مطلوب.');
  const why = String(reason == null ? '' : reason).trim();
  if (why.length < MIN_REASON) throw bad('سبب السحب لازم يكون مكتوب (' + MIN_REASON + ' حروف على الأقل).');
  const changed = require('./caps').revoke({ subject: un, cap: CAP, by: (actor && actor.username) || null, reason: why.slice(0, 300) });
  try { D.audit((actor && actor.username) || 'system', 'gate_override_revoke', 'caps', un, { reason: why.slice(0, 300), changed: Number(changed) || 0 }); } catch (e) { }
  return { ok: true, username: un, changed: Number(changed) || 0 };
}

// سبب الاستثناء من الطلب — نفس الحقل اللي الشاشة بتبعته
function reasonOf(input) {
  return String((input && (input.pay_gate_override || input.move_override)) || '').trim().slice(0, 300);
}

// القرار: (استخدام مسموح؟) + دالة التسجيل اللي بتتنادى بعد الحفظ
// بتسجّل: مين · إمتى · النقلة · المبلغ الناقص · المطلوب · المتحصل · السبب
function decide(u, input, opCode, r) {
  const why = reasonOf(input);
  const allowed = has(u);
  if (!allowed) return { ok: false, allowed: false, why };
  if (why.length < MIN_REASON) return { ok: false, allowed: true, why };
  const who = (u && (u.name || u.username)) || 'system';
  const log = () => {
    try {
      D.audit(who, 'move_pay_gate_override', 'operations', String(opCode || ''), {
        by_user: (u && u.username) || null,
        at: nowISO(),
        operation: String(opCode || ''),
        missing: (r && r.missing) || 0,
        required: (r && r.required) || 0,
        collected: (r && r.collected) || 0,
        cur: (r && r.cur) || '',
        reason: why,
        pct: (r && r.pct) || null,
        why_code: (r && r.why) || null
      });
    } catch (e) { }
  };
  return { ok: true, allowed: true, why, log };
}

module.exports = { CAP, LABEL, MIN_REASON, has, grant, revoke, rows, stateOf, decide, reasonOf };
