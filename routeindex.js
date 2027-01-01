'use strict';
// ============================================================================
// routeindex.js — مؤشر أسعار الخطوط الأسبوعي كمنتج اشتراك (بند: مؤشر أسعار الخطوط)
//   الفكرة: price_log فيه كل سعر قيل على كل خط. المؤشر بيجمّعه أسبوعيًا لكل خط:
//   عدد الأسعار، وأقل/متوسط/أعلى سعر للشاحنة وللطن، من نفس الجانب (مورد/عميل) ونفس العملة.
//
//   القاعدة (أمر محمد): مفيش أرقام مخترعة. خط عليه أسعار أقل من الحد الأدنى (افتراضيًا ٣)
//   بيطلع «بيانات غير كافية» ومؤشره null — مش متوسط من سعرين ولا صفر.
//
//   المنتج: مؤشر الأسبوع بيتشاف للمشتركين (جدول route_index_subs) وللإدارة والحسابات،
//   وبيتبعت كصفحة أو نص إيميل عربي/إنجليزي (emailText) — الإرسال نفسه من مسار الإرسال المعتمد.
//
//   GET  /api/route-index?week=YYYY-Www[&format=text][&side=مورد|عميل]
//   GET  /api/route-index/subscribers
//   POST /api/route-index/subscribe {client, plan, from_date, to_date}
// ============================================================================
let _x = null;
function setDb(x) { _x = x; return module.exports; }
function DB() {
  if (_x) return _x;
  const d = require('./db');
  _x = { db: d.db, now: d.now, audit: d.audit, getSettings: d.getSettings };
  try { ensure(); } catch (e) { console.error('routeindex.ensure', e && e.message); }
  return _x;
}
function ensure() {
  const x = DB();
  x.db.exec(`CREATE TABLE IF NOT EXISTS route_index_subs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, client TEXT NOT NULL, plan TEXT, from_date TEXT, to_date TEXT,
    state TEXT NOT NULL DEFAULT 'ساري', by TEXT, at TEXT)`);
  x.db.exec('CREATE INDEX IF NOT EXISTS ix_route_index_subs_client ON route_index_subs(client, state)');
}

const N = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const r2 = (v) => (v == null ? null : Math.round(Number(v) * 100) / 100);
const MIN_SAMPLES = 3;

