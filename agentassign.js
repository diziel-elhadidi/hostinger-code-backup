'use strict';
// إسناد الوكيل (قرار محمد 2026-12-15 عبر Main):
//   الوكيل هو اللي يفتح الطلب للمالك على عربيته بالتحديد. المالك يوافق أو يرفض بسبب إلزامي.
//   صفر قرار تلقائي وصفر تصعيد: بعد ساعتين من غير رد يتبعت تذكير للمالك والوكيل بس، والطلب زي ما هو.
//   مفيش تحميل قبل قرار المالك — بوابة المراحل بترفض load_start/load_end طول ما فيه pending_owner أو rejected.
//   المالك يقدر يعيّن بنفسه من غير وكيل (POST /api/portal/ops/:code/assign الموجود).
const D = require('./db');
const OA = require('./opsaccept');

const REMIND_MS = 2 * 3600 * 1000;

function ensure() {
  try {
    D.db.exec("CREATE TABLE IF NOT EXISTS op_assignments(id INTEGER PRIMARY KEY AUTOINCREMENT, op_code TEXT NOT NULL, state TEXT NOT NULL, by_kind TEXT, by_user TEXT, agent TEXT, owner_party TEXT, from_truck TEXT, from_driver TEXT, to_truck TEXT, to_driver TEXT, reason TEXT, at TEXT, decided_at TEXT, decided_by TEXT, decided_note TEXT, reminded_at TEXT)");
    D.db.exec('CREATE INDEX IF NOT EXISTS ix_opassign_op ON op_assignments(op_code, state)');
  } catch (e) { /* موجود */ }
}
function opOf(code) { try { return D.db.prepare('SELECT * FROM operations WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } }
function pendingOf(code) {
  ensure();
  try { return D.db.prepare("SELECT * FROM op_assignments WHERE op_code=? AND state='pending_owner' ORDER BY id DESC LIMIT 1").get(String(code)) || null; } catch (e) { return null; }
}
function blockedForLoad(code) {
  ensure();
  try { const r = D.db.prepare("SELECT state FROM op_assignments WHERE op_code=? AND state IN ('pending_owner','rejected') ORDER BY id DESC LIMIT 1").get(String(code)); return r ? r.state : null; } catch (e) { return null; }
}
// المالك الحقيقي للعربية: أعمدة الملكية + روابط المالك النشطة (opsaccept ما بتصدّرش ownersOfTruck)
function ownersOf(truckCode) {
  const out = [];
  try { const t = OA.truckOf(truckCode); if (t) for (const x of [t.owner1, t.owner2]) { const v = String(x || '').trim(); if (v) out.push(v); } } catch (e) {}
  try { for (const r of D.db.prepare("SELECT owner_party FROM truck_owner_links WHERE truck=? AND status='نشط'").all(String(truckCode || ''))) { const v = String(r.owner_party || '').trim(); if (v) out.push(v); } } catch (e) {}
  return [...new Set(out)];
}
function agentTrucks(agent) { try { return new Set(require('./links').managedTrucksOf(String(agent || ''))); } catch (e) { return new Set(); } }
function agentDrivers(agent) { const s = new Set(); try { for (const r of D.db.prepare('SELECT code FROM drivers WHERE agent=?').all(String(agent || ''))) s.add(r.code); } catch (e) {} return s; }
function notifyParty(code, payload) { try { const ids = require('./notify').party(String(code || '')); if (ids.length) require('./notify').notify(ids, payload); return ids.length; } catch (e) { return 0; } }

function open(req) {
  ensure();
  const op = opOf(req.opCode);
  if (!op) return { status: 404, json: { error: 'الرحلة غير موجودة' } };
  const st = String(op.status || '');
  if (OA.PAST_START.indexOf(st) >= 0 || st === 'ملغاة') return { status: 409, json: { error: 'الرحلة بدأت أو ملغاة — مفيش إسناد بعد البداية' } };
  if (pendingOf(op.code)) return { status: 409, json: { error: 'فيه طلب إسناد مستني قرار المالك على الرحلة دي' } };
  const myTrucks = agentTrucks(req.agent), myDrivers = agentDrivers(req.agent);
  if (!myTrucks.has(String(op.truck || ''))) return { status: 403, json: { error: 'الرحلة مش على عربية من عربياتك' } };
  const toTruck = String(req.truck || op.truck || '').trim().toUpperCase();
  const toDriver = String(req.driver || '').trim().toUpperCase();
  if (!myTrucks.has(toTruck)) return { status: 403, json: { error: 'العربية دي مش على حسابك' } };
  if (!toDriver || !myDrivers.has(toDriver)) return { status: 403, json: { error: 'السواق ده مش على حسابك' } };
  if (toTruck === String(op.truck || '') && toDriver === String(op.driver || '')) return { status: 409, json: { error: 'نفس الإسناد الحالي — مفيش تغيير' } };
  const owner = (ownersOf(toTruck)[0] || ownersOf(op.truck)[0] || '');
  if (!owner) return { status: 409, json: { error: 'العربية مالهاش مالك مسجّل — الإسناد يروح للعمليات' } };
  const at = D.now();
  let id = null;
  D.tx(() => {
    const r = D.db.prepare("INSERT INTO op_assignments(op_code,state,by_kind,by_user,agent,owner_party,from_truck,from_driver,to_truck,to_driver,at) VALUES(?,'pending_owner','agent',?,?,?,?,?,?,?,?)")
      .run(op.code, req.user || '', String(req.agent || ''), owner, op.truck || null, op.driver || null, toTruck, toDriver, at);
    id = r.lastInsertRowid;
    D.audit(req.user || req.agent, 'op_assign_request', 'operations', op.code, { id: Number(id), agent: req.agent, owner, to_truck: toTruck, to_driver: toDriver });
  });
  const n = notifyParty(owner, { title: 'طلب إسناد مستني قرارك', body: 'الرحلة ' + op.code + ' — الوكيل عايز يسند عربيتك. افتح البوابة ووافق أو ارفض بسبب.', url: '/supplier/#/trips', tag: 'opassign-' + op.code, type: 'trip', kind: 'op_assign_request', ref_type: 'trip', ref_code: op.code });
  return { status: 201, json: { ok: true, request_id: Number(id), state: 'pending_owner', owner_party: owner, escalate_at: new Date(Date.parse(at) + REMIND_MS).toISOString(), owner_users_notified: n } };
}

function decide(req) {
  ensure();
  const op = opOf(req.opCode);
  if (!op) return { status: 404, json: { error: 'الرحلة غير موجودة' } };
  const row = req.id ? D.db.prepare('SELECT * FROM op_assignments WHERE id=? AND op_code=?').get(+req.id, op.code) : pendingOf(op.code);
  if (!row) return { status: 404, json: { error: 'مفيش طلب إسناد على الرحلة دي' } };
  if (row.state !== 'pending_owner') return { status: 409, json: { error: 'الطلب ده اتحسم قبل كده (' + row.state + ')' } };
  if (String(row.owner_party || '') !== String(req.party || '')) return { status: 403, json: { error: 'الطلب ده على عربية مش على حسابك' } };
  const why = String(req.reason || '').trim().slice(0, 300);
  if (!req.ok && why.length < 3) return { status: 400, json: { error: 'سبب الرفض إلزامي' } };
  const at = D.now();
  if (req.ok) {
    D.tx(() => {
      D.db.prepare("UPDATE op_assignments SET state='approved', decided_at=?, decided_by=?, decided_note=? WHERE id=?").run(at, req.user || '', why || null, row.id);
      D.update('operations', op.code, { truck: row.to_truck, driver: row.to_driver, assigned_at: at, assigned_by: req.user || '', assigned_source: 'agent_assign', owner_ok: null, owner_ok_at: null, owner_ok_by: null, owner_ok_note: null, driver_ok: null, driver_ok_at: null, driver_ok_by: null, driver_ok_note: null }, req.user || '');
      D.audit(req.user || '', 'op_assign_approved', 'operations', op.code, { id: row.id, agent: row.agent, truck: row.to_truck, driver: row.to_driver });
      try { require('./pflow').event(op.code, 'agent_assign', 'owner', req.user || '', null, (row.from_truck || '—') + ' → ' + row.to_truck + ' · ' + (row.from_driver || '—') + ' → ' + row.to_driver, 'portal'); } catch (e) {}
    });
    try { require('./stages').ensureAssigned(op.code); } catch (e) {}
    notifyParty(row.agent, { title: 'المالك وافق على الإسناد', body: 'الرحلة ' + op.code + ' — العربية والسواق اللي اقترحتهم اتقبلوا.', url: '/agent/#/home', tag: 'opassign-ok-' + op.code, type: 'trip', kind: 'op_assign_approved', ref_type: 'trip', ref_code: op.code });
    try { require('./notify').notify(require('./notify').driverUsers(row.to_driver), { title: 'نقلة جديدة عليك', body: 'النقلة ' + op.code + '. افتح التطبيق للتفاصيل.', url: '/driver/#/home', tag: 'drv-assign-' + op.code + '-' + at, type: 'trip', ref_type: 'trip', ref_code: op.code }); } catch (e) {}
    D.bump();
    return { status: 200, json: { ok: true, state: 'approved', truck: row.to_truck, driver: row.to_driver, at } };
  }
  D.tx(() => {
    D.db.prepare("UPDATE op_assignments SET state='rejected', decided_at=?, decided_by=?, decided_note=? WHERE id=?").run(at, req.user || '', why, row.id);
    D.audit(req.user || '', 'op_assign_rejected', 'operations', op.code, { id: row.id, agent: row.agent, reason: why });
    try { require('./pflow').event(op.code, 'agent_assign_rejected', 'owner', req.user || '', null, why, 'portal'); } catch (e) {}
  });
  notifyParty(row.agent, { title: 'المالك رفض الإسناد', body: 'الرحلة ' + op.code + ' — ' + why, url: '/agent/#/home', tag: 'opassign-no-' + op.code, type: 'trip', kind: 'op_assign_rejected', ref_type: 'trip', ref_code: op.code });
  D.bump();
  return { status: 200, json: { ok: true, state: 'rejected', reason: why, at } };
}

// تذكير بعد ساعتين من غير رد — للمالك والوكيل بس، والطلب زي ما هو. مفيش تصعيد ومفيش قرار تلقائي.
function remind() {
  ensure();
  let n = 0;
  try {
    const rows = D.db.prepare("SELECT * FROM op_assignments WHERE state='pending_owner' AND reminded_at IS NULL").all();
    for (const r of rows) {
      const at = Date.parse(r.at || '');
      if (!at || Date.now() - at < REMIND_MS) continue;
      notifyParty(r.owner_party, { title: 'تذكير: طلب إسناد مستني قرارك', body: 'الرحلة ' + r.op_code + ' مستنية موافقتك من أكتر من ساعتين.', url: '/supplier/#/trips', tag: 'opassign-rem-' + r.op_code, type: 'trip', kind: 'op_assign_reminder', ref_type: 'trip', ref_code: r.op_code });
      notifyParty(r.agent, { title: 'تذكير: المالك لسه ما ردش', body: 'الرحلة ' + r.op_code + ' — طلب الإسناد لسه مستني قرار المالك.', url: '/agent/#/home', tag: 'opassign-rem-a-' + r.op_code, type: 'trip', kind: 'op_assign_reminder', ref_type: 'trip', ref_code: r.op_code });
      D.db.prepare('UPDATE op_assignments SET reminded_at=? WHERE id=?').run(D.now(), r.id);
      n++;
    }
  } catch (e) {}
  return n;
}

function listFor(code) {
  ensure();
  try {
    const rows = D.db.prepare('SELECT * FROM op_assignments WHERE op_code=? ORDER BY id DESC LIMIT 20').all(String(code));
    return rows.map((r) => ({ id: r.id, state: r.state, by_kind: r.by_kind, agent: r.agent, owner_party: r.owner_party, from: { truck: r.from_truck, driver: r.from_driver }, to: { truck: r.to_truck, driver: r.to_driver }, at: r.at, reason: r.reason, decided_at: r.decided_at, decided_by: r.decided_by, decided_note: r.decided_note, reminded_at: r.reminded_at }));
  } catch (e) { return []; }
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (p[0] === 'agent' && p[1] === 'ops' && p[2] && p[3] === 'assign' && method === 'POST') {
    if (!u || String(u.role || '') !== 'agent') throw forbid('الإسناد من حساب الوكيل بس');
    const b = (await readBody(req, 4000)) || {};
    const r = open({ agent: u.party, user: u.username, opCode: String(p[2]).trim(), truck: b.truck, driver: b.driver });
    if (r.status >= 400) throw Object.assign(new Error(r.json.error), { status: r.status });
    return send(res, r.status, r.json), true;
  }
  if (p[0] === 'portal' && p[1] === 'ops' && p[2] && p[3] === 'assign-decision' && method === 'POST') {
    if (!u || String(u.role || '') !== 'portal') throw forbid('القرار من بوابة المالك أو المورد بس');
    const b = (await readBody(req, 4000)) || {};
    const r = decide({ party: u.party, user: u.username, opCode: String(p[2]).trim(), id: b.request_id, ok: b.ok === true, reason: b.reason });
    if (r.status >= 400) throw Object.assign(new Error(r.json.error), { status: r.status });
    return send(res, r.status, r.json), true;
  }
  if (p[0] === 'portal' && p[1] === 'ops' && p[2] && p[3] === 'assignments' && method === 'GET') {
    if (!u) throw forbid('سجّل الدخول');
    return send(res, 200, { ok: true, op: String(p[2]), pending: pendingOf(String(p[2])), list: listFor(String(p[2])) }), true;
  }
  return false;
}

module.exports = { route, ensure, open, decide, remind, pendingOf, blockedForLoad, listFor, agentTrucks, agentDrivers };
