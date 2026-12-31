'use strict';
// ============================================================================
// tripagree.js — بطاقة اتفاق النقلة اللي العميل بيشوفها ويأكدها (قرار محمد ٢٨ ديسمبر ٢٠٢٦)
// ----------------------------------------------------------------------------
// القرار: الاتفاق بيتعرض على العميل في التطبيق، والنقلة مابتبدأش قبل ما العميل يأكد،
// والتأكيد بيتسجل بالاسم والوقت والبصمة (agree_hash) + الجهاز.
//
// قاعدة الأرقام (أمر main، ٢٨ ديسمبر): **مفيش رقم محسوب في البطاقة**.
// البطاقة بتعرض سطور `invoices.linesFor(o)` نفسها — نفس الدالة اللي بتصدر الفاتورة —
// والإجمالي = `subtotal` اللي هي راجعته. مفيش حقل اسمه «مصروفات على العميل»:
// `request_expenses` مش مغذّي الفاتورة، فأي رقم منه كان هيبقى رقم تالت لنفس الحاجة.
//
// البصمة: sha256 على (العملة + الإجمالي + السطور المطبّعة). التأكيد بيتبعت بالبصمة اللي
// العميل شافها؛ لو الأرقام اتغيرت على السيرفر، البصمة مابتطابقش ⇒ **رفض**، مش تأكيد صامت.
// ============================================================================
const D = require('./db');
const crypto = require('node:crypto');

let ready = false;
function ensure() {
  if (ready) return;
  const cols = [['agree_hash', 'TEXT'], ['agree_at', 'TEXT'], ['agree_by', 'TEXT'], ['agree_device', 'TEXT'], ['agree_total', 'REAL'], ['agree_lines', 'TEXT'], ['agree_reject_reason', 'TEXT'], ['agree_reject_by', 'TEXT'], ['agree_reject_at', 'TEXT']];
  try { const have = new Set(D.db.prepare('PRAGMA table_info(operations)').all().map((r) => r.name)); for (const [c, t] of cols) if (!have.has(c)) D.db.exec('ALTER TABLE operations ADD COLUMN ' + c + ' ' + t); } catch (e) { /* قاعدة قديمة/مقفولة — القراءة هتفشل بسبب مكتوب */ }
  ready = true;
}
const err = (status, msg) => { const e = new Error(msg); e.status = status; return e; };
const norm = (code) => String(code || '').trim().toUpperCase();

function opOf(code) {
  const cd = norm(code);
  try { const K = require('./compute'); const c = K.computeAll(); return c.maps.ops.get(cd) || null; } catch (e) { return null; }
}
function rawRow(code) { try { ensure(); return D.db.prepare('SELECT * FROM operations WHERE code=?').get(norm(code)) || null; } catch (e) { return null; } }

// السطور المطبّعة اللي بتدخل البصمة — نفس اللي بتتعرض، مفيش حقل زيادة
function normLines(inv) {
  return (inv.lines || []).map((l) => [
    String(l.description || ''),
    l.qty == null ? null : Number(l.qty),
    l.unit == null ? null : String(l.unit),
    l.unit_price == null ? null : Number(l.unit_price),
    Number(l.line_total),
  ]);
}
function hashOf(inv) {
  return crypto.createHash('sha256').update(JSON.stringify({ cur: inv.currency || null, subtotal: Number(inv.subtotal), lines: normLines(inv) }), 'utf8').digest('hex');
}

// بطاقة الاتفاق — كل الأرقام من linesFor، ومفيش جمع ولا طرح هنا
function card(code) {
  const o = opOf(code);
  if (!o) throw err(404, 'النقلة غير موجودة.');
  let inv = null;
  try { inv = require('./invoices').linesFor(o); } catch (e) {
    const x = err(400, 'سطور اتفاق النقلة ' + norm(code) + ' ما اتحسبتش (' + String((e && e.message) || e).slice(0, 120) + ') — البطاقة مش بتطلع بأرقام ناقصة.');
    x.code = 'AGREE_CARD_UNAVAILABLE'; throw x;
  }
  const r = rawRow(o.code) || {};
  return {
    code: norm(o.code), status: o.status || null, currency: inv.currency || null,
    lines: inv.lines || [], subtotal: inv.subtotal == null ? null : Number(inv.subtotal),
    hash: hashOf(inv),
    agreed: { at: r.agree_at || null, by: r.agree_by || null, device: r.agree_device || null, total: r.agree_total == null ? null : Number(r.agree_total), hash: r.agree_hash || null },
  };
}

