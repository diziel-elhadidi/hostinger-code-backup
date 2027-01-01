'use strict';
// ============================================================================
// drvrequests.js — UJ-DRV-11 (2026-12-20): تقرير طلبات السواقين.
// المشكلة: طلبات السواق (يركب عربية، دعوة من مورد، فك ربط) متسجلة في جداول
//   driver_links / driver_invites / driver_unlinks، ومفيش تقرير واحد يجاوب:
//   كام طلب، كام اتقبل، كام اترفض، كام مستني، وبياخدوا قد إيه لحد القرار، ومين بيرفض كتير.
// الحل: تقرير قراءة فقط فوق نفس الجداول (مفيش جدول جديد ولا كتابة) — مصدر واحد للأرقام.
//   GET /api/driver-requests/report?from=&to=&driver=&party=
//   GET /api/driver-requests/driver/:code      كل طلبات سواق واحد
// ============================================================================
const D = require('./db');

const READ = ['admin', 'executive', 'operations', 'ops_mgr', 'fleet_mgr', 'fleet_data', 'data', 'reviewer', 'reports', 'accountant'];
const OK_ST = /^(مقبول|موافق|نشط|معتمد|approved|active)$/i;
const NO_ST = /^(مرفوض|ملغى|مرفوضة|rejected|cancelled|ملغية)$/i;
const WAIT_ST = /^(بانتظار|معلق|جديد|pending|new|)$/i;
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };

const has = (t) => !!D.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
const norm = (s) => (OK_ST.test(String(s || '').trim()) ? 'ok' : NO_ST.test(String(s || '').trim()) ? 'no' : 'wait');
const hours = (a, b) => {
  if (!a || !b) return null;
  const t1 = Date.parse(String(a).replace(' ', 'T')), t2 = Date.parse(String(b).replace(' ', 'T'));
  if (!Number.isFinite(t1) || !Number.isFinite(t2) || t2 < t1) return null;
  return Math.round(((t2 - t1) / 3600000) * 10) / 10;
};
const day = (v) => String(v || '').slice(0, 10);

// كل الطلبات موحّدة الشكل: {source, driver, party, truck, status, state, at, decided_at, hours, by, reason}
function all() {
  const out = [];
  if (has('driver_links')) {
    for (const r of D.db.prepare('SELECT * FROM driver_links').all()) out.push({
      source: 'link', source_label: 'طلب ربط عربية', driver: r.driver || '', party: r.party || '', truck: r.truck || '',
      status: r.status || '', state: norm(r.status), at: r.requested_at || r.created_at || '', decided_at: r.decided_at || '',
      hours: hours(r.requested_at || r.created_at, r.decided_at), by: r.decided_by || r.requested_by || '', reason: r.end_reason || r.note || '',
    });
  }
  if (has('driver_invites')) {
    for (const r of D.db.prepare('SELECT * FROM driver_invites').all()) out.push({
      source: 'invite', source_label: 'دعوة من مورد/وكيل', driver: r.driver || '', party: r.party || '', truck: '',
      status: r.status || '', state: norm(r.status), at: r.created_at || '', decided_at: r.decided_at || '',
      hours: hours(r.created_at, r.decided_at), by: r.created_by || '', reason: r.note || '',
    });
  }
  if (has('driver_unlinks')) {
    for (const r of D.db.prepare('SELECT * FROM driver_unlinks').all()) {
      let driver = '', truck = '', party = '';
      try { const l = D.db.prepare('SELECT driver, truck, party FROM driver_links WHERE id=?').get(r.link); if (l) { driver = l.driver; truck = l.truck; party = l.party; } } catch (e) { }
      out.push({
        source: 'unlink', source_label: 'طلب فك ربط', driver, party, truck,
        status: r.status || '', state: norm(r.status), at: r.created_at || '', decided_at: r.decided_at || '',
        hours: hours(r.created_at, r.decided_at), by: r.decided_by || r.by_user || '', reason: r.reason || r.decision_note || '',
      });
    }
  }
  return out;
}

function report(q) {
  const o = q || {};
  const from = day(o.from), to = day(o.to);
  let rows = all();
  if (from) rows = rows.filter((r) => day(r.at) >= from);
  if (to) rows = rows.filter((r) => day(r.at) <= to);
  if (o.driver) rows = rows.filter((r) => String(r.driver) === String(o.driver));
  if (o.party) rows = rows.filter((r) => String(r.party) === String(o.party));

  const st = { ok: 0, no: 0, wait: 0 };
  const bySource = {}, byDriver = {}, byParty = {}, byStatus = {};
  let hSum = 0, hN = 0;
  for (const r of rows) {
    st[r.state]++;
    bySource[r.source] = (bySource[r.source] || 0) + 1;
    byStatus[r.status || '—'] = (byStatus[r.status || '—'] || 0) + 1;
    const d = byDriver[r.driver || '—'] || (byDriver[r.driver || '—'] = { driver: r.driver || '—', total: 0, ok: 0, no: 0, wait: 0, hours_sum: 0, hours_n: 0 });
    d.total++; d[r.state]++;
    if (r.hours != null) { d.hours_sum += r.hours; d.hours_n++; hSum += r.hours; hN++; }
    const p = byParty[r.party || '—'] || (byParty[r.party || '—'] = { party: r.party || '—', total: 0, ok: 0, no: 0 });
    p.total++; p[r.state]++;
  }
  const drv = Object.values(byDriver).map((d) => ({ driver: d.driver, total: d.total, ok: d.ok, no: d.no, wait: d.wait, avg_hours: d.hours_n ? Math.round((d.hours_sum / d.hours_n) * 10) / 10 : null }))
    .sort((a, b) => b.total - a.total || b.no - a.no);
  return {
    from: from || null, to: to || null,
    total: rows.length, ok: st.ok, no: st.no, wait: st.wait,
    approve_pct: rows.length ? Math.round((st.ok / rows.length) * 100) : null,
    avg_hours_to_decide: hN ? Math.round((hSum / hN) * 10) / 10 : null,
    by_source: Object.keys(bySource).map((k) => ({ source: k, n: bySource[k] })).sort((a, b) => b.n - a.n),
    by_status: Object.keys(byStatus).map((k) => ({ status: k, n: byStatus[k] })).sort((a, b) => b.n - a.n),
    by_driver: drv,
    by_party: Object.values(byParty).sort((a, b) => b.total - a.total),
    longest_waiting: rows.filter((r) => r.state === 'wait').sort((a, b) => String(a.at).localeCompare(String(b.at))).slice(0, 10)
      .map((r) => ({ driver: r.driver, party: r.party, source: r.source, since: r.at, status: r.status })),
  };
}

function driverCard(code) {
  const rows = all().filter((r) => String(r.driver) === String(code)).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return { driver: String(code), total: rows.length, ok: rows.filter((r) => r.state === 'ok').length, no: rows.filter((r) => r.state === 'no').length, wait: rows.filter((r) => r.state === 'wait').length, rows };
}

async function route(ctx) {
  const { p, method, u, send } = ctx;
  if (!p || p[0] !== 'driver-requests') return false;
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  if (!READ.includes(u.role)) throw forbid('تقرير طلبات السواقين للتشغيل والأسطول والإدارة');
  if (method !== 'GET') return false;
  if (p[1] === 'report') { send(ctx.res, 200, report(Object.fromEntries((ctx.url && ctx.url.searchParams) || []))); return true; }
  if (p[1] === 'driver' && p[2]) { send(ctx.res, 200, driverCard(decodeURIComponent(p[2]))); return true; }
  return false;
}

module.exports = { report, driverCard, all, route, READ };
