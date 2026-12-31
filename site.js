'use strict';
// الموقع العام: أرقام حقيقية من النظام + عدّاد بسيط لاستخدام الموقع (من غير كوكيز ولا خدمات برة).
//   GET  /api/public/stats   (عام)  → عدد الرحلات التي سُلّمت والشاحنات والسائقين المعتمدين + أكثر الخطوط عملًا (مجمّعة، من غير أي بيانات عملاء)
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
  // 2026-12-21: الخط على العرض (offers) مش على العملية — القسم كان فاضي على الموقع العام
  // TEST-FILTER: الفلتر مكتوب صريح is_test=0 جوه الاستعلام — مفيش قايمة ولا عدّاد بدون فلتر
  try { routes = D.db.prepare(`SELECT f.from_place a, f.to_place b, COUNT(*) c FROM operations o JOIN offers f ON f.code=o.offer WHERE o.status IN (${qs}) AND f.from_place IS NOT NULL AND f.to_place IS NOT NULL AND f.from_place<>'' AND f.to_place<>'' AND CAST(COALESCE(o.is_test,0) AS REAL)=0 GROUP BY f.from_place, f.to_place HAVING c>=? ORDER BY c DESC LIMIT 30`).all(...DONE, ROUTE_MIN).map(r => ({ a: r.a, b: r.b, c: r.c })); } catch {}
  const _all = { delivered: one(`SELECT COUNT(*) c FROM operations WHERE status IN (${qs})`, ...DONE), trucks: one("SELECT COUNT(*) c FROM trucks WHERE approval='معتمد'"), drivers: one("SELECT COUNT(*) c FROM drivers WHERE approval='معتمد'") };   // 2026-12-14 (أمر المالك): الأرقام المعروضة تستثني بيانات الاختبار — دي أرقام الحقيقة
  cache = { delivered: one(`SELECT COUNT(*) c FROM operations WHERE status IN (${qs}) AND CAST(COALESCE(is_test,0) AS REAL)=0`, ...DONE), trucks: one("SELECT COUNT(*) c FROM trucks WHERE CAST(COALESCE(is_test,0) AS REAL)=0"), drivers: one("SELECT COUNT(*) c FROM drivers WHERE CAST(COALESCE(is_test,0) AS REAL)=0"), routes, with_demo: _all };   // 2026-12-14 (قرار المالك): الاعتماد غير مستخدم في القاعدة، فالعدّاد يعدّ is_test=0 فقط
  // 2026-12-13 (main 18:01Z): expose the truth next to the displayed numbers WITHOUT changing them.
  // The board shows counts that are mostly is_test=1 demo rows. Any UI that renders `trucks`/`drivers`/`delivered`
  // can read `demo` (true while the shown numbers include demo rows) and `real` (is_test=0 only) and label itself.
  // Additive only: existing keys keep their exact values and meaning, so nothing that reads them can break.
  const real = {
    delivered: one(`SELECT COUNT(*) c FROM operations WHERE status IN (${qs}) AND CAST(COALESCE(is_test,0) AS REAL)=0`, ...DONE),
    trucks: one("SELECT COUNT(*) c FROM trucks WHERE approval='معتمد' AND CAST(COALESCE(is_test,0) AS REAL)=0"),
    drivers: one("SELECT COUNT(*) c FROM drivers WHERE approval='معتمد' AND CAST(COALESCE(is_test,0) AS REAL)=0"),
    parties: one("SELECT COUNT(*) c FROM parties WHERE CAST(COALESCE(is_test,0) AS REAL)=0"),
  };
  cache.real = real;
  cache.demo = (real.delivered !== cache.delivered) || (real.trucks !== cache.trucks) || (real.drivers !== cache.drivers);
  cache.demo_note = cache.demo ? 'بيانات تجربة — ليست عمليات حقيقية' : '';
  cacheAt = Date.now(); return cache;
}
const day = () => require('./dzday').today();   // يوم القاهرة (Africa/Cairo — مع التوقيت الصيفي)
function bump(e) { if (EVENTS[e]) try { D.db.prepare('INSERT INTO site_events(day,ev,n) VALUES(?,?,1) ON CONFLICT(day,ev) DO UPDATE SET n=n+1').run(day(), e); } catch {} }
const hits = new Map();   // ip → [وقت الدقيقة، العدد]
function limited(ip) { const now = Math.floor(Date.now() / 60000); const h = hits.get(ip); if (!h || h[0] !== now) { hits.set(ip, [now, 1]); if (hits.size > 5000) hits.clear(); return false; } h[1]++; return h[1] > 30; }
async function publicTrack(code, opts) {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean || !/^[A-Z0-9-]{3,32}$/.test(clean)) return null;
  const K = require('./compute');
  const TR = require('./track');
  const c = K.computeAll();
  let o = c.maps.ops.get(clean);
  if (!o) {
    for (const row of c.R.operations) {
      if (String(row.code || '').toUpperCase() === clean) { o = row; break; }
    }
  }
  if (!o) return null;
  const st = String(o.status || '');
  const started = ['جاري التنفيذ', 'تم التحميل', 'في الطريق', 'تم التسليم', 'مقفلة مالياً'].includes(st);
  const loaded = ['تم التحميل', 'في الطريق', 'تم التسليم', 'مقفلة مالياً'].includes(st);
  const onRoad = ['في الطريق', 'تم التسليم', 'مقفلة مالياً'].includes(st);
  const delivered = ['تم التسليم', 'مقفلة مالياً'].includes(st);
  const settled = st === 'مقفلة مالياً';
  const active = TR.ACTIVE.includes(st);
  const drv = c.maps.drv.get(o.driver);
  const lv = TR.live(o.code, active);
  const pathPts = TR.pathOf(o.code);
  const L = TR.linkOf(o.code);
  const aud = D.db.prepare('SELECT action, at FROM audit WHERE entity=? AND code=? ORDER BY id ASC').all('operations', o.code);
  const atOf = (act) => (aud.find(x => x.action === act) || {}).at || null;
  const stages = [
    { key: 'new', label: 'طلب جديد', done: true, at: o.created_at || null },
    { key: 'approved', label: 'تسعير واعتماد', done: true, at: o.start_date || o.created_at || null },
    { key: 'assigned', label: 'إسناد لسائق', done: !!(o.driver && o.truck), at: atOf('assign_driver') || o.start_date || null },
    { key: 'loaded', label: 'تحميل', done: loaded, at: atOf('driver_load') || (loaded ? o.start_date : null) },
    { key: 'road', label: 'في الطريق', done: onRoad, at: (L && L.first_at) || atOf('driver_road') || null },
    { key: 'delivered', label: 'تسليم', done: delivered, at: o.delivery_date || atOf('driver_deliver') || null },
    { key: 'settled', label: 'تسوية وإثبات', done: settled || !!(o.pod && o.pod !== 'ناقص'), at: settled ? o.updated_at : null }
  ];
  // 2026-12-08 (قرار محمد): رابط التتبع يقفل بعد التسليم أو بعد ٣٠ يوم من إنشاء النقلة
  const QR_LOCK_DAYS = 30;
  const createdMs = Date.parse(String(o.created_at || o.start_date || ''));
  const ageDays = Number.isFinite(createdMs) ? (Date.now() - createdMs) / 86400000 : 0;
  let qrLock = null;
  if (delivered) qrLock = { locked: true, reason: 'delivered', at: String(o.delivery_date || '').slice(0, 10) || null };
  else if (/ملغ/.test(st)) qrLock = { locked: true, reason: 'cancelled', at: null };
  else if (ageDays > QR_LOCK_DAYS) qrLock = { locked: true, reason: 'expired', at: null };
  const shortName = (n) => { const p = String(n || '').trim().split(/\s+/).filter(Boolean); return p.length > 1 ? `${p[0]} ${p[1][0]}.` : (p[0] || 'سائق معتمد'); };
  const out = {
    code: o.code,
    from_place: o.from_place || '',
    to_place: o.to_place || '',
    cargo: o.cargo || '',
    tons: o.tons ?? null,
    status: st,
    active,
    started,
    stages,
    driver: o.driver ? { plate: o.plate || '' } : null,   // 2026-12-08: الصفحة العامة لوحة فقط — لا اسم سائق ولا تليفون
    lock: qrLock,
    live: qrLock ? null : lv,
    path: qrLock ? [] : pathPts.slice(-60),
    location_locked: active && !lv,
    pod: { has_pod: !!(o.pod && o.pod !== 'ناقص'), status: o.pod || '', at: o.delivery_date || null },
    updated_at: (lv && lv.ts ? new Date(lv.ts).toISOString() : null) || o.updated_at || o.created_at || D.now()
  };
  if (opts && opts.safe) { delete out.live; delete out.path; delete out.driver; }   // 2026-12-09: النقطة العامة بالكود من غير موقع ولا سواق — الموقع الحقيقي في /w/<wtoken> بس
  return out;
}
function publicAds() {
  const S = D.getSettings();
  const cfg = (S && S.ads) || {};
  const globalOff = cfg.global_off === true;
  const slots = cfg.slots || {};
  return { enabled: !globalOff, slots };
}
async function publicRoute({ req, res, p, method, send, readBody, ip }) {
  // ٢٨ ديسمبر ٢٠٢٦ (بند todo-01M9ZFAV9V3MHCXS418EF0FA7F): مساعد صفحة الطلب بيقرا `/landing-knowledge.json`
  // وكان ٤٠٤ على برود — الملف في جذر الريبو مش في public/، فمفيش حاجة بتخدمه كـURL.
  // الراوت بيرجّعه زي ما هو (قراءة بس، مفيش بيانات مستخدمين — ملف معرفة ثابت).
  if (p[0] === 'landing-knowledge.json' && method === 'GET') {
    try {
      const raw = require('node:fs').readFileSync(require('node:path').join(__dirname, 'landing-knowledge.json'), 'utf8');
      JSON.parse(raw);   // ملف مش JSON سليم = ٥٠٠ واضح، مش ملف مكسور للعميل
      return send(res, 200, raw, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=300' }), true;
    } catch (e) { return send(res, 500, { error: 'ملف معرفة صفحة الطلب غير متاح', error_en: 'Landing knowledge file unavailable' }), true; }
  }
  if (p[0] === 'public' && p[1] === 'stats' && method === 'GET') return send(res, 200, stats()), true;
  if (p[0] === 'public' && p[1] === 'ads' && method === 'GET') return send(res, 200, publicAds()), true;
  if (p[0] === 'public' && p[1] === 'watch' && p[2] && method === 'GET') {   // 2026-12-08: تتبع بتوكن مشاركة
    const TR = require('./track');
    if (TR.tooMany('watch|' + String(p[2]).slice(0, 10), 240)) return send(res, 429, { error: 'محاولات كثيرة، انتظر دقيقة' }), true;
    const data = await publicWatch(p[2]);
    if (!data) return send(res, 404, { error: 'هذا الرابط انتهى أو الشحنة اكتملت.' }), true;
    return send(res, 200, data), true;
  }
  if (p[0] === 'public' && p[1] === 'track' && p[2] && method === 'GET') {
    if (limited(ip)) return send(res, 429, { error: 'محاولات كثيرة، انتظر دقيقة' }), true;
    // 2026-12-18: رقم شحنة مستقل DZ+١٠ — التتبع العام المحدود (مفيش أي حقل مالي أو شخصي)
    if (/^DZ[A-Z0-9]{10}$/i.test(String(p[2]).trim())) {
      const PTt = require('./pubtrack');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      const d = PTt.payload(p[2]);
      return d ? (send(res, 200, d), true) : (send(res, 404, { error: 'رقم التتبع غير صالح أو متوقف' }), true);
    }
    const x = String(p[2]);
    // 2026-12-09: توكن مشاركة → البيانات الكاملة (مثل /w/)؛ توكن غير معروف → 404؛ وإلا كود نقلة → المراحل فقط من غير موقع
    const TRt = require('./track'); const tk = TRt.watchOf(x);
    if (tk) { const full = await publicWatch(x); return full ? (send(res, 200, full), true) : (send(res, 404, { error: 'هذا الرابط انتهى أو الشحنة اكتملت.' }), true); }
    if (!/^[A-Z]{2,4}-\d{4}-\d{1,6}$/i.test(x) && x.length >= 20) return send(res, 404, { error: 'هذا الرابط انتهى أو الشحنة اكتملت.' }), true;
    const data = await publicTrack(x, { safe: true });
    if (!data) return send(res, 404, { error: 'رقم غير صحيح' }), true;
    return send(res, 200, data), true;
  }
  if (p[0] === 'site-event' && method === 'POST') {
    const b = await readBody(req, 2000); const e = String((b && b.e) || '');
    if (req.headers['x-requested-with'] === 'app' && !limited(ip)) bump(e);
    return send(res, 200, { ok: true }), true;
  }
  return false;
}
async function route({ res, p, method, u, send, forbid }) {
  if (p[0] !== 'site-stats' || method !== 'GET') return false;
  if (!['admin', 'executive'].includes(u.role) && !require('./perms').can(u, 'sitestats', 'view')) throw forbid();
  const from = require('./dzday').addDays(require('./dzday').today(), -29);
  const rows = D.db.prepare('SELECT day, ev, n FROM site_events WHERE day>=? ORDER BY day').all(from);
  const totals = Object.fromEntries(Object.keys(EVENTS).map(k => [k, 0])); const days = {};
  for (const r of rows) { totals[r.ev] = (totals[r.ev] || 0) + r.n; (days[r.day] = days[r.day] || {})[r.ev] = r.n; }
  send(res, 200, { from, labels: EVENTS, totals, days: Object.entries(days).map(([d, v]) => Object.assign({ day: d }, v)), public: stats() }); return true;
}
async function publicWatch(token) {   // 2026-12-08: صفحة تتبع للقراءة فقط بتوكن مشاركة — بدون أسعار وبدون بيانات عميل
  const TR = require('./track');
  const L = TR.watchOf(token);
  if (!L || L.revoked) return null;
  const K = require('./compute'); const c = K.computeAll();
  const o = c.maps.ops.get(L.operation);
  if (!o) return null;
  if (!TR.ACTIVE.includes(String(o.status || ''))) return null;   //   يُقفل عندما تنتهي الشحنة
  return await publicTrack(o.code);
}

module.exports = { publicRoute, route, stats, bump, EVENTS, publicWatch };
