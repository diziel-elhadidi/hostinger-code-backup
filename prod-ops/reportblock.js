'use strict';
// RB-1 (2026-12-12) — «الإبلاغ عن رسالة» و«حجب مستخدم» في محادثة الرحلة (تيست فقط).
// السبب: سياسة جوجل بلاي للمحتوى من المستخدمين — المستخدم لازم يقدر يبلّغ عن محتوى مسيء ويحجب اللي بيبعته.
// كل المنطق هنا. chat.js بينده hideFor() بس (سطر واحد) عشان يخفي رسايل المحجوبين من القايمة.
// مفيش كتابة مباشرة على القاعدة: الحالة كلها في الإعدادات عبر D.setSetting، وكل حركة ليها سطر D.audit.
const D = require('./db');

const K_REPORTS = 'chat_reports';
const K_BLOCKS = 'chat_blocks';
const REASONS = ['إساءة أو تهديد', 'محتوى غير لائق', 'بيانات شخصية', 'احتيال أو نصب', 'رسائل مزعجة', 'أخرى'];
const ROLES = ['driver', 'client', 'ops', 'sales'];

function store() {
  let s = {};
  try { s = D.getSettings() || {}; } catch (e) { s = {}; }
  const reports = Array.isArray(s[K_REPORTS]) ? s[K_REPORTS] : [];
  const bl = s[K_BLOCKS];
  const blocks = (bl && typeof bl === 'object' && !Array.isArray(bl)) ? bl : {};
  return { reports, blocks };
}
function blocksOf(uid) { try { const a = store().blocks[String(uid)]; return Array.isArray(a) ? a : []; } catch (e) { return []; } }

// بتتنادى من chat.js على قايمة الرسايل: بترجّع الرسايل من غير اللي المستخدم حجبه
function hideFor(u, messages) {
  try {
    if (!u || !Array.isArray(messages)) return messages;
    const b = blocksOf(u.id);
    if (!b.length) return messages;
    const roles = b.map((x) => String(x.role || ''));
    return messages.filter((m) => roles.indexOf(String((m && m.role) || '')) < 0);
  } catch (e) { return messages; }
}

async function serve({ req, res, p, method, u, send, readBody, bad, nf }) {
  if (!(p && p[0] === 'chat' && p[1] && (p[2] === 'report' || p[2] === 'block'))) return false;
  const CH = require('./chat');
  const op = String(p[1]).trim();
  const ax = CH.access(u, op);
  if (!ax) return false;   // الصلاحية بتتقرر في chat.js — نفس الـ403 ونفس سطر التدقيق
  const o = ax.o;
  const myRole = String((ax.who && ax.who.role) || '');
  let b = {}; try { b = (await readBody(req, 8000)) || {}; } catch (e) { b = {}; }

  if (p[2] === 'report') {
    if (method !== 'POST') throw bad('POST فقط');
    const mid = Number(b.message_id);
    if (!mid) throw bad('الرسالة غير محددة');
    const row = D.db.prepare('SELECT id, op, user_id, role, body, kind, created_at FROM trip_chat WHERE id=? AND op=?').get(mid, o.code);
    if (!row) throw nf('الرسالة مش موجودة في المحادثة دي');
    if (String(row.role) === myRole) throw bad('مينفعش تبلّغ عن رسالتك');
    const raw = String(b.reason || '').trim().slice(0, 80);
    const reason = REASONS.indexOf(raw) >= 0 ? raw : 'أخرى';
    const note = String(b.note || '').trim().slice(0, 300);
    const st = store();
    const rec = {
      id: 'RPT-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      op: o.code, message_id: row.id, reported_role: String(row.role || ''), reported_user_id: row.user_id || null,
      by: u.username, by_id: u.id, reason, note, excerpt: String(row.body || '').slice(0, 200), at: D.now()
    };
    st.reports.push(rec);
    D.setSetting(K_REPORTS, st.reports.slice(-500), u.username);
    try { D.audit(u.username, 'chat_message_report', 'operations', o.code, { report: rec.id, message_id: row.id, reported_role: rec.reported_role, reason }); } catch (e) {}
    return send(res, 200, { ok: true, report: rec.id, message_id: row.id, reason, at: rec.at }), true;
  }

  if (method !== 'POST') throw bad('POST فقط');
  const role = String(b.role || '').trim();
  if (ROLES.indexOf(role) < 0) throw bad('الطرف غير محدد (driver / client / ops)');
  if (role === myRole) throw bad('مينفعش تحجب نفسك');
  let target = null;
  try { const ps = CH.participants(o) || []; const t = ps.filter((x) => String(x.role) === role)[0]; if (t) target = t.id; } catch (e) {}
  const st = store();
  const key = String(u.id);
  const arr = Array.isArray(st.blocks[key]) ? st.blocks[key] : [];
  const undo = b.undo === true;
  const idx = arr.findIndex((x) => String(x.role) === role && String(x.op) === o.code);
  if (undo) { if (idx >= 0) arr.splice(idx, 1); }
  else if (idx < 0) arr.push({ user_id: target, role, op: o.code, at: D.now(), by: u.username });
  st.blocks[key] = arr;
  D.setSetting(K_BLOCKS, st.blocks, u.username);
  try { D.audit(u.username, undo ? 'chat_user_unblock' : 'chat_user_block', 'operations', o.code, { blocked_role: role, blocked_user_id: target, scope: 'trip', active: !undo }); } catch (e) {}
  return send(res, 200, { ok: true, op: o.code, blocked_role: role, blocked_user_id: target, blocked: !undo, my_blocks: arr.length }), true;
}

module.exports = { serve, hideFor, blocksOf, REASONS };
