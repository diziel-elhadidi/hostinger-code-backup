'use strict';
/* ================= CARRIER-SPECIALTY-1229 — تصنيف الناقلين بالتخصص (٢٩ ديسمبر ٢٠٢٦) =================
 * البند: تخصص الناقل ما يتكتبش بادعاء، يتقاس من نقلاته الفعلية.
 *  ١) بنقرا النقلات من operations مربوطة بالعرض (الخط والبضاعة) وبالعربية (المورد/الناقل).
 *  ٢) لكل ناقل: عدد النقلات، أكتر خط شغال عليه، أكتر نوع بضاعة، نسبة التخصص.
 *  ٣) الحكم: جديد (أقل من ٣ نقلات) · متخصص خط · متخصص بضاعة · متنوع.
 *  ٤) الناتج بيتخزن في carrier_specialty وبيتقرا للترشيح والمطابقة.
 * ⚠ قراءة بس من الجداول الموجودة — مفيش أي كتابة على النقلات ولا على العرض ولا على أي حساب.
 */
const LABELS = {
  kinds: {
    NEW: { ar: 'جديد', en: 'New' },
    LANE: { ar: 'متخصص خط', en: 'Lane specialist' },
    CARGO: { ar: 'متخصص بضاعة', en: 'Cargo specialist' },
    MIXED: { ar: 'متنوع', en: 'Mixed' },
  },
  fields: {
    supplier: { ar: 'الناقل', en: 'Carrier' },
    trips: { ar: 'عدد النقلات', en: 'Trips' },
    lane: { ar: 'الخط', en: 'Lane' },
    cargo: { ar: 'البضاعة', en: 'Cargo' },
    share: { ar: 'نسبة التخصص', en: 'Share' },
  },
};

const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const r3 = (n) => Math.round(n * 1000) / 1000;
const LANE_SEP = '→';

function laneOf(from, to) {
  const a = String(from == null ? '' : from).trim();
  const b = String(to == null ? '' : to).trim();
  if (!a && !b) return '';
  return a + LANE_SEP + b;
}

// تصنيف من صفوف مجمّعة: [{supplier, lane, cargo, trips}]
function classify(rows, opts) {
  const o = opts || {};
  const minTrips = num(o.minTrips, 3);
  const strong = num(o.strong, 0.6);
  const bySupplier = new Map();
  for (const row of (Array.isArray(rows) ? rows : [])) {
    const code = String((row && (row.supplier || row.code)) || '').trim();
    if (!code) continue;
    const trips = Math.max(0, num(row.trips, 0));
    if (!trips) continue;
    if (!bySupplier.has(code)) bySupplier.set(code, { supplier: code, name: String(row.name || row.supplier_name || '').trim(), trips: 0, lanes: new Map(), cargos: new Map() });
    const s = bySupplier.get(code);
    s.trips += trips;
    const lane = String(row.lane || laneOf(row.from_place, row.to_place) || '').trim();
    const cargo = String(row.cargo || '').trim();
    if (lane) s.lanes.set(lane, (s.lanes.get(lane) || 0) + trips);
    if (cargo) s.cargos.set(cargo, (s.cargos.get(cargo) || 0) + trips);
  }
  const out = [];
  for (const s of bySupplier.values()) {
    const topLane = topOf(s.lanes);
    const topCargo = topOf(s.cargos);
    const laneShare = s.trips ? r3(topLane.trips / s.trips) : 0;
    const cargoShare = s.trips ? r3(topCargo.trips / s.trips) : 0;
    let kind = 'MIXED';
    let value = '';
    if (s.trips < minTrips) kind = 'NEW';
    else if (laneShare >= strong) { kind = 'LANE'; value = topLane.key; }
    else if (cargoShare >= strong) { kind = 'CARGO'; value = topCargo.key; }
    const confidence = kind === 'LANE' ? laneShare : kind === 'CARGO' ? cargoShare : (s.trips < minTrips ? r3(Math.min(1, s.trips / Math.max(1, minTrips))) : r3(Math.max(laneShare, cargoShare)));
    out.push({
      supplier: s.supplier, name: s.name, trips: s.trips,
      kind, kind_ar: LABELS.kinds[kind].ar, kind_en: LABELS.kinds[kind].en,
      value, lane: topLane.key, lane_share: laneShare,
      cargo: topCargo.key, cargo_share: cargoShare,
      confidence,
      lanes: [...s.lanes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => ({ lane: k, trips: v })),
      cargos: [...s.cargos.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => ({ cargo: k, trips: v })),
    });
  }
  out.sort((a, b) => (b.trips - a.trips) || a.supplier.localeCompare(b.supplier));
  return out;
}

function topOf(map) {
  let key = '', trips = 0;
  for (const [k, v] of map.entries()) if (v > trips || (v === trips && k < key)) { key = k; trips = v; }
  return { key, trips };
}

