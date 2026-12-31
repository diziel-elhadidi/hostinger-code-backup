'use strict';
// ============================================================================
// pallets.js — تتبع البالتات والمرتجع (بند: تتبع البالتات والمرتجع)
//   كل بالتة = سجل بكود واحد (هو نفسه محتوى QR). الحركة بتتسجل (خروج للعميل / رجوع / تلف)،
//   والحالة بتتغيّر معها. النظام بيحسب: مين عنده كام بالتة، وإيه اللي اتأخر رجوعه.
//
//   GET  /api/pallets?state=&client=      البالتات
//   GET  /api/pallets/scan?code=PLT-…     مسح QR: البالتة + تاريخ حركتها
//   GET  /api/pallets/balance             رصيد كل عميل
//   GET  /api/pallets/overdue             اللي فات ميعاد رجوعها
//   POST /api/pallets/add    {count,type,size,note}
//   POST /api/pallets/send   {code,client,operation,due_at}
//   POST /api/pallets/receive{code,condition,note}
// ============================================================================
let _x = null;
function setDb(x) { _x = x; return module.exports; }
function DB() {
  if (_x) return _x;
  const d = require('./db');
  _x = { db: d.db, now: d.now, audit: d.audit, getSettings: d.getSettings };
  try { ensure(); } catch (e) { console.error('pallets.ensure', e && e.message); }
  return _x;
}
function ensure() {
  const x = DB();
  x.db.exec(`CREATE TABLE IF NOT EXISTS pallets (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, type TEXT, size TEXT,
    state TEXT NOT NULL DEFAULT 'في المخزن', client TEXT, operation TEXT,
    out_at TEXT, due_at TEXT, back_at TEXT, condition TEXT, note TEXT, created_at TEXT, updated_at TEXT)`);
  x.db.exec(`CREATE TABLE IF NOT EXISTS pallet_moves (
    id INTEGER PRIMARY KEY AUTOINCREMENT, pallet TEXT NOT NULL, kind TEXT NOT NULL, at TEXT,
    by TEXT, client TEXT, operation TEXT, note TEXT)`);
  x.db.exec('CREATE INDEX IF NOT EXISTS ix_pallets_state ON pallets(state, client)');
  x.db.exec('CREATE INDEX IF NOT EXISTS ix_pallet_moves ON pallet_moves(pallet, id)');
}
const nowIso = (x) => (x.now && x.now()) || new Date().toISOString();
const day = (v) => { const s = v ? String(v).slice(0, 10) : ''; return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null; };
const today = () => new Date().toISOString().slice(0, 10);
const WHO = (u) => String((u && (u.username || u.name)) || 'system');

function addPallets(input, user) {
  const x = DB(); ensure();
  input = input || {};
  const count = Math.max(1, Math.min(500, Math.floor(Number(input.count) || 1)));
  const type = String(input.type || '').trim() || null, size = String(input.size || '').trim() || null;
  const at = nowIso(x);
  const base = (x.db.prepare('SELECT COALESCE(MAX(id),0) m FROM pallets').get().m || 0);
  const codes = [];
  for (let i = 1; i <= count; i++) {
    const code = 'PLT-' + String(base + i).padStart(6, '0');
    x.db.prepare('INSERT INTO pallets(code,type,size,state,note,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').run(code, type, size, 'في المخزن', input.note || null, at, at);
    x.db.prepare('INSERT INTO pallet_moves(pallet,kind,at,by,note) VALUES(?,?,?,?,?)').run(code, 'إضافة', at, WHO(user), null);
    codes.push(code);
  }
  try { x.audit(WHO(user), 'pallet_add', 'pallets', '', { count, type, size, first: codes[0], last: codes[codes.length - 1] }); } catch (e) { }
  return { ok: true, count: codes.length, codes };
}

function get(code) { const x = DB(); ensure(); return x.db.prepare('SELECT * FROM pallets WHERE code=?').get(String(code || '').trim()) || null; }

