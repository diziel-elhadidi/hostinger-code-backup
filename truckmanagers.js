'use strict';
// مدراء العربية (قرار محمد 2026-12-15 عبر Main):
//   المالك دايمًا مدير على عربيته وبيتزرع تلقائيًا ومايتحذفش. بيضيف وكلاء كمدراء كاملين (يعيّن/يقبل/يرفض).
//   الوكيل لا يضيف مدراء. الذي خارج القائمة قراءة فقط، والأدمن يرى ولا يقرر.
const D = require('./db');

function ensure() {
  // 2026-12-15 17:54 (مراجعة مستقلة عبر main): الخطأ ما يتبلعش. الجدول ده جديد على برود،
  // وفشل إنشائه لازم يوقف البوت بدل ما النظام يقلع بنص schema ويكسر شاشة المدراء بعديه.
  D.db.exec('CREATE TABLE IF NOT EXISTS truck_managers(truck_code TEXT NOT NULL, kind TEXT NOT NULL, party TEXT NOT NULL, added_by TEXT, added_at TEXT)');
  D.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ux_truck_managers ON truck_managers(truck_code, party)');
}
function ownerParties(truckCode) {
  const out = new Set();
  try {
    const t = D.db.prepare('SELECT owner1, owner2 FROM trucks WHERE code=?').get(String(truckCode || ''));
    if (t) for (const x of [t.owner1, t.owner2]) { const v = String(x || '').trim(); if (v) out.add(v); }
  } catch (e) { /* عربية مش موجودة */ }
  try {
    for (const r of D.db.prepare("SELECT owner_party FROM truck_owner_links WHERE truck=? AND status='نشط'").all(String(truckCode || ''))) {
      const v = String(r.owner_party || '').trim(); if (v) out.add(v);
    }
  } catch (e) { /* مفيش روابط */ }
  return [...out];
}
function seed(truckCode) {
  ensure();
  const at = D.now();
  for (const p of ownerParties(truckCode)) {
    try { D.db.prepare("INSERT OR IGNORE INTO truck_managers(truck_code,kind,party,added_by,added_at) VALUES(?,'owner',?,'system',?)").run(String(truckCode), p, at); } catch (e) {}
  }
}
function managersOf(truckCode) {
  ensure(); seed(truckCode);
  // 2026-12-15 17:56 (مراجعة مستقلة): فشل القراءة لا يصبح «لا مدراء» — هذا رد كاذب. خطأ ظاهر بـ500.
  try { return D.db.prepare('SELECT truck_code,kind,party,added_by,added_at FROM truck_managers WHERE truck_code=? ORDER BY kind, party').all(String(truckCode || '')); }
  catch (e) { const err = new Error('تعذّرت قراءة مديري المركبة ' + String(truckCode || '') + ': ' + (e && e.message ? e.message : e)); err.status = 500; throw err; }
}
// المالك مدير حتى لو لم يُزرع الصف (مركبات قديمة) — حتى لا يُنشأ طريق مسدود
function isManager(truckCode, party) {
  ensure();
  const p = String(party || '').trim(); if (!p) return false;
  if (ownerParties(truckCode).indexOf(p) >= 0) return true;
  try { return !!D.db.prepare('SELECT 1 FROM truck_managers WHERE truck_code=? AND party=?').get(String(truckCode || ''), p); } catch (e) { return false; }
}
function addManager(truckCode, party, kind, by) {
  ensure(); seed(truckCode);
  const p = String(party || '').trim(), k = String(kind || 'agent').trim();
  if (!p) return { status: 400, json: { error: 'حدد الطرف' } };
  if (ownerParties(truckCode).indexOf(p) >= 0) return { status: 409, json: { error: 'هذا مالك المركبة — مدير تلقائيًا' } };
  try { D.db.prepare('INSERT OR IGNORE INTO truck_managers(truck_code,kind,party,added_by,added_at) VALUES(?,?,?,?,?)').run(String(truckCode), k, p, String(by || ''), D.now()); } catch (e) { return { status: 500, json: { error: 'تعذّرت إضافة المدير' } }; }
  try { D.audit(by, 'truck_manager_add', 'trucks', String(truckCode), { party: p, kind: k }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return { status: 200, json: { ok: true, truck: String(truckCode), party: p, kind: k, managers: managersOf(truckCode) } };
}
function removeManager(truckCode, party, by) {
  ensure(); seed(truckCode);
  const p = String(party || '').trim();
  if (ownerParties(truckCode).indexOf(p) >= 0) return { status: 403, json: { error: 'المالك لا يُزال من إدارة مركبته' } };
  try { D.db.prepare('DELETE FROM truck_managers WHERE truck_code=? AND party=?').run(String(truckCode), p); } catch (e) { return { status: 500, json: { error: 'تعذّرت إزالة المدير' } }; }
  try { D.audit(by, 'truck_manager_remove', 'trucks', String(truckCode), { party: p }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return { status: 200, json: { ok: true, truck: String(truckCode), removed: p, managers: managersOf(truckCode) } };
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  // إسناد الوكيل: نفس منطق بوابة المالك بالحرف، والفرق مين مسموح له
  if (p[0] === 'agent' && p[1] === 'ops' && p[2] && p[3] === 'assign' && method === 'POST') {
    if (String(u.role || '') !== 'agent') throw forbid('الإسناد من حساب الوكيل بس');
    const c = require('./compute').computeAll();
    const o = (c.R.operations || []).find((r) => r.code === String(p[2]).trim());
    if (!o) throw nf('الرحلة غير موجودة');
    //     القائمة هي المرجع: الوكيل المدير فقط هو من يعيّن، ومجرد وجود المركبة في أسطوله ليست كافية
    if (!isManager(String(o.truck || ''), u.party)) throw forbid('الرحلة ليست على مركبة تديرها');
    const ba = (await readBody(req, 4000)) || {};
    const rr = require('./portal').assignOp({ kind: 'agent', p: { code: u.party }, c }, u, o, ba);
    return send(res, 200, rr), true;
  }
  const isPortalTrucks = p[0] === 'portal' && p[1] === 'trucks' && p[2] && p[3] === 'managers';
  const isAgentTrucks = p[0] === 'agent' && p[1] === 'trucks' && p[2] && p[3] === 'managers';
  if (!isPortalTrucks && !isAgentTrucks) return false;
  if (!u) throw forbid('سجّل الدخول');
  const truck = String(p[2]).toUpperCase();
  if (isAgentTrucks) {
    if (String(u.role || '') !== 'agent') throw forbid('هذا المسار لحساب الوكيل');
    let mine = false;
    try { mine = new Set(require('./links').managedTrucksOf(u.party)).has(truck); } catch (e) { mine = false; }
    if (!mine && !isManager(truck, u.party)) throw forbid('هذه المركبة ليست على حسابك');
    if (method !== 'GET') throw forbid('الوكيل لا يضيف مدراء — الإضافة من المالك فقط');
    return send(res, 200, { ok: true, truck, managers: managersOf(truck), can_manage: isManager(truck, u.party) }), true;
  }
  const x = require('./portal').context(u);
  if (!x) throw nf('الطرف المرتبط بالحساب غير موجود');
  const tk = x.c.maps.trk.get(truck);
  if (!tk) throw nf('العربية غير موجودة');
  const isOwner = ownerParties(truck).indexOf(String(x.p.code || '')) >= 0;
  const visible = isOwner || (x.kind === 'supplier' && tk.supplier === x.p.code) || isManager(truck, x.p.code);
  if (!visible) throw nf('المركبة غير موجودة');
  if (method === 'GET') return send(res, 200, { ok: true, truck, managers: managersOf(truck), can_manage: isOwner }), true;
  if (method !== 'POST') throw bad('استخدم POST');
  // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): «إدارة العربية كاملة» صلاحية المالك يوزّعها على فريقه (ownerdelegation).
  const _canTruck = isOwner || (() => { try { return require('./ownerdelegation').canOn(u, 'truck_manage', { truck: truck }).ok; } catch (e) { return false; } })();
  if (!_canTruck) throw forbid('إدارة مدراء العربية للمالك أو اللي المالك فوّضه بإدارة العربية');
  const b = (await readBody(req, 4000)) || {};
  const action = String(b.action || 'add');
  const r = action === 'remove' ? removeManager(truck, b.party, u.username) : addManager(truck, b.party, b.kind || 'agent', u.username);
  return send(res, r.status, r.json), true;
}

module.exports = { route, ensure, managersOf, isManager, addManager, removeManager, ownerParties };

