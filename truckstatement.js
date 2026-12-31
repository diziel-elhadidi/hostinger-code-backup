'use strict';
// ============================================================================
// truckstatement.js — UJ-GAP-09 (٣١ ديسمبر ٢٠٢٦): كشف حساب العربية.
// شاشة مستقلة تحت «الملاك والأسطول» (#/truck-statement) ومربوطة بملف العربية.
// المحتوى المتفق عليه: نقلات · وقود · صيانة · عهدة · صافي على العربية.
//   GET /api/truck-statement/:code?from=&to=
// المصادر: operations (نقلات وإيراد) · fuel_fills (وقود) · maint_orders (صيانة)
//          · custody_acks عن طريق نقلات العربية (عهدة). كل بلوك في try/catch لوحده:
//          عمود ناقص في قاعدة قديمة مايكسرش الكشف كله — بيتسجل note ويظهر في الرد.
// القاعدة المالية: مفيش حساب مكرر — الوقود من fuel_fills والصيانة من maint_orders،
//   والصافي = الإيراد − (وقود + صيانة). العهدة بتتعرض كحركة مش كمصروف.
// ============================================================================
const D = require('./db');

const READ_ROLES = ['admin', 'executive', 'operations', 'ops_mgr', 'fleet_mgr', 'fleet_data', 'accountant', 'acc_mgr', 'fin_mgr', 'reports', 'reviewer', 'data'];
const CANCELLED = ['ملغاة', 'ملغي', 'ملغى'];

function num(x) { const n = Number(x); return Number.isFinite(n) ? n : 0; }
function round2(n) { return Math.round(num(n) * 100) / 100; }

function report(code, opts) {
  const o = opts || {};
  const truck = String(code || '').trim();
  if (!truck) return null;
  const from = String(o.from || '').slice(0, 10), to = String(o.to || '').slice(0, 10);
  const notes = [];
  const inRange = (d) => { const x = String(d || '').slice(0, 10); if (from && x && x < from) return false; if (to && x && x > to) return false; return true; };

  let truckRow = null;
  try { truckRow = D.db.prepare('SELECT * FROM trucks WHERE code=?').get(truck) || null; } catch (e) { notes.push('trucks: ' + e.message); }
  if (!truckRow) return null;

  // ---- نقلات ----
  // الإيراد بييجي من compute (client_price محسوب هناك من النولون والإضافات — مش عمود في الجدول).
  // مصدر واحد للحقيقة: نفس اللي التقارير والفاتورة بيقروا منه.
  let trips = [];
  try {
    const K = require('./compute');
    const rows = (K.computeAll().R.operations || []).filter((o) => String(o.truck || '') === truck);
    trips = rows
      .filter((o) => inRange(o.delivery_date || o.start_date))
      .map((o) => ({
        code: o.code, status: o.status || '', date: String(o.delivery_date || o.start_date || '').slice(0, 10),
        revenue: o.client_price == null ? 0 : round2(o.client_price), unpriced: o.client_price == null,
        cancelled: CANCELLED.includes(String(o.status || '').trim())
      }));
  } catch (e) { notes.push('operations: ' + e.message); }

  // ---- وقود ----
  let fuel = [];
  try {
    fuel = D.db.prepare('SELECT code,date,liters,total FROM fuel_fills WHERE truck=?').all(truck)
      .filter((r) => inRange(r.date))
      .map((r) => ({ code: r.code, date: String(r.date || '').slice(0, 10), liters: num(r.liters), amount: round2(r.total) }));
  } catch (e) { notes.push('fuel_fills: ' + e.message); }

  // ---- صيانة ----
  let maint = [];
  try {
    maint = D.db.prepare('SELECT code,kind,status,total_cost,opened_at FROM maint_orders WHERE truck=?').all(truck)
      .filter((r) => inRange(r.opened_at) && !CANCELLED.includes(String(r.status || '').trim()))
      .map((r) => ({ code: r.code, kind: r.kind || '', status: r.status || '', date: String(r.opened_at || '').slice(0, 10), amount: round2(r.total_cost) }));
  } catch (e) { notes.push('maint_orders: ' + e.message); }

  // ---- عهدة (عن طريق نقلات العربية) ----
  let custody = [];
  try {
    const codes = trips.map((t) => t.code);
    if (codes.length) {
      const ph = codes.map(() => '?').join(',');
      custody = D.db.prepare(`SELECT operation,custody,party,mode,signer_name,at FROM custody_acks WHERE operation IN (${ph})`).all(...codes)
        .map((r) => ({ operation: r.operation, kind: r.custody || '', party: r.party || '', mode: r.mode || '', signer: r.signer_name || '', at: r.at || null }));
    }
  } catch (e) { notes.push('custody_acks: ' + e.message); }

  const revenue = round2(trips.filter((t) => !t.cancelled).reduce((s, t) => s + t.revenue, 0));
  const fuelTotal = round2(fuel.reduce((s, f) => s + f.amount, 0));
  const maintTotal = round2(maint.reduce((s, m) => s + m.amount, 0));
  return {
    truck: { code: truck, plate: truckRow.head_plate || truckRow.plate || '', type: truckRow.type || '', status: truckRow.status || '', owner: truckRow.owner1 || truckRow.supplier || '' },
    range: { from: from || null, to: to || null },
    trips, fuel, maint, custody,
    totals: {
      trips: trips.length, trips_cancelled: trips.filter((t) => t.cancelled).length,
      revenue, fuel: fuelTotal, fuel_liters: round2(fuel.reduce((s, f) => s + f.liters, 0)),
      maint: maintTotal, net: round2(revenue - fuelTotal - maintTotal)
    },
    notes
  };
}

async function route(ctx) {
  const { p, method, u, send } = ctx;
  if (!p || p[0] !== 'truck-statement') return false;
  if (!u) throw ctx.forbid('محتاج تسجيل دخول');
  if (!READ_ROLES.includes(u.role)) throw ctx.forbid('كشف حساب العربية للتشغيل والأسطول والحسابات والإدارة');
  if (method !== 'GET') throw ctx.bad('كشف حساب العربية قراءة بس');
  const code = decodeURIComponent(String(p[1] || '')).trim();
  if (!code) throw ctx.bad('اكتب كود العربية');
  const q = (ctx.url && ctx.url.searchParams) || null;
  const rep = report(code, { from: q && q.get('from'), to: q && q.get('to') });
  if (!rep) throw ctx.nf('العربية غير موجودة');
  send(ctx.res, 200, rep);
  return true;
}

module.exports = { report, route, READ_ROLES };
