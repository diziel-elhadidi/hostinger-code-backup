'use strict';
const AP = require('./approval');
// واجهات التطبيقات: ربط الوكيل بالمالك، تعيين الوكيل على العربية، طلبات تغيير الوكيل،
// نسبة الوكيل على الرحلة، وحساب العربية الخاص (قيود ومصروفات).
// المنطق كله كان مكتوب في links.js و caracct.js من غير أي مسار HTTP — الملف ده بيوصّلهم بالـ API
// بنفس أسماء الحقول التي تقرأها تطبيقات Flutter (agent_service.dart / driver_service.dart).
//   GET  /api/agent/links | POST /api/agent/links/:id/:action (accept|reject|end)
//   POST /api/agent/invites
//   GET  /api/agent/trucks | POST /api/agent/trucks/:id/:action (accept|reject)
//   GET  /api/agent/truck-requests | POST /api/agent/truck-requests | POST /api/agent/truck-requests/:id/cancel
//   GET  /api/agent/changes | POST /api/agent/changes/:id/:action (approve|reject)
//   GET  /api/agent/prices | GET /api/agent/fleet | GET /api/agent/quotes | POST /api/agent/own-trucks
//   GET  /api/portal/agent-links | POST /api/portal/agent-links/:id/:action
//   POST /api/portal/agent-invites
//   GET  /api/portal/truck-agents | POST /api/portal/trucks/:truck/agent | POST /api/portal/truck-agents/:id/cancel   (سحب تعيين لا يزال منتظرًا)
//   GET  /api/portal/truck-requests | POST /api/portal/truck-requests/:id/:action
//   GET  /api/portal/agent-changes | POST /api/portal/agent-changes/:id/cancel | POST /api/portal/trucks/:truck/agent-change
//   GET  /api/portal/agent-prices | POST /api/portal/shipments/:op/agent-price/:action
//   GET  /api/portal/car-account | /api/portal/car-entries (+ POST, /:id/void)
//   GET  /api/driver/car-account | /api/driver/car-entries (+ POST, /:id/void)   للوكيل والمالك حسب دور الحساب
const D = require('./db'); const K = require('./compute'); const L = require('./links'); const CA = require('./caracct');
const OT = require('./orgteam'); const TD = require('./truckdefects');   // UJ-ORG-19..22 · UJ-TRUCK-17/18
const SUP_TYPES = ['مورد', 'مالك فرد', 'ورثة', 'قاصر', 'جهة'];

let ready = false;
// هذه الجداول كانت موجودة على برود فقط، ومساراتها لم تُوصل من قبل
function ensureTables() {
  if (ready) return; ready = true;
  D.db.exec(`
CREATE TABLE IF NOT EXISTS agent_owner_links (id INTEGER PRIMARY KEY AUTOINCREMENT, agent TEXT, party TEXT, initiated_by TEXT, status TEXT, note TEXT, created_at TEXT, decided_at TEXT, decided_by TEXT);
CREATE TABLE IF NOT EXISTS truck_agents (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, agent TEXT, party TEXT, status TEXT, created_at TEXT, decided_at TEXT);
CREATE TABLE IF NOT EXISTS agent_truck_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, agent TEXT, party TEXT, data TEXT, status TEXT, truck TEXT, reason TEXT, created_at TEXT, decided_at TEXT);
CREATE TABLE IF NOT EXISTS agent_changes (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, party TEXT, from_agent TEXT, to_agent TEXT, reason TEXT, status TEXT, created_at TEXT, agent_reason TEXT, agent_at TEXT, admin_reason TEXT, decided_at TEXT, decided_by TEXT);
CREATE TABLE IF NOT EXISTS op_agent (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT UNIQUE, agent TEXT, party TEXT, pct REAL, status TEXT, reason TEXT, created_at TEXT, decided_at TEXT, set_by TEXT);
CREATE TABLE IF NOT EXISTS car_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, kind TEXT, category TEXT, amount REAL, date TEXT, note TEXT, by_kind TEXT, by_code TEXT, created_at TEXT, void INTEGER DEFAULT 0, void_reason TEXT, void_by TEXT, void_at TEXT);
CREATE INDEX IF NOT EXISTS idx_aol_agent ON agent_owner_links(agent, status);
CREATE INDEX IF NOT EXISTS idx_aol_party ON agent_owner_links(party, status);
CREATE INDEX IF NOT EXISTS idx_ta_truck ON truck_agents(truck, status);
CREATE INDEX IF NOT EXISTS idx_ta_agent ON truck_agents(agent, status);
CREATE INDEX IF NOT EXISTS idx_ta_party ON truck_agents(party, status);
CREATE INDEX IF NOT EXISTS idx_car_truck ON car_entries(truck, void);
CREATE TABLE IF NOT EXISTS external_trips (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, kind TEXT, by_party TEXT, start_date TEXT, price REAL, status TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS repair_payments (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, date TEXT, workshop TEXT, description TEXT, amount REAL, status TEXT, by_kind TEXT, by_code TEXT, created_at TEXT, void INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS idx_rep_truck ON repair_payments(truck, void);
`);
  // ٢٠ ديسمبر ٢٠٢٦ (قرار main): العطل ودفعة الصيانة مايتحسبوش مرتين في كشف العربية.
  // الدفعة بتربط بالعطل (breakdown_id)، والفلوس بتتحسب من الدفعة مرة واحدة.
  try { if (!D.db.prepare('PRAGMA table_info(repair_payments)').all().some((c) => c.name === 'breakdown_id')) D.db.exec('ALTER TABLE repair_payments ADD COLUMN breakdown_id INTEGER'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'appapi.js:breakdown_id' }); }
  const cols = D.db.prepare('PRAGMA table_info(agents)').all().map(r => r.name);
  // طرف المورد الخاص بالوكيل (عربياته باسمه)
  if (!cols.includes('own_party')) D.db.exec('ALTER TABLE agents ADD COLUMN own_party TEXT');
}

