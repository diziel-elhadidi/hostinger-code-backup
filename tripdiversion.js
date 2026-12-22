'use strict';
// ============================================================================
// tripdiversion.js — WP-09 (UJ-LOAD-37): التحويلة — تغيير وجهة بعد التحرك
//
// المسار الملزم: طلب تحويلة → تسعير (فرق عميل وفرق مورد) → اعتماد → تنفيذ.
// مفيش وجهة بتتغير ولا جنيه بيتحسب على النقلة قبل ما الاعتماد يتم.
//
//   العميل:  POST /api/portal/shipments/:code/diversion   (بعد ما البضاعة تتحرك)
//   التشغيل: GET  /api/operations/:code/diversions
//            POST /api/operations/:code/diversions        (تسجيل طلب العميل بالتليفون)
//            POST /api/operations/diversions/:id/price    (التسعير)
//            POST /api/operations/diversions/:id/approve|reject|cancel
//
// الاعتماد الافتراضي: الإدارة (admin / executive) أو مدير التشغيل.
// قرار محمد رقم ٢٢ في شيت «قرارات محتاجة من محمد» لسه مفتوح (مين يعتمد وأثرها على الغرامة) —
// لحد ما يتحدد، الاعتماد على الأدوار دي، وأي تغيير بيبقى في APPROVERS لوحده.
// ============================================================================
const D = require('./db');
const M = require('./meta');

const ST = { WAIT_PRICE: 'بانتظار التسعير', WAIT_OK: 'بانتظار الاعتماد', OK: 'معتمدة', NO: 'مرفوضة', CANCEL: 'ملغاة' };
const OPEN = [ST.WAIT_PRICE, ST.WAIT_OK];
const MOVED = ['تم التحميل', 'في الطريق'];          // «بعد التحرك» — قبل التحميل الوجهة تتعدّل من الطلب نفسه
const APPROVERS = ['admin', 'executive', 'ops_mgr'];
const PRICERS = ['admin', 'executive', 'ops_mgr', 'operations', 'accountant', 'fin_mgr'];

D.db.exec(`CREATE TABLE IF NOT EXISTS op_diversions(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  op TEXT NOT NULL,
  old_to TEXT, old_to_id TEXT,
  new_to TEXT NOT NULL, new_to_id TEXT,
  km_added REAL,
  c_amount REAL DEFAULT 0, s_amount REAL DEFAULT 0,
  c_cur TEXT, s_cur TEXT,
  status TEXT NOT NULL,
  requested_by TEXT, requested_role TEXT, requested_note TEXT, requested_at TEXT NOT NULL,
  priced_by TEXT, priced_at TEXT, price_note TEXT,
  approved_by TEXT, approved_at TEXT, reject_reason TEXT,
  applied_at TEXT
)`);
D.db.exec('CREATE INDEX IF NOT EXISTS ix_op_diversions_op ON op_diversions(op, status)');
// 2026-12-21 (قرار محمد عبر main): التحويلة بعد التحرك مسموحة، بثلاث تأكيدات إجبارية قبل التنفيذ:
// مسؤول تشغيل الشركة + العربية (مالك/وكيل) + العميل. كل تأكيد بيتسجل في سجل النقلة.
for (const c of ['ok_ops', 'ok_owner', 'ok_client']) {
  let has = false; try { has = D.db.prepare('PRAGMA table_info("op_diversions")').all().some((x) => x.name === c); } catch (e) { has = false; }
  if (!has) { try { D.db.exec('ALTER TABLE op_diversions ADD COLUMN ' + c + ' TEXT'); } catch (e) { process.stderr.write('tripdiversion: ALTER ' + c + '\n'); } }
}

