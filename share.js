'use strict';
// رابط متابعة الرحلة للعميل (من غير تسجيل دخول). الرابط نفسه هو المفتاح، وبيعرض حالة الرحلة بس:
// من فين لفين، والمرحلة الحالية. مفيش لوحة ولا سواق ولا اسم عميل ولا أسعار ولا موقع على الخريطة.
// بيقف لوحده بعد التسليم بعدد أيام من الإعدادات (share_link_days_after_delivery)، وبعد الإلغاء فوراً.
//   /s/<token>            صفحة المتابعة (share.html)
//   /api/share/<token>    GET الحالة
const crypto = require('node:crypto');
const D = require('./db'); const K = require('./compute');

const TOKEN_RE = /^[A-Za-z0-9_-]{24,64}$/;
const SG = require('./stages');   // 2026-12-14: المراحل ١٥ — العميل بيشوف ١٠ منها
const CLIENT_STAGE_NOS = SG.CLIENT_STAGES.slice(); const CLIENT_STAGE_LIST = CLIENT_STAGE_NOS.map((n) => SG.NAMES[n]);
const ext = (s) => s === 'مقفلة مالياً' ? 'تم التسليم' : s;   // الإقفال المالي شأن داخلي
const MAX_LINKS_PER_OP = 5;                                      // حد أقصى للروابط المفتوحة على رحلة واحدة

const hits = new Map();
function tooMany(key, max) { const now = Date.now(); let r = hits.get(key); if (!r || now - r.t > 60000) { r = { n: 0, t: now }; hits.set(key, r); } r.n++; if (hits.size > 5000) for (const [k, v] of hits) if (now - v.t > 60000) hits.delete(k); return r.n > max; }

const daysSince = (iso) => { const t = Date.parse(String(iso || '').slice(0, 10)); return Number.isFinite(t) ? Math.floor((Date.now() - t) / 86400000) : 0; };

// هل الرابط لسه صالح؟ (الرحلة موجودة ومعتمدة ومتلغتش، ولو اتسلّمت فالمهلة ما خلصتش)
function state(o, S) {
  if (!o || (o.approval && o.approval !== 'معتمد')) return 'gone';
  if (o.status === 'ملغاة') return 'gone';
  const st = ext(o.status);
  if (st === 'تم التسليم') { const keep = Number.isFinite(+S.share_link_days_after_delivery) ? +S.share_link_days_after_delivery : 2; return daysSince(o.delivery_date) > keep ? 'gone' : 'delivered'; }
  return 'open';
}

function create(opCode, by) {
  const c = K.computeAll(); const o = c.maps.ops.get(opCode); if (!o) return { error: 'الرحلة غير موجودة' };
  if (state(o, c.S) === 'gone') return { error: 'الرحلة لسه مش معتمدة أو اتلغت أو خلص وقت المتابعة بعد التسليم' };
  const live = D.db.prepare('SELECT COUNT(*) n FROM share_links WHERE operation=? AND revoked=0').get(opCode).n;
  if (live >= MAX_LINKS_PER_OP) return { error: 'عندك روابط كتير مفتوحة على الرحلة دي. أوقف رابط قديم الأول.' };
  const token = crypto.randomBytes(24).toString('base64url');
  D.db.prepare('INSERT INTO share_links(token,operation,created_at,created_by) VALUES(?,?,?,?)').run(token, opCode, D.now(), by || null);
  D.audit(by || '', 'share_link_create', 'operations', opCode);
  return { token, path: '/s/' + token };
}
function revokeAll(opCode, by) { const r = D.db.prepare('UPDATE share_links SET revoked=1 WHERE operation=? AND revoked=0').run(opCode); D.audit(by || '', 'share_link_stop', 'operations', opCode); return r.changes; }
const linksOf = (opCode) => D.db.prepare('SELECT token, created_at, created_by, views FROM share_links WHERE operation=? AND revoked=0 ORDER BY id DESC').all(opCode).map(r => ({ token: r.token, path: '/s/' + r.token, created_at: r.created_at, views: r.views || 0 }));

async function publicRoute({ res, p, method, send, ip }) {
  if (p[0] !== 'share') return false;
  const gone = () => (send(res, 404, { error: 'رابط المتابعة غير صالح أو انتهى. اطلب رابط جديد من الشركة أو من حسابك.' }), true);
  if (method !== 'GET') return gone();
  if (tooMany('ip|' + ip, 120)) return send(res, 429, { error: 'محاولات كثيرة، انتظر دقيقة' }), true;
  if (!p[1] || p[2] || !TOKEN_RE.test(p[1])) return gone();
  const L = D.db.prepare('SELECT * FROM share_links WHERE token=?').get(p[1]); if (!L || L.revoked) return gone();
  const c = K.computeAll(); const o = c.maps.ops.get(L.operation); const st = state(o, c.S); if (st === 'gone') return gone();
  D.db.prepare('UPDATE share_links SET views=COALESCE(views,0)+1, last_at=? WHERE id=?').run(D.now(), L.id);
  const status = ext(o.status); const sno = SG.stageNoOf(o); let stage = 0; for (let k = 0; k < CLIENT_STAGE_NOS.length; k++) if (CLIENT_STAGE_NOS[k] <= sno) stage = k;
  return send(res, 200, { company: c.S.company_name, whatsapp: c.S.emergency_whatsapp || '', from_place: o.from_place || '', to_place: o.to_place || '', status, stage, stage_no: sno, stages: CLIENT_STAGE_LIST, delivered: st === 'delivered', delivery_date: st === 'delivered' ? o.delivery_date || null : null }), true;
}

module.exports = { publicRoute, create, revokeAll, linksOf, state, TOKEN_RE };
