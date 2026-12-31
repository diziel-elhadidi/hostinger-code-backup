'use strict';
// ============================================================================
// controlcenter.js — شاشة Shipment Control Center (البند: DBOL-CONTROL-CENTER)
//
// قرار محمد ٢٨ ديسمبر ٢٠٢٦ (عبر main): شاشة بخمس تابات — البوليصة · الرحلة والتتبع ·
// الاعتمادات · المالية · النزاعات — كلها بتفتح على **نفس الشحنة**، وكل تاب بياخد بياناته
// من مصدره الطبيعي (مفيش إدخال مكرر ومفيش جدول وسيط).
//
// مفتاح الشحنة: رقم البوليصة (وأي إصدار منه) أو كود النقلة — الاتنين يوصلوا لنفس الشحنة.
// ============================================================================
const D = require('./db');
const db = D.db;

function findBol(key) {
  const k = String(key || '').trim();
  if (!k) return null;
  const B = require('./bol');
  let b = null;
  try { b = /^OP-/i.test(k) ? ((B.listByOp(k) || [])[0] || null) : B.getByNo(k); } catch (e) { b = null; }
  if (!b && /^OP-/i.test(k)) { try { const r = db.prepare('SELECT bol_no FROM bols WHERE op_code=? ORDER BY id DESC LIMIT 1').get(k); b = r ? B.getByNo(r.bol_no) : null; } catch (e) {} }
  return b ? B.get(b.id) : null;
}

// تاب ١: البوليصة — الإصدار الحالي وسجل الإصدارات
function tabBill(b) {
  const sn = b.snapshot || {};
  return {
    bol_no: b.bol_no, version: b.version, status: b.status, verify_code: b.verify_code || null,
    issued_at: b.issued_at || null, shipment_no: b.shipment_no || null,
    route: { from: (sn.route || {}).from_place || null, to: (sn.route || {}).to_place || null },
    cargo: { desc: (sn.cargo || {}).desc || null, tons: (sn.cargo || {}).tons != null ? (sn.cargo || {}).tons : null },
    versions: (b.version_log || []).map((v) => ({ version: v.version, note: v.change_note, by: v.changed_by, at: v.changed_at, readable: !!v.readable })),
  };
}

// تاب ٢: الرحلة والتتبع — حالة النقلة ومراحلها وآخر موقع
function tabTrip(b) {
  const out = { op_code: b.op_code, status: null, stages: [], last_position: null };
  try { const o = db.prepare('SELECT code,status,start_date,delivery_date,truck,driver FROM operations WHERE code=?').get(String(b.op_code || '')); if (o) Object.assign(out, { status: o.status || null, start_date: o.start_date || null, delivery_date: o.delivery_date || null, truck: o.truck || null, driver: o.driver || null }); } catch (e) {}
  try { const B = require('./bol'); out.stages = (B.stagesOf(b.op_code) || []).map((x) => ({ n: x.n, name: x.name, at: x.at, by: x.by })); } catch (e) {}
  try { const t = out.truck || (b.snapshot && b.snapshot.truck && b.snapshot.truck.plate); if (t) { const p = db.prepare('SELECT lat,lng,ts FROM truck_positions WHERE truck=? ORDER BY ts DESC LIMIT 1').get(String(t)); if (p) out.last_position = { lat: p.lat, lng: p.lng, at: p.ts }; } } catch (e) {}
  return out;
}

// تاب ٣: الاعتمادات — توقيعات الأطراف وقرارات البوليصة
function tabApprovals(b) {
  const sigs = (b.signatures || []).map((s) => ({ role: s.role, name: s.signer_name, method: s.method, at: s.signed_at, version: s.version }));
  let decisions = [];
  try { decisions = db.prepare('SELECT at, by_user, decision, reason FROM bol_decisions WHERE bol_no=? ORDER BY id DESC').all(String(b.bol_no)) || []; } catch (e) { decisions = []; }
  const need = ['shipper', 'driver', 'receiver'];
  return { signatures: sigs, decisions: decisions, signed: sigs.length, missing_roles: need.filter((r) => !sigs.some((s) => s.role === r)) };
}