function sendPallets(input, user) {
  const x = DB(); ensure();
  input = input || {};
  const p = get(input.code);
  if (!p) { const e = new Error('البالتة غير موجودة: ' + (input.code || '')); e.status = 404; throw e; }
  if (p.state !== 'في المخزن') { const e = new Error('البالتة ' + p.code + ' مش في المخزن (حالتها: ' + p.state + (p.client ? ' — عند ' + p.client : '') + ')'); e.status = 400; throw e; }
  const client = String(input.client || '').trim();
  if (!client) { const e = new Error('العميل مطلوب عند الخروج'); e.status = 400; throw e; }
  const at = nowIso(x);
  const due = day(input.due_at);
  x.db.prepare("UPDATE pallets SET state='عند العميل', client=?, operation=?, out_at=?, due_at=?, back_at=NULL, condition=NULL, updated_at=? WHERE id=?")
    .run(client, input.operation || null, at.slice(0, 10), due, at, p.id);
  x.db.prepare('INSERT INTO pallet_moves(pallet,kind,at,by,client,operation,note) VALUES(?,?,?,?,?,?,?)').run(p.code, 'خروج', at, WHO(user), client, input.operation || null, input.note || null);
  try { x.audit(WHO(user), 'pallet_send', 'pallets', p.code, { client, operation: input.operation || null, due }); } catch (e) { }
  return { ok: true, code: p.code, client, due_at: due, state: 'عند العميل' };
}

function receivePallets(input, user) {
  const x = DB(); ensure();
  input = input || {};
  const p = get(input.code);
  if (!p) { const e = new Error('البالتة غير موجودة: ' + (input.code || '')); e.status = 404; throw e; }
  if (p.state !== 'عند العميل') { const e = new Error('البالتة ' + p.code + ' مش عند عميل (حالتها: ' + p.state + ')'); e.status = 400; throw e; }
  const cond = String(input.condition || '').trim();
  const damaged = /تلف|تالف|مكسور/.test(cond);
  const at = nowIso(x);
  const state = damaged ? 'تالف' : 'في المخزن';
  x.db.prepare('UPDATE pallets SET state=?, back_at=?, condition=?, updated_at=? WHERE id=?').run(state, at.slice(0, 10), cond || null, at, p.id);
  x.db.prepare('INSERT INTO pallet_moves(pallet,kind,at,by,client,operation,note) VALUES(?,?,?,?,?,?,?)').run(p.code, damaged ? 'رجوع تالف' : 'رجوع', at, WHO(user), p.client, p.operation, cond || input.note || null);
  try { x.audit(WHO(user), 'pallet_receive', 'pallets', p.code, { condition: cond || null, state }); } catch (e) { }
  const daysOut = p.out_at ? Math.round((Date.parse(at.slice(0, 10)) - Date.parse(p.out_at)) / 864e5) : null;
  return { ok: true, code: p.code, state, days_out: daysOut, late: !!(p.due_at && at.slice(0, 10) > p.due_at) };
}

function list(opts) {
  opts = opts || {}; const x = DB(); ensure();
  let sql = 'SELECT * FROM pallets WHERE 1=1'; const args = [];
  if (opts.state) { sql += ' AND state=?'; args.push(String(opts.state)); }
  if (opts.client) { sql += ' AND client=?'; args.push(String(opts.client)); }
  sql += ' ORDER BY id DESC LIMIT 2000';
  try { return x.db.prepare(sql).all(...args); } catch (e) { return []; }
}

function scan(code) {
  const x = DB(); ensure();
  const p = get(code);
  if (!p) { const e = new Error('كود غير معروف: ' + (code || '')); e.status = 404; throw e; }
  const moves = x.db.prepare('SELECT * FROM pallet_moves WHERE pallet=? ORDER BY id DESC LIMIT 50').all(p.code);
  return { pallet: p, moves, last: moves[0] || null };
}