// ---- الأسابيع (ISO: الاثنين بداية الأسبوع) ----
function weekOfDate(dateStr) {
  const d = new Date(String(dateStr || '').slice(0, 10) + 'T00:00:00Z');
  if (!Number.isFinite(d.getTime())) return null;
  const day = d.getUTCDay() || 7; d.setUTCDate(d.getUTCDate() + 4 - day);
  const y = d.getUTCFullYear(); const w = Math.ceil(((d - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7);
  return y + '-W' + String(w).padStart(2, '0');
}
function weekRange(week) {
  const m = /^(\d{4})-W(\d{1,2})$/.exec(String(week || '').trim());
  if (!m) return null;
  const y = +m[1], w = +m[2];
  if (!(w >= 1 && w <= 53)) return null;
  const jan4 = new Date(Date.UTC(y, 0, 4)); const dow = jan4.getUTCDay() || 7;
  const mon = new Date(jan4.getTime() - (dow - 1) * 864e5 + (w - 1) * 7 * 864e5);
  const end = new Date(mon.getTime() + 6 * 864e5);
  const iso = (d) => d.toISOString().slice(0, 10);
  return { week: y + '-W' + String(w).padStart(2, '0'), start: iso(mon), end: iso(end), next: iso(new Date(end.getTime() + 864e5)) };
}

// ---- المؤشر: استعلام واحد بـGROUP BY ----
function buildIndex(opts) {
  opts = opts || {};
  const x = DB(); ensure();
  const rng = weekRange(opts.week) || weekRange(weekOfDate(opts.date || new Date().toISOString().slice(0, 10)));
  if (!rng) { const e = new Error('الأسبوع يجب أن يكون بالشكل YYYY-Www'); e.status = 400; throw e; }
  const minSamples = Number(opts.minSamples) > 0 ? Math.floor(Number(opts.minSamples)) : MIN_SAMPLES;
  const side = opts.side ? String(opts.side) : null;
  const sql = `SELECT from_place, to_place, side, COALESCE(currency,'EGP') cur, COUNT(*) n,
      MIN(per_truck) truck_min, AVG(per_truck) truck_avg, MAX(per_truck) truck_max,
      MIN(CASE WHEN per_ton > 0 THEN per_ton END) ton_min, AVG(CASE WHEN per_ton > 0 THEN per_ton END) ton_avg, MAX(CASE WHEN per_ton > 0 THEN per_ton END) ton_max
    FROM price_log
    WHERE at >= ? AND at < ? AND COALESCE(per_truck,0) > 0 ${side ? 'AND side = ?' : ''}
    GROUP BY from_place, to_place, side, COALESCE(currency,'EGP')
    ORDER BY COUNT(*) DESC, from_place, to_place`;
  const rows = side ? x.db.prepare(sql).all(rng.start, rng.next, side) : x.db.prepare(sql).all(rng.start, rng.next);
  const lanes = rows.map(r => {
    const n = Number(r.n) || 0;
    const enough = n >= minSamples;
    return {
      from_place: r.from_place || '', to_place: r.to_place || '', side: r.side || '', currency: r.cur || 'EGP',
      samples: n,
      sufficient: enough,
      // مفيش بيانات كافية = مفيش مؤشر. الرقم بيبقى null مش صفر.
      index: enough ? { truck: { min: r2(r.truck_min), avg: r2(r.truck_avg), max: r2(r.truck_max) }, ton: r.ton_avg == null ? null : { min: r2(r.ton_min), avg: r2(r.ton_avg), max: r2(r.ton_max) } } : null
    };
  });
  const withIndex = lanes.filter(l => l.sufficient).length;
  return {
    week: rng.week, start: rng.start, end: rng.end, min_samples: minSamples, side: side || 'الكل',
    lane_count: lanes.length, indexed_count: withIndex, insufficient_count: lanes.length - withIndex,
    lanes,
    note: lanes.length === 0 ? 'مفيش أسعار مسجلة على price_log في الأسبوع ده — مفيش مؤشر' : (withIndex === 0 ? 'الأسعار أقل من الحد الأدنى لكل خط — مفيش مؤشر' : null)
  };
}

// ---- المشتركون ----
function subsOn(date) {
  const d = String(date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  try {
    return DB().db.prepare("SELECT * FROM route_index_subs WHERE state='ساري' AND (from_date IS NULL OR from_date<=?) AND (to_date IS NULL OR to_date>=?)").all(d, d);
  } catch (e) { return []; }
}
function isSubscriber(client, date) {
  if (!client) return false;
  return subsOn(date).some(s => String(s.client) === String(client));
}
function subscribe({ client, plan, from_date, to_date }, user) {
  const x = DB(); ensure();
  const c = String(client || '').trim();
  if (!c) { const e = new Error('العميل مطلوب'); e.status = 400; throw e; }
  const from = from_date ? String(from_date).slice(0, 10) : null, to = to_date ? String(to_date).slice(0, 10) : null;
  if (from && to && to < from) { const e = new Error('تاريخ النهاية قبل البداية'); e.status = 400; throw e; }
  // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
  let exists = null; try { exists = x.db.prepare('SELECT code FROM parties WHERE code=?').get(c); } catch (e) { exists = { code: c }; }
  if (!exists) { const e = new Error('العميل غير موجود: ' + c); e.status = 400; throw e; }
  const at = (x.now && x.now()) || new Date().toISOString();
  x.db.prepare("INSERT INTO route_index_subs(client,plan,from_date,to_date,state,by,at) VALUES(?,?,?,?,'ساري',?,?)").run(c, plan || null, from, to, String((user && (user.username || user.name)) || 'system'), at);
  try { x.audit((user && u_name(user)) || 'system', 'route_index_subscribe', 'route_index_subs', c, { plan: plan || null, from, to }); } catch (e) { }
  return { ok: true, client: c, plan: plan || null, from_date: from, to_date: to };
}
const u_name = (u) => String((u && (u.username || u.name)) || '').trim();

// ---- نص الإيميل/الصفحة — عربي وإنجليزي ----
const money = (v) => (v == null ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }));
function emailText(rep, lang) {
  const ar = lang !== 'en';
  const L = [];
  if (ar) {
    L.push('مؤشر أسعار الخطوط — أسبوع ' + rep.week + ' (' + rep.start + ' إلى ' + rep.end + ')');
    L.push('الحد الأدنى للعينة: ' + rep.min_samples + ' سعر للخط. الخطوط اللي أقل من كده بتظهر «بيانات غير كافية».');
    for (const l of rep.lanes) {
      if (!l.sufficient) { L.push('• ' + l.from_place + ' → ' + l.to_place + ' (' + l.side + '): بيانات غير كافية (' + l.samples + ' سعر)'); continue; }
      L.push('• ' + l.from_place + ' → ' + l.to_place + ' (' + l.side + ' · ' + l.currency + '): متوسط الشاحنة ' + money(l.index.truck.avg) + ' · أقل ' + money(l.index.truck.min) + ' · أعلى ' + money(l.index.truck.max) + ' · عدد الأسعار ' + l.samples);
    }
    if (!rep.lanes.length) L.push('مفيش أسعار مسجلة في الأسبوع ده.');
    L.push('— ديزل');
  } else {
    L.push('Lane price index — week ' + rep.week + ' (' + rep.start + ' to ' + rep.end + ')');
    L.push('Minimum sample: ' + rep.min_samples + ' prices per lane. Lanes below that show "insufficient data".');
    for (const l of rep.lanes) {
      if (!l.sufficient) { L.push('• ' + l.from_place + ' → ' + l.to_place + ' (' + l.side + '): insufficient data (' + l.samples + ' prices)'); continue; }
      L.push('• ' + l.from_place + ' → ' + l.to_place + ' (' + l.side + ' · ' + l.currency + '): truck avg ' + money(l.index.truck.avg) + ' · min ' + money(l.index.truck.min) + ' · max ' + money(l.index.truck.max) + ' · samples ' + l.samples);
    }
    if (!rep.lanes.length) L.push('No prices recorded for this week.');
    L.push('— Diziel');
  }
  return L.join('\n');
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'route-index') return false;
  const url = new URL(req.url, 'https://x');
  const role = String((u && u.role) || '');
  const STAFF = ['admin', 'executive', 'accountant', 'fin_mgr', 'acc_mgr', 'sales', 'sales_mgr'];
  if (method === 'GET' && p[1] === 'subscribers') {
    if (!['admin', 'executive', 'fin_mgr'].includes(role)) throw forbid('قايمة المشتركين للإدارة');
    return send(res, 200, { count: subsOn(new Date().toISOString().slice(0, 10)).length, subscribers: subsOn(new Date().toISOString().slice(0, 10)) }), true;
  }
  if (method === 'POST' && p[1] === 'subscribe') {
    if (!['admin', 'executive', 'fin_mgr'].includes(role)) throw forbid('اشتراك المؤشر للإدارة والمالية');
    const b = await readBody(req); return send(res, 200, subscribe(b || {}, u)), true;
  }
  if (method === 'GET' && !p[1]) {
    const party = String((u && u.party) || '');
    const staff = STAFF.includes(role);
    if (!staff && !isSubscriber(party)) throw forbid('مؤشر أسعار الخطوط للمشتركين — كلّمنا للاشتراك');
    const rep = buildIndex({ week: url.searchParams.get('week') || undefined, side: url.searchParams.get('side') || undefined });
    if (String(url.searchParams.get('format') || '') === 'text') {
      const txt = emailText(rep, url.searchParams.get('lang') || 'ar');
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(txt); return true;
    }
    return send(res, 200, rep), true;
  }
  throw nf('المسار غير موجود');
}

module.exports = { route, setDb, ensure, weekOfDate, weekRange, buildIndex, subsOn, isSubscriber, subscribe, emailText, MIN_SAMPLES };
