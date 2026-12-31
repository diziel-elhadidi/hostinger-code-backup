'use strict';
// ============================================================================
// roadguide.js — UJ-GAP-13 (٣١ ديسمبر ٢٠٢٦): دليل الطرق
//   كمائن (أكمنة/تحويلات) · محطات (وقود/خدمة) · حالة طريق · سعر سولار بالمحطة.
//   كل مدخل له: النوع، المسار (من>إلى) أو مكان، الوصف، المصدر، مين سجّله، ووقت السريان.
//   القراءة بتفلتر بالمسار وبالصلاحية الزمنية (الأحدث بيسود)، ومفيش أي حساب فلوس هنا.
// ============================================================================
const D = require('./db');
const S = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 160);
const KINDS = { ambush: 'كمين/تحويلة', station: 'محطة', road: 'حالة طريق', fuel: 'سعر سولار بمحطة' };
const KEYS = Object.keys(KINDS);
let _ready = false;

function ensure() {
  if (_ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS road_guide (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    route_from TEXT, route_to TEXT, place TEXT,
    title TEXT NOT NULL, note TEXT,
    price REAL, fuel TEXT,
    severity TEXT, source TEXT, reported_by TEXT,
    effective_at TEXT NOT NULL, expires_at TEXT,
    created_at TEXT NOT NULL
  )`);
  D.db.exec('CREATE INDEX IF NOT EXISTS road_guide_route ON road_guide(route_from, route_to, kind)');
  _ready = true;
}
const fail = (c, m) => { const e = new Error(m); e.status = c; return e; };
const routeKey = (f, t) => (f && t) ? (String(f) + '>' + String(t)) : '';

function add(b, by) {
  ensure();
  const x = b || {};
  const kind = S(x.kind, 20);
  if (!KEYS.includes(kind)) throw fail(400, 'نوع المدخل غير معروف — المسموح: ' + KEYS.join(' · '));
  const title = S(x.title, 160);
  if (title.length < 3) throw fail(400, 'اكتب وصف قصير للمدخل (٣ حروف على الأقل)');
  const source = S(x.source, 160);
  if (!source) throw fail(400, 'مصدر المعلومة مطلوب (سواق · عمليات · محطة · بلاغ)');
  const from = S(x.route_from, 60) || null, to = S(x.route_to, 60) || null;
  const eff = S(x.effective_at, 10) || new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(eff)) throw fail(400, 'تاريخ السريان لازم يكون YYYY-MM-DD');
  const price = x.price == null || x.price === '' ? null : Math.round((Number(x.price) || 0) * 100) / 100;
  if (kind === 'fuel' && !(price > 0)) throw fail(400, 'سعر السولار بالمحطة لازم يكون أكبر من صفر');
  const info = D.db.prepare('INSERT INTO road_guide(kind,route_from,route_to,place,title,note,price,fuel,severity,source,reported_by,effective_at,expires_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(kind, from, to, S(x.place, 120) || null, title, S(x.note, 400) || null, price, S(x.fuel, 20) || (kind === 'fuel' ? 'سولار' : null), S(x.severity, 20) || null, source, S(by, 60) || null, eff, S(x.expires_at, 10) || null, D.now());
  try { D.audit(S(by, 60) || 'system', 'road_guide_add', 'road_guide', String(info.lastInsertRowid), { kind, title, source, price }); } catch (e) { }
  return { id: Number(info.lastInsertRowid), kind, title, route: routeKey(from, to) || null, price, source, effective_at: eff };
}

// مدخلات مسار (أو كل المدخلات لو مفيش مسار) لحد تاريخ — الأحدث بيسود على نفس (النوع + العنوان)
function forRoute(from, to, asOf, kind) {
  ensure();
  const day = S(asOf, 10) || new Date().toISOString().slice(0, 10);
  const k = S(kind, 20);
  let rows = [];
  try {
    rows = (from && to)
      ? D.db.prepare('SELECT * FROM road_guide WHERE route_from=? AND route_to=? AND effective_at<=? ORDER BY effective_at DESC, id DESC').all(String(from), String(to), day)
      : D.db.prepare('SELECT * FROM road_guide WHERE effective_at<=? ORDER BY effective_at DESC, id DESC LIMIT 500').all(day);
  } catch (e) { rows = []; }
  const live = rows.filter((r) => !r.expires_at || String(r.expires_at) >= day);
  const seen = new Set(); const out = [];
  for (const r of live) {
    const key = r.kind + '|' + String(r.title || '').toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (k && r.kind !== k) continue;
    out.push({ id: r.id, kind: r.kind, kind_label: KINDS[r.kind] || r.kind, title: r.title, note: r.note, place: r.place, price: r.price == null ? null : Number(r.price), severity: r.severity, source: r.source, effective_at: r.effective_at });
  }
  return out;
}
// ملخص للمسار: عدد الأكمنة · المحطات · حالة الطريق · أرخص/أغلى سولار
function summary(from, to, asOf) {
  const all = forRoute(from, to, asOf);
  const fuel = all.filter((x) => x.kind === 'fuel' && x.price > 0);
  return {
    route: routeKey(from, to) || null,
    ambushes: all.filter((x) => x.kind === 'ambush').length,
    stations: all.filter((x) => x.kind === 'station').length,
    road: all.filter((x) => x.kind === 'road'),
    fuel: fuel.sort((a, b) => a.price - b.price),
    cheapest_fuel: fuel.length ? fuel[0] : null,
    items: all,
  };
}
module.exports = { KINDS, KEYS, ensure, add, forRoute, summary };