// ترشيح ناقلين لخط/بضاعة معيّنة: التخصص القوي الأول
function rankForLane(list, lane, cargo) {
  const l = String(lane || '').trim();
  const c = String(cargo || '').trim();
  const scored = (Array.isArray(list) ? list : []).map((s) => {
    let score = 0;
    if (l && s.lane === l) score += 60 + Math.round(40 * num(s.lane_share, 0));
    if (c && s.cargo === c) score += 40 + Math.round(30 * num(s.cargo_share, 0));
    if (s.kind === 'NEW') score = Math.round(score * 0.5);
    return { supplier: s.supplier, name: s.name, score: Math.min(100, score), kind: s.kind, kind_ar: s.kind_ar, kind_en: s.kind_en, trips: s.trips };
  });
  return scored.filter((x) => x.score > 0).sort((a, b) => (b.score - a.score) || (b.trips - a.trips));
}

// ---------- جزء القاعدة ----------
let D = null;
const db = () => (D || (D = require('./db')));
const STAFF_ROLES = ['operations', 'ops_mgr', 'admin', 'executive', 'fleet_mgr', 'data'];
const canView = (u) => !!u && STAFF_ROLES.indexOf(String(u.role || '')) >= 0;

let ready = false;
function ensure() {
  if (ready) return;
  db();
  D.db.exec(`CREATE TABLE IF NOT EXISTS carrier_specialty (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    supplier TEXT NOT NULL, kind TEXT, value TEXT, trips INTEGER,
    share REAL, confidence REAL, detail TEXT, computed_at TEXT,
    UNIQUE(supplier))`);
  ready = true;
}

// صفوف مجمّعة من الجداول الموجودة: النقلة → العرض (الخط والبضاعة) والعربية (المورد)
function aggregateRows() {
  const sql = `SELECT COALESCE(NULLIF(tr.supplier,''), NULLIF(op.broker,''), '') AS supplier,
      COALESCE(o.from_place,'') AS from_place, COALESCE(o.to_place,'') AS to_place,
      COALESCE(NULLIF(op.cargo,''), NULLIF(o.cargo,''), '') AS cargo,
      COUNT(*) AS trips
    FROM operations op
    LEFT JOIN offers o ON o.code = op.offer
    LEFT JOIN trucks tr ON tr.code = op.truck
    WHERE COALESCE(op.status,'') NOT IN ('ملغاة','مرفوضة من المورد')
    GROUP BY 1,2,3,4`;
  try { return D.db.prepare(sql).all(); } catch (e) { console.error('carrierspecialty aggregate: ' + (e && e.message)); return []; }
}

function rebuild() {
  ensure();
  const list = classify(aggregateRows());
  const at = new Date().toISOString();
  D.tx(() => {
    for (const s of list) {
      D.db.prepare(`INSERT INTO carrier_specialty (supplier, kind, value, trips, share, confidence, detail, computed_at)
        VALUES (?,?,?,?,?,?,?,?)
        ON CONFLICT(supplier) DO UPDATE SET kind=excluded.kind, value=excluded.value, trips=excluded.trips,
          share=excluded.share, confidence=excluded.confidence, detail=excluded.detail, computed_at=excluded.computed_at`)
        .run(s.supplier, s.kind, s.value || '', s.trips, Math.max(s.lane_share, s.cargo_share), s.confidence, JSON.stringify({ lanes: s.lanes, cargos: s.cargos, lane_share: s.lane_share, cargo_share: s.cargo_share }), at);
    }
  });
  return { computed_at: at, suppliers: list.length, list };
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'carrierspecialty') return false;
  ensure();
  if (!u) throw forbid('سجّل الدخول');
  if (!canView(u)) throw forbid('تصنيف الناقلين للتشغيل أو الأسطول أو الإدارة');

  if (p[1] === 'list' && method === 'GET') {
    const url = new URL('http://x' + String(req.url || ''));
    const lane = url.searchParams.get('lane') || '';
    const cargo = url.searchParams.get('cargo') || '';
    const rows = rebuild().list;
    const picked = (lane || cargo) ? rankForLane(rows, lane, cargo) : rows;
    return send(res, 200, { count: picked.length, list: picked }), true;
  }

  if (p[1] === 'rebuild' && method === 'POST') {
    if (['admin', 'executive', 'ops_mgr'].indexOf(String(u.role || '')) < 0) throw forbid('إعادة الحساب للإدارة أو مدير التشغيل');
    const r = rebuild();
    D.audit(u.username, 'carrierspecialty_rebuild', 'carrier_specialty', '', { suppliers: r.suppliers });
    return send(res, 200, { ok: true, suppliers: r.suppliers, computed_at: r.computed_at }), true;
  }

  if (p[1] && method === 'GET' && p[1] !== 'list') {
    const row = D.db.prepare('SELECT * FROM carrier_specialty WHERE supplier=?').get(String(p[1]).toUpperCase());
    if (!row) throw nf('الناقل غير مصنّف');
    return send(res, 200, { row: Object.assign({}, row, { detail: safeJson(row.detail) }) }), true;
  }

  return false;
}

function safeJson(s) { try { return JSON.parse(s || '{}'); } catch (e) { return {}; } }

module.exports = { LABELS, laneOf, classify, rankForLane, aggregateRows, rebuild, ensure, route, canView };
