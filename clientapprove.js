'use strict';
// clientapprove.js — UJ-DEP-27-1 (2026-12-22): مسار موافقة العميل على العربية.
//
// المشكلة اللي بيحلها: الراوت موجود (`POST /api/portal/shipments/<code>/truck` في portal.js)،
// والصلاحية موجودة (approve_truck للعميل افتراضيًا)، والشاشة عند العميل موجودة — بس **لحظة
// الإسناد** ماكانتش بتحط النقلة في حالة «بانتظار موافقة العميل» للنقلة العادية (كانت بس للنقلة
// الجاية من تطبيق العميل، أو للنقلة اللي `client_ok` بتاعها مليان أصلًا). النتيجة: ١١١ نقلة من
// ١٢٨ عدّت مرحلة ٥ والعميل عمره ما اتحط قدامه طلب موافقة.
//
// القاعدتان:
//   • الحالة: عند إسناد عربية **وسواق** لنقلة `client_ok` بتاعها فاضي → «بانتظار موافقة العميل».
//   • الإشعار: **توليد بس، مفيش إرسال آلي** (قرار محمد، نفس depositnotice/payremindtick).
//     بيتولّد سطر طلب (users=0) في client_truck_asks، والإرسال بيحصل بزرار من الموظف
//     (`POST /api/client-approvals/<id>/send`) — وبعدها بيتحط صف في سجل إشعارات العميل.
//
// الرفض: النقلة تفضل **واقفة** (الحالة الافتراضية)، لكن الرفض **مابيمنعش** الإلغاء ولا الإرجاع
// ولا تغيير العربية/السواق — تغييرهم بيرجّع الطلب لـ«بانتظار» من جديد.
const D = require('./db');

