'use strict';
/* ================= SCALE-INTEGRATION-1229 — تكامل الميزان الإلكتروني (٢٩ ديسمبر ٢٠٢٦) =================
 * البند: قراءة الميزان تدخل النظام لوحدها بدل ما حد يكتب الرقم بإيده.
 *  ١) القراءة بتيجي من الميزان (سطر HTTP أو ملف الجهاز) بشكل خام: رقم تذكرة · قائم · فارغ · وحدة.
 *  ٢) قبل ما تتقبل: لازم تكون مستقرة (مش بتتحرك)، والرقم أكبر من الصفر، والقائم أكبر من الفارغ،
 *     والوحدة معروفة (كجم/طن)، والتذكرة مش مكرّرة.
 *  ٣) الصافي بالطن = (القائم − الفارغ) ÷ ١٠٠٠ للكجم، وبيتقارن بالوزن المتوقع بنسبة سماح.
 *  ٤) القراءة المرفوضة بتتسجل بسببها (عربي وإنجليزي) — مش بتترمي في صمت.
 * ⚠ الموديول بيسجل القراءة بس. مفيش أي كتابة على النقلة ولا على أي حساب ولا على تذاكر الميزان القائمة.
 */
const LABELS = {
  reasons: {
    OK: { ar: 'مقبولة', en: 'Accepted' },
    UNSTABLE: { ar: 'القراءة مش مستقرة — استنى لحد ما تثبت', en: 'Reading is not stable' },
    BAD_NUMBERS: { ar: 'أرقام القائم أو الفارغ غير صحيحة', en: 'Gross or tare value is invalid' },
    TARE_OVER_GROSS: { ar: 'الفارغ أكبر من القائم', en: 'Tare is greater than gross' },
    BAD_UNIT: { ar: 'وحدة الوزن غير معروفة (كجم/طن)', en: 'Unknown weight unit (kg/ton)' },
    NO_TICKET: { ar: 'رقم التذكرة ناقص', en: 'Ticket number is missing' },
    DUPLICATE: { ar: 'التذكرة مسجّلة قبل كده', en: 'Ticket was already recorded' },
    DEVIATION: { ar: 'الفرق عن الوزن المتوقع أكبر من السماح', en: 'Deviation from expected weight exceeds tolerance' },
  },
  sides: {
    LOAD: { ar: 'تحميل', en: 'Load' },
    UNLOAD: { ar: 'تفريغ', en: 'Unload' },
  },
};

const num = (v) => { if (v === null || v === undefined || v === '') return null; const n = Number(String(v).replace(/[,\s]/g, '')); return Number.isFinite(n) ? n : null; };
const r3 = (n) => Math.round(n * 1000) / 1000;

const UNITS = { KG: 'KG', TON: 'TON' };
function unitCode(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  if (!s) return null;
  if (['kg', 'kgs', 'كجم', 'كيلو', 'كيلوجرام', 'kilogram', 'kilograms'].indexOf(s) >= 0) return UNITS.KG;
  if (['ton', 'tons', 't', 'طن', 'أطنان', 'اطنان', 'tonne', 'tonnes'].indexOf(s) >= 0) return UNITS.TON;
  return null;
}

