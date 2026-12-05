'use strict';
// وكيل ديزل: شريك محلي بيستقطب سائقين وملاك سيارات للتسجيل على ديزل ويتابع تشغيلهم، وله عمولة.
//   مصادر ربح الوكيل (من دراسة نموذج الوكيل): عمولة تسجيل ثابتة لكل سائق أو مالك يتسجّل ويتفعّل (يشتغل أول نقلة)،
//   ونسبة من قيمة النقلات اللي بتنفذها السيارات والسائقين المسجلين عن طريقه. (عمولة إدارة سيارات الغير بين الوكيل والمالك مباشرة، مش من ديزل)
//   /api/agent/home               للوكيل نفسه (role = agent): أرقامه وسائقينه وموردينه ونقلاتهم وعمولته ومدفوعاته
//   /api/agents ...               للإدارة: قائمة الوكلاء، التفاصيل، تعديل النسب والحالة، ربط سائق/مورد بوكيل، وتسجيل المدفوع للوكيل
const M = require('./meta'); const D = require('./db'); const K = require('./compute'); const EX = require('./extras');
const AP = { isApproved: (r) => require('./approve').isApproved(r) };   // متأخر: approve بيحمّل onboard اللي بيحمّل الملف ده

const ROLE = 'agent';
const ST = { on: 'نشط', off: 'موقوف' };
const TRACKS = ['استقطاب سائقين وملاك فقط', 'استقطاب ومتابعة تشغيل', 'إدارة أسطول (سيارات الغير)'];
const SUP_TYPES = ['مورد', 'مالك فرد'];
const DEF = { reg_fee: 500, trip_pct: 2 };
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const defaults = () => { const S = D.getSettings(); const f = +S.agent_reg_fee, t = +S.agent_trip_pct; return { reg_fee: Number.isFinite(f) && f >= 0 ? f : DEF.reg_fee, trip_pct: Number.isFinite(t) && t >= 0 ? t : DEF.trip_pct }; };
const money = (v, bad, l) => { const n = +v; if (!Number.isFinite(n) || n < 0 || n > 1e7) throw bad(l + ': رقم غير صحيح'); return r2(n); };
const pctOk = (v, bad) => { const n = +v; if (!Number.isFinite(n) || n < 0 || n > 50) throw bad('نسبة النقلات: من 0 إلى 50%'); return r2(n); };

const byCode = (code) => D.db.prepare('SELECT * FROM agents WHERE code=?').get(String(code || ''));
const activeAgent = (code) => { const a = byCode(code); return a && a.status === ST.on ? a : null; };
function nextCode() { const r = D.db.prepare("SELECT code FROM agents ORDER BY CAST(substr(code, 4) AS INTEGER) DESC LIMIT 1").get(); return 'AG-' + String(r ? parseInt(r.code.slice(3), 10) + 1 : 1).padStart(3, '0'); }

