'use strict';
// طلب عقد تشغيل من العميل (2026-12-15 — قرار محمد): العميل لا يعمل عقدًا بنفسه، يرسل طلبًا،
// وفريق ديزل هو الذي يحوّله عقدًا مفتوحًا بالسعر والشروط. لا تحويل تلقائي، والعميل لا يوافق على سعر.
const D = require('./db');
const OC = require('./opencontracts');
const LABEL = { new: 'جديد', review: 'تحت المراجعة', converted: 'اتحوّل لعقد', rejected: 'مرفوض' };
const STATUSES = ['new', 'review', 'converted', 'rejected'];
const CLIENT_ROLES = ['portal'];
const STAFF_READ = ['admin', 'executive', 'sales_mgr', 'acc_mgr', 'accountant', 'ops_mgr', 'sales', 'operations'];
const STAFF_WRITE = ['admin', 'executive', 'sales_mgr', 'acc_mgr', 'ops_mgr', 'sales', 'operations'];
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
const U = (v) => String(v || '').toUpperCase();
// قرار محمد 2026-12-15: is_test يُحدَّد من الفاعل (الحساب أو الطرف) لا من جسم الطلب —
// حتى لا يستطيع أحد إنشاء صف تيست أو تهريب صف حقيقي. أي is_test في الجسم يُتجاهل.
const testActor = (u, partyCode) => {
  try { if (u && (u.is_test === 1 || u.is_test === '1' || u.is_test === true)) return 1; } catch (e) {}
  try {
    const p = D.db.prepare('SELECT is_test FROM parties WHERE UPPER(code)=?').get(String(partyCode || '').toUpperCase());
    if (p && Number(p.is_test) === 1) return 1;
  } catch (e) {}
  return 0;
};
const AL = require('./actionlog');
const alog = (o) => { try { AL.log(o); } catch (e) { console.error('ALOG oc_requests:', e && e.message); } };   // GOV-003: كل كتابة بتتسجل في action_log

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS open_contract_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE, client TEXT NOT NULL,
    cargo TEXT, from_place TEXT, to_place TEXT,
    trips_month INTEGER, notice_days INTEGER, notes TEXT,
    status TEXT DEFAULT 'new',
    contract TEXT, price REAL, unit TEXT, truck_type TEXT,
    review_by TEXT, review_at TEXT, convert_by TEXT, convert_at TEXT, reject_reason TEXT,
    created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT, is_test INTEGER DEFAULT 0)`);
  ready = true;
}
ensure();

function nextCode() {
  const y = new Date().getFullYear(); const pre = 'OCR-' + y + '-';
  const r = D.db.prepare('SELECT code FROM open_contract_requests WHERE code LIKE ? ORDER BY code DESC LIMIT 1').get(pre + '%');
  const n = r ? parseInt(String(r.code).slice(pre.length), 10) : 0;
  return pre + String(n + 1).padStart(4, '0');
}
const rowOf = (code) => D.db.prepare('SELECT * FROM open_contract_requests WHERE UPPER(code)=?').get(U(code)) || null;
const partyName = (code) => { const p = D.db.prepare('SELECT code,name FROM parties WHERE UPPER(code)=?').get(U(code)); return p ? p.name : ''; };
const view = (r) => Object.assign({}, r, { status_label: LABEL[r.status] || r.status, client_name: partyName(r.client) });
// عرض العميل: طلبه وحالته بس — من غير أي حقول داخلية
const clientView = (r) => ({
  code: r.code, cargo: r.cargo, from_place: r.from_place, to_place: r.to_place,
  trips_month: r.trips_month, notice_days: r.notice_days, notes: r.notes,
  status: r.status, status_label: LABEL[r.status] || r.status,
  contract: r.contract || null, price: r.price == null ? null : r.price, unit: r.unit || null,
  reject_reason: r.reject_reason || null,
  created_at: r.created_at, converted_at: r.convert_at || null
});

// مسار العقود المفتوحة نفسه، بنفس التحقق والـaudit — لا INSERT مكرر
async function ocCall(p, method, body, u) {
  let out = null;
  const req = { method, url: '/api/' + p.join('/'), headers: {} };
  const res = { setHeader() { }, writeHead() { }, end() { } };
  const send = (r, code, obj) => { out = { status: code, body: obj }; return true; };
  const mk = (st) => (m) => { const e = new Error(m); e.status = st; throw e; };
  await OC.route({ req, res, p, method, send, readBody: async () => body || {}, bad: mk(400), forbid: mk(403), nf: mk(404), u });
  if (out && out.error) { const e = new Error(out.error); e.status = out.status || 400; throw e; }
  return out;
}

async function route({ req, res, p, method, send, readBody, bad, forbid, nf, u }) {
  // ---------- العميل: /api/portal/contract-requests ----------
  if (p[0] === 'portal' && p[1] === 'contract-requests') {
    if (!u || !CLIENT_ROLES.includes(String(u.role || ''))) throw forbid('طلب عقد التشغيل من حساب العميل بس');
    ensure();
    const myParty = U(String(u.party || '').trim());
    if (!myParty) throw forbid('الحساب غير مربوط بطرف');
    const code = p[2] ? decodeURIComponent(p[2]) : null;
    if (method === 'GET' && !code) {
      const rows = D.db.prepare('SELECT * FROM open_contract_requests WHERE UPPER(client)=? ORDER BY id DESC LIMIT 100').all(myParty);
      const cnt = (s) => rows.filter((r) => r.status === s).length;
      return send(res, 200, { rows: rows.map(clientView), counts: { open: cnt('new') + cnt('review'), converted: cnt('converted'), rejected: cnt('rejected'), all: rows.length }, statuses: STATUSES.map((k) => ({ code: k, label: LABEL[k] })) }), true;
    }
    if (method === 'GET' && code && !p[3]) {
      const r = rowOf(code); if (!r || U(r.client) !== myParty) throw nf('الطلب غير موجود');
      return send(res, 200, clientView(r)), true;
    }
    if (method === 'POST' && !code) {
      const b = await readBody(req);
      const cargo = clip(b.cargo, 120), from = clip(b.from_place, 120), to = clip(b.to_place, 120);
      if (!cargo) throw bad('نوع البضاعة مطلوب');
      if (!from) throw bad('مكان التحميل مطلوب');
      if (!to) throw bad('مكان التفريغ مطلوب');
      const tm = b.trips_month == null || b.trips_month === '' ? null : Math.trunc(Number(b.trips_month));
      if (tm != null && (!Number.isFinite(tm) || tm < 1 || tm > 500)) throw bad('عدد النقلات المتوقع شهريًا لازم يكون رقم من ١ لـ٥٠٠');
      const nd = b.notice_days == null || b.notice_days === '' ? null : Math.trunc(Number(b.notice_days));
      if (nd != null && (!Number.isFinite(nd) || nd < 0 || nd > 365)) throw bad('مدة الإخطار المفضّلة بالأيام لازم تكون من ٠ لـ٣٦٥');
      const open = D.db.prepare("SELECT COUNT(*) n FROM open_contract_requests WHERE UPPER(client)=? AND status IN ('new','review')").get(myParty).n;
      if (open >= 10) throw bad('عندك ' + open + ' طلب عقد لا يزال مفتوحًا — انتظر رد فريق ديزل على الموجود أولًا');
      const code2 = nextCode(); const now = new Date().toISOString();
      D.db.prepare('INSERT INTO open_contract_requests (code,client,cargo,from_place,to_place,trips_month,notice_days,notes,status,created_at,created_by,updated_at,updated_by,is_test) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(code2, myParty, cargo, from, to, tm, nd, clip(b.notes, 500) || null, 'new', now, u.username, now, u.username, testActor(u, myParty));
      D.bump(); D.audit(u.username, 'open_contract_request_create', 'open_contract_requests', code2, { cargo, from, to, trips_month: tm, notice_days: nd });
      alog({ action: 'create', entity: 'open_contract_requests', entity_id: code2, after: rowOf(code2), username: u.username, role: u.role, detail: 'طلب عقد تشغيل من العميل ' + myParty });
      try { const NT = require('./notify'); NT.safe(() => NT.notify(NT.staffExact(['sales', 'admin', 'executive', 'ops_mgr']), { title: 'طلب عقد تشغيل جديد', body: (partyName(myParty) || myParty) + ': ' + cargo + ' — ' + from + ' ← ' + to + (tm ? ' • ' + tm + ' نقلة/شهر' : ''), url: '/staff/#/contractrequests', tag: 'ocr-' + code2 , type: 'contract'}), { module: 'ocrequests', ref: 'ocr-' + code2 }); } catch (e) { require('./notifyfail').record({ module: 'ocrequests', ref: 'ocr-' + code2 }, e); }
      return send(res, 200, { ok: true, code: code2, row: clientView(rowOf(code2)) }), true;
    }
    throw nf('المسار غير موجود على طلبات العقود');
  }

  // ---------- فريق ديزل: /api/open-contract-requests ----------
  if (p[0] !== 'open-contract-requests') return false;
  if (!u || !STAFF_READ.includes(String(u.role || ''))) throw forbid('طلبات عقود التشغيل لفريق ديزل بس');
  ensure();
  const canWrite = STAFF_WRITE.includes(String(u.role || ''));
  const need = () => { if (!canWrite) throw forbid('مراجعة وتحويل طلبات العقود للمبيعات والإدارة والتشغيل بس'); };
  const code = p[1] ? decodeURIComponent(p[1]) : null;

  if (method === 'GET' && !code) {
    const rows = D.db.prepare('SELECT * FROM open_contract_requests ORDER BY (status=?) ASC, id DESC LIMIT 300').all('converted');
    const cnt = (s) => rows.filter((r) => r.status === s).length;
    return send(res, 200, { rows: rows.map(view), counts: { new: cnt('new'), review: cnt('review'), converted: cnt('converted'), rejected: cnt('rejected'), all: rows.length }, statuses: STATUSES.map((k) => ({ code: k, label: LABEL[k] })), can_write: canWrite }), true;
  }
  if (method === 'GET' && code && !p[2]) {
    const r = rowOf(code); if (!r) throw nf('الطلب غير موجود');
    let contract = null; if (r.contract) { try { contract = D.db.prepare('SELECT * FROM open_contracts WHERE UPPER(code)=?').get(U(r.contract)); } catch (e) { contract = null; } }
    return send(res, 200, Object.assign(view(r), { can_write: canWrite, contract_row: contract })), true;
  }
  if (method === 'POST' && code && p[2] === 'review') {
    need(); const r = rowOf(code); if (!r) throw nf('الطلب غير موجود');
    if (r.status === 'converted') throw bad('الطلب حُوّل إلى عقد بالفعل — لا يحتاج مراجعة');
    const now = new Date().toISOString();
    D.db.prepare("UPDATE open_contract_requests SET status='review', review_by=?, review_at=?, updated_at=?, updated_by=? WHERE id=?").run(u.username, now, now, u.username, r.id);
    D.bump(); D.audit(u.username, 'open_contract_request_review', 'open_contract_requests', r.code, {});
    alog({ action: 'update', entity: 'open_contract_requests', entity_id: r.code, before: { status: r.status }, after: { status: 'review' }, username: u.username, role: u.role, detail: 'تحت المراجعة' });
    return send(res, 200, { ok: true, row: view(rowOf(r.code)) }), true;
  }
  if (method === 'POST' && code && p[2] === 'reject') {
    need(); const r = rowOf(code); if (!r) throw nf('الطلب غير موجود');
    if (r.status === 'converted') throw bad('الطلب حُوّل إلى عقد — لا يمكن رفضه');
    const b = await readBody(req); const why = clip(b.reason || b.reject_reason, 300);
    if (!why) throw bad('سبب الرفض مطلوب — على العميل أن يعرف السبب');
    const now = new Date().toISOString();
    D.db.prepare("UPDATE open_contract_requests SET status='rejected', reject_reason=?, review_by=?, review_at=?, updated_at=?, updated_by=? WHERE id=?").run(why, u.username, now, now, u.username, r.id);
    D.bump(); D.audit(u.username, 'open_contract_request_reject', 'open_contract_requests', r.code, { reason: why });
    alog({ action: 'update', entity: 'open_contract_requests', entity_id: r.code, before: { status: r.status }, after: { status: 'rejected', reason: why }, username: u.username, role: u.role, detail: 'رفض طلب عقد: ' + why });
    return send(res, 200, { ok: true, row: view(rowOf(r.code)) }), true;
  }
  if (method === 'POST' && code && p[2] === 'convert') {   // أول ضغطة: العقد يتعمل وبند السعر يتسجل
    need(); const r = rowOf(code); if (!r) throw nf('الطلب غير موجود');
    if (r.status === 'converted') throw bad('الطلب اتحوّل عقد بالفعل: ' + r.contract);
    if (r.status === 'rejected') throw bad('الطلب مرفوض — لا يمكن تحويله إلى عقد');
    const b = await readBody(req);
    const price = Number(b.price);
    if (!Number.isFinite(price) || price <= 0) throw bad('سعر البند المتفق عليه مطلوب (رقم أكبر من صفر)');
    const unit = String(b.unit || 'ton').trim() === 'trip' ? 'trip' : 'ton';
    const truckType = clip(b.truck_type, 60) || null;
    const noticeDays = b.notice_days == null || b.notice_days === '' ? (r.notice_days == null ? 0 : r.notice_days) : Math.trunc(Number(b.notice_days));
    if (!Number.isFinite(noticeDays) || noticeDays < 0 || noticeDays > 365) throw bad('مدة الإخطار بالأيام لازم تكون من ٠ لـ٣٦٥');
    const start = clip(b.start_date, 10) || require('./dzday').today();
    const c = await ocCall(['open-contracts'], 'POST', {
      client: r.client, start_date: start, end_date: clip(b.end_date, 10) || null,
      notice_days: noticeDays, is_test: Number(r.is_test) === 1 ? 1 : 0,
      notes: 'من طلب عقد ' + r.code + (r.cargo ? ' — ' + r.cargo : '') + (r.from_place || r.to_place ? ' (' + (r.from_place || '?') + ' ← ' + (r.to_place || '?') + ')' : '')
    }, u);
    const ocCode = c.body && c.body.code;
    if (!ocCode) throw bad('تعذّر إنشاء العقد من الطلب');
    const rate = await ocCall(['open-contracts', ocCode, 'rates'], 'POST', {
      from_place: r.from_place || null, to_place: r.to_place || null, truck_type: truckType,
      unit, price, from_date: start, is_test: Number(r.is_test) === 1 ? 1 : 0,
      notes: 'بند السعر من طلب عقد ' + r.code
    }, u);
    const now = new Date().toISOString();
    D.db.prepare("UPDATE open_contract_requests SET status='converted', contract=?, price=?, unit=?, truck_type=?, convert_by=?, convert_at=?, updated_at=?, updated_by=? WHERE id=?")
      .run(ocCode, price, unit, truckType, u.username, now, now, u.username, r.id);
    D.bump(); D.audit(u.username, 'open_contract_request_convert', 'open_contract_requests', r.code, { contract: ocCode, price, unit, truck_type: truckType, notice_days: noticeDays, rate_id: rate.body && rate.body.id });
    alog({ action: 'update', entity: 'open_contract_requests', entity_id: r.code, before: { status: r.status }, after: { status: 'converted', contract: ocCode, price, unit }, username: u.username, role: u.role, detail: 'تحويل طلب عقد إلى ' + ocCode });
    return send(res, 200, { ok: true, code: r.code, contract: ocCode, price, unit, rate_id: rate.body && rate.body.id, row: view(rowOf(r.code)) }), true;
  }
  throw nf('المسار غير موجود على طلبات عقود التشغيل');
}

module.exports = { route, ensure, STATUSES, LABEL };
