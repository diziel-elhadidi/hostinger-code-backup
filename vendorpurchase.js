'use strict';
// ============================================================================
// vendorpurchase.js — P40 · UJ-VENDOR-15 / UJ-VENDOR-16 / UJ-VENDOR-17
//   طلب شراء **واحد** بيخدم التلاتة: قطعة غيار · زيت · كاوتش — ومربوط بعربية.
//   اللي كان: كتالوج المزود (سعر/مخزون) ومخزون المالك (parts.js) وأمر الصيانة (maintorders.js)،
//   ومفيش مسار «طلب شراء» بيربط البند المطلوب بالعربية ويتبعت للمزود.
//
//   POST /api/vendor-admin/purchases            { party, item, kind, truck, qty?, note? } — طلب شراء
//   POST /api/vendor-admin/purchases/decide     { id, ok, note?, price? } — المزود يقبل/يرفض
//   GET  /api/vendor-admin/purchases?party=&truck=&status=
//   GET  /api/vendor-admin/purchases/report     تقرير الطلبات وحالاتها
//
//   العزل: المزود بيشوف ويقرر على طلباته هو بس (party من الجلسة، مش من البودي).
// ============================================================================
const D = require('./db');

const STAFF = ['admin', 'executive', 'data', 'operations', 'accountant'];
const KINDS = require('./vendorcatalog').CATEGORIES;   // مصدر واحد للتصنيف مع كتالوج المزود
const OPEN = 'مطلوب', OK = 'مقبول', NO = 'مرفوض', DONE = 'متمم';

const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
const N = (v) => (v == null || v === '' ? 0 : +v);
const r2 = (v) => Math.round((+v + Number.EPSILON) * 100) / 100;

D.db.exec(`CREATE TABLE IF NOT EXISTS vendor_purchase_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT,
  party TEXT NOT NULL,
  item TEXT NOT NULL,
  kind TEXT NOT NULL,
  truck TEXT,
  qty REAL,
  note TEXT,
  status TEXT NOT NULL,
  price REAL,
  decided_by TEXT,
  decided_at TEXT,
  decision_note TEXT,
  requested_by TEXT,
  created_at TEXT,
  updated_at TEXT
)`);
try { D.db.exec('CREATE INDEX IF NOT EXISTS vendor_purchase_requests_party ON vendor_purchase_requests(party, status)'); } catch (e) { }
// UJ-VENDOR-11 (١ يناير ٢٠٢٧): تنفيذ الخدمة وإثباتها — الأعمدة بتتضاف لو مش موجودة (مفيش ALTER أعمى).
for (const [c, ty] of [['done_at', 'TEXT'], ['done_by', 'TEXT'], ['proof', 'TEXT'], ['proof_name', 'TEXT'], ['proof_note', 'TEXT']]) {
  const has = D.db.prepare('PRAGMA table_info(vendor_purchase_requests)').all().some((x) => x.name === c);
  if (!has) D.db.exec('ALTER TABLE vendor_purchase_requests ADD COLUMN ' + c + ' ' + ty);
}

function partyOf(u) {
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  if (STAFF.includes(u.role)) return null;                    // الموظف بيشوف الكل
  const code = clip(u.party, 40);
  if (u.role !== 'portal' || !code) throw forbid('طلبات الشراء للموظفين أو المزود');
  const row = D.db.prepare("SELECT code FROM parties WHERE code=? AND type='مورد'").get(code);
  if (!row) throw nf('مزود غير موجود: ' + code);
  return row.code;
}

function truckExists(code) {
  return !!D.db.prepare('SELECT 1 FROM trucks WHERE code=?').get(clip(code, 40));
}