// إنشاء الوكيل من طلب تسجيل معتمد (بيتنادى من onboard.convert جوه نفس المعاملة)
function createFromSignup(s, user, b, admin, bad) {
  const d = defaults(); const code = nextCode();
  const fee = b.reg_fee !== undefined && b.reg_fee !== '' ? money(b.reg_fee, bad, 'عمولة التسجيل') : d.reg_fee; const pct = b.trip_pct !== undefined && b.trip_pct !== '' ? pctOk(b.trip_pct, bad) : d.trip_pct;
  D.db.prepare('INSERT INTO agents(code,user_id,name,phone,area,track,status,reg_fee,trip_pct,join_date,notes,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(code, user.id, s.name, s.phone || null, s.address || null, TRACKS.includes(s.contact) ? s.contact : null, ST.on, fee, pct, K.todayISO(), s.note || null, D.now(), admin.username);
  D.db.prepare('UPDATE users SET role=?, party=?, perms=NULL WHERE id=?').run(ROLE, code, user.id);
  D.audit(admin.username, 'create', 'agents', code, { name: s.name, reg_fee: fee, trip_pct: pct }); return code;
}

// ---------- الأرقام: مين سجّله الوكيل، نقلاتهم، والعمولة المستحقة ----------
const done = (o) => AP.isApproved(o) && K.FIN_OP.has(o.status) && (+o._pod > 0);   // نقلة اتسلّمت ومعتمدة وعليها إثبات تسليم مرفوع (p54h37: العمولة بإثبات التسليم فقط)
function stats(c, a) {
  const drivers = c.R.drivers.filter(x => x.agent === a.code), parties = c.R.parties.filter(x => x.agent === a.code && SUP_TYPES.includes(x.type));
  const dset = new Set(drivers.map(x => x.code)), pset = new Set(parties.map(x => x.code)); const pct = +a.trip_pct || 0, fee = +a.reg_fee || 0;
  const ops = c.R.operations.filter(o => done(o) && (dset.has(o.driver) || pset.has(o.supplier))).sort((x, y) => (y.delivery_date || y.start_date || '').localeCompare(x.delivery_date || x.start_date || '') || y.id - x.id);
  const trips = ops.map(o => { const egp = o.s_cur === M.BASE_CUR && o.supplier_price != null; const value = egp ? r2(o.supplier_price) : null;
    return { code: o.code, date: o.delivery_date || o.start_date || '', from_place: o.from_place || '', to_place: o.to_place || '', plate: o.plate || '', driver: o.driver, driver_name: o.driver_name || '', supplier: o.supplier, supplier_name: o.supplier_name || '', by: dset.has(o.driver) ? 'driver' : 'supplier', value, commission: value == null ? null : r2(value * pct / 100), note: egp ? '' : o.supplier_price == null ? 'لسه من غير سعر' : 'بعملة غير الجنيه' }; });
  const worked = new Set(); for (const o of ops) { if (dset.has(o.driver)) worked.add('d|' + o.driver); if (pset.has(o.supplier)) worked.add('p|' + o.supplier); }
  const count = (k, code) => ops.filter(o => (k === 'd' ? o.driver : o.supplier) === code).length;
  const recruits = drivers.map(x => ({ kind: 'سائق', entity: 'drivers', code: x.code, name: x.name, phone: x.phone || '', approval: x.approval || 'معتمد', trips: count('d', x.code), active: worked.has('d|' + x.code), since: x.join_date || '' }))
    .concat(parties.map(x => ({ kind: x.type === 'مالك فرد' ? 'مالك سيارات' : 'مورد', entity: 'parties', code: x.code, name: x.name, phone: x.phone || '', approval: x.approval || 'معتمد', trips: count('p', x.code), active: worked.has('p|' + x.code), since: x.reg_date || '' })));
  const activated = recruits.filter(x => x.active).length;
  const payouts = D.db.prepare('SELECT id,amount,date,note,by_name,at FROM agent_payouts WHERE agent=? ORDER BY date DESC, id DESC').all(a.code);
  const regEarned = r2(activated * fee), tripEarned = r2(trips.reduce((t, x) => t + (x.commission || 0), 0)), earned = r2(regEarned + tripEarned), paid = r2(payouts.reduce((t, x) => t + (+x.amount || 0), 0));
  const month = c.today.slice(0, 7);
  return { recruits, trips, payouts,
    sum: { recruits: recruits.length, drivers: drivers.length, suppliers: parties.length, activated, trips: trips.length, value: r2(trips.reduce((t, x) => t + (x.value || 0), 0)), reg_earned: regEarned, trip_earned: tripEarned, earned, paid, balance: r2(earned - paid),
      month_trips: trips.filter(x => x.date.startsWith(month)).length, month_commission: r2(trips.filter(x => x.date.startsWith(month)).reduce((t, x) => t + (x.commission || 0), 0)) } };
}
const pendingSignups = (code) => D.db.prepare('SELECT id,kind,name,status,created_at FROM signups WHERE agent=? ORDER BY id DESC LIMIT 100').all(code).map(s => ({ id: s.id, kind: s.kind === 'driver' ? 'سائق' : 'مورد / مالك', name: s.name, status: s.status, created_at: s.created_at }));
const agentView = (a) => ({ code: a.code, name: a.name, phone: a.phone || '', area: a.area || '', track: a.track || '', status: a.status, reg_fee: +a.reg_fee || 0, trip_pct: +a.trip_pct || 0, join_date: a.join_date || '', notes: a.notes || '', license_no: a.license_no || '', license_issue: a.license_issue || '', license_exp: a.license_exp || '' });
const canSee = (u) => EX.isMgr(u) || M.FINANCE.includes(u.role) || u.role === 'data';
const moneySee = (u) => u.role === 'admin' || u.role === 'executive';   // p54h38: الأرصدة والعمولات والموبايل للأدمن والتنفيذي بس
const agentLite = (a) => ({ code: a.code, name: a.name, track: a.track || '', status: a.status });   // أي دور تاني: الكود والاسم والحالة بس
const canPay = (u) => EX.isMgr(u) || M.FINANCE.includes(u.role);

async function route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf }) {
  // ---- الوكيل نفسه ----
  if (p[0] === 'agent') {
    if (u.role !== ROLE) throw forbid('هذه الصفحة لحسابات الوكلاء فقط'); const a = byCode(u.party); if (!a) throw nf('الوكيل المرتبط بالحساب غير موجود');
    if (p[1] === 'home' && method === 'GET') {
      const c = K.computeAll(); const x = stats(c, a);
      const invites = D.db.prepare('SELECT di.*, d.name AS driver_name, d.phone AS driver_phone FROM driver_invites di LEFT JOIN drivers d ON d.code=di.driver WHERE di.agent=? ORDER BY di.id DESC LIMIT 30').all(a.code);
      return send(res, 200, { agent: agentView(a), company: c.S.company_name, whatsapp: c.S.emergency_whatsapp || '', sum: x.sum, recruits: x.recruits, trips: x.trips.slice(0, 200), payouts: x.payouts.map(y => ({ amount: y.amount, date: y.date, note: y.note || '' })), signups: pendingSignups(a.code), invites }), true;
    }
    if (p[1] === 'drivers' && p[2] === 'invite' && method === 'POST') {
      const b = await readBody(req); const q = String(b.target || b.driver || b.phone || '').trim(); if (!q) throw bad('اكتب كود السائق أو رقم موبايله');
      const c = K.computeAll(); const OB = require('./onboard'); const ph = OB.phoneNorm(q);
      const d = c.R.drivers.find(dr => dr.code.toUpperCase() === q.toUpperCase() || (ph && OB.phoneNorm(dr.phone) === ph));
      if (!d) throw nf('السائق غير مسجّل. السائق يسجّل نفسه أولاً ثم أرسل له دعوة ربط.');
      if (!AP.isApproved(d) || d.status === 'غير نشط') throw bad('حساب السائق غير نشط أو بانتظار اعتماد الإدارة');
      if (D.db.prepare("SELECT 1 FROM driver_invites WHERE agent=? AND driver=? AND status='بانتظار الرد'").get(a.code, d.code)) throw bad('فيه دعوة ربط مفتوحة للسائق ده بالفعل');
      const note = String(b.note || '').trim().slice(0, 200) || null;
      const id = Number(D.db.prepare("INSERT INTO driver_invites(agent,driver,status,note,created_at,created_by) VALUES(?,?,'بانتظار الرد',?,?,?)").run(a.code, d.code, note, D.now(), u.username).lastInsertRowid);
      D.audit(u.username, 'driver_invite', 'drivers', d.code, { agent: a.code, id });
      const du = D.db.prepare("SELECT id FROM users WHERE role='driver' AND active=1 AND party=?").all(d.code).map(r => r.id);
      if (du.length) require('./notify').safe(() => require('./notify').notify(du, { title: 'دعوة ربط من وكيل', body: `${a.name} بعت لك دعوة ربط مع وكالته.`, url: '/driver/', tag: 'dinv-' + id }));
      return send(res, 200, { ok: true, id, driver: { code: d.code, name: d.name } }), true;
    }
    if (p[1] === 'docs') {
      const c = K.computeAll(); const docsMod = require('./docs');
      const drivers = c.R.drivers.filter(x => x.agent === a.code), parties = c.R.parties.filter(x => x.agent === a.code && SUP_TYPES.includes(x.type));
      const dset = new Set(drivers.map(x => x.code)), pset = new Set(parties.map(x => x.code));
      const myOps = c.R.operations.filter(o => AP.isApproved(o) && o.status !== 'ملغاة' && (dset.has(o.driver) || pset.has(o.supplier))).map(o => o.code);
      if (method === 'GET' && !p[2]) {
        if (!myOps.length) return send(res, 200, { docs: [] }), true;
        const rows = D.db.prepare(`SELECT id, entity, ref_code, kind, name, size, note, created_at FROM attachments WHERE entity='operations' AND ref_code IN (${myOps.map(() => '?').join(',')}) ORDER BY id DESC LIMIT 200`).all(...myOps).filter(x => docsMod.SHIPMENT_KINDS.includes(x.kind));
        return send(res, 200, { docs: rows.map(r => ({ id: r.id, group: `رحلة ${r.ref_code}`, kind: r.kind, name: r.name, note: r.note || '', at: r.created_at, size: r.size || null })) }), true;
      }
      if (method === 'GET' && p[2] && p[3] === 'file') {
        const row = D.db.prepare("SELECT * FROM attachments WHERE id=? AND entity='operations'").get(+p[2]);
        if (!row || !myOps.includes(row.ref_code) || !docsMod.SHIPMENT_KINDS.includes(row.kind)) throw nf('المستند غير موجود');
        EX.sendStored(res, url, row.stored, row.name || 'file', nf); return true;
      }
    }
    throw nf();
  }
  if (p[0] !== 'agents') return false;
  // ---- الإدارة ----
  if (!canSee(u)) throw forbid('صفحة الوكلاء للإدارة والحسابات');
  if (p[1] === 'settings') {
    if (method === 'GET') return send(res, 200, Object.assign(defaults(), { tracks: TRACKS })), true;
    if (method === 'PUT') { if (!EX.isMgr(u)) throw forbid(); const b = await readBody(req); const fee = money(b.reg_fee, bad, 'عمولة التسجيل'), pct = pctOk(b.trip_pct, bad);
      D.setSetting('agent_reg_fee', fee); D.setSetting('agent_trip_pct', pct); D.audit(u.username, 'update', 'settings', 'agents', { reg_fee: fee, trip_pct: pct }); return send(res, 200, { ok: true }), true; }
    throw nf();
  }
  if (method === 'GET' && !p[1]) {
    const c = K.computeAll(); const rows = D.db.prepare('SELECT * FROM agents ORDER BY id DESC').all();
    const pend = new Map(D.db.prepare("SELECT agent, COUNT(*) n FROM signups WHERE agent IS NOT NULL AND status='بانتظار المراجعة' GROUP BY agent").all().map(r => [r.agent, r.n]));
    if (!moneySee(u)) return send(res, 200, rows.map(agentLite)), true;
    return send(res, 200, rows.map(a => Object.assign(agentView(a), stats(c, a).sum, { pending_signups: pend.get(a.code) || 0 }))), true;
  }
  const a = byCode(p[1]); if (!a) throw nf('الوكيل غير موجود');
  if (method === 'GET' && !p[2]) {
    if (!moneySee(u)) return send(res, 200, { agent: agentLite(a), can_edit: false, can_pay: false }), true;
    const c = K.computeAll(); const x = stats(c, a); const usr = D.db.prepare('SELECT username,active,last_login FROM users WHERE id=?').get(a.user_id) || {};
    return send(res, 200, Object.assign(agentView(a), { username: usr.username || '', last_login: usr.last_login || null, sum: x.sum, recruits: x.recruits, trips: x.trips, payouts: x.payouts, signups: pendingSignups(a.code), can_pay: canPay(u), can_edit: EX.isMgr(u) })), true;
  }
  if (method === 'PUT' && !p[2]) {
    if (!EX.isMgr(u)) throw forbid('تعديل بيانات الوكيل للإدارة'); const b = await readBody(req); const set = {};
    if ('reg_fee' in b) set.reg_fee = money(b.reg_fee, bad, 'عمولة التسجيل'); if ('trip_pct' in b) set.trip_pct = pctOk(b.trip_pct, bad);
    if ('license_no' in b) set.license_no = clip(b.license_no, 60) || null;
    for (const lk of ['license_issue', 'license_exp']) if (lk in b) { const lv = clip(b[lk], 10); if (lv && !/^\d{4}-\d{2}-\d{2}$/.test(lv)) throw bad('تاريخ الرخصة لازم يكون بالشكل YYYY-MM-DD'); set[lk] = lv || null; }
    if ('area' in b) set.area = clip(b.area, 120) || null; if ('notes' in b) set.notes = clip(b.notes, 500) || null; if ('track' in b) { if (b.track && !TRACKS.includes(b.track)) throw bad('مجال الوكالة غير صحيح'); set.track = b.track || null; }
    if ('status' in b) { if (!Object.values(ST).includes(b.status)) throw bad('الحالة غير صحيحة'); set.status = b.status; }
    const keys = Object.keys(set); if (!keys.length) return send(res, 200, { ok: true }), true;
    D.tx(() => { D.db.prepare(`UPDATE agents SET ${keys.map(k => `"${k}"=?`).join(',')} WHERE id=?`).run(...keys.map(k => set[k]), a.id);
      if (set.status && set.status !== a.status) { D.db.prepare('UPDATE users SET active=? WHERE id=?').run(set.status === ST.on ? 1 : 0, a.user_id); if (set.status === ST.off) D.db.prepare('DELETE FROM sessions WHERE user_id=?').run(a.user_id); }
      D.audit(u.username, 'update', 'agents', a.code, set); });
    return send(res, 200, { ok: true }), true;
  }
  if (p[2] === 'link') {   // ربط سائق أو مورد/مالك بالوكيل (أو فك الربط)
    if (!EX.isMgr(u) && u.role !== 'data') throw forbid('ربط السائقين والموردين بالوكلاء للإدارة والموردين والأسطول'); const b = await readBody(req);
    const ent = b.entity === 'drivers' ? 'drivers' : b.entity === 'parties' ? 'parties' : null; if (!ent) throw bad('اختر سائق أو مورد'); const row = D.getRow(ent, String(b.code || '')); if (!row) throw nf('السجل غير موجود');
    if (ent === 'parties' && !SUP_TYPES.includes(row.type)) throw bad('الوكيل بيتربط بالموردين وملاك السيارات بس');
    if (method === 'POST') { if (row.agent && row.agent !== a.code) throw bad(`${row.code} مربوط بالوكيل ${row.agent}. فك الربط الأول.`); D.db.prepare(`UPDATE "${ent}" SET agent=? WHERE code=?`).run(a.code, row.code); }
    else if (method === 'DELETE') { if (row.agent !== a.code) throw bad('السجل مش مربوط بالوكيل ده'); D.db.prepare(`UPDATE "${ent}" SET agent=NULL WHERE code=?`).run(row.code); }
    else throw nf();
    D.bump(); D.audit(u.username, method === 'POST' ? 'agent_link' : 'agent_unlink', ent, row.code, { agent: a.code }); return send(res, 200, { ok: true }), true;
  }
  if (p[2] === 'payouts') {   // المدفوع للوكيل من عمولته
    if (!canPay(u)) throw forbid('تسجيل المدفوع للوكيل للإدارة والحسابات');
    if (method === 'POST' && !p[3]) { const b = await readBody(req); const amt = money(b.amount, bad, 'المبلغ'); if (!(amt > 0)) throw bad('اكتب المبلغ المدفوع'); const date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : K.todayISO();
      D.db.prepare('INSERT INTO agent_payouts(agent,amount,date,note,by,by_name,at) VALUES(?,?,?,?,?,?,?)').run(a.code, amt, date, clip(b.note, 200) || null, u.username, u.name || u.username, D.now()); D.audit(u.username, 'agent_payout', 'agents', a.code, { amount: amt, date }); return send(res, 200, { ok: true }), true; }
    if (method === 'DELETE' && p[3]) { if (!EX.isMgr(u)) throw forbid('حذف دفعة للإدارة فقط'); const r = D.db.prepare('SELECT * FROM agent_payouts WHERE id=? AND agent=?').get(+p[3], a.code); if (!r) throw nf();
      D.db.prepare('DELETE FROM agent_payouts WHERE id=?').run(r.id); D.audit(u.username, 'agent_payout_delete', 'agents', a.code, { amount: r.amount, date: r.date }); return send(res, 200, { ok: true }), true; }
    throw nf();
  }
  throw nf();
}

module.exports = { ROLE, ST, TRACKS, route, createFromSignup, activeAgent, byCode, stats, defaults };
