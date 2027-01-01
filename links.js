'use strict';
// الدعوات بين الوكيل والمالك (أو المورد): أي طرف يبعت دعوة برقم موبايل التاني، والتاني يقبل أو يرفض.
// العلاقة ما بتتفعّل غير بعد القبول. المالك يشوف حساباته هو بس، ومفيش بيانات مالية بتتبادل هنا (دي في الخطوات الجاية).
const D = require('./db'); const ID = require('./identity'); const AG = require('./agent'); const S = require('./states');

const ST = { pending: 'بانتظار الرد', active: 'مفعّلة', rejected: 'مرفوضة', ended: 'منتهية' };
const SUP_TYPES = ['مورد', 'مالك فرد', 'ورثة', 'قاصر', 'جهة'];
const MAX_PENDING = 20;
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const GENERIC = 'لا حساب معتمد بهذه البيانات. اطلب منه التسجيل على ديزل أولًا، أو راجع الرقم.';

const partyByPhone = (phone) => { const k = ID.phoneKey(phone); if (!k) return null; return D.db.prepare('SELECT * FROM parties WHERE 1=1' + D.noTest('parties')).all().find(x => SUP_TYPES.includes(x.type) && x.phone && ID.phoneKey(x.phone) === k && (!x.approval || x.approval === 'معتمد') && x.status !== 'غير نشط') || null; };
const agentByKey = (v) => { const t = clip(v, 40); if (!t) return null; const up = t.toUpperCase(); const k = ID.phoneKey(t);
  return D.db.prepare('SELECT * FROM agents').all().find(a => a.status === 'نشط' && (a.code === up || (k && a.phone && ID.phoneKey(a.phone) === k))) || null; };

// side: 'agent' | 'owner' (مين بيشوف). كل طرف يشوف اسم التاني بس.
const rowView = (r, side) => {
  // 2026-12-15: كان بيفلتر agents بعمود parties.is_test → 500 على /api/agent/links
  const ag = D.db.prepare('SELECT code,name FROM agents WHERE 1=1' + D.noTest('agents') + ' AND code=?').get(r.agent);
  const pa = D.db.prepare('SELECT code,name FROM parties WHERE code=?').get(r.party);
  const other = side === 'agent' ? pa : ag;
  return { id: r.id, status: r.status, status_label: ST[r.status] || r.status, other_name: other ? require('./notifytext').cleanName(other.name || '') : '', other_code: other ? other.code : '', initiated_by: r.initiated_by, mine: r.initiated_by === side, note: r.note || '', created_at: r.created_at, decided_at: r.decided_at || null, can_decide: r.status === 'pending' && r.initiated_by !== side, can_end: r.status === 'active' };
};

// 2026-12-15 (قرار main): العلاقة بالوكيل تُقرأ من جداول الربط، لا من العمود النصي.
// trucks.agent و drivers.agent فيهم أسماء أشخاص — أي مقارنة بكود وكيل عليهم عمرها ما تنجح.
// الجدولان ليسا بنفس لغة الحالة: truck_agent_links عربي · truck_agents إنجليزي
const AGENT_LINK_ST = ['نشط', 'مطلوب', 'active', 'pending'];
// 2026-12-15: فيه جدولين للربط — truck_agent_links (من مسار الربط) و truck_agents (من مسار تعيين الوكيل على الشاحنة).
// قراءة واحد بس بتخفّي عربيات مقبولة فعلاً، فبنقرا الاتنين.
function agentTruckSet(agentCode) {
  const out = new Set(); const c = String(agentCode || '').trim();
  if (!c) return out;
  try { for (const r of D.db.prepare('SELECT truck,status FROM truck_agent_links WHERE agent_party=?').all(c)) { if (AGENT_LINK_ST.includes(String(r.status || ''))) out.add(String(r.truck)); } } catch (e) {}
  try { for (const r of D.db.prepare('SELECT truck,status FROM truck_agents WHERE agent=?').all(c)) { if (AGENT_LINK_ST.includes(String(r.status || ''))) out.add(String(r.truck)); } } catch (e) {}
  return out;
}
function agentPartySet(agentCode) {
  const out = new Set(); const trucks = agentTruckSet(agentCode);
  for (const code of trucks) {
    try { const t = D.db.prepare('SELECT supplier,owner1,owner2 FROM trucks WHERE code=?').get(String(code)); if (!t) continue; for (const x of [t.supplier, t.owner1, t.owner2]) if (x) out.add(String(x)); } catch (e) {}
  }
  return out;
}
function agentDriverSet(agentCode) {
  const out = new Set(); const trucks = agentTruckSet(agentCode);
  for (const code of trucks) {
    try { for (const r of D.db.prepare("SELECT driver FROM driver_links WHERE truck=? AND status='active'").all(String(code))) { if (r.driver) out.add(String(r.driver)); } } catch (e) {}
  }
  return out;
}

const listFor = (side, code) => D.db.prepare(`SELECT * FROM agent_owner_links WHERE ${side === 'agent' ? 'agent' : 'party'}=? ORDER BY id DESC LIMIT 200`).all(code).map(r => rowView(r, side));