const partyRow = (code) => (code ? D.getRow('parties', code) : null);
const agentRow = (code) => D.db.prepare('SELECT * FROM agents WHERE code=?').get(String(code || ''));
// 2026-12-15: الوكيل يُحدَّد من الهوية (سجل agents) لا من الدور — وكيل حسابُه طرف «مورد» كان يأخذ 403
const myAgent = (u) => {
  try {
    const pc = String(u.party || '');
    let a = pc ? agentRow(pc) : null;
    if (!a && pc) a = D.db.prepare('SELECT * FROM agents WHERE own_party=? OR user_id=? ORDER BY (status=?) DESC, id LIMIT 1').get(pc, u.id, 'نشط') || null;
    if (a && a.status === 'نشط') return a;
    if (u.role === 'agent') return null;
    return null;
  } catch (e) { return null; }
};
const myOwner = (u) => { if (u.role !== 'portal') return null; const p = partyRow(u.party); return p && SUP_TYPES.includes(p.type) ? p : null; };
// عربية باسم الوكيل نفسه (قرار محمد 7 ديسمبر 2026، يُلغي قرار D4 من 28 نوفمبر): كل وكيل له طرف مورد خاص به، يُنشأ أول مرة يحتاجه
function ensureOwnParty(a, user) {
  const cur = L.ownParty(a.code); if (cur && partyRow(cur)) return cur;
  const code = D.insert('parties', { type: 'مالك فرد', name: `${a.name} (أسطول خاص)`, phone: a.phone || '', status: 'نشط', source: 'تطبيق', notes: `طرف المورد الخاص بالوكيل ${a.code}: عربياته المسجّلة باسمه` }, user || 'system');
  D.db.prepare('UPDATE agents SET own_party=? WHERE code=?').run(code, a.code);
  return code;
}
function carSide(u) {
  if (u.role === 'agent') return { side: 'agent', code: u.party };
  if (u.role !== 'portal') return null;
  // ٢٠ ديسمبر ٢٠٢٦: عضو فريق الوكيل حسابه portal — الدور الحقيقي من الطرف مش من role الحساب
  try { const pr = require('./partyroles').partyRoleOf(partyRow(u.party)); if (pr === 'agent') return { side: 'agent', code: u.party }; } catch (e) {}
  return { side: 'owner', code: u.party };
}
// كائن الصلاحيات: orgteam بيقرا الطرف ويطلع الدور الصح (صاحب حساب / محاسب / مراجع / عضو)
const orgCtx = (code) => ({ p: partyRow(code) || { code, type: '' } });

// ---------- أسطول الوكيل: مركباته الخاصة (طرف المورد الخاص به) + التي يديرها لملّاك ----------
function fleetView(a) {
  // الطرف يُنشأ أول ما يُفتح الأسطول، حتى يظهر زر «تسجيل مركبة»
  let ownCode = L.ownParty(a.code); if (!ownCode) { try { ownCode = ensureOwnParty(a, 'system'); } catch (e) { console.error('ownParty:', e.message); } }
  const c = K.computeAll();
  // 2026-12-15: كتالوج المحاور مرة واحدة في الرد — التطبيق لا يحتاج /api/axle-configs المفتوح للأدوار الداخلية
  const _CAT = (() => { const o = {}; try { for (const x of require('./axleload').all()) o[x.code] = x; } catch (e) {} return o; })();
  const _TL = require('./trucklicence');
  const one = (code, ownerName) => { const t = c.maps.trk.get(code) || D.getRow('trucks', code) || {};
    const v = { code: t.code || code, plate: t.head_plate || '', type: t.type || '', status: t.status || '', approval: AP.of(t), license_status: t.license_status || 'غير مسجل', days_left: t.days_left == null ? null : t.days_left };
    // 2026-12-15 (قرار محمد): الرخصة شرط تشغيل — بلوك كامل لكل مركبة، والحالة none عندما لا توجد رخصة
    try {
      const _row = _TL.latest(v.code);
      v.licence = _TL.view(_row, _CAT);
      v.payload_allowed_kg = v.licence && v.licence.payload_kg ? v.licence.payload_kg : null;
      v.limit_source = (v.licence && v.licence.limit_source) ? 'licence' : (t.axle_config ? 'catalog' : null);
      v.axle_config_mismatch = _TL.mismatchOf(v.code, _CAT);
      // 2026-12-15 (طلب وكيل التطبيق): ملف العربية لكل عربية — أسوأ حالة + مستند مستند
      try { v.file = _TL.fileBlock(v.code); } catch (e2) { v.file = { state: 'missing', complete: false, docs: [] }; }
      try { v.authority = require('./truckauthority').view(v.code); } catch (e3) { v.authority = { basis: 'none', verified: false, state: 'unverified' }; }
    } catch (e) { v.licence = { status: 'none', status_label: 'غير مسجلة' }; v.payload_allowed_kg = null; v.limit_source = null; v.axle_config_mismatch = null; v.file = { state: 'missing', complete: false, docs: [] }; v.authority = { basis: 'none', verified: false, state: 'unverified' }; }
    if (ownerName !== undefined) v.owner_name = ownerName; return v; };
  const managed = D.db.prepare("SELECT truck, party FROM truck_agents WHERE agent=? AND status='active' ORDER BY id DESC").all(a.code);
  const seen = new Set(managed.map(r => r.truck));
  // 2026-12-15: مركبات الوكيل تأتي من جدولين (truck_agents و truck_agent_links) — الأسطول كان يقرأ الأول فقط،
  // فشاشة agent/trucks كانت بتقول ٧ والـfleet بيقول ٣. المصدر بقى واحد: الاتنين بيتجمعوا من غير تكرار.
  try {
    const _lk = require('./linking');
    const _ownerOf = (truck) => { try { const os = _lk.ownersOfTruck(truck) || []; if (os.length) return String(os[0]); } catch (e) {} const _t = D.getRow('trucks', truck) || {}; return String(_t.owner1 || ''); };
    for (const r of D.db.prepare("SELECT truck FROM truck_agent_links WHERE agent_party=? AND status IN ('نشط','active') ORDER BY id DESC").all(a.code)) {
      const k = String(r.truck); if (seen.has(k)) continue; seen.add(k);
      managed.push({ truck: r.truck, party: _ownerOf(r.truck) });
    }
  } catch (e) { console.error('fleet links:', e && e.message); }
  const extra = D.db.prepare("SELECT * FROM trucks WHERE 1=1" + D.noTest('trucks') + " AND agent=? AND owner_phone IS NOT NULL AND owner_phone<>''").all(a.code).filter(t => !seen.has(t.code));
  const ownRows = L.ownTrucks(a.code).map(x => one(x));
  const managedRows = [...managed.map(r => one(r.truck, (partyRow(r.party) || {}).name || '')), ...extra.map(t => one(t.code, t.owner_name || ''))];
  return { own_party: ownCode, own: ownRows, managed: managedRows, own_count: ownRows.length, managed_count: managedRows.length, axle_configs: Object.keys(_CAT).map((k) => ({ code: k, title: _CAT[k].title || k, tons: _CAT[k].printed_tons != null ? _CAT[k].printed_tons : _CAT[k].tons, axles: _CAT[k].axles })), axle_config_mismatch_count: (() => { try { return _TL.mismatchCount(); } catch (e) { return null; } })(), note: 'عربياتك الخاصة بتتسجّل على حسابك كمورد، والباقي بتديره لملّاك.' };
}

