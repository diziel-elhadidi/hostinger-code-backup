'use strict';
/* ==========================================================================
   secretsui.js — واجهة المالك لخزنة الأسرار (إدخال / تدوير فقط)
   - مفيش أي مسار بيرجّع قيمة سر. أسماء وحالة وسجل بس.
   - الصلاحية: المالك فقط (itperms.isOwner) — الأدمن والتنفيذي مالهمش وصول.
   - كل كتابة بتتسجل في secret_access_log عن طريق secrets.set()
   ========================================================================== */
const D = require('./db');
const SEC = require('./secrets');
const IT = require('./itperms');
const NAME_RE = /^[A-Za-z0-9_.:-]{2,64}$/;

async function route({ req, res, p, method, send, readBody, bad, forbid, nf, u }) {
  if (!u || !IT.isOwner(u)) throw forbid('خزنة الأسرار للمالك فقط');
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