// side: 'agent' (الوكيل بيدعو مالك بالموبايل) أو 'owner' (المالك بيدعو وكيل بالموبايل أو الكود)
function invite({ side, agentCode, partyCode, target, note, bad }) {
  let ag, pa;
  if (side === 'agent') { ag = AG.activeAgent(agentCode); pa = partyByPhone(target); } else { pa = D.getRow('parties', partyCode); ag = agentByKey(target); }
  if (!ag || !pa || !SUP_TYPES.includes(pa.type)) throw bad(GENERIC);
  const dup = D.db.prepare("SELECT 1 FROM agent_owner_links WHERE agent=? AND party=? AND status IN ('pending','active')").get(ag.code, pa.code); if (dup) throw bad('فيه دعوة أو علاقة قائمة بالفعل بينكم.');
  const mine = D.db.prepare("SELECT COUNT(*) n FROM agent_owner_links WHERE status='pending' AND initiated_by=? AND " + (side === 'agent' ? 'agent' : 'party') + '=?').get(side, side === 'agent' ? ag.code : pa.code).n; if (mine >= MAX_PENDING) throw bad('عندك دعوات كتير مستنية رد.');
  const id = D.db.prepare('INSERT INTO agent_owner_links(agent,party,initiated_by,status,note,created_at) VALUES(?,?,?,?,?,?)').run(ag.code, pa.code, side, 'pending', clip(note, 200) || null, D.now()).lastInsertRowid;
  D.audit(side === 'agent' ? ag.code : pa.code, 'link_invite', 'agent_owner_links', String(id), { agent: ag.code, party: pa.code });
  notifyOther(side, ag, pa, 'دعوة جديدة', side === 'agent' ? `الوكيل ${ag.name} بيدعوك للتعامل معاه. ادخل على حسابك وردّ.` : `${pa.name} بيدعوك للتعامل معاه. ادخل على حسابك وردّ.`);
  return { id };
}
function notifyOther(side, ag, pa, title, body) {
  const NT = require('./notify');
  NT.safe(() => { const ids = side === 'agent' ? NT.party(pa.code) : D.db.prepare("SELECT id FROM users WHERE role='agent' AND active=1 AND party=?").all(ag.code).map(r => r.id); if (ids.length) NT.notify(ids, { title, body, url: '/', tag: 'link-' + ag.code + '-' + pa.code + '-' + Date.now() }); });
}
// الرد (قبول/رفض بس للطرف التاني) أو الإنهاء (أي طرف في علاقة مفعّلة)
function act({ side, code, id, action, bad, nf }) {
  const r = D.db.prepare('SELECT * FROM agent_owner_links WHERE id=?').get(+id); if (!r || (side === 'agent' ? r.agent : r.party) !== code) throw nf('الدعوة غير موجودة');
  const now = D.now(); const upd = (st) => D.db.prepare('UPDATE agent_owner_links SET status=?, decided_at=?, decided_by=? WHERE id=? AND status=?').run(st, now, side, r.id, r.status).changes;
  if (action === 'accept' || action === 'reject') {
    if (r.status !== 'pending') throw bad('تم الرد على الدعوة من قبل.'); if (r.initiated_by === side) throw bad('هذه الدعوة أنت من أرسلها. والطرف الآخر هو من يرد.'); S.assertMove('agent_owner_links', r.status, action === 'accept' ? 'active' : 'rejected', undefined, bad);
    if (!upd(action === 'accept' ? 'active' : 'rejected')) throw bad('تم الرد على الدعوة من قبل.');
  } else if (action === 'end') { if (r.status !== 'active') throw bad('العلاقة غير مفعّلة.'); S.assertMove('agent_owner_links', r.status, 'ended', undefined, bad); if (!upd('ended')) throw bad('العلاقة غير مفعّلة.'); endPairAssignments(r.agent, r.party); }
  else throw nf();
  const ag = D.db.prepare('SELECT * FROM agents WHERE code=?').get(r.agent), pa = D.getRow('parties', r.party);
  D.audit(code, 'link_' + action, 'agent_owner_links', String(r.id), { agent: r.agent, party: r.party });
  if (ag && pa) notifyOther(side, ag, pa, action === 'accept' ? 'تم قبول الدعوة' : action === 'reject' ? 'تم رفض الدعوة' : 'انتهت العلاقة', `${side === 'agent' ? ag.name : pa.name} ${action === 'accept' ? 'قبل دعوتك' : action === 'reject' ? 'رفض دعوتك' : 'أنهى التعامل معاك'}.`);
  return { ok: true };
}
// 2026-12-18 (بند «ربط المالك بالوكيل» — قرار main): إنهاء العلاقة لازم يقفل تعيينات العربيات كمان.
// قبل كده act('end') كان بيغيّر agent_owner_links بس، والوكيل يفضل ماسك عربيات مالك أنهى العلاقة،
// وده كان بيوصل لصلاحية فعلية من external.js / caracct.js / truckmanagers.js / agent.js.
function endPairAssignments(agentCode, partyCode) {
  const now = D.now();
  const owned = new Set();
  try { D.db.prepare('SELECT code FROM trucks WHERE owner1=? OR owner2=? OR supplier=?').all(partyCode, partyCode, partyCode).forEach(r => { if (r && r.code) owned.add(String(r.code)); }); } catch (e) {}
  try { D.db.prepare("SELECT truck FROM truck_owner_links WHERE owner_party=? AND status='نشط'").all(partyCode).forEach(r => { if (r && r.truck) owned.add(String(r.truck)); }); } catch (e) {}
  D.tx(() => {
    try { D.db.prepare("UPDATE truck_agents SET status='ended', decided_at=? WHERE agent=? AND party=? AND status IN ('pending','active')").run(now, agentCode, partyCode); } catch (e) { try { console.error('links:endPairAssignments:truck_agents', String((e && e.message) || e).slice(0, 140)); } catch (_) {} }
    for (const tk of owned) {
      try { D.db.prepare("UPDATE truck_agent_links SET status='منتهي', ended_at=?, end_reason=? WHERE truck=? AND agent_party=? AND status IN ('نشط','مطلوب','active','pending')").run(now, 'انتهاء علاقة الوكيل بالمالك', tk, agentCode); } catch (e) { try { console.error('links:endPairAssignments:truck_agent_links', String((e && e.message) || e).slice(0, 140)); } catch (_) {} }
    }
  });
  D.audit(agentCode, 'link_end_assignments', 'truck_agents', agentCode, { party: partyCode, trucks: [...owned] });
}
// علاقة مفعّلة بين وكيل ومالك (للخطوات الجاية: السعر وتغيير الوكيل والتتبع)
const isLinked = (agent, party) => !!D.db.prepare("SELECT 1 FROM agent_owner_links WHERE agent=? AND party=? AND status='active'").get(agent, party);

module.exports = { invite, act, listFor, isLinked, ST, agentTruckSet, agentPartySet, agentDriverSet };