// ---------- طلبات الأسعار على طرف الوكيل الخاص وعلى مركبات الملّاك التي يديرها ----------
function quotesView(a) {
  const c = K.computeAll(); const Q = require('./quotes'); const own = L.ownParty(a.code); const out = [];
  for (const code of L.quoteParties(a.code)) {
    let rows = []; try { rows = Q.forSupplier(c, code, true) || []; } catch (e) { console.error('agent quotes', code, e.message); }
    const pa = partyRow(code) || {};
    for (const q of rows) out.push(Object.assign({}, q, { party_name: pa.name || '', on_behalf: code !== own }));
  }
  return out.sort((x, y) => String(y.requested_at || '').localeCompare(String(x.requested_at || ''))).slice(0, 200);
}

// ---------- الوكيل ----------
const AGENT_CLAIM = ['links', 'invites', 'trucks', 'truck-requests', 'link-requests', 'changes', 'prices', 'fleet', 'quotes', 'own-trucks', 'car-account', 'car-entries', 'owners', 'tracking'];
async function agentRoutes(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf, prepare } = ctx;
  const a = myAgent(u); if (!a) throw forbid('هذه الصفحة لحسابات الوكلاء فقط');
  const b = async (limit) => { try { return (await readBody(req, limit || 20000)) || {}; } catch (e) { return {}; } };
  const p1 = p[1];
  if (p1 === 'links') {
    if (method === 'GET' && !p[2]) return send(res, 200, { links: L.listFor('agent', a.code) }), true;
    if (method === 'POST' && p[2] && p[3]) return send(res, 200, L.act({ side: 'agent', code: a.code, id: p[2], action: p[3], bad, nf })), true;
  }
  if (p1 === 'invites' && method === 'POST') { const x = await b(); return send(res, 200, L.invite({ side: 'agent', agentCode: a.code, target: x.phone || x.target, note: x.note, bad })), true; }
  // 2026-12-15 (قرار محمد): أي حقل بيقارن عليه الكود = كود إنجليزي ثابت، والعرض في status_label {ar,en}
  const STL = { pending: { ar: 'بانتظار الرد', en: 'Pending' }, active: { ar: 'مفعّلة', en: 'Active' }, rejected: { ar: 'مرفوضة', en: 'Rejected' }, ended: { ar: 'منتهية', en: 'Ended' } };
  const REQCODE = { 'مطلوب': 'pending', 'مقبول': 'accepted', 'مرفوض': 'rejected' };
  const REQL = { pending: { ar: 'مطلوب', en: 'Pending' }, accepted: { ar: 'مقبول', en: 'Accepted' }, rejected: { ar: 'مرفوض', en: 'Rejected' } };
  const TA_CODE = { pending: 'pending', active: 'active', rejected: 'rejected', ended: 'ended' };
  const TA_LABEL = { pending: { ar: 'بانتظار تأكيد الوكيل', en: 'Waiting for the agent' }, active: { ar: 'مفعّل', en: 'Active' }, rejected: { ar: 'مرفوض', en: 'Rejected' }, ended: { ar: 'منتهي', en: 'Ended' } };
  const LINK_LABEL = { active: { ar: 'نشط', en: 'Active' } };
  if (p1 === 'trucks') {
    if (method === 'GET' && !p[2]) {
      // 2026-12-15 (قرار محمد): trucks = بانتظار قرار الوكيل · managed = المفعّلة (تعيين أو ربط) · والعدّادات من نفس الصفوف
      const pc = L.ownParty(a.code) || '';
      const LK = require('./linking');
      const cleanName = (name, code) => { let n = String(name || '').trim(); const c = String(code || '').trim(); if (!n) return ''; if (c) { n = n.split(c).join(' '); } n = n.replace(/[\u2014\u2013\-|·•]+\s*$/g, '').replace(/\s{2,}/g, ' ').trim(); return n; };
      const nameOf = (code) => { const c = String(code || ''); if (!c) return ''; try { const p = D.getRow('parties', c); return cleanName(p && p.name, c); } catch (e) { return ''; } };
      const ownerOf = (truck) => { try { const os = LK.ownersOfTruck(truck) || []; if (os.length) return String(os[0]); const t = D.getRow('trucks', truck) || {}; return String(t.supplier || t.owner1 || ''); } catch (e) { return ''; } };
      const _enOf = (code) => { try { const p = D.getRow('parties', String(code || '')); return p ? require('./names').disp(p, 'en') : null; } catch (e) { return null; } };
      const enrich = (row) => { const oc = ownerOf(row.truck); return Object.assign({}, row, { owner_code: oc || null, owner_name: nameOf(oc) || null, owner_name_en: _enOf(oc) || null }); };
      const all = L.truckAgentsFor('agent', a.code).map(r => Object.assign({}, r, { status: TA_CODE[r.status] || r.status, status_label: TA_LABEL[TA_CODE[r.status] || r.status] || { ar: r.status_label || '', en: '' } }));
      const pending = all.filter(r => r.status === 'pending');
      const rejected = all.filter(r => r.status === 'rejected' || r.status === 'ended');
      const activeAssign = all.filter(r => r.status === 'active');
      const links = (() => { try { return D.db.prepare("SELECT id,truck,agent_party,kind,status,requested_at,decided_at FROM truck_agent_links WHERE agent_party=? AND status IN ('نشط','active') ORDER BY id DESC LIMIT 200").all(pc).map(r => { const t = D.getRow('trucks', r.truck) || {}; return { id: r.id, truck: r.truck, plate: t.head_plate || '', type: t.type || '', ownership: r.kind || '', status: 'active', status_label: LINK_LABEL.active, since: r.decided_at || r.requested_at || '' }; }); } catch (e) { return []; } })();
      const seen = new Set(); const managed = [];
      for (const r of links) { const k = String(r.truck); if (seen.has(k)) continue; seen.add(k); managed.push(enrich(r)); }
      for (const r of activeAssign) { const k = String(r.truck); if (seen.has(k)) continue; seen.add(k); const _t = D.getRow('trucks', r.truck) || {}; managed.push(enrich({ id: r.id, truck: r.truck, plate: r.plate || '', type: _t.type || '', ownership: 'تعيين', status: 'active', status_label: LINK_LABEL.active, since: r.created_at || r.decided_at || '' })); }
      const requests = (() => { try { return D.db.prepare("SELECT * FROM link_requests WHERE kind='agent_truck' AND status='مطلوب' AND to_party=? ORDER BY id DESC LIMIT 100").all(pc).map(r => { const t = r.truck ? (D.getRow('trucks', r.truck) || {}) : {}; return { id: r.id, code: r.code, truck: r.truck || '', plate: t.head_plate || '', status: 'pending', status_label: REQL.pending, from_party: r.from_party || '', from_name: r.requested_by_name || '', from_type: r.requested_by_type || '', note: r.reason || '', created_at: r.created_at, can_decide: true }; }); } catch (e) { return []; } })();
      return send(res, 200, { trucks: pending.map(enrich), managed, requests, rejected: rejected.map(enrich), counts: { assignments: pending.length, managed: managed.length, requests: requests.length, rejected: rejected.length } }), true;
    }
    if (p[2] && p[3] === 'managers') {
      // 2026-12-15 17:56 (main، مراجعة مستقلة): الوكيل يرى مديري مركباته هو فقط — مركبة خارج وكالته 403 لا 200.
      // الإضافة/الشيل للمالك بس، فالفعل المستحيل 403 (قرار محمد 2026-12-15 عبر main، ٢:٥٥ م).
      const TM = require('./truckmanagers'); const tk = String(p[2]).toUpperCase();
      if (method !== 'GET') throw forbid('الوكيل لا يضيف مدراء — الإضافة من المالك فقط');
      let fleet;
      try { fleet = (L.fleetOf(a.code) || []).map((x) => String(x).toUpperCase()); }
      catch (e) { const err = new Error('تعذر التحقق من شاحنات الوكيل: ' + (e && e.message ? e.message : e)); err.status = 500; throw err; }
      if (fleet.indexOf(tk) < 0) throw forbid('هذه الشاحنة ليست تحت وكالتك');
      return send(res, 200, { ok: true, truck: tk, managers: TM.managersOf(tk), can_manage: TM.isManager(tk, a.code) }), true;
    }
    if (method === 'POST' && p[2] && p[3]) return send(res, 200, L.decideAssign({ agentCode: a.code, id: p[2], action: p[3], bad, nf })), true;
  }

  if (p1 === 'link-requests') {
    const pc = L.ownParty(a.code) || '';
    const view = (r) => { const code = REQCODE[r.status] || r.status; const _t = r.truck ? (D.getRow('trucks', r.truck) || {}) : {}; return { id: r.id, code: r.code, truck: r.truck || '', plate: _t.head_plate || '', status: code, status_label: REQL[code] || { ar: r.status, en: '' }, from_party: r.from_party || '', from_name: r.requested_by_name || '', from_type: r.requested_by_type || '', note: r.reason || '', created_at: r.created_at, decided_at: r.decided_at || null, can_decide: r.status === 'مطلوب' }; };
    if (method === 'GET' && !p[2]) {
      const rows = (() => D.db.prepare("SELECT * FROM link_requests WHERE kind='agent_truck' AND to_party=? ORDER BY id DESC LIMIT 100").all(pc))();
      return send(res, 200, { requests: rows.map(view) }), true;
    }
    if (method === 'POST' && p[2] && p[3]) {
      const act = String(p[3]); if (act !== 'accept' && act !== 'reject') throw nf();
      const ip = (req.socket && req.socket.remoteAddress) || '-';
      const r = require('./linking').decideLink({ id: +p[2], ok: act === 'accept', note: '', user: u, ip });
      const code = REQCODE[r.status] || r.status;
      return send(res, 200, Object.assign({}, r, { status: code, status_label: REQL[code] || { ar: r.status, en: '' } })), true;
    }
  }
  // دعوات الوكيل↔المالك (agent_owner_links) — الشاشة تحتاج أن تراها
  if (p1 === 'invites' && method === 'GET' && !p[2]) {
    const rows = L.listFor('agent', a.code);
    return send(res, 200, { invites: rows.map(r => ({ id: r.id, status: (STL[r.status] ? r.status : r.status), status_label: STL[r.status] || { ar: r.status_label || '', en: '' }, other_name: r.other_name || '', other_code: r.other_code || '', initiated_by: r.initiated_by, mine: !!r.mine, note: r.note || '', created_at: r.created_at, decided_at: r.decided_at || null, can_decide: !!r.can_decide, can_end: !!r.can_end })) }), true;
  }
  if (p1 === 'truck-requests') {
    if (method === 'GET' && !p[2]) return send(res, 200, { requests: L.truckRequestsFor('agent', a.code) }), true;
    if (method === 'POST' && !p[2]) { const x = await b(); return send(res, 200, L.truckRequestCreate({ agentCode: a.code, body: x, bad, nf })), true; }
    if (method === 'POST' && p[2] && p[3] === 'cancel') return send(res, 200, L.truckRequestCancel({ agentCode: a.code, id: p[2], bad, nf })), true;
  }
  if (p1 === 'changes') {
    if (method === 'GET' && !p[2]) return send(res, 200, { changes: L.changesFor('agent', a.code) }), true;
    if (method === 'POST' && p[2] && p[3]) { const x = await b(); return send(res, 200, L.agentReply({ agentCode: a.code, id: p[2], action: p[3], reason: x.reason, bad, nf })), true; }
  }
  if (p1 === 'prices' && method === 'GET') return send(res, 200, { prices: L.marginsFor('agent', a.code) }), true;
  if (p1 === 'fleet' && method === 'GET') return send(res, 200, fleetView(a)), true;
  // 2026-12-15: الملّاك الذين تحت وكالة الوكيل
  if (p1 === 'owners' && method === 'GET') return send(res, 200, require('./linking').agentOwners(a.code)), true;
  // 2026-12-30 (أمر main، بند ج): GET /api/agent/tracking — مواقع عربيات الوكيل في الرحلات الجارية.
  //   نفس مصدر الموقع اللي البوابة بتستخدمه (track.live) — مفيش حساب موقع تاني.
  if (p1 === 'tracking' && method === 'GET') {
    // 2026-12-30 (أمر main): كاش ١٢ ثانية — الشاشة بتتحدث كل ١٥ ثانية، وcomputeAll+fleetView تقيلين (٣.٢ ثانية).
    //   المفتاح = كود الوكيل، والقيمة نفس الرد بالحرف. أقدم موقع ممكن تشوفه = ١٢ ثانية.
    const _hit = _trkCache.get(a.code);
    if (_hit && (Date.now() - _hit.at) < TRK_TTL_MS) return send(res, 200, _hit.data), true;
    const c = K.computeAll(); const fv = fleetView(a);
    const codes = [...new Set([...(fv.own || []), ...(fv.managed || [])].map(x => String((x && x.code) || '')).filter(Boolean))];
    const _data = trackingView(c, codes); _trkCache.set(a.code, { at: Date.now(), data: _data });
    if (_trkCache.size > 500) { const _k = _trkCache.keys().next().value; _trkCache.delete(_k); }
    return send(res, 200, _data), true;
  }
  if (p1 === 'quotes' && method === 'GET') return send(res, 200, { quotes: quotesView(a) }), true;
  //   عربية باسم الوكيل نفسه: تُسجَّل على طرف المورد الخاص به وتنتظر اعتماد الإدارة كأي عربية
  if (p1 === 'own-trucks' && method === 'POST') {
    // الوكيل يسجّل مركبة باسمه: طرف المورد الخاص به يُنشأ تلقائيًا أول مرة
    const own = ensureOwnParty(a, u.username);
    const x = await b(); const hp = String(x.head_plate || '').trim(); if (hp.length < 3) throw bad('اكتب لوحة العربية'); const ty = String(x.type || '').trim(); if (!ty) throw bad('اختر نوع العربية');
    const actor = { role: 'data', username: u.username, name: u.name };
    // نوع الجسم القياسي مطلوب في سجل العربية، وشاشة الوكيل ما بتسألش عليه: بنستنبطه من نوع العربية بقايمة أنواع المقطورات القياسية
    const bodyType = (() => {
      const list = require('./cargo').stdBodyNames() || []; const raw = String(x.body_type || '').trim(); if (raw && list.includes(raw)) return raw;
      const MAP = { 'ستارة': 'ستائر', 'ستائر': 'ستائر', 'حاويات': 'حاوية', 'حاوية': 'حاوية', 'جوانب': 'مفتوحة', 'صندوق': 'مفتوحة', 'فرش': 'مسطحة', 'سطحة': 'مسطحة', 'لوبد': 'مسطحة منخفضة', 'سيارات': 'ناقلة سيارات', 'قلاب': 'قلاب', 'مبردة': 'مبردة', 'صهريج': 'صهريج' };
      const bare = ty.replace(/^تريلا\s*/, '').replace(/\(.*\)/, '').trim();
      if (list.includes(bare)) return bare;
      for (const k of Object.keys(MAP)) if (bare.includes(k) && list.includes(MAP[k])) return MAP[k];
      return list.includes('مفتوحة') ? 'مفتوحة' : (list[0] || '');
    })();
    const op = String(x.owner_phone || '').trim(); let supplier = own, ownerName = '';
    // 2026-12-08: لا ربط صامت — مركبة موجودة لا تُنقل من هنا
    { const dup = D.db.prepare('SELECT code,agent FROM trucks WHERE 1=1' + D.noTest('trucks') + ' AND head_plate=?').get(hp);
      if (dup) { if (op) L.checkOwnerOverwrite(dup.code, op, bad); if (dup.agent && String(dup.agent) !== String(a.code)) throw bad('هذه الشاحنة مرتبطة بوكيل آخر. والانتقال بين الوكلاء يسير من «طلب تغيير وكيل» بسبب مكتوب، لا من التسجيل.'); throw bad('هذه الشاحنة مسجَّلة بالفعل على حسابك باللوحة نفسها (' + dup.code + ').'); } }
    if (op) { const r = L.resolveOwnerParty({ agentCode: a.code, phone: op, name: String(x.owner_name || '').trim(), user: u.username, bad }); supplier = r.code; ownerName = r.name; }
    const data = { head_plate: hp, type: ty, supplier, body_type: bodyType, agent: a.code }; if (op) { data.owner_phone = require('./identity').phoneKey(op); data.owner_name = ownerName; } for (const k of ['brand', 'model', 'year', 'tons', 'head_exp', 'insurance_exp', 'notes']) if (x[k] !== undefined && String(x[k]).trim() !== '') data[k] = x[k];
    const { out } = prepare('trucks', data, actor, null, { source: 'تطبيق' });
    const code = D.insert('trucks', out, u.username);
    // الوكيل يُحدَّد مرة واحدة وقت الإنشاء، لا هنا
    if (op) D.db.prepare('UPDATE trucks SET owner_phone=?, owner_name=? WHERE code=?').run(require('./identity').phoneKey(op), ownerName, code);
    return send(res, 200, { code }), true;
  }
  if (p1 === 'car-account' || p1 === 'car-entries') return carRoutes(ctx);
  return false;
}