// التأكيد: البصمة اللي العميل شافها لازم تساوي بصمة السيرفر دلوقتي — وإلا رفض
function confirm({ code, user, hash, device, ip }) {
  ensure();
  const c = card(code);
  const r = rawRow(c.code);
  if (r && r.agree_at) throw err(409, 'الاتفاق متأكد بالفعل في ' + r.agree_at + ' — مفيش تأكيد تاني.');
  const given = String(hash || '').trim().toLowerCase();
  if (!given) throw err(400, 'التأكيد لازم يتبعت بالبصمة اللي الشاشة عرضتها (agree_hash).');
  if (given !== c.hash) throw err(409, 'الأرقام اتغيرت بعد ما عرضناها عليك — افتح البطاقة تاني واقرأ الأرقام الحالية.');
  const at = D.now();
  D.db.prepare('UPDATE operations SET agree_hash=?, agree_at=?, agree_by=?, agree_device=?, agree_total=?, agree_lines=? WHERE code=?')
    .run(c.hash, at, String((user && user.username) || ''), String(device || '').slice(0, 120) || null, c.subtotal, JSON.stringify(c.lines), c.code);
  try { D.audit((user && user.username) || 'system', 'trip_agree_confirm', 'operations', c.code, { hash: c.hash, total: c.subtotal, device: device || null, ip: ip || null }); } catch (e) { /* التدقيق مش شرط لصحة التأكيد هنا — الحقول نفسها هي الإثبات */ }
  try { D.bump(); } catch (e) { }
  return card(c.code);
}

function agreed(code) { const r = rawRow(code); return !!(r && r.agree_at); }
// بوابة بداية النقلة: مفيش بداية قبل تأكيد العميل (بتتنادى من مسار المرحلة — مش من الشاشة)
// الحالات اللي معناها النقلة بدأت خلاص — الحارس على الانتقالات الجديدة بس
// (أمر main ٢٨ ديسمبر: متكسرش نقلة شغالة بالفعل بدأت قبل النشر)
const STARTED = ['في الطريق', 'تم التسليم', 'مقفلة مالياً', 'مقفلة', 'منتهية', 'ملغاة', 'ملغية'];
function startGate(code) {
  const r = rawRow(code);
  if (!r) return { ok: false, reason: 'النقلة غير موجودة.' };
  if (r.agree_at) return { ok: true, at: r.agree_at, by: r.agree_by || null };
  if (STARTED.includes(String(r.status || ''))) return { ok: true, skipped: 'already_started', status: r.status };
  const o = opOf(code);
  const client = String((o && o.client) || '').trim();
  if (!client) return { ok: true, skipped: 'no_client' };   // نقلة من غير عميل مالهاش اتفاق يتأكد
  return { ok: false, reason: 'النقلة ' + norm(code) + ' مابتبدأش قبل ما العميل يأكد اتفاق الأرقام في التطبيق.', code: 'AGREE_NOT_CONFIRMED' };
}

