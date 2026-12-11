'use strict';
/* ==========================================================================
   secretsui.js — واجهة المالك لخزنة الأسرار + قفل TOTP
   - مفيش أي مسار بيرجّع قيمة سر. أسماء وحالة وسجل بس.
   - الصلاحية: المالك فقط (itperms.isOwner).
   - القفل: كل مسار غير gate/* محتاج جلسة كود صالحة (١٥ دقيقة).
   ========================================================================== */
const D = require('./db');
const SEC = require('./secrets');
const IT = require('./itperms');
const G = require('./vaultgate');
const NAME_RE = /^[A-Za-z0-9_.:-]{2,64}$/;

function cookies(req) {
  const out = {};
  for (const part of String((req && req.headers && req.headers.cookie) || '').split(';')) {
    const i = part.indexOf('='); if (i < 0) continue;
    out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}
function clientIp(req) {
  const xf = String((req && req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim();
  return xf || String((req && req.socket && req.socket.remoteAddress) || '');
}
const vgCookie = (tok) => 'vg=' + tok + '; HttpOnly; Path=/; SameSite=Strict; Max-Age=' + (15 * 60);

async function route({ req, res, p, method, send, readBody, bad, forbid, nf, u }) {
  if (!u || !IT.isOwner(u)) throw forbid('خزنة الأسرار للمالك فقط');

  const ip = clientIp(req);
  const vgTok = cookies(req).vg || '';
  const fail = (e) => send(res, e.status || 400, { error: e.message || 'خطأ', need_gate: true, locked_until: e.locked_until || null });

  /* ---------- مسارات القفل ---------- */
  if (p[1] === 'gate') {
    const sub = p[2] || '';
    try {
      if (method === 'GET' && !sub) return send(res, 200, G.status(u.username, vgTok, ip));
      if (method === 'POST' && sub === 'enroll') return send(res, 200, G.enroll(u.username));
      if (method === 'POST' && sub === 'confirm') {
        const b = await readBody(req);
        const r = G.confirm(u.username, String(b.code || ''), ip);
        const s = G.newSession(u.id);
        return send(res, 200, { ok: true, codes: r.codes, expires_at: s.expires_at }, { 'Set-Cookie': vgCookie(s.token) });
      }
      if (method === 'POST' && sub === 'verify') {
        const b = await readBody(req);
        G.verifyCode(u.username, String(b.code || ''), ip);
        const s = G.newSession(u.id);
        return send(res, 200, { ok: true, expires_at: s.expires_at }, { 'Set-Cookie': vgCookie(s.token) });
      }
      if (method === 'POST' && sub === 'recovery') {
        const b = await readBody(req);
        const left = G.useRecovery(u.username, String(b.code || ''), ip);
        const s = G.newSession(u.id);
        return send(res, 200, { ok: true, left, expires_at: s.expires_at }, { 'Set-Cookie': vgCookie(s.token) });
      }
      if (method === 'POST' && sub === 'regen') {
        if (!G.sessionOf(vgTok)) return send(res, 401, { error: 'محتاج كود الأول', need_gate: true });
        return send(res, 200, { codes: G.regenRecovery(u.username, ip) });
      }
      if (method === 'POST' && sub === 'logout') {
        G.killSession(vgTok);
        return send(res, 200, { ok: true }, { 'Set-Cookie': 'vg=; Path=/; Max-Age=0' });
      }
    } catch (e) { return fail(e); }
    throw nf();
  }

  /* ---------- البوابة ---------- */
  if (!G.sessionOf(vgTok)) {
    return send(res, 401, { error: 'الخزنة مقفولة: ادخل كود التطبيق', need_gate: true, enrolled: G.enrolled() });
  }

  /* ---------- الخزنة ---------- */
  if (method === 'GET' && p[1] === 'log') return send(res, 200, { rows: SEC.log(200) });
  if (method === 'GET') {
    const st = SEC.status();
    return send(res, 200, {
      key_ready: SEC.keyReady(),
      names: st.rows.map((r) => ({ name: r.name, cls: r.cls, present: r.present, enc: r.enc, where_stored: r.where_stored, note: r.note, last_used_at: r.last_used_at })),
      unclassified: st.unclassified, plain: st.plain
    });
  }
  if (method === 'POST' && p[1] === 'register') {
    const b = await readBody(req); const nm = String(b.name || '').trim();
    if (!NAME_RE.test(nm)) throw bad('اسم السر غير صالح (حروف إنجليزي وأرقام ونقطة/شرطة، 2-64)');
    SEC.register(nm, { cls: String(b.cls || 'سري'), note: String(b.note || '').slice(0, 200) });
    D.audit(u.username, 'secret_register', 'secrets', nm, {});
    return send(res, 200, { ok: true });
  }
  if (method === 'POST') {
    const b = await readBody(req); const nm = String(b.name || '').trim();
    if (!SEC.known(nm)) throw bad('السر مش مسجل في الخزنة — سجّله الأول');
    const val = String(b.value == null ? '' : b.value);
    if (val.length < 8) throw bad('القيمة 8 أحرف على الأقل');
    const r = SEC.set(nm, val, { actor: u.username, why: String(b.why || 'owner screen').slice(0, 200) });
    D.audit(u.username, 'secret_set', 'secrets', nm, { enc: !!r.enc });
    return send(res, 200, { ok: true, enc: !!r.enc });
  }
  throw nf();
}

module.exports = { route };