// ---------- سحب تعيين لا يزال منتظرًا تأكيد الوكيل (المالك صاحب المركبة فقط) ----------
// المركبة التي لها وكيل مفعّل لا تُسحب من هنا: إزالة وكيل مفعّل تسير بطلب تغيير وكيل بسبب.
function withdrawAssign({ partyCode, id, bad, nf }) {
  const r = D.db.prepare('SELECT * FROM truck_agents WHERE id=? AND party=?').get(+id, partyCode);
  if (!r) throw nf('التعيين غير موجود');
  if (r.status === 'active') throw bad('هذه الشاحنة معيَّنة لوكيل ومفعَّلة. وسحب التعيين للطلبات التي ما زالت في انتظار التأكيد فقط — ولإزالة وكيل مفعَّل استخدم طلب تغيير الوكيل بسبب.');
  if (r.status !== 'pending') throw bad('هذا التعيين لا ينتظر تأكيدًا. وقد اتُّخذ عليه إجراء من قبل.');
  require('./states').assertMove('truck_agents', r.status, 'ended', 'owner', bad);
  if (!D.db.prepare("UPDATE truck_agents SET status='ended', decided_at=? WHERE id=? AND status='pending'").run(D.now(), r.id).changes) throw bad('هذا التعيين لا ينتظر تأكيدًا. وقد اتُّخذ عليه إجراء من قبل.');
  D.audit(partyCode, 'truck_agent_withdraw', 'trucks', r.truck, { agent: r.agent, assignment: r.id });
  const plate = (D.getRow('trucks', r.truck) || {}).head_plate || r.truck;
  const NT = require('./notify'); NT.safe(() => { const ids = D.db.prepare("SELECT id FROM users WHERE role='agent' AND active=1 AND party=?").all(r.agent).map(x => x.id); if (ids.length) NT.notify(ids, { title: 'المالك سحب طلب إدارة عربية', body: `المالك سحب طلب إدارة المركبة ${plate}. لا شيء مطلوب منك.`, url: '/', tag: 'ta-' + r.id , type: 'trucks', url: '/agent/#/trucks'}); });
  return { ok: true, id: r.id, status: 'ended' };
}