const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const num = (v) => { const n = +String(v == null ? '' : v).replace(/,/g, ''); return Number.isFinite(n) ? n : 0; };
const rowOf = (id) => D.db.prepare('SELECT * FROM op_diversions WHERE id=?').get(+id);
// اسم المكان من جدول الأماكن (المصدر المخزَّن هو to_place_id؛ الاسم عمود محسوب مش مضمون وجوده في كل قاعدة)
const placeName = (id, fallback) => { const k = String(id || '').trim(); if (k) { try { const p = D.db.prepare('SELECT name FROM places WHERE code=?').get(k); if (p && p.name) return String(p.name); } catch (e) {} } return fallback ? String(fallback) : ''; };
const hasCol = (t, c) => { try { return D.db.prepare('PRAGMA table_info("' + t + '")').all().some(x => x.name === c); } catch (e) { return false; } };
const tripOf = (code) => { const o = D.db.prepare('SELECT code,status,offer,to_place_id,truck,driver,c_cur,s_cur,c_div,s_div FROM operations WHERE code=?' + D.noTest('operations')).get(String(code || '')); if (!o) return null;
  o.to_place = placeName(o.to_place_id);
  if (!o.to_place && o.offer) { try { const f = D.db.prepare('SELECT client, to_place FROM offers WHERE code=?').get(String(o.offer)); if (f) { o.client = f.client; o.to_place = String(f.to_place || ''); } } catch (e) {} }
  return o; };
const list = (code) => D.db.prepare('SELECT * FROM op_diversions WHERE op=? ORDER BY id DESC').all(String(code || ''));
const openOf = (code) => D.db.prepare("SELECT * FROM op_diversions WHERE op=? AND status IN ('" + OPEN.join("','") + "') ORDER BY id DESC LIMIT 1").get(String(code || ''));
const view = (r) => r ? ({
  id: r.id, op: r.op, old_to: r.old_to || '', new_to: r.new_to || '', km_added: r.km_added == null ? null : +r.km_added,
  c_amount: r.c_amount == null ? null : +r.c_amount, s_amount: r.s_amount == null ? null : +r.s_amount, c_cur: r.c_cur || M.BASE_CUR, s_cur: r.s_cur || M.BASE_CUR,
  status: r.status, status_i18n: require('./i18n').statePair(r.status),
  requested_by: r.requested_by || '', requested_role: r.requested_role || '', requested_note: r.requested_note || '', requested_at: r.requested_at,
  priced_by: r.priced_by || '', priced_at: r.priced_at || '', price_note: r.price_note || '',
  approved_by: r.approved_by || '', approved_at: r.approved_at || '', reject_reason: r.reject_reason || '', applied_at: r.applied_at || '',
  ok_ops: r.ok_ops || '', ok_owner: r.ok_owner || '', ok_client: r.ok_client || '', confirms_missing: (function () { const m = []; if (!r.ok_ops) m.push(CONF_AR.ops); if (!r.ok_owner) m.push(CONF_AR.owner); if (!r.ok_client) m.push(CONF_AR.client); return m; })()
}) : null;

// CLIENT-NEVER-SEE-SUPPLIER-PRICE (قرار محمد 221762140): العميل يشوف سعره بس.
//   قبل كده كان النص واحد لكل الجمهور، وسعر المورد كان بيروح للعميل في نفس الرسالة.
//   دلوقتي الجمهورين منفصلين: التشغيل/الإدارة بياخدوا النص الكامل، والعميل بياخد نص من غير أي رقم مورد.
function notifyDiversion(r, title, body, tag, clientBody) {
  const NT = require('./notify');
  const url = '/staff/#/operations/' + encodeURIComponent(r.op);
  const staff = NT.staffExact(['ops_mgr', 'operations', 'admin', 'executive']);
  try { NT.safe(() => NT.notify(staff, { title, body, url, tag: tag + '-' + r.id }), { module: 'tripdiversion', ref: tag + '-' + r.id }); }
  catch (e) { require('./notifyfail').record({ module: 'tripdiversion', ref: tag + '-' + r.id }, e); }
  if (!clientBody) return;
  let cids = []; try { const t = tripOf(r.op); cids = (t && t.client) ? NT.party(t.client) : []; } catch (e) { cids = []; }
  if (!cids.length) return;
  try { NT.safe(() => NT.notify(cids, { title, body: clientBody, tag: tag + '-c-' + r.id }), { module: 'tripdiversion', ref: tag + '-c-' + r.id }); }
  catch (e) { require('./notifyfail').record({ module: 'tripdiversion', ref: tag + '-c-' + r.id }, e); }
}