// قراءة خام → قراءة منظّمة. أي حقل غلط بيوقف القراءة بسبب مكتوب، مش بيمرّ بـ0.
function parseReading(payload, opts) {
  const p = payload || {};
  const o = opts || {};
  const reasons = [];
  const ticket = String(p.ticket || p.ticket_no || p.id || '').trim();
  if (!ticket) reasons.push('NO_TICKET');
  const gross = num(p.gross != null ? p.gross : p.gross_weight);
  const tare = num(p.tare != null ? p.tare : p.tare_weight);
  if (gross == null || tare == null || gross <= 0 || tare < 0) reasons.push('BAD_NUMBERS');
  else if (tare >= gross) reasons.push('TARE_OVER_GROSS');
  const unit = unitCode(p.unit || p.units || o.defaultUnit);
  if (!unit) reasons.push('BAD_UNIT');
  const stable = p.stable === undefined || p.stable === null ? true : (p.stable === true || p.stable === 1 || String(p.stable).toLowerCase() === 'true');
  if (!stable) reasons.push('UNSTABLE');
  const side = String(p.side || '').toUpperCase() === 'UNLOAD' ? 'UNLOAD' : (String(p.side || '').toUpperCase() === 'LOAD' ? 'LOAD' : '');
  const div = unit === UNITS.KG ? 1000 : 1;
  const netTon = (gross != null && tare != null && gross > tare) ? r3((gross - tare) / div) : null;
  const grossTon = (gross != null) ? r3(gross / div) : null;
  const tareTon = (tare != null) ? r3(tare / div) : null;
  return {
    ticket, gross, tare, unit, unit_ar: unit === UNITS.KG ? 'كجم' : (unit === UNITS.TON ? 'طن' : ''), unit_en: unit === UNITS.KG ? 'kg' : (unit === UNITS.TON ? 'ton' : ''),
    net_ton: netTon, gross_ton: grossTon, tare_ton: tareTon,
    stable, side, side_ar: side ? LABELS.sides[side].ar : '', side_en: side ? LABELS.sides[side].en : '',
    operation: String(p.operation || p.op || '').trim().toUpperCase(),
    at: String(p.at || p.time || '').trim() || new Date().toISOString(),
    source: String(p.source || p.device || '').trim(),
    ok: reasons.length === 0,
    reasons: reasons.map((c) => ({ code: c, ar: LABELS.reasons[c].ar, en: LABELS.reasons[c].en })),
  };
}

// القرار النهائي: تكرار؟ فرق كبير عن المتوقع؟
function decide(readingIn, ctx) {
  const r = readingIn && readingIn.reasons ? readingIn : parseReading(readingIn, ctx);
  const c = ctx || {};
  const out = { accepted: false, code: 'OK', ar: LABELS.reasons.OK.ar, en: LABELS.reasons.OK.en, net_ton: r.net_ton, reasons: [] };
  if (!r.ok) {
    out.code = r.reasons[0].code; out.ar = r.reasons[0].ar; out.en = r.reasons[0].en;
    out.reasons = r.reasons;
    return out;
  }
  const existing = Array.isArray(c.existing) ? c.existing : [];
  if (existing.some((x) => String((x && (x.ticket || x)) || '').trim() === r.ticket)) {
    out.code = 'DUPLICATE'; out.ar = LABELS.reasons.DUPLICATE.ar; out.en = LABELS.reasons.DUPLICATE.en;
    out.reasons = [{ code: 'DUPLICATE', ar: LABELS.reasons.DUPLICATE.ar, en: LABELS.reasons.DUPLICATE.en }];
    return out;
  }
  const expected = num(c.expected_tons);
  const tol = Math.max(0, num(c.tolerance_pct) != null ? num(c.tolerance_pct) : 0.5);   // ٠٫٥٪ افتراضيًا
  if (expected != null && expected > 0 && r.net_ton != null) {
    const diffPct = Math.abs(r.net_ton - expected) / expected * 100;
    out.deviation_pct = Math.round(diffPct * 1000) / 1000;
    if (diffPct > tol) {
      out.code = 'DEVIATION'; out.ar = LABELS.reasons.DEVIATION.ar; out.en = LABELS.reasons.DEVIATION.en;
      out.reasons = [{ code: 'DEVIATION', ar: LABELS.reasons.DEVIATION.ar, en: LABELS.reasons.DEVIATION.en, values: { diff_pct: out.deviation_pct, tolerance_pct: tol } }];
      return out;
    }
  }
  out.accepted = true;
  return out;
}