// ---------- المالك (حساب البوابة) ----------
const PORTAL_CLAIM = ['agent-links', 'agent-invites', 'truck-agents', 'truck-requests', 'agent-changes', 'agent-prices', 'car-account', 'car-entries'];
function portalClaims(p) {
  if (p[0] !== 'portal') return false;
  if (PORTAL_CLAIM.includes(p[1])) return true;
  if (p[1] === 'trucks' && p[2] && (p[3] === 'agent' || p[3] === 'agent-change')) return true;
  if (p[1] === 'shipments' && p[2] && p[3] === 'agent-price') return true;
  return false;
}
async function portalRoutes(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  const o = myOwner(u); if (!o) throw forbid('هذه الشاشة لحسابات الموردين والملّاك فقط');
  const b = async (limit) => { try { return (await readBody(req, limit || 20000)) || {}; } catch (e) { return {}; } };
  const p1 = p[1];
  if (p1 === 'agent-links') {
    if (method === 'GET' && !p[2]) return send(res, 200, { links: L.listFor('owner', o.code) }), true;
    if (method === 'POST' && p[2] && p[3]) return send(res, 200, L.act({ side: 'owner', code: o.code, id: p[2], action: p[3], bad, nf })), true;
  }
  if (p1 === 'agent-invites' && method === 'POST') { const x = await b(); return send(res, 200, L.invite({ side: 'owner', partyCode: o.code, target: x.agent || x.target, note: x.note, bad })), true; }
  if (p1 === 'truck-agents' && method === 'GET') return send(res, 200, { assignments: L.truckAgentsFor('owner', o.code) }), true;
  if (p1 === 'truck-agents' && method === 'POST' && p[2] && p[3] === 'cancel') return send(res, 200, withdrawAssign({ partyCode: o.code, id: p[2], bad, nf })), true;
  if (p1 === 'trucks' && method === 'POST' && p[2] && p[3] === 'agent') { const x = await b(); return send(res, 200, L.assignAgent({ partyCode: o.code, truck: p[2], agentCode: x.agent, bad, nf })), true; }
  if (p1 === 'trucks' && method === 'POST' && p[2] && p[3] === 'agent-change') { const x = await b(); return send(res, 200, L.requestChange({ partyCode: o.code, truck: p[2], toAgent: x.to_agent, reason: x.reason, bad, nf })), true; }
  if (p1 === 'truck-requests') {
    if (method === 'GET' && !p[2]) return send(res, 200, { requests: L.truckRequestsFor('owner', o.code) }), true;
    if (method === 'POST' && p[2] && p[3]) { const x = await b(); return send(res, 200, L.truckRequestDecide({ partyCode: o.code, id: p[2], action: p[3], reason: x.reason, bad, nf, create: (d) => { const actor = { role: 'data', username: u.username, name: u.name }; const { out } = ctx.prepare('trucks', Object.assign({}, d, { supplier: o.code }), actor, null, { source: 'تطبيق' }); return D.insert('trucks', out, u.username); } })), true; }
  }
  if (p1 === 'agent-changes') {
    if (method === 'GET' && !p[2]) return send(res, 200, { changes: L.changesFor('owner', o.code) }), true;
    if (method === 'POST' && p[2] && p[3] === 'cancel') return send(res, 200, L.ownerCancel({ partyCode: o.code, id: p[2], bad, nf })), true;
  }
  if (p1 === 'agent-prices' && method === 'GET') return send(res, 200, { prices: L.marginsFor('owner', o.code) }), true;
  if (p1 === 'shipments' && method === 'POST' && p[2] && p[3] === 'agent-price' && p[4]) { const x = await b(); return send(res, 200, L.ownerDecide({ partyCode: o.code, op: p[2], action: p[4], reason: x.reason, bad, nf })), true; }
  if (p1 === 'car-account' || p1 === 'car-entries') return carRoutes(ctx);
  return false;
}