function balance() {
  const x = DB(); ensure();
  const rows = x.db.prepare("SELECT client, COUNT(*) n, MIN(out_at) oldest, MAX(due_at) latest_due FROM pallets WHERE state='عند العميل' GROUP BY client ORDER BY n DESC").all();
  const overdue = new Map(x.db.prepare("SELECT client, COUNT(*) n FROM pallets WHERE state='عند العميل' AND due_at IS NOT NULL AND due_at < ? GROUP BY client").all(today()).map(r => [r.client, r.n]));
  return { count: rows.length, rows: rows.map(r => Object.assign({}, r, { overdue: overdue.get(r.client) || 0 })) };
}

function overdue(date) {
  const x = DB(); ensure();
  const d = day(date) || today();
  const rows = x.db.prepare("SELECT * FROM pallets WHERE state='عند العميل' AND due_at IS NOT NULL AND due_at < ? ORDER BY due_at").all(d);
  return { date: d, count: rows.length, rows: rows.map(r => Object.assign({}, r, { days_late: Math.round((Date.parse(d) - Date.parse(r.due_at)) / 864e5) })) };
}

function returnsForOperation(op) {
  const x = DB(); ensure();
  const rows = x.db.prepare('SELECT * FROM pallets WHERE operation=? ORDER BY id').all(String(op || ''));
  return { operation: op || '', total: rows.length, out: rows.filter(r => r.state === 'عند العميل').length, back: rows.filter(r => r.state !== 'عند العميل').length, rows };
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'pallets') return false;
  const role = String((u && u.role) || '');
  const SEE = ['admin', 'reviewer', 'executive', 'operations', 'ops_mgr', 'accountant', 'acc_mgr', 'data', 'fleet_mgr', 'sales', 'sales_mgr'];
  const WRITE = ['admin', 'executive', 'operations', 'ops_mgr', 'data', 'fleet_mgr'];
  if (!SEE.includes(role)) throw forbid('البالتات للتشغيل والإدارة');
  const url = new URL(req.url, 'https://x');
  if (method === 'GET' && p[1] === 'scan') return send(res, 200, scan(url.searchParams.get('code') || '')), true;
  if (method === 'GET' && p[1] === 'balance') return send(res, 200, balance()), true;
  if (method === 'GET' && p[1] === 'overdue') return send(res, 200, overdue(url.searchParams.get('date') || '')), true;
  if (method === 'GET' && p[1] === 'operation') return send(res, 200, returnsForOperation(url.searchParams.get('code') || '')), true;
  if (method === 'GET' && !p[1]) { const rows = list({ state: url.searchParams.get('state'), client: url.searchParams.get('client') }); return send(res, 200, { count: rows.length, rows }), true; }
  if (method === 'POST' && p[1] === 'add') { if (!WRITE.includes(role)) throw forbid('إضافة بالتات للتشغيل'); const b = await readBody(req); return send(res, 200, addPallets(b, u)), true; }
  if (method === 'POST' && p[1] === 'send') { if (!WRITE.includes(role)) throw forbid('خروج بالتات للتشغيل'); const b = await readBody(req); return send(res, 200, sendPallets(b, u)), true; }
  if (method === 'POST' && p[1] === 'receive') { if (!WRITE.includes(role)) throw forbid('رجوع بالتات للتشغيل'); const b = await readBody(req); return send(res, 200, receivePallets(b, u)), true; }
  throw nf('المسار غير موجود');
}

module.exports = { route, setDb, ensure, add: addPallets, send: sendPallets, receive: receivePallets, list, scan, balance, overdue, returnsForOperation };
// ملاحظة UJ-NEW-29: أسماء الدوال اتغيّرت لـ addPallets/sendPallets/receivePallets لأن route بتاخد send من الـctx (رد HTTP)،
// فكان استدعاء send(b,u) بينده الرد بدل الدالة → ٥٠٠ على POST /api/pallets/send و/receive. الأسماء القديمة لسه مصدّرة كأسماء بديلة.