const PENDING = 'بانتظار موافقة العميل';
const REJECTED = 'مرفوض';
const APPROVED = 'موافق';

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS client_truck_asks(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    op TEXT NOT NULL,
    client TEXT,
    truck TEXT,
    driver TEXT,
    at TEXT NOT NULL,
    by TEXT,
    users INTEGER NOT NULL DEFAULT 0,
    sent_at TEXT,
    note TEXT,
    is_test INTEGER NOT NULL DEFAULT 0,
    UNIQUE(op, truck, driver))`);
  D.db.exec('CREATE INDEX IF NOT EXISTS client_truck_asks_op ON client_truck_asks(op)');
  return true;
}

const N = (v) => (Number.isFinite(+v) ? +v : 0);
// النقلة مالهاش عمود client — العميل على العرض (operations.offer → offers.client)
function opOf(code) {
  try {
    const o = D.db.prepare('SELECT code, offer, truck, driver, status, client_ok, client_ok_at, client_ok_by, client_ok_note FROM operations WHERE code=?' + D.noTest('operations')).get(String(code || ''));
    if (!o) return null;
    let client = null;
    try { const f = D.db.prepare('SELECT client FROM offers WHERE code=?').get(String(o.offer || '')); client = (f && f.client) || null; } catch (e) { client = null; }
    o.client = client;
    return o;
  } catch (e) { return null; }
}
function portalUsers(client) {
  if (!client) return [];
  try { return D.db.prepare("SELECT id FROM users WHERE role='portal' AND active=1 AND party=?").all(String(client)).map((r) => r.id); } catch (e) { return []; }
}
// هل النقلة محتاجة طلب موافقة دلوقتي؟ (عربية + سواق + الحالة «بانتظار»)
// MOVE-GATE-CLIENT-WINDOW-CLOSES: «فاضي» = لسه محتاج موافقة زي «بانتظار» — وإلا النقلة اللي بتتخلق من غير إسناد تفضل نافذتها مقفولة.
function needsAsk(o) { return !!(o && o.truck && o.driver && (String(o.client_ok || '') === PENDING || String(o.client_ok || '') === '')); }

// بيتنادى بعد حفظ النقلة (server.js: after(code)) — بيولّد سطر الطلب مرة واحدة لكل (نقلة/عربية/سواق)
function afterAssign(code, u) {
  ensure();
  const o = opOf(code);
  if (!o) return { ok: false, code: 'NOT_FOUND' };
  if (!o.truck || !o.driver) return { ok: false, code: 'NOT_ASSIGNED' };
  // CLIENT-APPROVAL-PENDING-SET (٣٠ ديسمبر): مفيش أي حاجة كانت بتحط «بانتظار موافقة العميل» —
  // afterAssign كان بيطلب PENDING مش بيكتبها، فالمسار كله كان ميت و client_ok فاضي على كل النقلات.
  if (String(o.client_ok || '') === '') {
    D.db.prepare('UPDATE operations SET client_ok=? WHERE code=?').run(PENDING, o.code);
    o.client_ok = PENDING;
    try { D.audit((u && (u.username || u.name)) || 'system', 'client_truck_ask_pending', 'operations', o.code, { truck: o.truck, driver: o.driver }); } catch (e) {}
  }
  if (String(o.client_ok || '') !== PENDING) return { ok: false, code: 'NOT_PENDING', client_ok: o.client_ok || null };
  const ex = D.db.prepare('SELECT * FROM client_truck_asks WHERE op=? AND truck=? AND driver=?').get(o.code, o.truck, o.driver);
  if (ex) return { ok: true, already: true, id: ex.id, at: ex.at, sent: N(ex.users) > 0 };
  let id = null;
  D.db.prepare('INSERT OR IGNORE INTO client_truck_asks(op,client,truck,driver,at,by,users,note,is_test) VALUES(?,?,?,?,?,?,0,?,?)')
    .run(o.code, o.client || null, o.truck, o.driver, D.now(), (u && (u.username || u.name)) || 'system',
      'طلب موافقة العميل على العربية — توليد بس، مفيش إرسال آلي', (typeof D.isTestEnv === 'function' && D.isTestEnv()) ? 1 : 0);
  const row = D.db.prepare('SELECT id FROM client_truck_asks WHERE op=? AND truck=? AND driver=?').get(o.code, o.truck, o.driver);
  id = row ? row.id : null;
  try { D.audit((u && u.username) || 'system', 'client_truck_ask_generated', 'operations', o.code, { truck: o.truck, driver: o.driver, ask_id: id }); } catch (e) { }
  return { ok: true, generated: true, id: id };
}

// الإرسال: بزرار من الموظف — بيحط صف في سجل إشعارات حسابات العميل
function sendAsk(id, u) {
  ensure();
  const a = D.db.prepare('SELECT * FROM client_truck_asks WHERE id=?').get(+id);
  if (!a) { const e = new Error('طلب الموافقة غير موجود'); e.status = 404; throw e; }
  const o = opOf(a.op);
  if (!o) { const e = new Error('النقلة غير موجودة'); e.status = 404; throw e; }
  if (!needsAsk(o)) { const e = new Error('النقلة مش في حالة «بانتظار موافقة العميل» — مفيش طلب يتبعت'); e.status = 400; throw e; }
  if (N(a.users) > 0) return { ok: true, already: true, users: N(a.users), sent_at: a.sent_at };
  const ids = portalUsers(o.client);
  if (!ids.length) return { ok: false, code: 'NO_CLIENT_ACCOUNT', op: o.code, reason: 'مفيش حساب بوابة نشط للعميل ' + (o.client || '—') };
  let sent = 0;
  try {
    const NT = require('./notify');
    sent = NT.notify(ids, {
      title: 'مطلوب موافقتك على العربية', title_en: 'Truck approval needed',
      body: 'الرحلة ' + o.code + ': العربية ' + o.truck + ' والسواق ' + o.driver + '. وافق أو ارفض من هنا.',
      body_en: 'Trip ' + o.code + ': truck ' + o.truck + ', driver ' + o.driver + '. Approve or reject here.',
      url: '/client/#/shipments/' + encodeURIComponent(o.code), tag: 'truck-ask-' + o.code,
      kind: 'truck_approval', type: 'truck_approval', ref_type: 'operation', ref_code: o.code,
    }) || 0;
  } catch (e) { sent = 0; }
  D.db.prepare('UPDATE client_truck_asks SET users=?, sent_at=? WHERE id=?').run(sent, D.now(), a.id);
  try { D.audit((u && u.username) || 'system', 'client_truck_ask_sent', 'operations', o.code, { ask_id: a.id, users: sent }); } catch (e) { }
  return { ok: true, sent: true, users: sent, op: o.code };
}

// ===== أمر محمد (أمر-١٨١): الموافقة بدل العميل =====
// اتنين بس:
//   (١) أدمن ديزل — للحالات اللي العميل مالوش حساب.
//   (٢) موظف عند شركة العميل نفسها، معيّن مسؤول عن التشغيل في حسابها (مستخدم بوابة تحت نفس
//       الطرف بصلاحية approve_truck) — وعلى نقلات شركته بس.
// أي موظف ديزل تاني ممنوع، حتى لو دوره تشغيل أو مدير. التسجيل بالاسم والوقت ومكتوب عليه «بدل العميل».
function isDzAdmin(u) {
  if (!u) return false;
  if (String(u.role || '') === 'admin') return true;
  try { return !!require('./itperms').isOwner(u); } catch (e) { return false; }
}
function _stampOnBehalf(code, u, who, note) {
  const o = opOf(code);
  if (!o) { const e = new Error('النقلة غير موجودة'); e.status = 404; throw e; }
  const cur = String(o.client_ok || '');
  if (cur !== PENDING) { const e = new Error('النقلة مش بانتظار موافقة العميل (' + (cur || 'فاضي') + ') — مفيش موافقة بالنيابة تتسجل'); e.status = 409; throw e; }
  const by = String((u && (u.name || u.username)) || 'system');
  const at = D.now();
  const n = 'بدل العميل — ' + who + (String(note || '').trim() ? ': ' + String(note).trim().slice(0, 250) : '');
  D.db.prepare('UPDATE operations SET client_ok=?, client_ok_at=?, client_ok_by=?, client_ok_note=? WHERE code=?').run(APPROVED, at, by + ' (بدل العميل)', n, o.code);
  try { D.audit(by, 'client_truck_ok_onbehalf', 'operations', o.code, { truck: o.truck, driver: o.driver, on_behalf_of: o.client || null, who: who, role: (u && u.role) || null, at: at }); } catch (e) { }
  return { ok: true, op: o.code, client_ok: APPROVED, client_ok_by: by + ' (بدل العميل)', client_ok_at: at, note: n };
}
// (١) أدمن ديزل
// ROLE-LEAD-MATCH (٢ يناير ٢٠٢٧): المقارنة على الدور **المطبَّع** مش على الاسم الخام.
//   roles.view بيطبّع ops_mgr ⇒ operations، فأي مقارنة بـ'ops_mgr' أو على الخام بترفض
//   مدير التشغيل من مسار هو مسموح له فيه (نفس عيلة ROLE-LEAD-NAME-MISMATCH).
function _roleNorm(u) {
  try { const v = require('./roles').view(u); return String((v && v.role) || (u && u.role) || ''); } catch (e) { return String((u && u.role) || ''); }
}
function staffOnBehalf(code, u, note) {
  // أدمن ديزل: صاحب القرار — يوافق من غير سبب.
  if (isDzAdmin(u)) return _stampOnBehalf(code, u, 'أدمن ديزل', note);
  // STAGE-8-CLIENT-OK-OPS (٣٠ ديسمبر، أمر محمد): مكتب التشغيل يقدر يسجّل موافقة العميل بالنيابة
  // بسبب مكتوب إجباري + سطر تدقيق — من غير ما يبقى مسار تاني بيكتب نفس الأعمدة.
  // CLIENT-ONBEHALF-PERM-INVERTED (٢ يناير ٢٠٢٧): المقارنة كانت على **الاسم الخام**،
  //   وroles.view() بيطبّع ops_mgr ⇒ operations. فمدير التشغيل (ops_mgr) كان بياخد ٤٠٣
  //   والتشغيل العادي بيعدّي — شرط مقلوب. المقارنة بقت على الدور المطبَّع، فالاتنين بيعدّوا.
  if (_roleNorm(u) !== 'operations') { const e = new Error('الموافقة بدل العميل: أدمن ديزل أو مكتب التشغيل بس'); e.status = 403; throw e; }
  const why = String(note || '').trim();
  if (why.length < 5) { const e = new Error('سبب الموافقة بالنيابة مطلوب (٥ حروف على الأقل) — بيتسجل في التدقيق.'); e.status = 400; throw e; }
  const out = _stampOnBehalf(code, u, 'مكتب التشغيل — بسبب مكتوب', why);
  try { D.audit((u && u.username) || 'system', 'client_approve_on_behalf', 'operations', code, { reason: why.slice(0, 250), role: String(u && u.role || '') }); } catch (e) {}
  return out;
}
// (٢) موظف عند العميل مسؤول عن التشغيل — على نقلات شركته بس. صاحب الحساب بيرجع null (ده العميل نفسه).
function portalOnBehalf(code, u, perms, note) {
  const P2 = perms || {};
  if (!P2.approve_truck) { const e = new Error('حسابك لا يملك صلاحية الموافقة على السيارات'); e.status = 403; throw e; }
  if (!P2.member) return null;
  const o = opOf(code);
  if (!o) { const e = new Error('النقلة غير موجودة'); e.status = 404; throw e; }
  const party = String((u && u.party) || '');
  if (!party || String(o.client || '') !== party) { const e = new Error('الموافقة بالنيابة على نقلات شركتك بس'); e.status = 403; throw e; }
  return _stampOnBehalf(code, u, 'موظف عند العميل مسؤول عن التشغيل', note);
}

// CLIENT-TRUCK-REJECT (٣٠ ديسمبر): الرفض كان معرّف (REJECTED) ومش مستخدم في أي مكان —
// يعني العميل/المكتب ماكانوش يقدروا يرفضوا العربية أصلاً. نفس قواعد الموافقة بالنيابة.
function _stampReject(code, u, who, note) {
  // REJECT-REASON-REQUIRED (قرار محمد ٣١ ديسمبر ٢٠٢٦): أي رفض لازم سبب مكتوب — حتى رفض الأدمن بالنيابة
  const _why = String(note || '').trim();
  if (_why.length < 5) { const e = new Error('سبب الرفض مطلوب (٥ حروف على الأقل) — بيتسجل في التدقيق وعلى النقلة.'); e.status = 400; throw e; }
  const o = opOf(code);
  if (!o) { const e = new Error('النقلة غير موجودة'); e.status = 404; throw e; }
  const cur = String(o.client_ok || '');
  if (cur !== PENDING) { const e = new Error('النقلة مش بانتظار موافقة العميل (' + (cur || 'فاضي') + ') — مفيش رفض يتسجل'); e.status = 409; throw e; }
  const by = String((u && (u.name || u.username)) || 'system');
  const at = D.now();
  const n = 'رفض بدل العميل — ' + who + (String(note || '').trim() ? ': ' + String(note).trim().slice(0, 250) : '');
  D.db.prepare('UPDATE operations SET client_ok=?, client_ok_at=?, client_ok_by=?, client_ok_note=?, status=? WHERE code=?').run(REJECTED, at, by + ' (بدل العميل)', n, 'قيد التفاوض', o.code);
  try { D.audit(by, 'client_truck_reject_onbehalf', 'operations', o.code, { truck: o.truck, driver: o.driver, on_behalf_of: o.client || null, who: who, role: (u && u.role) || null, note: String(note || '').slice(0, 250) }); } catch (e) {}
  return { ok: true, op: o.code, client_ok: REJECTED, client_ok_by: by + ' (بدل العميل)', client_ok_at: at, note: n };
}
function rejectOnBehalf(code, u, note) {
  if (isDzAdmin(u)) return _stampReject(code, u, 'أدمن ديزل', note);
  if (_roleNorm(u) !== 'operations') { const e = new Error('رفض العربية بدل العميل: أدمن ديزل أو مكتب التشغيل بس'); e.status = 403; throw e; }
  const why = String(note || '').trim();
  if (why.length < 5) { const e = new Error('سبب الرفض بالنيابة مطلوب (٥ حروف على الأقل) — بيتسجل في التدقيق.'); e.status = 400; throw e; }
  return _stampReject(code, u, 'مكتب التشغيل — بسبب مكتوب', why);
}

function list(q) {
  ensure();
  const o = q || {};
  let sql = 'SELECT * FROM client_truck_asks WHERE 1=1' + D.noTest('client_truck_asks');
  const args = [];
  if (o.op) { sql += ' AND op=?'; args.push(String(o.op)); }
  sql += ' ORDER BY id DESC LIMIT ' + (Math.min(Math.max(parseInt(o.limit, 10) || 100, 1), 500));
  const rows = (() => { try { const st = D.db.prepare(sql); return st.all.apply(st, args); } catch (e) { return []; } })();
  return { rows: rows.map((r) => ({ id: r.id, op: r.op, client: r.client, truck: r.truck, driver: r.driver, at: r.at, by: r.by, sent: N(r.users) > 0, users: N(r.users), sent_at: r.sent_at || null })), count: rows.length };
}

const READ = ['admin', 'executive', 'operations', 'ops_mgr', 'accountant', 'fin_mgr', 'sales'];
const SEND = ['admin', 'executive', 'operations', 'ops_mgr'];

async function route(ctx) {
  const { res, p, method, u, send, forbid, nf } = ctx;
  if (!p || p[0] !== 'client-approvals') return false;
  const role = String((u && u.role) || '');
  if (!READ.includes(role)) throw forbid('طلبات موافقة العميل للتشغيل والمبيعات والمالية');
  if (method === 'GET' && !p[1]) {
    const q = (ctx.url && ctx.url.searchParams) ? (k) => ctx.url.searchParams.get(k) : () => null;
    return send(res, 200, list({ op: q('op'), limit: q('limit') })), true;
  }
  if (method === 'POST' && p[1] && p[2] === 'send') {
    if (!SEND.includes(role)) throw forbid('إرسال طلب الموافقة للتشغيل والإدارة');
    return send(res, 200, sendAsk(decodeURIComponent(p[1]), u)), true;
  }
  // CLIENT-TRUCK-REJECT: رفض العربية بدل العميل — نفس قواعد الموافقة
  if (method === 'POST' && p[1] && p[2] === 'reject-onbehalf') {
    let b2 = {}; try { b2 = (ctx.readBody && ctx.req) ? await ctx.readBody(ctx.req) : {}; } catch (e) { b2 = {}; }
    return send(res, 200, rejectOnBehalf(decodeURIComponent(p[1]), u, (b2 && (b2.note || b2.reason)) || '')), true;
  }
  // أمر-١٨١: الموافقة بدل العميل من مسار الموظفين — أدمن ديزل بس (الصلاحية جوه staffOnBehalf)
  if (method === 'POST' && p[1] && p[2] === 'onbehalf') {
    let b = {}; try { b = (ctx.readBody && ctx.req) ? await ctx.readBody(ctx.req) : {}; } catch (e) { b = {}; }
    return send(res, 200, staffOnBehalf(decodeURIComponent(p[1]), u, (b && b.note) || '')), true;
  }
  throw nf('مسار طلبات الموافقة غير موجود');
}

module.exports = { ensure, afterAssign, sendAsk, list, route, needsAsk, portalUsers, PENDING, REJECTED, APPROVED, READ, SEND, isDzAdmin, staffOnBehalf, portalOnBehalf, rejectOnBehalf };