// ---------- تعيين وكيل لكل عربية (خطوة B1) ----------
// المالك يعيّن لكل عربية وكيل واحد من وكلائه المفعّلين، والوكيل يأكّد. تغيير الوكيل بعد التأكيد بمسار طلب التغيير (خطوة C).
const TA = { pending: 'بانتظار تأكيد الوكيل', active: 'مفعّل', rejected: 'مرفوض', ended: 'منتهي' };
const partyPhoneKey = (code) => { const p = D.getRow('parties', code); return p && p.phone ? ID.phoneKey(p.phone) : ''; };
// 2026-12-15 (قرار محمد): الملكية بقت من مصدر واحد — linking.ownsTruck (العمود + جدول روابط الملاك)
const truckOwns = (t, party) => { if (!t) return false; if (t.supplier === party) return true; if (require('./linking').ownsTruck(t.code, party)) return true; return !!(t.owner_phone && partyPhoneKey(party) && ID.phoneKey(t.owner_phone) === partyPhoneKey(party)); };
function resolveOwnerParty({ agentCode, phone, name, user, bad }) {
  const k = ID.phoneKey(phone); if (!k) throw bad('اكتب رقم موبايل المالك صح');
  const mine = ownParty(agentCode);
  const rows = D.db.prepare('SELECT * FROM parties WHERE 1=1' + D.noTest('parties')).all().filter(p => SUP_TYPES.includes(p.type) && p.phone && ID.phoneKey(p.phone) === k);
  const hit = rows.find(p => p.code === mine || isLinked(agentCode, p.code));
  if (hit) return { code: hit.code, name: hit.name || name || phone };
  const code = D.insert('parties', { type: 'مالك فرد', name: name || `مالك ${phone}`, phone, status: 'نشط', approval: 'بانتظار الموافقة', agent: agentCode, source: 'تطبيق', notes: `مالك سجّله الوكيل ${agentCode}` }, user || 'system');
  return { code, name: name || `مالك ${phone}` };
}
function checkOwnerOverwrite(truck, phone, bad) {
  const t = D.getRow('trucks', truck) || {}; const cur = t.supplier || t.owner1 || '';   // supplier الأول (OWNER-ONE-FIELD) const curKey = cur ? partyPhoneKey(cur) : ''; const newKey = phone ? ID.phoneKey(phone) : '';
  if (curKey && newKey && curKey !== newKey) throw bad('هذه العربية مسجلة على مالك آخر، ولا يمكن تغيير المالك من هنا.');
  return true;
}
function assignAgent({ partyCode, truck, agentCode, bad, nf }) {
  const t = D.getRow('trucks', truck); if (!truckOwns(t, partyCode)) throw nf('العربية غير موجودة');
  if (t.approval && t.approval !== 'معتمد') throw bad('العربية غير معتمدة من الإدارة بعد.');
  const ag = AG.activeAgent(agentCode); if (!ag || !isLinked(ag.code, partyCode)) throw bad('هذا الوكيل غير مربوط بحسابك. أرسل له دعوة وانتظر القبول أولًا.');
  const cur = D.db.prepare("SELECT * FROM truck_agents WHERE truck=? AND status IN ('pending','active')").get(truck);
  if (cur && cur.status === 'active') throw bad('العربية لها وكيل بالفعل. تغيير الوكيل بيتم بطلب تغيير بسبب.');
  if (cur) throw bad('يوجد تعيين بانتظار تأكيد الوكيل بالفعل.');
  const id = D.db.prepare('INSERT INTO truck_agents(truck,agent,party,status,created_at) VALUES(?,?,?,?,?)').run(truck, ag.code, partyCode, 'pending', D.now()).lastInsertRowid;
  D.audit(partyCode, 'truck_agent_assign', 'trucks', truck, { agent: ag.code });
  const NT = require('./notify'); NT.safe(() => { const ids = D.db.prepare("SELECT id FROM users WHERE role='agent' AND active=1 AND party=?").all(ag.code).map(r => r.id); if (ids.length) NT.notify(ids, { title: 'طلب إدارة عربية', body: `مالك بيطلب منك إدارة العربية ${t.head_plate || truck}. ادخل وردّ.`, url: '/', tag: 'ta-' + id , type: 'trucks', url: '/agent/#/trucks'}); });
  return { id };
}
function decideAssign({ agentCode, id, action, bad, nf }) {
  const r = D.db.prepare('SELECT * FROM truck_agents WHERE id=? AND agent=?').get(+id, agentCode); if (!r) throw nf('الطلب غير موجود');
  if (r.status !== 'pending') throw bad('تم الرد على الطلب من قبل.'); if (action !== 'accept' && action !== 'reject') throw nf();
  if (!isLinked(agentCode, r.party)) throw bad('العلاقة مع المالك غير مفعّلة.'); S.assertMove('truck_agents', r.status, action === 'accept' ? 'active' : 'rejected', undefined, bad);
  D.tx(() => {
    if (!D.db.prepare("UPDATE truck_agents SET status=?, decided_at=? WHERE id=? AND status='pending'").run(action === 'accept' ? 'active' : 'rejected', D.now(), r.id).changes) throw bad('تم الرد على الطلب من قبل.');
    // 2026-12-15: قبول الوكيل الجديد بعد تغيير معتمد (agent_changes approved) بيكمّل الجدولين و trucks.supplier في نفس المعاملة
    if (action === 'accept') {
      const ch = D.db.prepare("SELECT id FROM agent_changes WHERE truck=? AND to_agent=? AND status='approved' ORDER BY id DESC LIMIT 1").get(r.truck, agentCode);
      if (ch) {
        const _t = D.getRow('trucks', r.truck) || {};
        if (!D.db.prepare("SELECT 1 FROM truck_agent_links WHERE truck=? AND agent_party=? AND status IN ('نشط','active')").get(r.truck, agentCode)) D.db.prepare("INSERT INTO truck_agent_links(truck,agent_party,kind,status,requested_by_side,requested_by_user,requested_at,decided_by_user,decided_at,created_at,created_by,is_test) VALUES(?,?,?,'نشط','owner',?,?,?,?,?,?,?)").run(r.truck, agentCode, 'ملك غيره', r.party, D.now(), agentCode, D.now(), D.now(), agentCode, _t.is_test ? 1 : 0);
        D.update('trucks', r.truck, { supplier: agentCode }, agentCode);
      }
    }
  });
  D.audit(agentCode, 'truck_agent_' + action, 'trucks', r.truck, { party: r.party });
  const NT = require('./notify'); NT.safe(() => { const ids = NT.party(r.party); if (ids.length) NT.notify(ids, { title: action === 'accept' ? 'الوكيل أكّد' : 'الوكيل رفض', body: `الوكيل ${action === 'accept' ? 'أكّد إدارة' : 'رفض إدارة'} العربية ${r.truck}.`, url: '/', tag: 'ta-' + r.id , type: 'trucks', url: '/client/#/trucks'}); });
  return { ok: true };
}
const trucksView = (rows, side) => rows.map(r => { const t = D.getRow('trucks', r.truck) || {}; const ag = D.db.prepare('SELECT name FROM agents WHERE code=?').get(r.agent); const pa = D.getRow('parties', r.party);
  return { id: r.id, truck: r.truck, plate: t.head_plate || '', type: t.type || '', status: r.status, status_label: TA[r.status], other_name: side === 'agent' ? (pa ? pa.name : '') : (ag ? ag.name : ''), created_at: r.created_at, can_decide: side === 'agent' && r.status === 'pending' }; });