// ---------- حساب العربية (مالك / وكيل) ----------
async function carRoutes(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  const s = carSide(u); if (!s) throw forbid('حساب العربية للمالك والوكيل بس');
  if (s.side === 'owner' && !myOwner(u)) throw forbid('حساب العربية للمالك والوكيل بس');
  const q = url.searchParams; const from = q.get('from') || null, to = q.get('to') || null, truck = q.get('truck') || null;
  // UJ-AGENT-10: فلتر مستقل لكل مجموعة — own (عربياتي) / managed (عربيات الغير)
  const group = ['own', 'managed'].includes(String(q.get('group') || '')) ? String(q.get('group')) : null;
  if (p[1] === 'car-account' && method === 'GET') return send(res, 200, CA.summary({ side: s.side, code: s.code, truck, from, to, group })), true;
  if (p[1] === 'car-entries') {
    if (method === 'GET' && !p[2]) {
      // قرار محمد (٢٠ ديسمبر): المراجع بيشوف أرقام مجمعة ونقلة بعينها — مش كشف بكل سطر
      if (OT.isReviewerOnly(u)) {
        const sum = CA.summary({ side: s.side, code: s.code, truck, from, to, group });
        return send(res, 200, { aggregated: true, role: 'reviewer', trucks: (sum.trucks || []).map((x) => ({ truck: x.truck, plate: x.plate, group: x.group, group_label: x.group_label, income: x.income.total, expenses: x.expenses.total, profit: x.profit, defects_unpriced: x.expenses.defects_unpriced })), total: sum.total, groups: sum.groups, note: 'يرى المراجع الأرقام المجمعة لكل سيارة. وتفاصيل نقلة بعينها من شاشة النقلة.' }), true;
      }
      return send(res, 200, { entries: CA.list({ side: s.side, code: s.code, truck, from, to, group }) || [] }), true;
    }
    if (method === 'POST' && !p[2]) {
      const b = await readBody(req);
      // 2026-12-15: نفس client_event_id (أو Idempotency-Key) = نفس القيد، لا قيد مكرر من إعادة المحاولة
      const IDM = require('./idem'); const _ik = IDM.keyOf(req) || String((b && b.client_event_id) || '').trim().slice(0, 120); const _prv = IDM.prior(u.id, 'car-entries', _ik);
      if (_prv) return send(res, 200, IDM.replay(_prv)), true;
      OT.needAccount(u, orgCtx(s.code), 'accountant');   // UJ-ORG-21: مفيش قيد من غير صلاحية محاسب
      const _out = CA.add({ side: s.side, code: s.code, body: b, bad, nf }); IDM.save(u.id, 'car-entries', _ik, _out);
      OT.log({ party: s.code, u, action: 'car_entry', ref_type: 'trucks', ref_code: (b && b.truck) || null, detail: { kind: b && b.kind, category: b && b.category, amount: b && b.amount } });   // UJ-ORG-22
      return send(res, 200, _out), true;
    }
    if (method === 'POST' && p[2] && p[3] === 'void') { const b = await readBody(req); OT.needAccount(u, orgCtx(s.code), 'accountant'); const _v = CA.voidEntry({ side: s.side, code: s.code, id: p[2], reason: b.reason, bad, nf }); OT.log({ party: s.code, u, action: 'car_entry_void', ref_type: 'trucks', ref_code: null, detail: { id: p[2], reason: b.reason } }); return send(res, 200, _v), true; }
  }
  throw nf();
}