// ---- ١) طلب التحويلة --------------------------------------------------------
function request(o) {
  const u = o.u || {}; const code = String(o.op || '').trim();
  const t = tripOf(code); if (!t) throw Object.assign(new Error('النقلة غير موجودة'), { status: 404 });
  if (t.status === 'ملغاة') throw Object.assign(new Error('النقلة ملغاة — مفيش تحويلة عليها.'), { status: 409 });
  if (t.status === 'مقفلة مالياً') throw Object.assign(new Error('النقلة مقفلة مالياً — مفيش تحويلة عليها.'), { status: 409 });
  // «بعد التحرك» = الحالة متقدمة أو فيه حدث تحميل (٨) مسجل. قبل كده الوجهة تتعدّل من الطلب نفسه.
  const _moved = MOVED.includes(String(t.status || '')) || (() => { try { return require('./stages').has(code, 8); } catch (e) { return false; } })();
  if (!_moved) throw Object.assign(new Error('الشحنة لسه ما اتحركتش — عدّل الوجهة في الطلب نفسه بدل تحويلة.'), { status: 409 });
  // 2026-12-21 (قرار محمد): الافتراضي allow. block = سلوك قديم (رفض التحويلة بعد التحرك) — يتغيّر بإعداد مش بكود.
  const _divMode = String(((D.getSettings && D.getSettings()) || {}).diversion_after_move || 'allow').toLowerCase();
  if (_divMode === 'block') throw Object.assign(new Error('التحويلة بعد التحرك مقفولة بإعداد diversion_after_move — عدّل الوجهة من الطلب أو غيّر الإعداد.'), { status: 409 });
  const to = String(o.to_place || '').trim().slice(0, 120); if (to.length < 2) throw Object.assign(new Error('اكتب الوجهة الجديدة'), { status: 400 });
  // كود الوجهة من دفتر الأماكن بالاسم — عشان النقلة تتحدّث بمكان حقيقي مش بنص حر
  let toId = o.to_place_id ? String(o.to_place_id) : null;
  // TEST-FILTER: قراءة صف مكان واحد بالاسم — ليست قائمة ولا عدّاد
  if (!toId) { try { const p = D.db.prepare('SELECT code FROM places WHERE TRIM(name)=? AND COALESCE(active,1)=1 ORDER BY id LIMIT 1').get(to); if (p) toId = String(p.code); } catch (e) {} }
  if (String(t.to_place || '').trim() && String(t.to_place).trim() === to) throw Object.assign(new Error('الوجهة الجديدة هي نفس الوجهة الحالية.'), { status: 400 });
  const op = openOf(code); if (op) throw Object.assign(new Error('فيه طلب تحويلة مفتوح على النقلة دي (' + op.status + ') — استنى قراره الأول.'), { status: 409 });
  const km = o.km_added == null || o.km_added === '' ? null : num(o.km_added); if (km != null && !(km >= 0 && km <= 5000)) throw Object.assign(new Error('الزيادة في المسافة غير صحيحة'), { status: 400 });
  const at = D.now();
  const id = Number(D.db.prepare('INSERT INTO op_diversions(op,old_to,old_to_id,new_to,new_to_id,km_added,c_cur,s_cur,status,requested_by,requested_role,requested_note,requested_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(code, t.to_place || null, t.to_place_id || null, to, toId, km, t.c_cur || M.BASE_CUR, t.s_cur || M.BASE_CUR, ST.WAIT_PRICE, u.username || '', o.role || '', String(o.note || '').trim().slice(0, 300) || null, at).lastInsertRowid);
  D.audit(u.username || 'portal', 'diversion_request', 'operations', code, { id, from: t.to_place || null, to, km });
  try { require('./pflow').event(code, 'diversion_request', o.role || '', u.username || '', null, 'طلب تحويلة: ' + (t.to_place || '') + ' ← ' + to, 'diversion'); } catch (e) {}
  D.bump();
  notifyDiversion({ id, op: code }, 'طلب تحويلة جديد', `النقلة ${code}: طلب تغيير الوجهة إلى ${to}${km ? ' (+' + km + ' كم)' : ''}. محتاج تسعير واعتماد قبل التنفيذ.`, 'div-req');
  return view(rowOf(id));
}

// ---- ٢) التسعير -------------------------------------------------------------
function price(id, o) {
  const u = o.u || {}; const r = rowOf(id); if (!r) throw Object.assign(new Error('طلب التحويلة غير موجود'), { status: 404 });
  if (r.status !== ST.WAIT_PRICE) throw Object.assign(new Error('الطلب ده مش في مرحلة التسعير (' + r.status + ')'), { status: 409 });
  const c = num(o.c_amount), s = num(o.s_amount);
  if (!(c >= 0 && c <= 1e7) || !(s >= 0 && s <= 1e7)) throw Object.assign(new Error('مبلغ التسعير غير صحيح'), { status: 400 });
  if (!(c > 0 || s > 0)) throw Object.assign(new Error('اكتب فرق السعر للعميل أو للمورد (واحد منهم على الأقل)'), { status: 400 });
  const km = o.km_added == null || o.km_added === '' ? r.km_added : num(o.km_added);
  D.db.prepare('UPDATE op_diversions SET c_amount=?, s_amount=?, km_added=?, price_note=?, priced_by=?, priced_at=?, status=? WHERE id=?')
    .run(r2(c), r2(s), km == null ? null : r2(km), String(o.note || '').trim().slice(0, 300) || null, u.username || '', D.now(), ST.WAIT_OK, r.id);
  D.audit(u.username || '', 'diversion_price', 'operations', r.op, { id: r.id, c_amount: r2(c), s_amount: r2(s), km });
  D.bump();
  notifyDiversion(r, 'تحويلة اتسعّرت ومستنية اعتماد', `النقلة ${r.op}: تحويلة إلى ${r.new_to} — عميل ${r2(c)} ${r.c_cur || M.BASE_CUR} / مورد ${r2(s)} ${r.s_cur || M.BASE_CUR}. محتاجة اعتماد قبل التنفيذ.`, 'div-price',
    `النقلة ${r.op}: التحويلة إلى ${r.new_to} اتسعّرت — فرق سعرك ${r2(c)} ${r.c_cur || M.BASE_CUR}. مستنية اعتماد.`);   // CLIENT-NEVER-SEE-SUPPLIER-PRICE: نسخة العميل من غير سعر المورد
  return view(rowOf(r.id));
}

// ---- ٣) الاعتماد / الرفض ----------------------------------------------------
function decide(id, ok, o) {
  const u = o.u || {}; const r = rowOf(id); if (!r) throw Object.assign(new Error('طلب التحويلة غير موجود'), { status: 404 });
  if (!APPROVERS.includes(String(u.role || ''))) throw Object.assign(new Error('اعتماد التحويلة للإدارة أو مدير التشغيل'), { status: 403 });
  if (ok && r.status !== ST.WAIT_OK) throw Object.assign(new Error('التحويلة مش جاهزة للاعتماد (' + r.status + ') — لازم تتسعّر الأول.'), { status: 409 });
  // قرار محمد: التلات تأكيدات إجبارية قبل التنفيذ — الاعتماد لوحده ماينفّذش
  if (ok) { const miss = missingConfirms(r); if (miss.length) throw Object.assign(new Error('التحويلة ناقصة تأكيدات: ' + miss.join(' · ') + ' — مفيش تنفيذ قبلهم.'), { status: 409 }); }
  if (!ok && !OPEN.includes(r.status)) throw Object.assign(new Error('الطلب مش مفتوح (' + r.status + ')'), { status: 409 });
  const why = String(o.reason || '').trim().slice(0, 300);
  if (!ok && why.length < 3) throw Object.assign(new Error('اكتب سبب رفض التحويلة'), { status: 400 });
  const t = tripOf(r.op); if (!t) throw Object.assign(new Error('النقلة غير موجودة'), { status: 404 });
  if (ok && ['ملغاة', 'مقفلة مالياً'].includes(String(t.status || ''))) throw Object.assign(new Error('النقلة ' + t.status + ' — مفيش تحويلة عليها.'), { status: 409 });
  if (!ok) {
    D.db.prepare('UPDATE op_diversions SET status=?, approved_by=?, approved_at=?, reject_reason=? WHERE id=?').run(ST.NO, u.username || '', D.now(), why, r.id);
    D.audit(u.username || '', 'diversion_reject', 'operations', r.op, { id: r.id, reason: why });
    try { require('./pflow').event(r.op, 'diversion_reject', u.role || '', u.username || '', null, 'رفض تحويلة: ' + r.new_to + ' — ' + why, 'diversion'); } catch (e) {}
    D.bump(); notifyDiversion(r, 'طلب التحويلة اترفض', `النقلة ${r.op}: تحويلة إلى ${r.new_to} اترفضت — ${why}`, 'div-no');
    return view(rowOf(r.id));
  }
  // الاعتماد = التنفيذ: الوجهة بتتغير والفرق بيدخل حساب النقلة (c_div / s_div) — مرة واحدة، جوه معاملة
  return D.tx(() => {
    const cur = tripOf(r.op);
    D.db.prepare('UPDATE op_diversions SET status=?, approved_by=?, approved_at=?, applied_at=? WHERE id=?').run(ST.OK, u.username || '', D.now(), D.now(), r.id);
    const _patch = { to_place_id: r.new_to_id || cur.to_place_id || null, c_div: r2(num(cur.c_div) + num(r.c_amount)), s_div: r2(num(cur.s_div) + num(r.s_amount)) };
    if (hasCol('operations', 'to_place')) _patch.to_place = r.new_to;   // عمود الاسم موجود؟ يتحدّث كمان (الاسم المخزَّن على النقلة)
    D.update('operations', r.op, _patch, u.username || '');
    D.audit(u.username || '', 'diversion_approve', 'operations', r.op, { id: r.id, from: cur.to_place || null, to: r.new_to, c_amount: +r.c_amount || 0, s_amount: +r.s_amount || 0 });
    try { require('./pflow').event(r.op, 'diversion_approve', u.role || '', u.username || '', null, 'تحويلة معتمدة: ' + (cur.to_place || '') + ' ← ' + r.new_to + ' (+' + (num(r.c_amount) || 0) + ' عميل / +' + (num(r.s_amount) || 0) + ' مورد)', 'diversion'); } catch (e) {}
    D.bump();
    notifyDiversion(r, 'التحويلة اتعتمدت', `النقلة ${r.op}: الوجهة بقت ${r.new_to}، والفرق اتضاف على حساب النقلة.`, 'div-ok');
    return view(rowOf(r.id));
  });
}
// ---- ٢.٥) التأكيدات الثلاثة (قرار محمد ٢١ ديسمبر) --------------------------
// مسؤول تشغيل الشركة · العربية (مالك/وكيل/مورد) · العميل — كلهم قبل التنفيذ، وكل تأكيد في سجل النقلة.
const CONF = { ops: 'ok_ops', owner: 'ok_owner', client: 'ok_client' };
const CONF_AR = { ops: 'مسؤول تشغيل الشركة', owner: 'العربية (مالك/وكيل)', client: 'العميل' };
function ownerIds(t) {
  if (!t) return [];
  const out = new Set();
  // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
  try { const NT = require('./notify'); const row = D.db.prepare('SELECT owner1, owner2, supplier, agent FROM trucks WHERE code=?').get(String(t.truck || '')); 
    if (row) for (const k of ['owner1', 'owner2', 'supplier', 'agent']) { if (!row[k]) continue; for (const id of (NT.party(String(row[k])) || [])) out.add(String(id)); } } catch (e) { require('./notifyfail').record({ module: 'tripdiversion.ownerIds', ref: String(t.op || '') }, e); }
  return [...out];
}
function clientIds(t) {
  if (!t) return [];
  try {
    const NT = require('./notify');
    // 2026-12-21: operations.client عمود محسوب (بيتاخد من العرض في compute.js) — مش مخزَّن على النقلة.
    //   القراءة المباشرة من صف النقلة كانت بترجّع فاضي، فتأكيد العميل على التحويلة كان مستحيل (403 دايمًا).
    let code = String(t.client || '');
    if (!code && t.offer) { try { const _of = D.getRow('offers', String(t.offer)); if (_of) code = String(_of.client || ''); } catch (e) {} }
    return code ? (NT.party(code) || []).map(String) : [];
  } catch (e) { require('./notifyfail').record({ module: 'tripdiversion.clientIds', ref: String(t.op || '') }, e); return []; }
}
function confirm(id, kind, o) {
  const u = o.u || {}; const r = rowOf(id); if (!r) throw Object.assign(new Error('طلب التحويلة غير موجود'), { status: 404 });
  const col = CONF[kind]; if (!col) throw Object.assign(new Error('نوع تأكيد غير معروف'), { status: 400 });
  if (!OPEN.includes(r.status)) throw Object.assign(new Error('الطلب مش مفتوح (' + r.status + ')'), { status: 409 });
  const t = tripOf(r.op);
  const role = String(u.role || '');
  if (kind === 'ops') { if (!['admin', 'executive', 'ops_mgr', 'operations'].includes(role)) throw Object.assign(new Error('تأكيد تشغيل الشركة للتشغيل أو الإدارة'), { status: 403 }); }
  else if (kind === 'owner') { if (!ownerIds(t).includes(String(u.id))) throw Object.assign(new Error('تأكيد العربية من حساب المالك أو الوكيل المرتبط بالعربية'), { status: 403 }); }
  else if (kind === 'client') { if (!clientIds(t).includes(String(u.id))) throw Object.assign(new Error('تأكيد العميل من حساب العميل صاحب الشحنة'), { status: 403 }); }
  const stamp = (u.username || String(u.id || '')) + '@' + D.now();
  if (rowOf(r.id)[col]) return view(rowOf(r.id));   // مؤكد بالفعل — idempotent
  D.db.prepare('UPDATE op_diversions SET ' + col + '=? WHERE id=?').run(stamp, r.id);
  D.audit(u.username || '', 'diversion_confirm_' + kind, 'operations', r.op, { id: r.id, kind });
  try { require('./pflow').event(r.op, 'diversion_confirm_' + kind, role, u.username || '', null, 'تأكيد تحويلة (' + CONF_AR[kind] + ') إلى ' + r.new_to, 'diversion'); } catch (e) {}
  D.bump();
  return view(rowOf(r.id));
}
function missingConfirms(r) {
  const cur = rowOf(r.id) || r; const miss = [];
  for (const k of ['ops', 'owner', 'client']) if (!cur[CONF[k]]) miss.push(CONF_AR[k]);
  return miss;
}

function cancel(id, o) {
  const u = o.u || {}; const r = rowOf(id); if (!r) throw Object.assign(new Error('طلب التحويلة غير موجود'), { status: 404 });
  if (!OPEN.includes(r.status)) throw Object.assign(new Error('الطلب مش مفتوح (' + r.status + ')'), { status: 409 });
  const mine = String(r.requested_by || '') === String(u.username || '');
  if (!mine && !APPROVERS.includes(String(u.role || ''))) throw Object.assign(new Error('إلغاء طلب تحويلة مش بتاعك للإدارة بس'), { status: 403 });
  D.db.prepare('UPDATE op_diversions SET status=? WHERE id=?').run(ST.CANCEL, r.id);
  D.audit(u.username || '', 'diversion_cancel', 'operations', r.op, { id: r.id });
  D.bump();
  return view(rowOf(r.id));
}

// ---- راوتر الموظفين ---------------------------------------------------------
async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'operations' || p[1] !== 'diversions') return false;
  // /api/operations/diversions/:id/:action
  if (p[2] && p[3] && method === 'POST') {
    const act = String(p[3]); const b = (await readBody(req, 8000)) || {};
    try {
      if (act === 'price') { if (!PRICERS.includes(String(u.role || ''))) throw Object.assign(new Error('تسعير التحويلة للتشغيل أو الحسابات'), { status: 403 }); return send(res, 200, { ok: true, diversion: price(p[2], { u, c_amount: b.c_amount, s_amount: b.s_amount, km_added: b.km_added, note: b.note }) }), true; }
      if (act === 'approve') return send(res, 200, { ok: true, diversion: decide(p[2], true, { u, reason: b.reason }) }), true;
      if (act === 'reject') return send(res, 200, { ok: true, diversion: decide(p[2], false, { u, reason: b.reason }) }), true;
      if (act === 'cancel') return send(res, 200, { ok: true, diversion: cancel(p[2], { u }) }), true;
      if (['confirm_ops', 'confirm_owner', 'confirm_client', 'confirm'].includes(act)) { const kind = act === 'confirm' ? String(b.kind || '') : act.replace('confirm_', ''); return send(res, 200, { ok: true, diversion: confirm(p[2], kind, { u }) }), true; }
    } catch (e) { if (e && e.status === 403) throw forbid(e.message); if (e && e.status === 404) throw nf(e.message); if (e && e.status === 409) return send(res, 409, { error: e.message }), true; throw bad(e.message); }
    throw nf('مسار غير معروف');
  }
  return false;
}

