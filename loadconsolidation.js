'use strict';
/* ================= LOAD-CONSOLIDATION — تجميع حمولات متعددة (٣٠ ديسمبر ٢٠٢٦) =================
 * البند (٢٧٨٦): بدل عربية تروح نص حمولة، نجمّع أكتر من شحنة على نفس الخط في عربية واحدة —
 * بشرط السعة، وتوافق البضاعة، وتقارب المواعيد.
 *  ١) المرشحين من الطلبات القائمة (`offers`) اللي لسه ما اتنفذتش.
 *  ٢) التجميع على **نفس الخط** (من → إلى) وبنفس نوع البضاعة — ممنوع تخلط مبرد مع مجمد أو جاف.
 *  ٣) السعة: مجموع الطن ما يعديش سعة العربية، والمواعيد لازم تتقاطع (الأجهز قبل آخر ميعاد).
 *  ٤) اللي مش داخل بيتقال سببه بالعربي والإنجليزي: خط مختلف · بضاعة مختلفة · سعة · مواعيد · بيانات ناقصة.
 * ⚠ قراءة بس من الطلبات. الموديول بيكتب خططه هو بس (`load_groups` + `load_group_items`) —
 *    ومش بيغيّر سعر ولا حالة أي طلب، ولا بيلمس أي حساب.
 */
const LABELS = {
  reasons: {
    NO_CAPACITY: { ar: 'مجموع الطن أكبر من سعة العربية', en: 'Total tons exceed the truck capacity' },
    DIFFERENT_LANE: { ar: 'خط مختلف عن باقي الشحنة', en: 'Different lane from the rest of the load' },
    DIFFERENT_CARGO: { ar: 'نوع بضاعة مختلف — مينفعش يتخلط', en: 'Different cargo kind - cannot be mixed' },
    TIME_WINDOW: { ar: 'المواعيد مش متقاطعة', en: 'Time windows do not overlap' },
    BAD_DATA: { ar: 'بيانات الشحنة ناقصة (طن أو خط)', en: 'Shipment data is incomplete (tons or lane)' },
    NO_TRUCKS: { ar: 'مفيش عربية متاحة بالسعة المطلوبة', en: 'No available truck with the needed capacity' },
  },
  states: {
    GROUPED: { ar: 'متجمّعة', en: 'Grouped' },
    ALONE: { ar: 'لوحدها', en: 'Alone' },
  },
};

const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const r2 = (n) => Math.round(n * 100) / 100;
const laneOf = (f, t) => String(f || '').trim() + '→' + String(t || '').trim();
const cargoOf = (c) => String(c || '').trim();

// هل الشحنتين يتجمعوا؟ بيرجع {ok} أو {ok:false, reason}
function canCombine(a, b, opts) {
  const o = opts || {};
  if (!a || !b) return { ok: false, reason: 'BAD_DATA' };
  const ta = num(a.tons, 0), tb = num(b.tons, 0);
  if (!ta || !tb || !a.from || !a.to || !b.from || !b.to) return { ok: false, reason: 'BAD_DATA' };
  if (laneOf(a.from, a.to) !== laneOf(b.from, b.to)) return { ok: false, reason: 'DIFFERENT_LANE' };
  if (cargoOf(a.cargo) && cargoOf(b.cargo) && cargoOf(a.cargo) !== cargoOf(b.cargo)) return { ok: false, reason: 'DIFFERENT_CARGO' };
  const cap = num(o.capacity_tons, null);
  if (cap != null && (ta + tb) > cap) return { ok: false, reason: 'NO_CAPACITY' };
  const slack = num(o.window_hours, 24) * 3600;
  const aR = a.ready_at != null ? num(a.ready_at, null) : null;
  const bR = b.ready_at != null ? num(b.ready_at, null) : null;
  const aD = a.due_at != null ? num(a.due_at, null) : null;
  const bD = b.due_at != null ? num(b.due_at, null) : null;
  if (aR != null && bR != null && Math.abs(aR - bR) > slack) return { ok: false, reason: 'TIME_WINDOW' };
  if (aD != null && bR != null && bR > aD) return { ok: false, reason: 'TIME_WINDOW' };
  if (bD != null && aR != null && aR > bD) return { ok: false, reason: 'TIME_WINDOW' };
  return { ok: true };
}