// 2026-12-17 (قرار محمد عبر main): صف واحد لكل عربية — الأحدث بالـid، والتاريخ كله يفضل في الجدول
const truckAgentsFor = (side, code) => {
  const rows = D.db.prepare(`SELECT * FROM truck_agents WHERE ${side === 'agent' ? 'agent' : 'party'}=? ORDER BY id DESC LIMIT 300`).all(code);
  const seen = new Set(); const one = [];
  for (const r of rows) { const k = String(r.truck); if (seen.has(k)) continue; seen.add(k); one.push(r); }
  return trucksView(one, side);
};
// عربيات وكيل (المفعّلة بس) — للتتبع والتسعير في الخطوات الجاية
// عربيات الوكيل الخاصة (باسمه) = العربيات التي على طرف المورد المربوط به (agents.own_party). غير العربيات التي يديرها لملّاك آخرين (truck_agents).
const ownParty = (agentCode) => { const a = D.db.prepare('SELECT own_party FROM agents WHERE code=?').get(agentCode); return a && a.own_party ? a.own_party : null; };
const ownTrucks = (agentCode) => { const p = ownParty(agentCode); if (!p) return []; return D.db.prepare('SELECT code FROM trucks WHERE 1=1' + D.noTest('trucks') + ' AND (supplier=? OR owner1=? OR owner2=?)').all(p, p, p).map(r => r.code); };
// الوكيل راجل السوق: لو عنده عربيات مسجّلة (خاصة أو بيديرها) يقدر يسعّر. بيشوف طلبات الأسعار على طرفه الخاص وعلى ملّاك عرباتهم تحت إدارته.
const quoteParties = (agentCode) => {
  if (!fleetOf(agentCode).length) return [];
  const own = ownParty(agentCode);
  const managed = [];
  for (const tk of managedTrucksOf(agentCode)) { try { for (const p of (require('./linking').ownersOfTruck(tk) || [])) { const pc = String(p || '').trim(); if (pc && isLinked(agentCode, pc)) managed.push(pc); } } catch (e) {} }
  return [...new Set([...(own ? [own] : []), ...managed])];
};
const fleetOf = (agentCode) => [...new Set([...ownTrucks(agentCode), ...agentTrucks(agentCode)])];
// 2026-12-15 (قرار محمد): عربيات الوكيل المفعّلة = اتحاد الجدولين — مصدر واحد لكل حساب فلوس أو صلاحية،
// لا العرض فقط. قراءة truck_agents وحدها تترك مركبات مربوطة من المسار الآخر خارج نطاق التسعير.
function managedTrucksOf(agentCode) {
  const out = new Set(); const c = String(agentCode || '').trim(); if (!c) return [];
  // 2026-12-18 (بند «ربط المالك بالوكيل»): كل قراءة للأسطول بتتحقق إن رابط المالك لسه مفعّل.
  // تعيين عربية لوكيل من غير علاقة مفعّلة ميظهرش في الأسطول ولا في التسعير ولا في صلاحية الوصول.
  try { for (const r of D.db.prepare("SELECT truck,party FROM truck_agents WHERE agent=? AND status='active' ORDER BY id DESC").all(c)) { if (r && r.truck && isLinked(c, r.party)) out.add(String(r.truck)); } } catch (e) {}
  try {
    for (const r of D.db.prepare("SELECT truck FROM truck_agent_links WHERE agent_party=? AND status IN ('نشط','active') ORDER BY id DESC").all(c)) {
      const tk = String(r.truck);
      let owners = []; try { owners = require('./linking').ownersOfTruck(tk) || []; } catch (e) { owners = []; }
      if (!owners.length) { const t = D.getRow('trucks', tk) || {}; if (t.supplier) owners = [String(t.supplier)]; }
      if (!owners.length || owners.some(o => isLinked(c, String(o)))) out.add(tk);
    }
  } catch (e) {}
  return [...out];
}
const agentTrucks = (agentCode) => managedTrucksOf(agentCode);
Object.assign(module.exports, { assignAgent, decideAssign, truckAgentsFor, agentTrucks, managedTrucksOf, ownParty, ownTrucks, fleetOf, quoteParties, resolveOwnerParty, checkOwnerOverwrite, partyPhoneKey });

