'use strict';
// ============================================================================
// shipmentno.js — رقم الشحنة الموحّد (البند: DBOL-SHIPMENT-NUMBER)
//
// قرار محمد ٢٨ ديسمبر ٢٠٢٦ (عبر main): «رقم شحنة موحّد وثابت — مستقل عن رقم النقلة
// ورقم العقد ورقم الفاتورة، ومش بيتعاد استخدامه حتى لو الشحنة اتلغت».
//
// القواعد:
//   ١) سلسلة مستقلة: بادئة SHP- + السنة + تسلسل ٦ أرقام (SHP-2026-000123).
//   ٢) الرقم بيتولد مرة واحدة للشحنة (النقلة) وبيفضل هو نفسه من الطلب للإغلاق.
//   ٣) الإلغاء مش بيفكّ الرقم: الشحنة بتتقفل بحالة canceled والرقم مايتوزّعش على حد تاني.
//   ٤) مستقل تمامًا عن OP- (النقلة) و WO- (أمر الشغل) وفواتير CINV/SINV.
// ============================================================================
const D = require('./db');
const db = D.db;

function ensure() {
  db.exec("CREATE TABLE IF NOT EXISTS shipment_seq(year INTEGER PRIMARY KEY, last INTEGER NOT NULL DEFAULT 0)");
  db.exec(`CREATE TABLE IF NOT EXISTS shipments(
    shipment_no TEXT PRIMARY KEY,
    op_code TEXT NOT NULL UNIQUE,          -- شحنة واحدة لكل نقلة (النقلة هي وحدة الشغل)
    bol_no TEXT,                           -- البوليصة اللي شايلة الشحنة (تتحدث عند الإصدار)
    status TEXT NOT NULL DEFAULT 'open',   -- open | closed | canceled
    created_by TEXT, created_at TEXT NOT NULL,
    closed_at TEXT
  )`);
  try { const c = db.prepare('PRAGMA table_info(bols)').all().map((x) => x.name); if (!c.includes('shipment_no')) db.exec('ALTER TABLE bols ADD COLUMN shipment_no TEXT'); } catch (e) {}
}
ensure();

const yearOf = (at) => new Date(at || Date.now()).getFullYear();
const pad = (n, w) => String(n).padStart(w, '0');

// توليد رقم جديد — التسلسل بيكبر ومابيرجعش لورا أبدًا.
function next(at) {
  const y = yearOf(at);
  db.prepare('INSERT INTO shipment_seq(year,last) VALUES(?,0) ON CONFLICT(year) DO NOTHING').run(y);
  db.prepare('UPDATE shipment_seq SET last=last+1 WHERE year=?').run(y);
  const { last } = db.prepare('SELECT last FROM shipment_seq WHERE year=?').get(y);
  return 'SHP-' + y + '-' + pad(last, 6);
}

// رقم الشحنة لنقلة — موجود؟ رجّعه. مش موجود؟ ولّد واحد واربطه.
function forTrip(opCode, user, at) {
  const op = String(opCode || '').trim();
  if (!op) { const e = new Error('SHIPMENT_OP_REQUIRED'); e.status = 400; throw e; }
  const row = db.prepare('SELECT * FROM shipments WHERE op_code=?').get(op);
  if (row) return row;
  const no = next(at);
  db.prepare('INSERT INTO shipments(shipment_no,op_code,status,created_by,created_at) VALUES(?,?,?,?,?)')
    .run(no, op, 'open', user || 'system', at || new Date().toISOString());
  return db.prepare('SELECT * FROM shipments WHERE op_code=?').get(op);
}

const get = (no) => db.prepare('SELECT * FROM shipments WHERE shipment_no=?').get(String(no || '').trim()) || null;
const byTrip = (opCode) => db.prepare('SELECT * FROM shipments WHERE op_code=?').get(String(opCode || '').trim()) || null;

// ربط البوليصة بالشحنة (بتتنادى من إصدار البوليصة). البوليصة الواحدة على النقلة.
function attachBol(opCode, bolNo, at) {
  const s = forTrip(opCode, 'system', at);
  db.prepare('UPDATE shipments SET bol_no=? WHERE op_code=?').run(bolNo || null, s.op_code);
  try { db.prepare('UPDATE bols SET shipment_no=? WHERE bol_no=?').run(s.shipment_no, bolNo); } catch (e) {}
  return get(s.shipment_no);
}

// إلغاء: الرقم بيتقفل ومابيتعادش استخدامه (مفيش حذف ومفيش إرجاع للتسلسل).
function cancel(opCode, user, at) {
  const s = byTrip(opCode);
  if (!s) return null;
  db.prepare("UPDATE shipments SET status='canceled', closed_at=? WHERE op_code=?").run(at || new Date().toISOString(), s.op_code);
  try { db.prepare('INSERT INTO audit(at,"user",action,entity,code,detail,ip) VALUES(?,?,?,?,?,?,?)').run(at || new Date().toISOString(), user || 'system', 'shipment_canceled', 'shipments', s.shipment_no, JSON.stringify({ op_code: s.op_code, bol_no: s.bol_no || null }), null); } catch (e) {}
  return get(s.shipment_no);
}

const close = (opCode, at) => { const s = byTrip(opCode); if (!s) return null; db.prepare("UPDATE shipments SET status='closed', closed_at=? WHERE op_code=?").run(at || new Date().toISOString(), s.op_code); return get(s.shipment_no); };

module.exports = { ensure, next, forTrip, get, byTrip, attachBol, cancel, close };