// التخطيط: تجميع جشع — الشحنات على نفس الخط ونفس البضاعة بترتيب الأثقل، وكل مجموعة تتقفل عند السعة
function planGroups(input) {
  const i = input || {};
  const capacity = Math.max(0, num(i.capacity_tons, 25));
  const windowHours = num(i.window_hours, 24);
  const shipments = (Array.isArray(i.shipments) ? i.shipments : []).map((s) => ({
    code: String(s.code || '').trim().toUpperCase(),
    from: String(s.from || s.from_place || '').trim(),
    to: String(s.to || s.to_place || '').trim(),
    cargo: cargoOf(s.cargo),
    tons: num(s.tons, 0),
    ready_at: s.ready_at != null ? num(s.ready_at, null) : null,
    due_at: s.due_at != null ? num(s.due_at, null) : null,
  })).filter((s) => s.code);

  const bad = shipments.filter((s) => !s.tons || !s.from || !s.to);
  const good = shipments.filter((s) => s.tons && s.from && s.to);
  const buckets = new Map();
  for (const s of good) {
    const key = laneOf(s.from, s.to) + '|' + (s.cargo || '—');
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(s);
  }
  const groups = [], unassigned = [];
  for (const s of bad) unassigned.push({ shipment: s.code, reason: 'BAD_DATA', reason_ar: LABELS.reasons.BAD_DATA.ar, reason_en: LABELS.reasons.BAD_DATA.en });
  for (const [key, list] of buckets.entries()) {
    list.sort((a, b) => (b.tons - a.tons) || a.code.localeCompare(b.code));
    let current = null;
    for (const s of list) {
      if (s.tons > capacity) { unassigned.push({ shipment: s.code, reason: 'NO_CAPACITY', reason_ar: LABELS.reasons.NO_CAPACITY.ar, reason_en: LABELS.reasons.NO_CAPACITY.en }); continue; }
      if (!current) { current = { items: [s], tons: s.tons }; continue; }
      const probe = { items: current.items, tons: current.tons };
      const joinable = current.items.every((x) => canCombine(x, s, { capacity_tons: capacity, window_hours: windowHours }).ok);
      if (joinable && (current.tons + s.tons) <= capacity) { current.items.push(s); current.tons = r2(current.tons + s.tons); }
      else {
        groups.push(current); current = { items: [s], tons: s.tons };
        const why = canCombine(probe.items[0], s, { capacity_tons: capacity, window_hours: windowHours });
        if (!why.ok && why.reason === 'TIME_WINDOW') unassigned.push({ shipment: s.code, reason: 'TIME_WINDOW', reason_ar: LABELS.reasons.TIME_WINDOW.ar, reason_en: LABELS.reasons.TIME_WINDOW.en });
        else if (!why.ok && why.reason === 'NO_CAPACITY' && s.tons > capacity) unassigned.push({ shipment: s.code, reason: 'NO_CAPACITY', reason_ar: LABELS.reasons.NO_CAPACITY.ar, reason_en: LABELS.reasons.NO_CAPACITY.en });
      }
    }
    if (current) groups.push(current);
  }
  const out = groups.map((g, n) => ({
    code: 'LG-' + String(n + 1).padStart(3, '0'),
    lane: laneOf(g.items[0].from, g.items[0].to),
    cargo: g.items[0].cargo || '',
    tons: r2(g.tons),
    capacity_tons: capacity,
    utilization: capacity ? r2(g.tons / capacity) : 0,
    items: g.items.map((x) => ({ shipment: x.code, tons: x.tons })),
    state_ar: g.items.length > 1 ? LABELS.states.GROUPED.ar : LABELS.states.ALONE.ar,
    state_en: g.items.length > 1 ? LABELS.states.GROUPED.en : LABELS.states.ALONE.en,
  }));
  out.sort((a, b) => b.utilization - a.utilization || a.lane.localeCompare(b.lane));
  const totalTons = out.reduce((s, g) => s + g.tons, 0);
  return {
    capacity_tons: capacity,
    groups: out,
    unassigned,
    totals: {
      shipments: shipments.length, grouped: out.filter((g) => g.items.length > 1).length,
      groups: out.length, tons: r2(totalTons),
      saved_trucks: Math.max(0, shipments.length - out.length),
      avg_utilization: out.length ? r2(out.reduce((s, g) => s + g.utilization, 0) / out.length) : 0,
    },
  };
}