// ---------- سعر الوكيل ونسبته (خطوة B2) ----------
// نسبة الوكيل ثابتة: افتراضية من الإعدادات (0 لحد ما تتحدد)، ولها سقف، وبتتغيّر على الرحلة الواحدة بقرار الإدارة بس.
// المالك يرى: سعر الرحلة، ونسبة الوكيل، وصافيه. وهو الذي يوافق أو يرفض (الرفض بسبب ويتنبّه له الأدمن، ولا يوقف الرحلة).
// السجل ده توضيح بين الوكيل والمالك، ما بيغيّرش في دفتر ديزل ولا في عمولتها.
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const OPST = { pending: 'بانتظار موافقة المالك', accepted: 'موافق', rejected: 'مرفوض' };
const marginCfg = () => { const S = D.getSettings(); const n = (v, d) => Number.isFinite(+v) && +v >= 0 ? +v : d; return { def: n(S.agent_margin_default_pct, 0), max: n(S.agent_margin_max_pct, 10), disc: n(S.agent_commission_discount_pct, 0) }; };
const activeAssign = (truck) => D.db.prepare("SELECT * FROM truck_agents WHERE truck=? AND status='active' ORDER BY id DESC").get(truck);
// نقلة على عربية ليها وكيل مفعّل ← سجل نسبة (مرة واحدة)
function ensureMargin(o) {
  const ex = D.db.prepare('SELECT * FROM op_agent WHERE operation=?').get(o.code); if (ex) return ex;
  const as = o.truck ? activeAssign(o.truck) : null; if (!as) return null;
  const cfg = marginCfg();
  D.db.prepare('INSERT INTO op_agent(operation,agent,party,pct,status,created_at) VALUES(?,?,?,?,?,?)').run(o.code, as.agent, as.party, Math.min(cfg.def, cfg.max), 'pending', D.now());
  return D.db.prepare('SELECT * FROM op_agent WHERE operation=?').get(o.code);
}
function marginView(o, r, side) {
  const price = o.supplier_price != null && o.s_cur === require('./meta').BASE_CUR ? +o.supplier_price : null; const amount = price == null ? null : r2(price * r.pct / 100);
  const v = { operation: o.code, route: [o.from_place, o.to_place].filter(Boolean).join(' ← '), date: o.start_date || '', plate: o.plate || '', price, pct: r.pct, agent_amount: amount, owner_net: price, commission_on_top: true, status: r.status, status_label: OPST[r.status], reason: r.reason || '' };
  if (side === 'owner') {
    // OWNER-HIDES-AGENT-COMMISSION (قرار محمد ٢ يناير ٢٠٢٧ ١٢:١٠ص): «المالك بيشوف الفلوس بتاعته وحساب
    //   التأمين فقط مايشوفش عمولة الوكيل». الفلترة **على السيرفر**: الحقول مابتتبعتش للجهاز أصلًا —
    //   مش مخفية في الواجهة. المالك بيشوف سعره وصافيه وقراره، ومش بيشوف نسبة الوكيل ولا مبلغه ولا اسمه.
    v.can_decide = r.status === 'pending';
    delete v.pct; delete v.agent_amount; delete v.agent_name;
    // OWNER-INSURANCE-LINE: المالك يشوف قسط التأمين على رحلته (قرار محمد: «الفلوس بتاعته وحساب
    //   التأمين»). القيمة من مصدر التوزيع نفسه (tripsplit) — مش رقم محسوب هنا.
    try {
      const sp = require('./tripsplit').splitOf(o);
      if (sp && (sp.owner_insurance || sp.insurance_reserved)) {
        v.insurance = { amount: r2(+sp.owner_insurance || 0), reserved: r2(+sp.insurance_reserved || 0), pct: +sp.insurance_pct || 0, base: sp.insurance_base || 'trip' };
      }
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'links.js:marginView:insurance' }); }
  }
  else { const pa = D.getRow('parties', r.party); v.owner_name = pa ? pa.name : ''; }
  return v;
}
function marginsFor(side, code) {
  const K = require('./compute'); const c = K.computeAll(); const AP = require('./approve'); const out = [];
  for (const o of c.R.operations) {
    if (!o.truck || !AP.isApproved(o) || o.status === 'ملغاة') continue;
    const as = activeAssign(o.truck); const ex = D.db.prepare('SELECT * FROM op_agent WHERE operation=?').get(o.code); if (!as && !ex) continue;
    const row = ex || null; const who = row || as; if ((side === 'agent' ? who.agent : who.party) !== code) continue;
    const r = row || ensureMargin(o); if (r) { const v = marginView(o, r, side); const sp = splitOf(c, o); v.my = sp.parts[side === 'agent' ? 'agent' : 'owner']; if (side === 'owner') v.driver = sp.driver; out.push(v); }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 200);
}
function ownerDecide({ partyCode, op, action, reason, bad, nf }) {
  const r = D.db.prepare('SELECT * FROM op_agent WHERE operation=? AND party=?').get(op, partyCode); if (!r) throw nf('الرحلة غير موجودة');
  if (r.status !== 'pending') throw bad('تم الرد على هذه النسبة من قبل. وإن عدّلتها الإدارة ستظهر لك من جديد.');
  if (action !== 'accept' && action !== 'reject') throw nf(); const why = clip(reason, 300); if (action === 'reject' && why.length < 3) throw bad('اكتب سبب الرفض.'); S.assertMove('op_agent', r.status, action === 'accept' ? 'accepted' : 'rejected', undefined, bad);
  if (!D.db.prepare("UPDATE op_agent SET status=?, reason=?, decided_at=? WHERE operation=? AND status='pending'").run(action === 'accept' ? 'accepted' : 'rejected', action === 'reject' ? why : null, D.now(), op).changes) throw bad('تم الرد على هذه النسبة من قبل.');
  D.audit(partyCode, 'agent_margin_' + action, 'operations', op, { agent: r.agent, pct: r.pct, reason: why || undefined });
  const NT = require('./notify'); const M = require('./meta');
  NT.safe(() => { const ids = [...NT.staff([...M.MANAGERS, 'operations']), ...D.db.prepare("SELECT id FROM users WHERE role='agent' AND active=1 AND party=?").all(r.agent).map(x => x.id)]; if (ids.length) NT.notify(ids, { title: action === 'accept' ? 'المالك وافق على نسبة الوكيل' : 'المالك رفض نسبة الوكيل', body: 'الرحلة ' + op + (why ? ': ' + why : ''), url: '/staff/#/operations/' + op, tag: 'am-' + op , type: 'trip'}); });
  return { ok: true };
}
// الإدارة تحدد النسبة على الرحلة (في حدود السقف). التعديل بيرجّع الحالة لانتظار موافقة المالك.
function setMargin({ by, op, pct, bad, nf }) {
  const o = require('./compute').computeAll().maps.ops.get(op); if (!o) throw nf('الرحلة غير موجودة');
  const r = ensureMargin(o); if (!r) throw bad('هذه العربية ليس لها وكيل مفعّل.');
  const v = Number(pct); const cfg = marginCfg(); if (!Number.isFinite(v) || v < 0 || v > cfg.max) throw bad('النسبة من 0 إلى ' + cfg.max + '% (السقف من الإعدادات).');
  D.db.prepare("UPDATE op_agent SET pct=?, status='pending', reason=NULL, decided_at=NULL, set_by=? WHERE operation=?").run(v, by, op);
  D.audit(by, 'agent_margin_set', 'operations', op, { pct: v, was: r.pct });
  return { ok: true, pct: v };
}
Object.assign(module.exports, { marginsFor, ownerDecide, setMargin, marginCfg });

