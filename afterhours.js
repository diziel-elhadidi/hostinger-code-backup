'use strict';
/* ================= AFTER-HOURS-MONITOR-1229 — مراقبة الرحلات خارج أوقات التشغيل (٢٩ ديسمبر ٢٠٢٦) =================
 * البند: النقلة اللي بتتحرك والسيرفر قافل/الفريق نايم هي اللي بتاكل الفلوس — لازم حد يشوفها.
 *  ١) أوقات التشغيل من الإعداد (افتراضي ٨ الصبح — ٨ بالليل، الجمعة راحة).
 *  ٢) بنقرا نقاط التتبع (track_points) وأحداث النقلة، وبنشوف كل حركة/تغيير حالة وقع بره الأوقات.
 *  ٣) الحركة خارج الوقت من غير موافقة مكتوبة = تنبيه عالي · تغيير حالة = متوسط · إشارة تتبع بس = منخفض.
 *  ٤) التنبيهات بتتجمّع على النقلة (عدد الحركات + أول وآخر وقت) وبتتسجل في after_hours_alerts.
 * ⚠ قراءة بس من نقاط التتبع والنقلات. الموديول بيكتب تنبيهاته هو بس، ومش بيعدّل أي نقلة ولا أي حساب.
 */
const LABELS = {
  kinds: {
    MOVE: { ar: 'حركة عربية خارج الوقت', en: 'Truck movement outside hours' },
    STATUS: { ar: 'تغيير حالة خارج الوقت', en: 'Status change outside hours' },
    PING: { ar: 'إشارة تتبع خارج الوقت', en: 'Tracking ping outside hours' },
  },
  severity: {
    HIGH: { ar: 'عالي', en: 'High' },
    MEDIUM: { ar: 'متوسط', en: 'Medium' },
    LOW: { ar: 'منخفض', en: 'Low' },
  },
  fields: {
    window: { ar: 'أوقات التشغيل', en: 'Operating hours' },
    off_hours_minutes: { ar: 'دقايق خارج الوقت', en: 'Minutes off hours' },
  },
};

// افتراضي ديزل: ٨ الصبح — ٨ بالليل، والجمعة راحة (0=الأحد … 5=الجمعة، 6=السبت)
const DEFAULT_WINDOW = { from: '08:00', to: '20:00', days: [0, 1, 2, 3, 4, 6], tz_offset_minutes: 120 };

const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };

function minutesOf(v) {
  const m = String(v == null ? '' : v).trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}
function hhmm(min) {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
}

// تحويل أي طابع زمني (ISO أو ثواني/مللي إيبوك) لوقت محلي بالأرقام
function localParts(ts, tzOffsetMinutes) {
  let ms = null;
  if (typeof ts === 'number') ms = ts > 1e12 ? ts : ts * 1000;
  else {
    const s = String(ts == null ? '' : ts).trim();
    if (!s) return null;
    if (/^\d+$/.test(s)) ms = s.length > 12 ? Number(s) : Number(s) * 1000;
    else { const d = new Date(s); if (!isNaN(d.getTime())) ms = d.getTime(); }
  }
  if (ms == null || !Number.isFinite(ms)) return null;
  const off = num(tzOffsetMinutes, 0);
  const local = new Date(ms + off * 60000);
  return { day: local.getUTCDay(), minutes: local.getUTCHours() * 60 + local.getUTCMinutes(), iso: new Date(ms).toISOString(), ms };
}

// داخل أوقات التشغيل؟ (بتتعامل مع نافذة تعدّي نص الليل)
function inWindow(ts, window) {
  const w = Object.assign({}, DEFAULT_WINDOW, window || {});
  const p = localParts(ts, w.tz_offset_minutes);
  if (!p) return { inside: false, reason: 'BAD_TS', local: null };
  const from = minutesOf(w.from) != null ? minutesOf(w.from) : 8 * 60;
  const to = minutesOf(w.to) != null ? minutesOf(w.to) : 20 * 60;
  const days = Array.isArray(w.days) && w.days.length ? w.days.map(Number) : DEFAULT_WINDOW.days;
  const dayOk = days.indexOf(p.day) >= 0;
  const overnight = to <= from;
  const timeOk = overnight ? (p.minutes >= from || p.minutes < to) : (p.minutes >= from && p.minutes < to);
  return { inside: dayOk && timeOk, day_ok: dayOk, time_ok: timeOk, local: { day: p.day, minutes: p.minutes, at: p.iso } };
}