// ---- راوتر الرحلة (جوه /api/operations/:code/diversions) --------------------
async function routeOp({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'operations' || !p[1] || p[2] !== 'diversions') return false;
  const code = decodeURIComponent(String(p[1]));
  if (method === 'GET') {
    if (!(u && (M.MANAGERS.includes(u.role) || ['operations', 'ops_mgr', 'accountant', 'sales'].includes(u.role)))) throw forbid('غير مسموح');
    const t = tripOf(code); if (!t) throw nf('النقلة غير موجودة');
    return send(res, 200, { code, to_place: t.to_place || '', status: t.status, can_request: MOVED.includes(String(t.status || '')) && !openOf(code), open: view(openOf(code)), items: list(code).map(view) }), true;
  }
  if (method === 'POST') {
    if (!(u && ['admin', 'executive', 'ops_mgr', 'operations', 'sales'].includes(u.role))) throw forbid('غير مسموح');
    const b = (await readBody(req, 8000)) || {};
    try { return send(res, 200, { ok: true, diversion: request({ op: code, to_place: b.to_place, to_place_id: b.to_place_id, km_added: b.km_added, note: b.note, u, role: u.role }) }), true; }
    catch (e) { if (e && e.status === 404) throw nf(e.message); if (e && e.status === 409) return send(res, 409, { error: e.message }), true; throw bad(e.message); }
  }
  return false;
}

module.exports = { ST, OPEN, MOVED, APPROVERS, PRICERS, request, price, decide, cancel, list, openOf, view, route, routeOp, tripOf , confirm, missingConfirms, notifyDiversion };   // notifyDiversion مصدّرة للتيست — إشعار التحويلة لازم يفضل جمهورين منفصلين