// ---------- دفعات الإصلاح (سجل صيانة لكل عربية على حساب المالك أو الوكيل) ----------
const REP_STATUS = ['غير مدفوع', 'مدفوع جزئياً', 'مدفوع'];
const r2v = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
async function repairRoutes(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, nf, forbid } = ctx;
  const s = carSide(u); if (!s || (s.side === 'owner' && !myOwner(u))) throw forbid('دفعات الإصلاح للمالك والوكيل بس');
  const c = K.computeAll();
  const plateOf = (code) => { const t = c.maps.trk.get(code) || D.getRow('trucks', code) || {}; return t.head_plate || ''; };
  const mine = new Set(CA.trucksOf(s.side, s.code).map(t => t.code));
  const truck = url.searchParams.get('truck') || null;
  const view = (r) => ({ id: r.id, truck: r.truck, plate: plateOf(r.truck), date: r.date, workshop: r.workshop, description: r.description || '', amount: r.amount, status: r.status, breakdown_id: r.breakdown_id || null });
  if (method === 'GET') {
    const grp = ['own', 'managed'].includes(String(url.searchParams.get('group') || '')) ? String(url.searchParams.get('group')) : null;   // UJ-AGENT-10
    const rows = D.db.prepare('SELECT * FROM repair_payments WHERE void=0 ORDER BY date DESC, id DESC LIMIT 800').all().filter(r => mine.has(r.truck) && (!truck || r.truck === truck) && (!grp || CA.groupOf(s.side, s.code, r.truck) === grp));
    return send(res, 200, { payments: rows.map((r) => Object.assign(view(r), { group: CA.groupOf(s.side, s.code, r.truck), group_label: CA.GROUP_LABEL[CA.groupOf(s.side, s.code, r.truck)] })), statuses: REP_STATUS, groups: CA.GROUP_LABEL, note: 'دفعات الصيانة التي سجّلتها على شاحناتك. وديزل لا تراها.' }), true;
  }
  if (method === 'POST' && !p[2]) {
    OT.needAccount(u, orgCtx(s.code), 'accountant');   // UJ-ORG-21
    const b = await readBody(req, 20000);
    const t = String(b.truck || '').trim(); if (!mine.has(t)) throw nf('هذه المركبة ليست على حسابك');
    // UJ-TRUCK-18: دفعة الصيانة ممنوعة على عربيات الغير للوكيل — بتتحسب على عربيته هو بس
    if (s.side === 'agent' && CA.groupOf('agent', s.code, t) === 'managed') throw forbid('دفعة الصيانة على عربيات الغير ممنوعة للوكيل — العربية دي بتاعة مالك تاني. سجّلها صاحبها من حسابه.');
    const workshop = String(b.workshop || '').trim().slice(0, 120); if (workshop.length < 2) throw bad('اكتب اسم الورشة');
    const description = String(b.description || '').trim().slice(0, 300);
    const amount = +b.amount; if (!(amount > 0 && amount < 1e9)) throw bad('المبلغ لازم يكون أكبر من صفر');
    const status = REP_STATUS.includes(String(b.status || '')) ? String(b.status) : 'غير مدفوع';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || '')) ? String(b.date) : K.todayISO();
    const last = D.db.prepare('SELECT COUNT(*) n FROM repair_payments WHERE by_code=? AND created_at>?').get(s.code, new Date(Date.now() - 3600000).toISOString()).n;
    if (last > 300) throw bad('دفعات كتير في ساعة. استنى شوية.');
    // ربط اختياري بعطل مسجّل على نفس العربية — الربط بيمنع تحسيب نفس الفلوس مرتين
    let breakdown_id = null;
    if (b.breakdown_id) {
      const d = D.db.prepare('SELECT id FROM truck_defects WHERE id=? AND truck=? AND void=0').get(+b.breakdown_id, t);
      if (!d) throw bad('العطل ليس على هذه السيارة');
      breakdown_id = d.id;
    }
    const id = Number(D.db.prepare('INSERT INTO repair_payments(truck,date,workshop,description,amount,status,by_kind,by_code,created_at,breakdown_id) VALUES(?,?,?,?,?,?,?,?,?,?)').run(t, date, workshop, description || null, r2v(amount), status, s.side, s.code, D.now(), breakdown_id).lastInsertRowid);
    D.audit(s.code, 'repair_payment', 'trucks', t, { id, amount: r2v(amount), status });
    OT.log({ party: s.code, u, action: 'repair_payment', ref_type: 'trucks', ref_code: t, detail: { id, amount: r2v(amount), workshop } });   // UJ-ORG-22
    return send(res, 200, { id, payment: view(D.db.prepare('SELECT * FROM repair_payments WHERE id=?').get(id)) }), true;
  }
  throw nf();
}

// ---------- سجل الأعطال (UJ-TRUCK-17): المالك والوكيل على عربياتهم ----------
async function defectRoutes(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  const s = carSide(u); if (!s || (s.side === 'owner' && !myOwner(u))) throw forbid('سجل الأعطال للمالك والوكيل بس');
  const truck = url.searchParams.get('truck') || null;
  const status = url.searchParams.get('status') || null;
  if (method === 'GET' && !p[2]) {
    const rows = TD.list({ side: s.side, code: s.code, truck, status });
    if (rows === null) throw nf('هذه المركبة ليست على حسابك');
    const grp = ['own', 'managed'].includes(String(url.searchParams.get('group') || '')) ? String(url.searchParams.get('group')) : null;
    const list = grp ? rows.filter((r) => CA.groupOf(s.side, s.code, r.truck) === grp) : rows;
    return send(res, 200, { defects: list.map((r) => Object.assign({}, r, { group: CA.groupOf(s.side, s.code, r.truck), group_label: CA.GROUP_LABEL[CA.groupOf(s.side, s.code, r.truck)] })), statuses: TD.STATUS, kinds: TD.KINDS, groups: CA.GROUP_LABEL, note: 'سجل أعطال عربياتك. ديزل ما بتشوفوش.' }), true;
  }
  if (method === 'POST' && !p[2]) { const b = await readBody(req, 20000); return send(res, 200, TD.add({ side: s.side, code: s.code, body: b, bad, nf })), true; }
  if ((method === 'PUT' || method === 'POST') && p[2] && !p[3]) { const b = await readBody(req, 20000); return send(res, 200, TD.update({ side: s.side, code: s.code, id: p[2], body: b, bad, nf })), true; }
  if (method === 'POST' && p[2] && p[3] === 'void') { const b = await readBody(req, 20000); return send(res, 200, TD.voidDefect({ side: s.side, code: s.code, id: p[2], reason: b.reason, bad, nf })), true; }
  throw nf();
}