function clientOwnsTrip(u, code) {
  const party = String((u && u.party) || ''); const cd = norm(code);
  if (!party || !cd) return false;
  const o = opOf(cd);
  return !!o && String(o.client || '') === party;
}
function isStaff(u) { return !!u && ['admin', 'executive', 'operations', 'ops_mgr', 'accountant', 'acc_mgr'].includes(String(u.role || '')); }

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid } = ctx;
  const wrap = (fn) => { try { return fn(); } catch (e) { if (e.status === 404) throw bad(e.message); if (e.status === 403) throw forbid(e.message); throw bad(e.message); } };
  // العميل: GET /api/portal/shipments/<code>/agreement · POST /api/portal/shipments/<code>/agree/confirm
  if (p[0] === 'portal' && p[1] === 'shipments' && p[2] && p[3] === 'agreement' && method === 'GET') {
    if (!u) throw forbid('محتاج تسجيل دخول');
    if (!clientOwnsTrip(u, p[2])) throw forbid('الاتفاق بيتعرض لصاحب النقلة بس.');
    return send(res, 200, wrap(() => card(decodeURIComponent(p[2])))), true;
  }
  if (p[0] === 'portal' && p[1] === 'shipments' && p[2] && p[3] === 'agree' && p[4] === 'confirm' && method === 'POST') {
    if (!u) throw forbid('محتاج تسجيل دخول');
    if (!clientOwnsTrip(u, p[2])) throw forbid('التأكيد من حق صاحب النقلة بس.');
    const b = (await readBody(req, 4000)) || {};
    return send(res, 200, wrap(() => confirm({ code: decodeURIComponent(p[2]), user: u, hash: b.agree_hash || b.hash, device: b.device, ip: (req.socket && req.socket.remoteAddress) || null }))), true;
  }
  // الستاف: GET /api/ops/<code>/agreement
  // DEF-ORD-02 (٣١ ديسمبر ٢٠٢٦، أمر main): العميل يرفض اتفاق الأرقام بسبب مكتوب.
  // كان فيه تأكيد بس — العميل اللي الأرقام غلط عنده ماكانش قادر يقول ليه، والتشغيل بيشوف نقلة واقفة بلا تفسير.
  if (p[0] === 'portal' && p[1] === 'shipments' && p[2] && p[3] === 'agreement' && p[4] === 'reject' && method === 'POST') {
    if (!clientOwnsTrip(u, p[2])) throw forbid('رفض الاتفاق من حق صاحب النقلة بس.');
    const b = (await readBody(req, 4000)) || {};
    const reason = String((b && (b.reason || b.note)) || '').trim();
    if (reason.length < 5) throw bad('سبب رفض الاتفاق مطلوب (٥ حروف على الأقل) — مفيش رفض صامت.');
    const code = norm(p[2]);
    const r0 = rawRow(code); if (!r0) throw err(404, 'النقلة غير موجودة');
    if (r0.agree_at) throw bad('الاتفاق متأكد بالفعل — مفيش رفض بعد التأكيد.');
    const who = (u && (u.username || u.name)) || 'client';
    D.db.prepare('UPDATE operations SET agree_reject_reason=?, agree_reject_by=?, agree_reject_at=? WHERE code=?').run(reason.slice(0, 300), who, D.now(), code);
    try { D.audit(who, 'trip_agree_reject', 'operations', code, { reason: reason.slice(0, 300) }); } catch (e) {}
    try { const o2 = opOf(code) || {}; const ids = [].concat(require('./notify').party(o2.supplier || '') || []); require('./notify').safe(() => require('./notify').notify(ids, { title: 'العميل رفض اتفاق أرقام الرحلة', body: 'النقلة ' + code + ': ' + reason.slice(0, 160), url: '/staff/#/operations/' + code, tag: 'agree-rej-' + code, type: 'trip' })); } catch (e) {}
    try { D.bump(); } catch (e) {}
    return send(res, 200, { ok: true, rejected: true, reason: reason.slice(0, 300) }), true;
  }
  if (p[0] === 'ops' && p[1] && p[2] === 'agreement' && method === 'GET') {
    if (!isStaff(u)) throw forbid('غير مسموح');
    return send(res, 200, wrap(() => card(decodeURIComponent(p[1])))), true;
  }
  return false;
}

module.exports = { ensure, card, confirm, agreed, startGate, hashOf, normLines, route, clientOwnsTrip };
try { ensure(); } catch (e) { console.error('tripagree ensure: ' + (e && e.message)); }