// مسح الأحداث: كل حدث بره الوقت بيتحوّل لتنبيه، وبيتجمّع على النقلة
function scan(input) {
  const i = input || {};
  const window = Object.assign({}, DEFAULT_WINDOW, i.window || {});
  const events = Array.isArray(i.events) ? i.events : [];
  const perOp = new Map();
  for (const ev of events) {
    const e = ev || {};
    const op = String(e.operation || e.op || '').trim().toUpperCase();
    if (!op) continue;
    const check = inWindow(e.at, window);
    if (!check.local || check.inside) continue;
    if (e.approved_by) continue;   // موافقة مكتوبة = مش تنبيه
    const kind = String(e.kind || 'PING').toUpperCase() === 'MOVE' ? 'MOVE' : (String(e.kind || '').toUpperCase() === 'STATUS' ? 'STATUS' : 'PING');
    if (!perOp.has(op)) perOp.set(op, { operation: op, count: 0, first: null, last: null, kinds: {}, minutes: 0 });
    const g = perOp.get(op);
    g.count += 1;
    g.kinds[kind] = (g.kinds[kind] || 0) + 1;
    const at = check.local.at;
    if (!g.first || at < g.first) g.first = at;
    if (!g.last || at > g.last) g.last = at;
  }
  const alerts = [];
  for (const g of perOp.values()) {
    const kind = g.kinds.MOVE ? 'MOVE' : (g.kinds.STATUS ? 'STATUS' : 'PING');
    const severity = kind === 'MOVE' ? 'HIGH' : (kind === 'STATUS' ? 'MEDIUM' : 'LOW');
    const first = g.first ? new Date(g.first) : null;
    const last = g.last ? new Date(g.last) : null;
    const span = (first && last) ? Math.max(0, Math.round((last - first) / 60000)) : 0;
    alerts.push({
      operation: g.operation, kind, kind_ar: LABELS.kinds[kind].ar, kind_en: LABELS.kinds[kind].en,
      severity, severity_ar: LABELS.severity[severity].ar, severity_en: LABELS.severity[severity].en,
      count: g.count, first_at: g.first, last_at: g.last, off_hours_minutes: span,
      detail_ar: 'خارج أوقات التشغيل: ' + g.count + ' حدث (' + LABELS.kinds[kind].ar + ')',
      detail_en: 'Outside operating hours: ' + g.count + ' event(s) (' + LABELS.kinds[kind].en + ')',
    });
  }
  const rank = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  alerts.sort((a, b) => (rank[a.severity] - rank[b.severity]) || String(a.first_at).localeCompare(String(b.first_at)) || a.operation.localeCompare(b.operation));
  return { window: { from: hhmm(minutesOf(window.from) != null ? minutesOf(window.from) : 480), to: hhmm(minutesOf(window.to) != null ? minutesOf(window.to) : 1200), days: window.days || DEFAULT_WINDOW.days }, scanned: events.length, alerts, totals: { alerts: alerts.length, high: alerts.filter((a) => a.severity === 'HIGH').length, medium: alerts.filter((a) => a.severity === 'MEDIUM').length, low: alerts.filter((a) => a.severity === 'LOW').length } };
}

// ---------- جزء القاعدة ----------
let D = null;
const db = () => (D || (D = require('./db')));
const STAFF_ROLES = ['operations', 'ops_mgr', 'admin', 'executive', 'followup'];
const canView = (u) => !!u && STAFF_ROLES.indexOf(String(u.role || '')) >= 0;

let ready = false;
function ensure() {
  if (ready) return;
  db();
  D.db.exec(`CREATE TABLE IF NOT EXISTS after_hours_alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL, kind TEXT, severity TEXT, count INTEGER,
    first_at TEXT, last_at TEXT, off_hours_minutes INTEGER, detail TEXT,
    day TEXT, at TEXT, by TEXT)`);
  try { D.db.exec('CREATE INDEX IF NOT EXISTS after_hours_alerts_day ON after_hours_alerts(day, severity)'); } catch (e) { console.error('afterhours index: ' + (e && e.message)); }
  ready = true;
}

function windowFromSettings() {
  try { const s = D.getSettings() || {}; if (s.ops_window && typeof s.ops_window === 'object') return Object.assign({}, DEFAULT_WINDOW, s.ops_window); } catch (e) { console.error('afterhours window: ' + (e && e.message)); }
  return Object.assign({}, DEFAULT_WINDOW);
}