// ---------- تقسيم حساب الرحلة بين المالك والوكيل والسائق (خطوة 2ب) ----------
// إجمالي الرحلة للمورد = supplier_price. المستحق: وكيل = السعر × النسبة، سائق = حصة بتحددها الإدارة، مالك = الباقي.
// السداد كله يُسجل على حساب النقلة (سداد لمورد) ويمكن أن يُحدد له مستفيد، والسداد الجزئي مسموح. سداد من غير مستفيد يُحسب للمالك.
const KIND_AR = { owner: 'مالك', agent: 'وكيل' };
// السائق ليس طرفًا في تقسيم السعر: عهدته وإكراميته بنود مستقلة على الرحلة
const KIND_KEY = { 'مالك': 'owner', 'وكيل': 'agent' };
function beneficiaryCode(o, kindAr) {
  const k = KIND_KEY[String(kindAr || '').trim()]; if (!k) return null;
  if (k === 'owner') return o.supplier || null;
  const r = D.db.prepare('SELECT agent FROM op_agent WHERE operation=?').get(o.code); if (r) return r.agent; const as = o.truck ? activeAssign(o.truck) : null; return as ? as.agent : null;
}
function splitOf(c, o) {
  const price = o.supplier_price != null && o.s_cur === require('./meta').BASE_CUR ? +o.supplier_price : null; const r = ensureMargin(o);
  // موديل محمد ٢١ ديسمبر (tripsplit.js): عمولة الوكيل ديزل بتدفعها من هامشها — مش على العميل ومش على المالك.
  //   فالمالك بياخد نولون المورد كامل، والوكيل مش بيتخصم من نولونه حاجة.
  const due = { agent: 0, owner: 0 }; if (price != null) { due.agent = 0; due.owner = r2(price); }
  const paid = { agent: 0, owner: 0 };
  for (const l of c.R.ledger) { if (l._void || l.operation !== o.code || l.type !== 'سداد لمورد') continue; const k = KIND_KEY[l.beneficiary_kind] || 'owner'; paid[k] = r2(paid[k] + (+l.net || 0)); }
  const out = { operation: o.code, price, agent: r ? r.agent : null, pct: r ? r.pct : 0, commission_on_top: true, parts: {} };
  for (const k of ['owner', 'agent']) out.parts[k] = { label: KIND_AR[k], due: due[k], paid: paid[k], remaining: r2(due[k] - paid[k]) };
  out.total = { due: price == null ? null : r2(price + due.agent), paid: r2(paid.owner + paid.agent), remaining: price == null ? null : r2(price + due.agent - paid.owner - paid.agent) };
  // السائق: عهدته جزء من حساب العربية (لا أجرته) وإكراميته بند إضافة. من بنود الرحلة الموجودة، لا من تقسيم السعر.
  const cust = (c.R.custody || []).filter(x => x.operation === o.code && x.state === 'سارية').reduce((t, x) => t + (+x.amount || 0), 0);
  out.driver = { custody: r2(cust), tip: r2(+o.s_tip || 0) };
  return out;
}
Object.assign(module.exports, { beneficiaryCode, splitOf });