function create(body, u) {
  const mine = partyOf(u);
  // SEC-VENDOR-PURCHASE-SCOPE (١ يناير ٢٠٢٧): الفلتر ما يسقطش على ?party= / body.party لو الطالب مش موظف.
  // partyOf بترمي لغير الموظفين أصلًا؛ الشرط ده فشل مقفول لو الدالة اتغيّرت يوم.
  const isStaff = !!u && STAFF.includes(u.role);
  const party = isStaff ? clip(body && body.party, 40) : mine;
  if (!isStaff && !party) throw forbid('طلبات الشراء للموظفين أو المزود');
  if (!party) throw err('كود المزود مطلوب');
  const item = clip(body && body.item, 120);
  if (!item) throw err('البند مطلوب');
  const kind = clip(body && body.kind, 40);
  if (!KINDS.includes(kind)) throw err('نوع الطلب لازم يكون: ' + KINDS.join(' · '));
  const truck = clip(body && body.truck, 40);
  if (!truck) throw err('العربية مطلوبة — طلب الشراء مربوط بعربية');
  if (!truckExists(truck)) throw nf('عربية غير موجودة: ' + truck);
  const qty = N(body && body.qty);
  if (qty < 0) throw err('الكمية ما تكونش سالبة');
  const now = D.now();
  const code = 'PR-' + String(now).replace(/[^0-9]/g, '').slice(-12) + '-' + Math.floor(Math.random() * 900 + 100);
  const info = D.db.prepare('INSERT INTO vendor_purchase_requests(code,party,item,kind,truck,qty,note,status,requested_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(code, party, item, kind, truck, qty || null, clip(body && body.note, 300) || null, OPEN, u.username || u.name || null, now, now);
  try { D.audit(u.username || 'system', 'vendor_purchase_request', 'parties', party, { code, item, kind, truck }); } catch (e) { }
  return { ok: true, id: info.lastInsertRowid, code, party, item, kind, truck, status: OPEN };
}

// UJ-VENDOR-11: المزود (أو الإدارة بالنيابة) بيسجّل إن الخدمة اتنفذت + الإثبات (صورة/فاتورة).
// القاعدة: التنفيذ بس على طلب «مقبول»، والإثبات إجباري — من غيره الطلب يفضل مقبول مش متمم.
function done(body, u) {
  const mine = partyOf(u);
  const id = Number(body && (body.id || body.request_id));
  if (!id) throw err('رقم الطلب مطلوب');
  const row = D.db.prepare('SELECT * FROM vendor_purchase_requests WHERE id=?').get(id);
  if (!row) throw nf('طلب الشراء غير موجود');
  if (mine && String(row.party).toUpperCase() !== String(mine).toUpperCase()) throw forbid('الطلب ده مش بتاعك');
  if (String(row.status) === DONE) throw err('الطلب متسجل منفّذ بالفعل');
  if (String(row.status) !== OK) throw err('ماينفعش تسجّل تنفيذ قبل ما الطلب يتقبل (الحالة الحالية: ' + row.status + ')');
  let proof = null, proofName = null;
  if (body && body.proof_data) {
    const EX = require('./extras'); const f = EX.storeUpload(String(body.proof_name || 'proof.jpg'), body.proof_data, err, ['.jpg', '.jpeg', '.png', '.webp', '.pdf']);
    proof = f.stored; proofName = f.name;
  } else if (body && body.proof) { proof = clip(body.proof, 200); proofName = clip(body.proof_name, 120) || null; }
  if (!proof) throw err('إثبات التنفيذ مطلوب — صوّر الخدمة أو ارفع الفاتورة.');
  const now = D.now();
  D.db.prepare('UPDATE vendor_purchase_requests SET status=?, done_at=?, done_by=?, proof=?, proof_name=?, proof_note=?, updated_at=? WHERE id=?')
    .run(DONE, now, u.username || u.name || null, proof, proofName, clip(body && body.proof_note, 300) || null, now, id);
  try { D.audit(u.username || 'system', 'vendor_purchase_done', 'parties', row.party, { id, code: row.code, item: row.item }); } catch (e) { }
  return { ok: true, id, code: row.code, status: DONE, done_at: now, proof: !!proof };
}

function decide(body, u) {
  const mine = partyOf(u);
  const id = Number(body && body.id);
  if (!id) throw err('رقم أمر الشراء مطلوب');
  const row = D.db.prepare('SELECT * FROM vendor_purchase_requests WHERE id=?').get(id);
  if (!row) throw nf('الطلب غير موجود');
  if (mine && String(row.party) !== String(mine)) throw forbid('الطلب مش على مزودك');
  if (row.status !== OPEN) throw err('الطلب اتقرر فيه خلاص (' + row.status + ')');
  const okFlag = !!(body && body.ok);
  const price = okFlag ? r2(N(body && body.price)) : null;
  if (okFlag && !(price > 0)) throw err('سعر العرض مطلوب عند القبول');
  const note = clip(body && body.note, 300);
  if (!okFlag && note.length < 3) throw err('سبب الرفض إلزامي');
  const now = D.now();
  D.db.prepare('UPDATE vendor_purchase_requests SET status=?, price=?, decided_by=?, decided_at=?, decision_note=?, updated_at=? WHERE id=?')
    .run(okFlag ? OK : NO, price, u.username || u.name || null, now, note || null, now, id);
  try { D.audit(u.username || 'system', okFlag ? 'vendor_purchase_accept' : 'vendor_purchase_reject', 'parties', row.party, { id, code: row.code, price }); } catch (e) { }
  return { ok: true, id, status: okFlag ? OK : NO, price };
}

function list(q, u) {
  const mine = partyOf(u);
  // SEC-VENDOR-PURCHASE-SCOPE: نفس القاعدة في القراءة — مفيش سقوط على ?party= لغير الموظفين.
  const isStaff = !!u && STAFF.includes(u.role);
  const party = isStaff ? clip(q && q.party, 40) : mine;
  if (!isStaff && !party) throw forbid('طلبات الشراء للموظفين أو المزود');
  const truck = clip(q && q.truck, 40);
  const status = clip(q && q.status, 20);
  let sql = 'SELECT * FROM vendor_purchase_requests WHERE 1=1'; const a = [];
  if (party) { sql += ' AND party=?'; a.push(party); }
  if (truck) { sql += ' AND truck=?'; a.push(truck); }
  if (status) { sql += ' AND status=?'; a.push(status); }
  sql += ' ORDER BY id DESC';
  const rows = D.db.prepare(sql).all(...a);
  return { rows, open: rows.filter((r) => r.status === OPEN).length };
}

function report(q, u) {
  const mine = partyOf(u);
  if (mine == null && !(u && STAFF.includes(u.role))) throw forbid('طلبات الشراء للموظفين أو المزود');   // SEC-VENDOR-PURCHASE-SCOPE: التقرير الكلي للموظفين بس
  const rows = D.db.prepare('SELECT kind,status,COUNT(*) n,COALESCE(SUM(price),0) v FROM vendor_purchase_requests' + (mine ? ' WHERE party=?' : '') + ' GROUP BY kind,status').all(...(mine ? [mine] : []));
  return { by_kind: KINDS.map((k) => ({ kind: k, rows: rows.filter((r) => r.kind === k) })), total: rows.reduce((s, r) => s + N(r.n), 0) };
}

async function route(ctx) {
  const { p, method, u, send, readBody, url } = ctx;
  if (!p || p[0] !== 'vendor-admin' || p[1] !== 'purchases') return false;
  const q = url && url.searchParams;
  if (method === 'POST' && p[2] === 'decide') { send(ctx.res, 200, decide(await readBody(ctx.req), u)); return true; }
  if (method === 'POST' && p[2] === 'done') { send(ctx.res, 200, done(await readBody(ctx.req), u)); return true; }   // UJ-VENDOR-11
  // UJ-VENDOR-14 (١ يناير ٢٠٢٧): تقييم المزود بعد التنفيذ + تجديد اعتماده
  if (p[2] === 'rate' && method === 'POST') { send(ctx.res, 200, require('./vendorrating').rate(await readBody(ctx.req), u)); return true; }
  if (p[2] === 'ratings' && method === 'GET') { send(ctx.res, 200, require('./vendorrating').list(q && q.get('party'))); return true; }
  if (p[2] === 'renew' && method === 'POST') { send(ctx.res, 200, require('./vendorrating').renew(await readBody(ctx.req), u)); return true; }
  if (p[2] === 'renewals' && method === 'GET') { send(ctx.res, 200, { due: require('./vendorrating').dueList() }); return true; }
  if (method === 'GET' && p[2] === 'proof' && p[3]) {   // UJ-VENDOR-11: عرض إثبات التنفيذ
    const _r = D.db.prepare('SELECT * FROM vendor_purchase_requests WHERE id=?').get(Number(p[3]));
    const _mine = partyOf(u);
    if (!_r || !_r.proof) throw nf('مفيش إثبات للطلب ده');
    if (_mine && String(_r.party).toUpperCase() !== String(_mine).toUpperCase()) throw forbid('الطلب ده مش بتاعك');
    require('./extras').sendStored(ctx.res, url, _r.proof, _r.proof_name || _r.proof, nf); return true;
  }
  if (method === 'GET' && p[2] === 'report') { send(ctx.res, 200, report(q, u)); return true; }
  if (method === 'GET' && !p[2]) { send(ctx.res, 200, list({ party: q && q.get('party'), truck: q && q.get('truck'), status: q && q.get('status') }, u)); return true; }
  if (method === 'POST' && !p[2]) { send(ctx.res, 200, create(await readBody(ctx.req), u)); return true; }
  return false;
}

module.exports = { route, create, decide, done, list, report, partyOf, KINDS, OPEN, OK, NO, DONE };
