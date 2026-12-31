'use strict';
// ============================================================================
// dwellalert.js — تنبيه تجاوز وقت الانتظار للعميل أو الوكيل (بند 2954)
//
//   العطلة بتتحسب في dwell.js (مصدر واحد: العلامات + السماح + البلوكات). الموديول ده **مابيحسبش**،
//   بيقرا نتيجة dwell.compute وبيبعت تنبيه لما التجاوز يعدّي بلوك كامل.
//   المستلمون: العميل والوكيل المسؤولين عن النقلة (مستخدمين نشطين على الطرف/الوكيل).
//   منع التكرار: صف واحد لكل (نقلة · جهة · رقم البلوك) — التنبيه بيطلع مرة واحدة لكل بلوك،
//   مش كل دقيقة. ولو النقلة اتقفلت، مفيش تنبيهات.
// ============================================================================
const D = require('./db');

const N = (v) => { const n = Number(String(v == null ? '' : v).replace(/[,٬\s]/g, '')); return isFinite(n) ? n : 0; };
const r2 = (v) => Math.round((N(v) + Number.EPSILON) * 100) / 100;
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
const now = () => D.now();
const err = (m, s) => { const e = new Error(m); e.status = s || 400; return e; };

const ACTIVE = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];
const SIDE_LABEL = { load: 'التحميل', unload: 'التفريغ' };
const ROLES = ['operations', 'ops_mgr', 'admin', 'executive'];

let _ready = false;
function ensure() {
  if (_ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS dwell_alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trip TEXT NOT NULL, side TEXT NOT NULL, block_no INTEGER NOT NULL,
    hours REAL NOT NULL, fee REAL NOT NULL DEFAULT 0,
    client TEXT, agent TEXT,
    notified INTEGER NOT NULL DEFAULT 0, notified_at TEXT,
    created_at TEXT,
    UNIQUE(trip, side, block_no))`);
  D.db.exec('CREATE INDEX IF NOT EXISTS ix_dwell_alerts_trip ON dwell_alerts(trip, side)');
  _ready = true;
}

// إعدادات التنبيه: عتبة الساعات + طول البلوك — من الإعدادات، والافتراضي من dwell.cfg
function cfg() {
  let dw = {};
  try { dw = require('./dwell').cfg() || {}; } catch (e) { dw = {}; }
  const S = D.getSettings() || {};
  const block = N(S.det_block_hours) || N(dw.block_hours) || 6;
  const alertAt = N(S.det_alert_hours) || block;   // التنبيه عند أول بلوك كامل
  return { block_hours: block > 0 ? block : 6, alert_hours: alertAt > 0 ? alertAt : 6, block_fee: N(S.det_rate_amount) || N(dw.block_fee) || 0 };
}

function recipientsOf(partyCode) {
  const p = String(partyCode || '').trim();
  if (!p) return [];
  try { return D.db.prepare('SELECT id FROM users WHERE party=? AND COALESCE(active,1)=1').all(p).map((r) => Number(r.id)).filter(Boolean); }
  catch (e) { return []; }
}

function send(ids, n) {
  if (!ids.length) return 0;
  try { return Number(require('./notify').notify(ids, n)) || 0; } catch (e) { return 0; }
}

// فحص نقلة واحدة — بيرجّع التنبيهات الجديدة اللي اتسجلت (من غير أي حساب للعطلة هنا)
function checkTrip(op, opts) {
  ensure(); opts = opts || {};
  const code = String((op && op.code) || '');
  if (!code) return [];
  if (ACTIVE.indexOf(String(op.status || '')) === -1 && !opts.force) return [];
  let res = null;
  try { res = require('./dwell').compute(op); } catch (e) { return []; }
  if (!res || !res.hours) return [];
  const c = cfg();
  const out = [];
  for (const side of ['load', 'unload']) {
    const h = r2(res.hours[side]);
    if (!(h >= c.alert_hours)) continue;
    const blockNo = Math.max(1, Math.floor(h / c.block_hours) + (h % c.block_hours > 0 ? 0 : 0)) || 1;
    const exists = (() => { try { return D.db.prepare('SELECT 1 FROM dwell_alerts WHERE trip=? AND side=? AND block_no=?').get(code, side, blockNo); } catch (e) { return null; } })();
    if (exists) continue;
    const client = String(op.client || '').trim() || null;
    const agent = String(op.agent || op.supplier || '').trim() || null;
    const at = now();
    try { D.db.prepare('INSERT OR IGNORE INTO dwell_alerts(trip,side,block_no,hours,fee,client,agent,notified,notified_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .run(code, side, blockNo, h, r2(c.block_fee), client, agent, 0, null, at); } catch (e) { continue; }
    const body = 'النقلة ' + code + ': وقت انتظار ' + SIDE_LABEL[side] + ' ' + h + ' ساعة (بلوك ' + blockNo + ').'
      + (c.block_fee > 0 ? ' العطلة المحتسبة ' + r2(c.block_fee * blockNo) + ' ج.' : '');
    const ids = [...recipientsOf(client), ...recipientsOf(agent)];
    const sent = send(ids, { title: 'تجاوز وقت الانتظار — ' + code, body: body, url: '/client/#/shipment/' + code,
      kind: 'dwell_alert', ref_type: 'operations', ref_code: code, tag: 'dwell-' + code + '-' + side + '-' + blockNo });
    try { D.db.prepare('UPDATE dwell_alerts SET notified=?, notified_at=? WHERE trip=? AND side=? AND block_no=?').run(sent > 0 ? 1 : 0, sent > 0 ? at : null, code, side, blockNo); } catch (e) { }
    out.push({ trip: code, side: side, block_no: blockNo, hours: h, recipients: ids.length, sent: sent });
  }
  return out;
}

// فحص كل النقلات الشغالة — بيتنادى من نبض/مهمة مجدولة
function sweep(opts) {
  ensure(); opts = opts || {};
  let rows = [];
  try { rows = D.db.prepare("SELECT * FROM operations WHERE status IN ('جاري التنفيذ','تم التحميل','في الطريق')" + (typeof D.noTest === 'function' ? D.noTest('operations') : '')).all(); }
  catch (e) { return { trips: 0, alerts: [], error: e.message }; }
  const alerts = [];
  for (const op of rows) { try { alerts.push(...checkTrip(op, opts)); } catch (e) { } }
  return { trips: rows.length, alerts: alerts, count: alerts.length };
}

function list(opts) {
  ensure(); opts = opts || {};
  let sql = 'SELECT * FROM dwell_alerts WHERE 1=1', args = [];
  if (opts.trip) { sql += ' AND trip=?'; args.push(String(opts.trip)); }
  sql += ' ORDER BY id DESC LIMIT ' + Math.min(Number(opts.limit) || 200, 500);
  return D.db.prepare(sql).all(...args);
}

async function route(ctx) {
  const { req, res, p, method, u, send: reply, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'dwell-alerts') return false;
  if (!u) throw forbid('سجّل الدخول');
  if (ROLES.indexOf(String(u.role || '')) === -1) throw forbid('التنبيهات دي للتشغيل والإدارة');
  if (method === 'POST' && p[1] === 'sweep') return reply(res, 200, sweep()), true;
  if (method === 'GET') return reply(res, 200, { alerts: list({ trip: p[1] || null }) }), true;
  throw nf();
}

module.exports = { route, sweep, checkTrip, list, cfg, recipientsOf, ensure, ACTIVE, SIDE_LABEL };