// ---------- تغيير الوكيل على الشاحنة (خطوة 3) ----------
// المالك يطلب بسبب ← الوكيل الحالي يوافق أو يرفض (بسبب) ← الإدارة تعتمد القرار النهائي (بسبب).
// العربية تفضل مع وكيلها لحد الاعتماد. لو الوكيل ما ردّش في المهلة (agent_change_reply_days) الإدارة تقدر تقرر.
// الرحلات القائمة تفضل على وكيلها القديم (نسبة وحساب)، والتغيير للرحلات الجاية بس.
const CH = { pending_agent: 'بانتظار رد الوكيل', agent_approved: 'الوكيل وافق (بانتظار الإدارة)', agent_rejected: 'الوكيل رفض (بانتظار الإدارة)', approved: 'معتمد', rejected: 'مرفوض من الإدارة', cancelled: 'ملغي' };
const OPEN = ['pending_agent', 'agent_approved', 'agent_rejected'];
const replyDays = () => { const n = +D.getSettings().agent_change_reply_days; return Number.isFinite(n) && n >= 1 ? n : 3; };
const expired = (r) => r.status === 'pending_agent' && (Date.now() - Date.parse(String(r.created_at).replace(' ', 'T'))) > replyDays() * 86400000;
function changeView(r, side) {
  const nm = (code) => { const a = D.db.prepare('SELECT name FROM agents WHERE code=?').get(code); return a ? a.name : ''; }; const t = D.getRow('trucks', r.truck) || {}; const pa = D.getRow('parties', r.party);
  return { id: r.id, truck: r.truck, plate: t.head_plate || '', from_agent: r.from_agent, from_name: nm(r.from_agent), to_agent: r.to_agent || null, to_name: r.to_agent ? nm(r.to_agent) : '', owner_name: pa ? pa.name : '', status: r.status, status_label: CH[r.status], reason: r.reason, agent_reason: r.agent_reason || '', admin_reason: r.admin_reason || '', created_at: r.created_at,
    reply_due_days: replyDays(), expired: expired(r),
    can_agent_decide: side === 'agent' && r.status === 'pending_agent', can_cancel: side === 'owner' && OPEN.includes(r.status), can_admin_decide: side === 'admin' && (r.status === 'agent_approved' || r.status === 'agent_rejected' || expired(r)) };
}
function requestChange({ partyCode, truck, toAgent, reason, bad, nf }) {
  const t = D.getRow('trucks', truck); if (!truckOwns(t, partyCode)) throw nf('العربية غير موجودة');
  const cur = activeAssign(truck); if (!cur || cur.party !== partyCode) throw bad('هذه العربية ليس لها وكيل مفعّل يمكن تغييره. وإن لم يكن لها وكيل فعيِّن واحدًا مباشرة.');
  const why = clip(reason, 400); if (why.length < 5) throw bad('اكتب سبب التغيير (5 حروف على الأقل).');
  let to = null; if (toAgent) { const ag = AG.activeAgent(String(toAgent).trim().toUpperCase()); if (!ag || !isLinked(ag.code, partyCode)) throw bad('الوكيل الجديد غير مربوط بحسابك. أرسل له دعوة وانتظر القبول أولًا.'); if (ag.code === cur.agent) throw bad('هذا هو الوكيل الحالي بالفعل.'); to = ag.code; }
  if (D.db.prepare("SELECT 1 FROM agent_changes WHERE truck=? AND status IN ('pending_agent','agent_approved','agent_rejected')").get(truck)) throw bad('يوجد طلب تغيير مفتوح على هذه العربية بالفعل.');
  const id = D.db.prepare('INSERT INTO agent_changes(truck,party,from_agent,to_agent,reason,status,created_at) VALUES(?,?,?,?,?,?,?)').run(truck, partyCode, cur.agent, to, why, 'pending_agent', D.now()).lastInsertRowid;
  D.audit(partyCode, 'agent_change_request', 'trucks', truck, { from: cur.agent, to, reason: why });
  const NT = require('./notify'); NT.safe(() => { const ids = D.db.prepare("SELECT id FROM users WHERE role='agent' AND active=1 AND party=?").all(cur.agent).map(r => r.id); if (ids.length) NT.notify(ids, { title: 'طلب تغيير وكيل', body: `المالك طلب تغيير الوكيل على الشاحنة ${t.head_plate || truck}. ادخل ورد بسبب.`, url: '/', tag: 'ac-' + id , type: 'trucks', url: '/agent/#/trucks'}); });
  return { id };
}
function agentReply({ agentCode, id, action, reason, bad, nf }) {
  const r = D.db.prepare('SELECT * FROM agent_changes WHERE id=? AND from_agent=?').get(+id, agentCode); if (!r) throw nf('الطلب غير موجود');
  if (r.status !== 'pending_agent') throw bad('تم الرد على الطلب من قبل.'); if (action !== 'approve' && action !== 'reject') throw nf();
  const why = clip(reason, 400); if (why.length < 5) throw bad('اكتب سبب ردك (5 حروف على الأقل).'); S.assertMove('agent_changes', r.status, action === 'approve' ? 'agent_approved' : 'agent_rejected', undefined, bad);
  if (!D.db.prepare("UPDATE agent_changes SET status=?, agent_reason=?, agent_at=? WHERE id=? AND status='pending_agent'").run(action === 'approve' ? 'agent_approved' : 'agent_rejected', why, D.now(), r.id).changes) throw bad('تم الرد على الطلب من قبل.');
  D.audit(agentCode, 'agent_change_' + action, 'trucks', r.truck, { reason: why });
  notifyChange(r, 'رد الوكيل على طلب التغيير', `الوكيل ${action === 'approve' ? 'وافق' : 'رفض'}: ${why}`, true); return { ok: true };
}
function notifyChange(r, title, body, toStaff) {
  const NT = require('./notify'); const M = require('./meta');
  NT.safe(() => { const ids = [...NT.party(r.party), ...(toStaff ? NT.staff([...M.MANAGERS, 'operations']) : [])]; if (ids.length) NT.notify(ids, { title, body: `${r.truck}: ${body}`, url: '/', tag: 'ac-' + r.id }); });
}
function ownerCancel({ partyCode, id, bad, nf }) {
  const r = D.db.prepare('SELECT * FROM agent_changes WHERE id=? AND party=?').get(+id, partyCode); if (!r) throw nf('الطلب غير موجود'); if (!OPEN.includes(r.status)) throw bad('تم إغلاق الطلب من قبل.'); S.assertMove('agent_changes', r.status, 'cancelled', undefined, bad);
  D.db.prepare("UPDATE agent_changes SET status='cancelled', decided_at=? WHERE id=?").run(D.now(), r.id); D.audit(partyCode, 'agent_change_cancel', 'trucks', r.truck, {}); return { ok: true };
}
function adminDecide({ by, id, action, reason, bad, nf }) {
  const r = D.db.prepare('SELECT * FROM agent_changes WHERE id=?').get(+id); if (!r) throw nf('الطلب غير موجود'); if (action !== 'approve' && action !== 'reject') throw nf();
  if (!(r.status === 'agent_approved' || r.status === 'agent_rejected' || expired(r))) throw bad(r.status === 'pending_agent' ? 'المهلة لم تنتهِ بعد، وهذا في انتظار رد الوكيل الحالي.' : 'تم إغلاق الطلب من قبل.');
  const why = clip(reason, 400); if (why.length < 5) throw bad('اكتب سبب قرارك (5 حروف على الأقل).'); S.assertMove('agent_changes', r.status, action === 'approve' ? 'approved' : 'rejected', undefined, bad);
  D.tx(() => {
    if (action === 'approve') {
      const K = require('./compute'); const AP = require('./approve'); const c = K.computeAll();
      // الرحلات القائمة تفضل على الوكيل القديم
      for (const o of c.R.operations) if (o.truck === r.truck && AP.isApproved(o) && o.status !== 'ملغاة') ensureMargin(o);
      D.db.prepare("UPDATE truck_agents SET status='ended', decided_at=? WHERE truck=? AND status='active'").run(D.now(), r.truck);
      // 2026-12-15: الجدول التاني (truck_agent_links) و trucks.supplier بيتحدّثوا في نفس المعاملة. الوكيل الجديد pending لحد ما يقبل، فالعربية من غير وكيل نشط في الفترة دي.
      D.db.prepare("UPDATE truck_agent_links SET status='منتهي', ended_by=?, ended_at=?, end_reason=? WHERE truck=? AND status IN ('نشط','active','مطلوب','pending')").run(by, D.now(), 'تغيير وكيل (طلب agent_changes #' + r.id + ')', r.truck);
      { const _t = D.getRow('trucks', r.truck) || {}; if (String(_t.supplier || '') === String(r.from_agent || '')) D.update('trucks', r.truck, { supplier: '' }, by); }
      if (r.to_agent && isLinked(r.to_agent, r.party)) D.db.prepare('INSERT INTO truck_agents(truck,agent,party,status,created_at) VALUES(?,?,?,?,?)').run(r.truck, r.to_agent, r.party, 'pending', D.now());
    }
    D.db.prepare('UPDATE agent_changes SET status=?, admin_reason=?, decided_at=?, decided_by=? WHERE id=?').run(action === 'approve' ? 'approved' : 'rejected', why, D.now(), by, r.id);
  });
  D.audit(by, 'agent_change_admin_' + action, 'trucks', r.truck, { reason: why });
  notifyChange(r, action === 'approve' ? 'اتعتمد تغيير الوكيل' : 'اترفض تغيير الوكيل', why, false);
  const NT = require('./notify'); NT.safe(() => { const ids = D.db.prepare("SELECT id FROM users WHERE role='agent' AND active=1 AND party IN (?,?)").all(r.from_agent, r.to_agent || '').map(x => x.id); if (ids.length) NT.notify(ids, { title: action === 'approve' ? 'اتعتمد تغيير الوكيل' : 'اترفض تغيير الوكيل', body: `${r.truck}: ${why}`, url: '/', tag: 'ac-' + r.id , type: 'trucks', url: '/agent/#/trucks'}); });
  return { ok: true };
}
const changesFor = (side, code) => D.db.prepare(side === 'admin' ? 'SELECT * FROM agent_changes ORDER BY id DESC LIMIT 300' : `SELECT * FROM agent_changes WHERE ${side === 'agent' ? 'from_agent' : 'party'}=? ORDER BY id DESC LIMIT 200`).all(...(side === 'admin' ? [] : [code])).map(r => changeView(r, side));
Object.assign(module.exports, { requestChange, agentReply, ownerCancel, adminDecide, changesFor });

// ---------- تتبع عربيات الوكيل (خطوة 5) ----------
// الوكيل يتابع الرحلات الجارية على العربيات التي هو وكيلها المفعّل، وكل رحلة ثبتناها له قبل تغيير الوكيل. لا أرقام مالية ولا تليفون سائق.
function trackingFor(agentCode, opCode) {
  const K = require('./compute'); const AP = require('./approve'); const TR = require('./track'); const c = K.computeAll(); const mine = new Set(fleetOf(agentCode));
  const rows = c.R.operations.filter(o => o.truck && AP.isApproved(o) && TR.ACTIVE.includes(o.status) && (mine.has(o.truck) || (D.db.prepare('SELECT 1 FROM op_agent WHERE operation=? AND agent=?').get(o.code, agentCode))));
  const view = (o) => ({ code: o.code, truck: o.truck, plate: o.plate || '', driver_name: o.driver_name || '', from_place: o.from_place || '', to_place: o.to_place || '', status: o.status, live: TR.live(o.code, true) });
  if (opCode) { const o = rows.find(r => r.code === opCode); if (!o) return null; const v = view(o); const p = TR.pathOf(o.code); if (p.length) v.path = p; return v; }
  const rank = (r) => r.live ? (r.live.state === 'live' ? 0 : 1) : 2; return rows.map(view).sort((a, b) => rank(a) - rank(b) || a.code.localeCompare(b.code));
}
Object.assign(module.exports, { trackingFor });

