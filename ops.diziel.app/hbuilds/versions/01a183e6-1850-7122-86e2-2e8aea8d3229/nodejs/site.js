'use strict';
// الموقع العام: أرقام حقيقية من النظام + عدّاد بسيط لاستخدام الموقع (من غير كوكيز ولا خدمات برة).
//   GET  /api/public/stats   (عام)  → عدد الرحلات اللي اتسلّمت والشاحنات والسائقين المعتمدين + أكتر الخطوط شغل (مجمّعة، من غير أي بيانات عملاء)
//   POST /api/site-event     (عام)  → { e } يزوّد عدّاد اليوم للحدث ده (قائمة أحداث ثابتة، وحد أقصى لكل جهاز في الدقيقة)
//   GET  /api/site-stats     (الإدارة والتنفيذي) → إجمالي كل حدث في آخر 30 يوم + كل يوم
const D = require('./db');
const DONE = ['تم التسليم', 'مقفلة مالياً'];
const EVENTS = { visit: 'زيارة للصفحة الرئيسية', calc: 'حساب سعر', wa: 'ضغطة واتساب', play: 'ضغطة جوجل بلاي', signup: 'فتح إنشاء حساب', login: 'فتح الدخول', track: 'تتبع شحنة', intl: 'زيارة صفحة نقل دولي', book_intl: 'حجز نقل دولي' };
const ROUTE_MIN = 3;   // الخط مايظهرش في الموقع غير لو اتنفذ عليه 3 رحلات على الأقل
let cache = null, cacheAt = 0;
function stats() {
  if (cache && Date.now() - cacheAt < 10 * 60 * 1000) return cache;
  const one = (sql, ...a) => { try { return D.db.prepare(sql).get(...a).c || 0; } catch { return 0; } };
  const qs = DONE.map(() => '?').join(',');
  let routes = [];
  try { routes = D.db.prepare(`SELECT from_place a, to_place b, COUNT(*) c FROM operations WHERE status IN (${qs}) AND from_place IS NOT NULL AND to_place IS NOT NULL AND from_place<>'' AND to_place<>'' GROUP BY from_place, to_place HAVING c>=? ORDER BY c DESC LIMIT 30`).all(...DONE, ROUTE_MIN).map(r => ({ a: r.a, b: r.b, c: r.c })); } catch {}
  cache = { delivered: one(`SELECT COUNT(*) c FROM operations WHERE status IN (${qs})`, ...DONE), trucks: one("SELECT COUNT(*) c FROM trucks WHERE approval='معتمد'"), drivers: one("SELECT COUNT(*) c FROM drivers WHERE approval='معتمد'"), routes };
  cacheAt = Date.now(); return cache;
}
const day = () => new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);   // يوم القاهرة
function bump(e) { if (EVENTS[e]) try { D.db.prepare('INSERT INTO site_events(day,ev,n) VALUES(?,?,1) ON CONFLICT(day,ev) DO UPDATE SET n=n+1').run(day(), e); } catch {} }
const hits = new Map();   // ip → [وقت الدقيقة، العدد]
function limited(ip) { const now = Math.floor(Date.now() / 60000); const h = hits.get(ip); if (!h || h[0] !== now) { hits.set(ip, [now, 1]); if (hits.size > 5000) hits.clear(); return false; } h[1]++; return h[1] > 30; }
async function publicRoute({ req, res, p, method, send, readBody, ip }) {
  if (p[0] === 'public' && p[1] === 'stats' && method === 'GET') return send(res, 200, stats()), true;
  if (p[0] === 'site-event' && method === 'POST') {
    const b = await readBody(req, 2000); const e = String((b && b.e) || '');
    if (req.headers['x-requested-with'] === 'app' && !limited(ip)) bump(e);
    return send(res, 200, { ok: true }), true;
  }
  return false;
}
async function route({ res, p, method, u, send, forbid }) {
  if (p[0] !== 'site-stats' || method !== 'GET') return false;
  if (!['admin', 'executive'].includes(u.role)) throw forbid();
  const from = new Date(Date.now() + 2 * 3600e3 - 29 * 86400e3).toISOString().slice(0, 10);
  const rows = D.db.prepare('SELECT day, ev, n FROM site_events WHERE day>=? ORDER BY day').all(from);
  const totals = Object.fromEntries(Object.keys(EVENTS).map(k => [k, 0])); const days = {};
  for (const r of rows) { totals[r.ev] = (totals[r.ev] || 0) + r.n; (days[r.day] = days[r.day] || {})[r.ev] = r.n; }
  send(res, 200, { from, labels: EVENTS, totals, days: Object.entries(days).map(([d, v]) => Object.assign({ day: d }, v)), public: stats() }); return true;
}
module.exports = { publicRoute, route, stats, bump, EVENTS };