// تاب ٤: المالية — كل مبلغ على الشحنة له سطر (من لقطة البوليصة + الدفعات المربوطة)
function tabFinance(b) {
  const m = (b.snapshot && b.snapshot.money) || {};
  let payments = [];
  try { payments = db.prepare('SELECT at, amount, method, ref FROM bol_payments WHERE bol_no=? ORDER BY id DESC').all(String(b.bol_no)) || []; } catch (e) { payments = []; }
  const lines = [];
  if (m.client_total != null) lines.push({ side: 'client', label: 'إجمالي العميل', amount: m.client_total });
  if (m.supplier_total != null) lines.push({ side: 'supplier', label: 'إجمالي المورد', amount: m.supplier_total });
  if (m.vat_recorded != null && m.vat_registered) lines.push({ side: 'client', label: 'ضريبة القيمة المضافة', amount: m.vat_recorded });
  const paid = payments.reduce((s, p) => s + (+p.amount || 0), 0);
  return { lines: lines, payments: payments, paid_total: Math.round(paid * 100) / 100, vat_on: !!m.vat_registered };
}

// تاب ٥: النزاعات — النزاعات المفتوحة على النقلة وأدلتها
function tabDisputes(b) {
  const out = { open: 0, items: [] };
  // المصدر: نزاعات البوليصة (bol_disputes) — بتتفتح من dbol.openDispute بدليل مرفق
  try {
    const rows = db.prepare('SELECT id,kind,note,evidence_id,amount,status,opened_by,opened_at FROM bol_disputes WHERE bol_no=? ORDER BY id DESC').all(String(b.bol_no)) || [];
    out.items = rows.map((r) => ({ id: r.id, kind: r.kind || null, status: r.status || null, note: r.note || null, at: r.opened_at || null, amount: r.amount, evidence_id: r.evidence_id }));
    out.open = out.items.filter((x) => x.status === 'مفتوح').length;
  } catch (e) { out.items = []; }
  return out;
}

const TABS = [
  { key: 'bill', title: 'البوليصة', fn: tabBill },
  { key: 'trip', title: 'الرحلة والتتبع', fn: tabTrip },
  { key: 'approvals', title: 'الاعتمادات', fn: tabApprovals },
  { key: 'finance', title: 'المالية', fn: tabFinance },
  { key: 'disputes', title: 'النزاعات', fn: tabDisputes },
];

// كل التابات على نفس الشحنة — أي تاب فاشل مايمنعش الباقي (بس بيتعلّم إنه فشل)
function data(key) {
  const b = findBol(key);
  if (!b) return null;
  const tabs = {};
  for (const t of TABS) {
    try { tabs[t.key] = t.fn(b); } catch (e) { tabs[t.key] = { error: String((e && e.message) || e) }; }
  }
  return { bol_no: b.bol_no, op_code: b.op_code, shipment_no: b.shipment_no || null, version: b.version, tabs_order: TABS.map((t) => ({ key: t.key, title: t.title })), tabs: tabs };
}

function html(key) {
  const d = data(key);
  if (!d) return '<!doctype html><html dir="rtl"><meta charset="utf-8"><body style="font-family:system-ui">الشحنة غير موجودة</body></html>';
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const body = d.tabs_order.map((t) => {
    const v = d.tabs[t.key];
    return `<section id="tab-${t.key}" style="border:1px solid #ccc;border-radius:8px;padding:12px;margin:8px 0"><h3>${esc(t.title)}</h3><pre dir="ltr" style="white-space:pre-wrap;font-size:12px">${esc(JSON.stringify(v, null, 1))}</pre></section>`;
  }).join('');
  const nav = d.tabs_order.map((t) => `<a href="#tab-${t.key}" style="margin:0 8px">${esc(t.title)}</a>`).join('');
  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${esc(d.bol_no)} — مركز تحكم الشحنة</title></head><body style="font-family:system-ui;padding:16px">
<h2>مركز تحكم الشحنة — ${esc(d.bol_no)}${d.shipment_no ? ' · ' + esc(d.shipment_no) : ''}</h2>
<nav>${nav}</nav>${body}</body></html>`;
}

module.exports = { data, html, TABS };