// ---------- الإدارة: قرار طلب تغيير الوكيل (links.adminDecide) ----------
function adminChangeRoutes(ctx) {
  const { res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  const isStaff = require('./password').isStaffRole(u.role); if (!isStaff) throw forbid('هذه الشاشة للموظفين فقط');
  // staff/agent-changes/:id/:action أو agent-changes/:id/:action
  const at = (p[0] === 'staff' ? 2 : 1);
  if (method === 'GET' && !p[at]) return send(res, 200, { changes: L.changesFor('admin') }), true;
  if (method === 'POST' && p[at] && p[at + 1]) {
    const why = (async () => { try { return (await readBody(ctx.req, 20000)) || {}; } catch (e) { return {}; } })();
    return why.then((x) => { send(res, 200, L.adminDecide({ by: u.username, id: p[at], action: p[at + 1], reason: x.reason, bad, nf })); return true; });
  }
  throw nf();
}

// trackingView: نقي وقابل للاختبار — بياخد computeAll + أكواد عربيات الوكيل.
const _trkCache = new Map(); const TRK_TTL_MS = 12000;   // كاش مسارات التتبع (أمر main ٣٠ ديسمبر)
const TRACK_STATE_LABEL = { live: { ar: 'مباشر', en: 'Live' }, stale: { ar: 'إشارة قديمة', en: 'Stale' }, no_signal: { ar: 'مفيش إشارة', en: 'No signal' } };
function trackingView(c, codes) {
  const TR = require('./track'); const ACT = TR.ACTIVE || []; const set = new Set((codes || []).map(String));
  const ops = ((c && c.R && c.R.operations) || []).filter(o => set.has(String(o.truck || '')) && ACT.includes(String(o.status || '')));
  const items = []; const counts = { live: 0, stale: 0, no_signal: 0 };
  for (const o of ops) {
    let lv = null; try { lv = TR.live(o.code, true); } catch (e) { lv = null; }
    const st = !lv ? 'no_signal' : (lv.state === 'live' ? 'live' : 'stale');
    counts[st] = (counts[st] || 0) + 1;
    const t = (c.maps && c.maps.trk && c.maps.trk.get(String(o.truck))) || {};
    const it = { op_code: o.code, truck: o.truck || null, plate: t.head_plate || null, driver: o.driver || null, status: o.status || null, state: st, state_label: TRACK_STATE_LABEL[st] };
    if (lv) { it.lat = lv.lat; it.lng = lv.lng; it.at = lv.at; it.age_min = lv.age_min; }
    items.push(it);
  }
  return { counts, total: items.length, items };
}
async function route(ctx) {
  const { p, u } = ctx; if (!u) return false;
  ensureTables();
  //   2026-12-15 (عطل حقيقي): كان الشرط role='agent' فقط — فوكيل حسابه طرف «مورد» (role=portal) كان يأخذ 403/404 على كل مسارات الوكيل
  const _isAgentAcct = (() => { if (u.role === 'agent') return true; if (u.role !== 'portal') return false; try { return !!D.db.prepare('SELECT 1 AS x FROM agents WHERE own_party=? OR code=? OR user_id=? LIMIT 1').get(String(u.party || ''), String(u.party || ''), u.id); } catch (e) { return false; } })();
  if (p[0] === 'agent' && _isAgentAcct && AGENT_CLAIM.includes(p[1])) return agentRoutes(ctx);
  if (portalClaims(p) && u.role === 'portal') return portalRoutes(ctx);
  if (p[0] === 'driver' && (p[1] === 'car-account' || p[1] === 'car-entries')) return carRoutes(ctx);
  if ((p[0] === 'driver' || p[0] === 'agent' || p[0] === 'portal') && p[1] === 'repair-payments') return repairRoutes(ctx);
  if ((p[0] === 'agent' || p[0] === 'portal') && p[1] === 'truck-defects') return defectRoutes(ctx);
  // UJ-MGR-1/2/6/8: شاشة المدير وتقاريره ومتابعة فريقه وتفويضه — الراوت بيتنادى من هنا
  // لأن server.js بيتحكم في سلسلة الموديولات (ومش من ملفاتي)، والـctx كامل عندنا.
  if (p[0] === 'manager') return require('./mgrdesk').route(ctx);
  if (p[0] === 'cand-rules') return require('./candrules').route(ctx);
  if (p[0] === 'agent-acq') return require('./agentacq').route(ctx);   // UJ-AQA-4/5/6: أول نقلة · إثبات الوكيل · الاستمرارية
  if (p[0] === 'driver-req') return require('./drvreq').route(ctx);   // UJ-DRV-7/3/8: طلب السواق — الحالة والصلاحية · العرض · الإلغاء وفك الربط
  if (p[0] === 'owner-inc') return require('./ownerinc').route(ctx);   // UJ-AQO-3: حوافز الملاك
  if (p[0] === 'acq-cost') return require('./acqcost').route(ctx);     // UJ-AQC-6: تكلفة اكتساب العميل
  if (p[0] === 'owner-refresh') return require('./ownerrefresh').route(ctx);   // UJ-OWNER-13-5: تحديث بيانات المالك كل ٦ شهور أو عند تغيير الحالة
  if (p[0] === 'truck-photos') return require('./truckphotos').route(ctx);     // UJ-AQO-7: صور العربية بالزوايا والناقص   // UJ-AQH-8/8.1/8.2/8.3: شروط قبول المرشح
  if (p[0] === 'agent-changes' || (p[0] === 'staff' && p[1] === 'agent-changes')) return adminChangeRoutes(ctx);
  return false;
}

module.exports = { route, ensureTables, fleetView, quotesView, trackingView };