// أحداث اليوم: نقاط التتبع (حركة) + تغييرات الحالة المسجلة في سجل التدقيق
function eventsOfDay(day) {
  const out = [];
  const fromMs = Date.parse(String(day || '') + 'T00:00:00Z');
  if (!Number.isFinite(fromMs)) return out;
  const toMs = fromMs + 86400000;
  const fromS = Math.floor(fromMs / 1000), toS = Math.floor(toMs / 1000);
  try {
    const pts = D.db.prepare('SELECT operation, ts, speed FROM track_points WHERE ts >= ? AND ts < ? ORDER BY ts').all(fromS, toS);
    for (const r of pts) out.push({ operation: r.operation, at: num(r.ts, 0) * 1000, kind: num(r.speed, 0) > 3 ? 'MOVE' : 'PING' });
  } catch (e) { console.error('afterhours points: ' + (e && e.message)); }
  try {
    const acts = D.db.prepare("SELECT ref_code, at, action FROM audit WHERE ref_code <> '' AND at >= ? AND at < ? AND action LIKE 'op_%' ORDER BY at")
      .all(new Date(fromMs).toISOString(), new Date(toMs).toISOString());
    for (const r of acts) out.push({ operation: r.ref_code, at: r.at, kind: 'STATUS' });
  } catch (e) { console.error('afterhours audit: ' + (e && e.message)); }
  return out;
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'afterhours') return false;
  ensure();
  if (!u) throw forbid('سجّل الدخول');
  if (!canView(u)) throw forbid('مراقبة خارج أوقات التشغيل للتشغيل أو المتابعة أو الإدارة');

  if (p[1] === 'window' && method === 'GET') {
    const w = windowFromSettings();
    return send(res, 200, { window: w, labels: { from_ar: 'من', from_en: 'From', to_ar: 'إلى', to_en: 'To' } }), true;
  }

  if (p[1] === 'window' && method === 'POST') {
    if (['admin', 'executive', 'ops_mgr'].indexOf(String(u.role || '')) < 0) throw forbid('أوقات التشغيل للإدارة أو مدير التشغيل');
    const b = (await readBody(req, 10000)) || {};
    if (minutesOf(b.from) == null || minutesOf(b.to) == null) throw bad('اكتب الوقت بصيغة HH:MM');
    const w = { from: b.from, to: b.to, days: Array.isArray(b.days) ? b.days.map(Number) : DEFAULT_WINDOW.days, tz_offset_minutes: num(b.tz_offset_minutes, DEFAULT_WINDOW.tz_offset_minutes) };
    D.setSetting('ops_window', w);
    D.audit(u.username, 'afterhours_window', 'settings', 'ops_window', w);
    return send(res, 200, { ok: true, window: w }), true;
  }

  if (p[1] === 'scan' && method === 'POST') {
    const b = (await readBody(req, 60000)) || {};
    const day = String(b.date || new Date().toISOString().slice(0, 10));
    const events = Array.isArray(b.events) ? b.events : eventsOfDay(day);
    const result = scan({ events, window: b.window || windowFromSettings() });
    if (b.save === true) {
      const at = new Date().toISOString();
      D.tx(() => {
        D.db.prepare('DELETE FROM after_hours_alerts WHERE day=?').run(day);
        for (const a of result.alerts) {
          D.db.prepare('INSERT INTO after_hours_alerts (operation, kind, severity, count, first_at, last_at, off_hours_minutes, detail, day, at, by) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
            .run(a.operation, a.kind, a.severity, a.count, a.first_at, a.last_at, a.off_hours_minutes, JSON.stringify({ ar: a.detail_ar, en: a.detail_en }), day, at, u.username || '');
        }
      });
      D.audit(u.username, 'afterhours_scan', 'after_hours_alerts', day, { alerts: result.totals.alerts });
    }
    return send(res, 200, Object.assign({ day }, result)), true;
  }

  if (p[1] === 'alerts' && method === 'GET' && p[2]) {
    const rows = D.db.prepare('SELECT * FROM after_hours_alerts WHERE day=? ORDER BY id DESC LIMIT 200').all(String(p[2]));
    return send(res, 200, { day: p[2], count: rows.length, rows }), true;
  }

  return false;
}

module.exports = { LABELS, DEFAULT_WINDOW, minutesOf, hhmm, localParts, inWindow, scan, eventsOfDay, ensure, route, canView };