// ---------- جزء القاعدة ----------
let D = null;
const db = () => (D || (D = require('./db')));
const STAFF_ROLES = ['operations', 'ops_mgr', 'admin', 'executive', 'sales'];
const canPlan = (u) => !!u && STAFF_ROLES.indexOf(String(u.role || '')) >= 0;

let ready = false;
function ensure() {
  if (ready) return;
  db();
  D.db.exec(`CREATE TABLE IF NOT EXISTS load_groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL, day TEXT, lane TEXT, cargo TEXT,
    tons REAL, capacity_tons REAL, utilization REAL, status TEXT,
    at TEXT, by TEXT, UNIQUE(code, day))`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS load_group_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_code TEXT NOT NULL, day TEXT, shipment TEXT NOT NULL, tons REAL)`);
  try { D.db.exec('CREATE INDEX IF NOT EXISTS load_group_items_day ON load_group_items(day, group_code)'); } catch (e) { console.error('loadconsolidation index: ' + (e && e.message)); }
  ready = true;
}

// الشحنات المرشحة: عروض متفق عليها ولسه ما اتحولتش لنقلة
function candidates(day) {
  const sql = `SELECT o.code, COALESCE(o.from_place,'') AS from_place, COALESCE(o.to_place,'') AS to_place,
      COALESCE(o.cargo,'') AS cargo, COALESCE(o.tons,0) AS tons, COALESCE(o.date,'') AS day
    FROM offers o
    WHERE COALESCE(o.status,'') = 'تم الاتفاق'
      AND NOT EXISTS (SELECT 1 FROM operations op WHERE op.offer = o.code)
      AND (? = '' OR COALESCE(o.date,'') = ?)`;
  try { return D.db.prepare(sql).all(String(day || ''), String(day || '')).map((r) => ({ code: r.code, from: r.from_place, to: r.to_place, cargo: r.cargo, tons: num(r.tons, 0) })); }
  catch (e) { console.error('loadconsolidation candidates: ' + (e && e.message)); return []; }
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'loadconsolidation') return false;
  ensure();
  if (!u) throw forbid('سجّل الدخول');
  if (!canPlan(u)) throw forbid('تجميع الحمولات للتشغيل أو المبيعات أو الإدارة');

  if (p[1] === 'candidates' && method === 'GET') {
    const url = new URL('http://x' + String(req.url || ''));
    const day = url.searchParams.get('date') || '';
    const rows = candidates(day);
    return send(res, 200, { date: day, count: rows.length, rows }), true;
  }

  if (p[1] === 'plan' && method === 'POST') {
    const b = (await readBody(req, 60000)) || {};
    const day = String(b.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw bad('اكتب التاريخ بصيغة YYYY-MM-DD');
    const shipments = Array.isArray(b.shipments) && b.shipments.length ? b.shipments : candidates(day);
    const plan = planGroups({ shipments, capacity_tons: b.capacity_tons, window_hours: b.window_hours });
    if (b.save === true && plan.groups.length) {
      const at = new Date().toISOString();
      D.tx(() => {
        D.db.prepare('DELETE FROM load_groups WHERE day=?').run(day);
        D.db.prepare('DELETE FROM load_group_items WHERE day=?').run(day);
        for (const g of plan.groups) {
          D.db.prepare('INSERT OR REPLACE INTO load_groups (code, day, lane, cargo, tons, capacity_tons, utilization, status, at, by) VALUES (?,?,?,?,?,?,?,?,?,?)')
            .run(g.code, day, g.lane, g.cargo, g.tons, g.capacity_tons, g.utilization, g.items.length > 1 ? 'GROUPED' : 'ALONE', at, u.username || '');
          for (const it of g.items) D.db.prepare('INSERT INTO load_group_items (group_code, day, shipment, tons) VALUES (?,?,?,?)').run(g.code, day, it.shipment, it.tons);
        }
      });
      D.audit(u.username, 'loadconsolidation_save', 'load_groups', day, { groups: plan.groups.length, shipments: shipments.length });
    }
    return send(res, 200, plan), true;
  }

  if (p[1] === 'groups' && method === 'GET' && p[2]) {
    const rows = D.db.prepare('SELECT * FROM load_groups WHERE day=? ORDER BY utilization DESC').all(String(p[2]));
    return send(res, 200, { date: p[2], count: rows.length, rows }), true;
  }

  return false;
}

module.exports = { LABELS, laneOf, canCombine, planGroups, candidates, ensure, route, canPlan };