// ---------- الوكيل بيقترح شاحنة لمالك مربوط بيه، والمالك يوافق (قرار 28 نوفمبر: D4) ----------
// الوكيل ما بيضيفش عربية باسمه: العربية بتتسجّل للمالك (وبتستنى اعتماد الإدارة زي أي عربية)، ولما المالك يوافق الوكيل بيتعيّن عليها تلقائياً.
const TRUCK_KEYS = ['head_plate', 'type', 'brand', 'model', 'year', 'tons', 'head_exp', 'insurance_exp', 'notes', 'trailer_plate', 'trailer_exp'];
function truckRequestCreate({ agentCode, body, bad, nf }) {
  const party = D.getRow('parties', clip(body.party, 20)); if (!party || !isLinked(agentCode, party.code)) throw nf('هذا المالك غير مربوط بك. أرسل له دعوة وانتظر القبول.');
  const data = {}; for (const k of TRUCK_KEYS) if (body[k] !== undefined && body[k] !== null && String(body[k]).trim() !== '') data[k] = clip(body[k], 120); if (!data.head_plate || data.head_plate.length < 3) throw bad('اكتب لوحة العربية'); if (!data.type) throw bad('اختر نوع العربية');
  const open = D.db.prepare("SELECT COUNT(*) n FROM agent_truck_requests WHERE agent=? AND status='pending'").get(agentCode).n; if (open >= 20) throw bad('عندك طلبات عربيات كتير مستنية. استنى رد الملّاك.');
  const id = Number(D.db.prepare('INSERT INTO agent_truck_requests(agent,party,data,status,created_at) VALUES(?,?,?,?,?)').run(agentCode, party.code, JSON.stringify(data), 'pending', D.now()).lastInsertRowid);
  D.audit(agentCode, 'agent_truck_request', 'agent_truck_requests', String(id), { party: party.code, plate: data.head_plate });
  const NT = require('./notify'); NT.safe(() => { const ids = NT.party(party.code); if (ids.length) NT.notify(ids, { title: 'وكيلك اقترح عربية', body: 'اقترح تسجيل العربية ' + data.head_plate + ' باسمك. ادخل ووافق أو ارفض.', url: '/', tag: 'atr-' + id , type: 'trucks', url: '/client/#/trucks'}); });
  return { id };
}
const truckRequestView = (r, side) => { const d = JSON.parse(r.data || '{}'); const ag = D.db.prepare('SELECT name FROM agents WHERE code=?').get(r.agent); const pa = D.getRow('parties', r.party); return { id: r.id, status: r.status, plate: d.head_plate || '', type: d.type || '', data: d, truck: r.truck || null, reason: r.reason || '', other_name: side === 'agent' ? (pa ? pa.name : '') : (ag ? ag.name : ''), created_at: r.created_at, decided_at: r.decided_at || null, can_cancel: side === 'agent' && r.status === 'pending', can_decide: side === 'owner' && r.status === 'pending' }; };
const truckRequestsFor = (side, code) => D.db.prepare('SELECT * FROM agent_truck_requests WHERE ' + (side === 'agent' ? 'agent' : 'party') + '=? ORDER BY id DESC LIMIT 200').all(code).map(r => truckRequestView(r, side));
function truckRequestCancel({ agentCode, id, bad, nf }) {
  const r = D.db.prepare('SELECT * FROM agent_truck_requests WHERE id=? AND agent=?').get(+id, agentCode); if (!r) throw nf('الطلب غير موجود'); S.assertMove('agent_truck_requests', r.status, 'cancelled', undefined, bad);
  D.db.prepare("UPDATE agent_truck_requests SET status='cancelled', decided_at=? WHERE id=? AND status='pending'").run(D.now(), r.id); return { ok: true };
}
function truckRequestDecide({ partyCode, id, action, reason, bad, nf, create }) {
  const r = D.db.prepare('SELECT * FROM agent_truck_requests WHERE id=? AND party=?').get(+id, partyCode); if (!r) throw nf('الطلب غير موجود'); if (action !== 'accept' && action !== 'reject') throw nf();
  S.assertMove('agent_truck_requests', r.status, action === 'accept' ? 'accepted' : 'rejected', undefined, bad); const now = D.now();
  if (action === 'reject') { D.db.prepare("UPDATE agent_truck_requests SET status='rejected', reason=?, decided_at=? WHERE id=? AND status='pending'").run(clip(reason, 200) || null, now, r.id); notifyAgent(r, 'المالك رفض العربية المقترحة', clip(reason, 120)); return { ok: true }; }
  if (!isLinked(r.agent, partyCode)) throw bad('العلاقة مع الوكيل غير مفعّلة.');
  const code = create(JSON.parse(r.data)); D.tx(() => { D.db.prepare("UPDATE agent_truck_requests SET status='accepted', truck=?, decided_at=? WHERE id=? AND status='pending'").run(code, now, r.id); D.db.prepare('INSERT INTO truck_agents(truck,agent,party,status,created_at,decided_at) VALUES(?,?,?,?,?,?)').run(code, r.agent, partyCode, 'active', now, now); });
  D.audit(partyCode, 'agent_truck_accept', 'trucks', code, { agent: r.agent }); notifyAgent(r, 'المالك وافق على الشاحنة', 'اتسجّلت ' + code + ' (بانتظار اعتماد الإدارة) وبقيت وكيلها.'); return { ok: true, truck: code };
}
function notifyAgent(r, title, body) { const NT = require('./notify'); NT.safe(() => { const ids = D.db.prepare("SELECT id FROM users WHERE role='agent' AND active=1 AND party=?").all(r.agent).map(x => x.id); if (ids.length) NT.notify(ids, { title, body, url: '/', tag: 'atr-' + r.id }); }); }
Object.assign(module.exports, { truckRequestCreate, truckRequestsFor, truckRequestCancel, truckRequestDecide });
