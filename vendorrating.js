'use strict';
// UJ-VENDOR-14 — تقييم مزود الخدمة وتجديد اعتماده (١ يناير ٢٠٢٧)
// التقييم: بعد ما الخدمة تتنفذ («متمم» في vendor_purchase_requests) الإدارة بتقيّم المزود ١–٥ + ملاحظة.
// التجديد: اعتماد المزود ليه تاريخ مراجعة (renewal_due). التجديد بيمدّه ١٢ شهر من تاريخ القرار،
//   واللي فات تاريخه بيظهر في قايمة «مستحق مراجعة» — مفيش إيقاف تلقائي هنا (ده قرار إداري).
const D = require('./db');

let _ready = false;
function ready() {
  if (_ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS vendor_ratings(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    purchase_id INTEGER NOT NULL UNIQUE,
    party TEXT NOT NULL,
    score INTEGER NOT NULL,
    note TEXT,
    by_user TEXT,
    at TEXT
  )`);
  try { D.db.exec('CREATE INDEX IF NOT EXISTS ix_vendor_ratings_party ON vendor_ratings(party, at)'); } catch (e) { }
  for (const [c, ty] of [['renewal_due', 'TEXT'], ['renewed_at', 'TEXT']]) {
    const has = D.db.prepare('PRAGMA table_info(parties)').all().some((x) => x.name === c);
    if (!has) D.db.exec('ALTER TABLE parties ADD COLUMN ' + c + ' ' + ty);
  }
  _ready = true;
}
const err = (m, s) => { const e = new Error(m); e.status = s || 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
const STAFF = ['admin', 'executive', 'data', 'operations', 'ops_mgr'];
const DONE = 'متمم';

function rate(body, u) {
  ready();
  if (!u || !STAFF.includes(String(u.role || ''))) throw forbid('تقييم المزود للإدارة فقط');
  const pid = Number(body && (body.purchase_id || body.id));
  if (!pid) throw err('رقم طلب الشراء مطلوب');
  const row = D.db.prepare('SELECT * FROM vendor_purchase_requests WHERE id=?').get(pid);
  if (!row) throw nf('طلب الشراء غير موجود');
  if (String(row.status) !== DONE) throw err('التقييم بعد تنفيذ الخدمة بس (حالة الطلب: ' + row.status + ')');
  const score = Math.trunc(Number(body && body.score));
  if (!(score >= 1 && score <= 5)) throw err('التقييم من ١ لـ٥');
  const note = clip(body && body.note, 300) || null;
  const at = D.now();
  D.db.prepare('INSERT INTO vendor_ratings(purchase_id,party,score,note,by_user,at) VALUES(?,?,?,?,?,?) ON CONFLICT(purchase_id) DO UPDATE SET score=excluded.score, note=excluded.note, by_user=excluded.by_user, at=excluded.at')
    .run(pid, row.party, score, note, u.username || null, at);
  try { D.audit(u.username || 'system', 'vendor_rate', 'parties', row.party, { purchase_id: pid, score }); } catch (e) { }
  return Object.assign({ ok: true, purchase_id: pid, party: row.party, score, note, at }, summaryOf(row.party));
}

function summaryOf(party) {
  ready();
  const p = String(party || '').toUpperCase();
  const rows = D.db.prepare('SELECT score FROM vendor_ratings WHERE UPPER(party)=?').all(p);
  if (!rows.length) return { ratings: 0, avg: null };
  const sum = rows.reduce((a, r) => a + Number(r.score || 0), 0);
  return { ratings: rows.length, avg: Math.round((sum / rows.length) * 10) / 10 };
}
function list(party) {
  ready();
  const p = String(party || '').toUpperCase();
  const rows = D.db.prepare('SELECT * FROM vendor_ratings WHERE UPPER(party)=? ORDER BY at DESC').all(p);
  return Object.assign({ party: p, rows }, summaryOf(p));
}

function renew(body, u) {
  ready();
  if (!u || !STAFF.includes(String(u.role || ''))) throw forbid('تجديد اعتماد المزود للإدارة فقط');
  const code = String((body && body.party) || '').toUpperCase();
  if (!code) throw err('كود المزود مطلوب');
  const p = D.db.prepare('SELECT code,name,type,status FROM parties WHERE UPPER(code)=?').get(code);
  if (!p) throw nf('المزود غير موجود');
  if (String(p.type) !== 'مورد') throw err('التجديد للموردين/مزودي الخدمة بس');
  const months = Number(body && body.months) > 0 ? Math.min(Number(body.months), 60) : 12;
  const base = new Date();
  const due = new Date(base.getTime()); due.setMonth(due.getMonth() + months);
  const dueISO = due.toISOString().slice(0, 10), at = D.now();
  D.db.prepare('UPDATE parties SET renewal_due=?, renewed_at=? WHERE code=?').run(dueISO, at, p.code);
  try { D.audit(u.username || 'system', 'vendor_renew', 'parties', p.code, { months, due: dueISO }); } catch (e) { }
  return { ok: true, party: p.code, months, renewal_due: dueISO, renewed_at: at };
}

function dueList() {
  ready();
  const today = new Date().toISOString().slice(0, 10);
  return D.db.prepare("SELECT code,name,type,status,renewal_due FROM parties WHERE type='مورد' AND renewal_due IS NOT NULL AND renewal_due<=? ORDER BY renewal_due").all(today);
}

module.exports = { ready, rate, list, renew, dueList, summaryOf, STAFF };