// ---------- جزء القاعدة ----------
let D = null;
const db = () => (D || (D = require('./db')));
const STAFF_ROLES = ['operations', 'ops_mgr', 'admin', 'executive', 'accountant', 'data'];
const canIngest = (u) => !!u && STAFF_ROLES.indexOf(String(u.role || '')) >= 0;

let ready = false;
function ensure() {
  if (ready) return;
  db();
  D.db.exec(`CREATE TABLE IF NOT EXISTS scale_readings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket TEXT NOT NULL UNIQUE, operation TEXT, side TEXT,
    gross REAL, tare REAL, net_ton REAL, unit TEXT, stable INTEGER DEFAULT 1,
    at TEXT, source TEXT, accepted INTEGER DEFAULT 0, reason TEXT, created_at TEXT, created_by TEXT)`);
  try { D.db.exec('CREATE INDEX IF NOT EXISTS scale_readings_op ON scale_readings(operation, side)'); } catch (e) { console.error('scaleint index: ' + (e && e.message)); }
  ready = true;
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'scaleint') return false;
  ensure();
  if (!u) throw forbid('سجّل الدخول');
  if (!canIngest(u)) throw forbid('قراءة الميزان للتشغيل أو الحسابات أو الإدارة');

  // استقبال قراءة من الميزان
  if (p[1] === 'ingest' && method === 'POST') {
    const body = (await readBody(req, 20000)) || {};
    const reading = parseReading(body);
    const existing = reading.ticket ? (() => { try { return D.db.prepare('SELECT ticket FROM scale_readings WHERE ticket=?').all(reading.ticket); } catch (e) { return []; } })() : [];
    const verdict = decide(reading, { existing, expected_tons: body.expected_tons, tolerance_pct: body.tolerance_pct });
    const at = new Date().toISOString();
    try {
      D.db.prepare(`INSERT INTO scale_readings (ticket, operation, side, gross, tare, net_ton, unit, stable, at, source, accepted, reason, created_at, created_by)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(ticket) DO NOTHING`)
        .run(reading.ticket, reading.operation || null, reading.side || null, reading.gross, reading.tare, reading.net_ton, reading.unit, reading.stable ? 1 : 0, reading.at, reading.source || '', verdict.accepted ? 1 : 0, verdict.code, at, u.username || '');
    } catch (e) { console.error('scaleint insert: ' + (e && e.message)); }
    D.audit(u.username, 'scaleint_ingest', 'scale_readings', reading.ticket, { accepted: verdict.accepted, code: verdict.code, net_ton: reading.net_ton });
    return send(res, verdict.accepted ? 200 : 422, { reading, verdict }), true;
  }

  // قراءات نقلة (تحميل/تفريغ)
  if (p[1] === 'readings' && method === 'GET' && p[2]) {
    const rows = D.db.prepare('SELECT * FROM scale_readings WHERE operation=? ORDER BY id DESC LIMIT 50').all(String(p[2]).toUpperCase());
    return send(res, 200, { operation: String(p[2]).toUpperCase(), count: rows.length, rows }), true;
  }

  // حالة التكامل: آخر قراءة لكل جانب + عدد المقبول والمرفوض
  if (p[1] === 'status' && method === 'GET') {
    const last = (side) => { try { return D.db.prepare('SELECT * FROM scale_readings WHERE side=? ORDER BY id DESC LIMIT 1').get(side) || null; } catch (e) { return null; } };
    let counts = { accepted: 0, rejected: 0 };
    try { counts = D.db.prepare('SELECT SUM(accepted) AS accepted, SUM(1-accepted) AS rejected FROM scale_readings').get() || counts; } catch (e) { console.error('scaleint counts: ' + (e && e.message)); }
    return send(res, 200, { last_load: last('LOAD'), last_unload: last('UNLOAD'), counts }), true;
  }

  return false;
}

module.exports = { LABELS, UNITS, unitCode, parseReading, decide, ensure, route, canIngest };
