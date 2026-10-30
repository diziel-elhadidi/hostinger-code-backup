'use strict';
// بوابة الأطراف: حساب دخول خاص بكل طرف (عميل / مورد / مالك / بروكر) يرى بياناته هو فقط.
//   /api/portal/*            للطرف نفسه (role = portal). الطرف يُؤخذ من الجلسة دائماً وليس من الطلب.
//   /api/portal-accounts     للإدارة: إنشاء الحسابات وتعطيلها وتحديد صلاحياتها.
// ما يراه كل نوع:
//   العميل: رحلاته (بدون اسم المورد أو سعره).  المورد والمالك: رحلات شاحناتهم وتراخيصها (بدون اسم العميل أو سعره).
//   الأسعار وكشف الحساب تظهر فقط لو صلاحية accounts مفعّلة للحساب.
// الطرف يقدر يضيف من تطبيقه: العميل طلب نقل، والمورد شاحنة أو سائق. كل إضافة تبقى معلّقة حتى توافق الإدارة.
const crypto = require('node:crypto');
const M = require('./meta'); const D = require('./db'); const K = require('./compute'); const TR = require('./track'); const AP = require('./approve');

const ROLE = 'portal';
const STAGES = ['جاري التنفيذ', 'تم التحميل', 'في الطريق', 'تم التسليم'];
const ACTIVE = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];
const PERM_LABELS = { owner: 'شخص مفوَّض: يضيف موظفي مؤسسته ويحدد صلاحياتهم', accounts: 'رؤية الحسابات والأسعار', driver_phone: 'رؤية تليفون السائق أثناء الرحلة', map: 'رؤية موقع الشاحنة على الخريطة أثناء الرحلة', request: 'طلب نقل جديد', approve_truck: 'الموافقة على السيارة المرشّحة أو رفضها', fleet: 'إضافة شاحنات وسائقين', quote: 'الرد على طلبات عروض الأسعار', offers: 'اختيار عرض السعر على الطلب (قبول أو رفض)' };
// أي صلاحية تخص أي نوع طرف (العميل يطلب ويوافق على السيارة، المورد يضيف شاحنات وسائقين)
const PERM_KINDS = { quote: ['supplier'], offers: ['client'], request: ['client'], approve_truck: ['client'], driver_phone: ['client'], fleet: ['supplier'], map: ['client', 'supplier', 'owner'] };
const permKeysFor = (kind) => Object.keys(PERM_LABELS).filter(k => !PERM_KINDS[k] || PERM_KINDS[k].includes(kind));
const rawPerms = (u) => { let p = {}; try { p = JSON.parse(u.perms || '{}') || {}; } catch {} return p; };
// الحسابات اللي أنشأتها الشركة أو التسجيل الذاتي هي حساب (المفوَّض) ولها كل صلاحيات التشغيل. موظف المؤسسة (member) صلاحياته اللي حددها المفوَّض فقط.
const permsOf = (u) => { const p = rawPerms(u); const member = p.member === true; const on = (k) => member ? p[k] === true : p[k] !== false;
  return { accounts: p.accounts === true, driver_phone: p.driver_phone !== false, map: p.map !== false, request: on('request'), approve_truck: on('approve_truck'), fleet: on('fleet'), quote: on('quote'), offers: on('offers'), owner: !member && p.owner !== false, member, pending: p.pending === true }; };
const MAX_TEAM = 15;
const loginBlockReason = (userRow) => userRow.role === ROLE && rawPerms(userRow).pending === true ? 'الحساب لسه مستني موافقة الشركة. هيتفعّل أول ما يتراجع.' : null;
const teamPending = () => D.db.prepare('SELECT * FROM users WHERE role=? AND active=0 ORDER BY id').all(ROLE).filter(r => rawPerms(r).pending === true).map(r => { const pa = D.getRow('parties', r.party || ''); return { id: r.id, username: r.username, name: r.name, party: r.party, party_name: pa ? pa.name : '', by: rawPerms(r).by || '', at: r.created_at }; });
const extStatus = (s) => s === 'مقفلة مالياً' ? 'تم التسليم' : s;    // الإقفال المالي شأن داخلي
const canMap = (kind, perms) => perms.map && kind !== 'broker';
const kindOf = (p) => p.type.startsWith('عميل') ? 'client' : p.type === 'مورد' ? 'supplier' : p.type === 'مالك فرد' ? 'owner' : 'broker';
const mineOps = (c, code, kind) => c.R.operations.filter(o => AP.isApproved(o)).filter(o => kind === 'client' ? o.client === code : kind === 'supplier' ? o.supplier === code : kind === 'owner' ? (o._o1 === code || o._o2 === code) : o.broker === code)
  .sort((a, b) => (b.start_date || '').localeCompare(a.start_date || '') || b.id - a.id);

function shipment(c, o, kind, perms) {
  const of_ = c.maps.off.get(o.offer) || {}; const d = c.maps.drv.get(o.driver); const st = extStatus(o.status);
  const s = { code: o.code, start_date: o.start_date, from_place: o.from_place || '', to_place: o.to_place || '', cargo: o.cargo || of_.cargo || '', tons: o.tons ?? of_.tons ?? null, plate: o.plate, status: st, stage: STAGES.indexOf(st), cancelled: o.status === 'ملغاة', delivery_date: o.delivery_date || null, on_time: o.on_time || null };
  if (kind !== 'broker') s.driver_name = o.driver_name || '';
  if (kind === 'client' && perms.driver_phone && ACTIVE.includes(o.status) && d) s.driver_phone = d.phone || '';
  if (kind === 'supplier' || kind === 'owner') s.truck = o.truck;
  if (canMap(kind, perms) && ACTIVE.includes(o.status)) { const lv = TR.live(o.code, true); if (lv) s.live = lv; }   // موقع الشاحنة والرحلة جارية فقط
  if (perms.accounts && kind === 'client') Object.assign(s, { currency: o.c_cur, price: o.client_price ?? null, invoiced: o.cinv, paid: o.camt, remaining: o.crem, pay_status: o.cst }, o._kx ? { commission: { currency: o.k_cur, invoiced: o.kinv, paid: o.kamt, remaining: o.krem } } : {});
  if (perms.accounts && kind === 'supplier') Object.assign(s, { currency: o.s_cur, price: o.supplier_price ?? null, invoiced: o.sinv, paid: o.samt, remaining: o.srem, pay_status: o.sst, settle_status: o.settle_status });
  if (kind === 'client' || kind === 'supplier' || kind === 'owner') { const dv = K.detView(o, kind === 'client' ? 'client' : 'supplier', !!perms.accounts && kind !== 'owner'); if (dv) s.det = dv; }
  if (kind !== 'broker') { const cv = K.calcView(o); if (cv) s.calc = cv; }
  if (kind === 'client' || kind === 'supplier') { const rv = require('./rent').partyView(o, kind, !!perms.accounts); if (rv) s.rent = rv; }   // فواتير الإيجار المعتمدة على الرحلة   // طريقة الحساب والكمية (من غير أسعار)
  if (kind === 'supplier') s.pod = o._pod > 0;
  if (kind === 'client' && o.client_ok) { const t = c.maps.trk.get(o.truck); Object.assign(s, { client_ok: o.client_ok, client_ok_note: o.client_ok_note || '', truck_type: t ? t.type || '' : '', trailer: o.trailer || '', can_decide: perms.approve_truck && o.status === 'جاري التنفيذ' && o.client_ok !== 'موافق' }); }
  return s;
}
// مراحل الرحلة بأوقاتها، من سجل التدقيق
function timeline(code) {
  const out = [];
  for (const r of D.db.prepare("SELECT at, action, detail FROM audit WHERE entity='operations' AND code=? ORDER BY id").all(code)) {
    let d = {}; try { d = JSON.parse(r.detail || '{}') || {}; } catch {}
    if (r.action === 'create') out.push({ status: extStatus(d.status || 'جاري التنفيذ'), at: r.at }); else if (r.action === 'update' && d.status) out.push({ status: extStatus(d.status), at: r.at });
  }
  return out.filter((x, i) => i === 0 || x.status !== out[i - 1].status);
}
// طلب النقل كما يراه العميل
const REQ_STATE = { 'جديد': 'جاري التسعير', 'قيد التسعير': 'جاري التسعير', 'مرسل للعميل': 'تم إرسال عرض السعر', 'تفاوض': 'تم إرسال عرض السعر', 'تم الاتفاق': 'تم الاتفاق', 'مرفوض': 'مرفوض', 'ملغي': 'ملغي' };
function requestView(f, perms, c) {
  const st = f.approval === AP.PENDING ? 'بانتظار موافقة الشركة' : f.approval === AP.NO ? 'مرفوض' : (REQ_STATE[f.status] || f.status);
  const r = { code: f.code, date: f.date, from_place: f.from_place || '', to_place: f.to_place || '', cargo: f.cargo || '', tons: f.tons ?? null, trucks_needed: f.trucks_needed ?? null, state: st, note: f.approval === AP.NO ? (f.approval_note || '') : (['مرفوض', 'ملغي'].includes(f.status) ? f.reason || '' : ''), trips: f.ops_count || 0, currency: K.curOf(f.currency) };
  if (perms.accounts && ['مرسل للعميل', 'تفاوض', 'تم الاتفاق'].includes(f.status) && AP.isApproved(f)) r.price = f.price ?? null;
  if (f.det_terms) r.det = { terms: f.det_terms, rate: 'price' in r ? f.det_rate ?? null : null };
  if (f.calc_terms) r.calc = { terms: f.calc_terms, unit: K.calcUnit(f), unit_price: 'price' in r && K.calcBasis(f) ? f.unit_price ?? null : null };   // طريقة الحساب: البند للكل، وسعر الوحدة لمن يرى السعر   // بند العطلات: الشرط للكل، وسعر اليوم لمن يرى السعر
  // الطلب منشور للموردين: العميل يشوف العروض بسعر العميل ويختار
  if (c && perms.offers && !['مرفوض', 'ملغي'].includes(f.status)) { const m = require('./quotes').forClient(c, f, D.now()); if (m) { r.market = m; if (m.left > 0 && f.approval !== AP.PENDING && f.approval !== AP.NO) r.state = m.offers.some(o => o.can_choose) ? 'اختار من العروض' : 'بنجمع لك عروض'; } }
  return r;
}
function context(u) { const c = K.computeAll(); const p = c.maps.par.get(u.party); if (!p) return null; return { c, p, kind: kindOf(p), perms: permsOf(u) }; }

function home(u) {
  const x = context(u); if (!x) return null; const { c, p, kind, perms } = x; const S = c.S; const ops = mineOps(c, p.code, kind); const month = c.today.slice(0, 7);
  const out = { party: { code: p.code, name: p.name, type: p.type }, kind, perms, company: { name: S.company_name, whatsapp: S.emergency_whatsapp || '' },
    summary: { total: ops.length, need_ok: kind === 'client' && perms.approve_truck ? ops.filter(o => o.status === 'جاري التنفيذ' && o.client_ok && o.client_ok !== 'موافق').length : 0, active: ops.filter(o => ACTIVE.includes(o.status)).length, delivered_month: ops.filter(o => ['تم التسليم', 'مقفلة مالياً'].includes(o.status) && (o.delivery_date || '').startsWith(month)).length },
    shipments: ops.slice(0, 150).map(o => shipment(c, o, kind, perms)) };
  if (perms.accounts) out.account = { currency: K.BASE, fx: (p._fx || []).map(x => ({ cur: x.cur, invoiced: x.invoiced, paid: x.paid, balance: x.balance, overdue: x.overdue, pending: x.pending ?? null })), invoiced: p.invoiced, paid: p.paid, balance: p.balance, overdue: p.overdue, pending: p.pending ?? null, direction: kind === 'client' ? 'المستحق عليك للشركة' : 'المستحق لك على الشركة', credit_days: p.credit_days ?? null };
  if (kind === 'supplier' || kind === 'owner') out.trucks = c.R.trucks.filter(t => kind === 'supplier' ? t.supplier === p.code : (t.owner1 === p.code || t.owner2 === p.code)).map(t => ({ code: t.code, head_plate: t.head_plate, trailer_plate: t.trailer_plate || '', type: t.type, status: t.status, license_status: t.license_status, nearest_exp: t.nearest_exp, days_left: t.days_left, approval: t.approval, approval_note: t.approval_note || '' }));
  if (kind === 'supplier') out.drivers = c.R.drivers.filter(d => (c.maps.supDrivers.get(p.code) || new Set()).has(d.code)).map(d => ({ code: d.code, name: d.name, phone: d.phone || '', status: d.status, license_status: d.license_status, license_exp: d.license_exp || null, approval: d.approval, approval_note: d.approval_note || '' }));
  if (kind === 'supplier' && perms.quote) { out.quotes = require('./quotes').forSupplier(c, p.code, true); out.summary.quotes_open = out.quotes.filter(q => q.status === 'بانتظار الرد' && q.open).length; }
  if (kind === 'supplier' && perms.fleet) out.lists = { truck_types: S.lists.truck_types, brands: S.lists.brands, license_classes: S.lists.license_classes };
  if (kind === 'client') out.requests = c.R.offers.filter(f => f.client === p.code).sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id - a.id).slice(0, 60).map(f => requestView(f, perms, c));
  if (out.requests) { out.summary.offers_open = out.requests.filter(r => r.market && r.market.left > 0 && r.market.offers.some(o => o.can_choose)).length; out.summary.offers_gone = out.requests.filter(r => r.market && r.market.withdrawn.length).length; }
  return out;
}
function oneShipment(u, code) {
  const x = context(u); if (!x) return null; const o = mineOps(x.c, x.p.code, x.kind).find(r => r.code === code); if (!o) return null;
  const s = shipment(x.c, o, x.kind, x.perms); if (s.live) s.path = TR.pathOf(o.code);
  if (x.perms.accounts && (x.kind === 'client' || x.kind === 'supplier')) {   // تفاصيل حساب النقلة لصاحبها فقط (جانبه هو)
    const cl = x.kind === 'client'; const has = cl ? o.c_rate != null : o.s_rate != null; const n = (v) => +v || 0;
    if (has) s.breakdown = [[K.calcBasis(o) ? `الكمية المحتسبة (${K.calcUnit(o)})` : 'الوزن / العدد', (cl ? o._qc : o._qs) ?? null, 'num'], ['النولون', n(cl ? o.c_rate : o.s_rate)], ['بياتات', n(cl ? o.c_overnight : o.s_overnight)], [o._det_on && (cl ? o.det_days : o.det_days_s) ? `عطلات (${cl ? o.det_days : o.det_days_s} يوم)` : 'عطلات', n(cl ? o.c_det : o.s_det)], ['رسوم طريق', n(cl ? o.c_road : o.s_road)], [cl ? 'عمولة' : 'إكرامية', n(cl ? (o._kx ? 0 : o.commission_amt) : o.s_tip)], ['الإجمالي', cl ? o.client_price : o.supplier_price, 'sum'],
      ...(cl && o.c_vat_amt ? [['ضريبة القيمة المضافة', o.c_vat_amt]] : []), ['يخصم: عهدة', n(cl ? o.c_custody : o.s_custody)], ['يخصم: خصم مكتب', n(cl ? o.c_office : o.s_office)], ['يخصم: عجز', n(cl ? o.c_short : o.s_short)], ['القيمة النهائية', cl ? o.cinv : o.sinv, 'sum'], ...(cl || o._settled ? [['الدفعات', cl ? o.camt : o.samt], ['المتبقي', cl ? o.crem : o.srem, 'sum']] : [])].filter(r => r[2] === 'sum' || (r[1] != null && r[1] !== 0)).map(([l, v, k]) => ({ l, v, k: k || '' }));
  }
  return Object.assign(s, { timeline: timeline(o.code), stages: STAGES });
}
function statement(u, cur) {
  const x = context(u); if (!x || !x.perms.accounts) return null; const s = K.statement(x.p.code, cur);
  return { currency: s.currency, currencies: s.currencies, direction: x.kind === 'client' ? 'المستحق عليك للشركة' : 'المستحق لك على الشركة', totals: { invoiced: s.party.invoiced, paid: s.party.paid, balance: s.party.balance, overdue: s.party.overdue, pending: s.party.pending ?? null },
    extra_label: s.extra_label, lines: s.lines.map(l => { const { code, ref_no, notes, doc_no, ...y } = l; return y; }) };   // الملاحظات ورقم المستند بيانات داخلية لا تظهر للطرف
}

// ---------- إدارة حسابات الأطراف (للإدارة) ----------
const PW_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';   // بدون الحروف والأرقام المتشابهة (0/o, 1/l/i)
const tempPassword = () => Array.from({ length: 10 }, () => PW_CHARS[crypto.randomInt(PW_CHARS.length)]).join('');
const accRow = (r) => ({ id: r.id, username: r.username, name: r.name, active: !!r.active, perms: permsOf(r), must_change: !!r.must_change, last_login: r.last_login || null, created_at: r.created_at, member: rawPerms(r).member === true, pending: rawPerms(r).pending === true, by: rawPerms(r).by || '' });
const newUsername = (party) => { const baseName = party.code.toLowerCase(); let username = baseName, n = 1; while (D.db.prepare('SELECT 1 FROM users WHERE username=?').get(username)) username = `${baseName}-${++n}`; return username; };

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = ctx;

  if (p[0] === 'portal') {
    if (u.role !== ROLE) throw forbid('هذه الصفحة لحسابات الأطراف فقط');
    if (method === 'POST' || (method === 'PUT' && p[1] === 'team' && p[2])) {
      const x = context(u); if (!x) throw nf('الطرف المرتبط بالحساب غير موجود'); const { c, p: party, kind } = x; const b = await readBody(req); const pick = (keys) => Object.fromEntries(keys.filter(k => b[k] != null && b[k] !== '').map(k => [k, b[k]]));
      const waiting = (e, f) => c.R[e].filter(r => f(r) && r.approval === AP.PENDING).length;
      // ---- فريق المؤسسة: المفوَّض يضيف موظفيه ويحدد صلاحياتهم. الحساب الجديد يشتغل بعد موافقة الشركة. ----
      if (p[1] === 'team') {
        if ((method === 'PUT') !== !!p[2]) throw nf();
        if (!x.perms.owner) throw forbid('إدارة موظفي المؤسسة للشخص المفوَّض فقط');
        const allowed = permKeysFor(kind).filter(k => k !== 'owner' && (!['accounts', 'driver_phone', 'map'].includes(k) || x.perms[k]));   // المفوَّض لا يمنح صلاحية ليست عنده
        const teamPerms = (src, base) => { const o = Object.assign({}, base); for (const k of Object.keys(PERM_LABELS)) if (k !== 'owner') o[k] = allowed.includes(k) && !!(src && src[k]); return o; };
        if (!p[2]) {
          const name = String(b.name || '').trim().slice(0, 80); if (name.length < 3) throw bad('اكتب اسم الموظف');
          if (D.db.prepare('SELECT COUNT(*) c FROM users WHERE role=? AND party=?').get(ROLE, party.code).c > MAX_TEAM) throw bad(`الحد الأقصى ${MAX_TEAM} حساب للمؤسسة. عطّل حساباً قديماً أو تواصل مع الشركة.`);
          const username = newUsername(party); const pw = tempPassword(); const hh = D.hashPw(pw); const perms = teamPerms(b.perms, { member: true, pending: true, owner: false, by: u.username });
          const id = D.db.prepare('INSERT INTO users(username,name,role,salt,hash,party,perms,must_change,active,created_at) VALUES(?,?,?,?,?,?,?,1,0,?)').run(username, name, ROLE, hh.salt, hh.hash, party.code, JSON.stringify(perms), D.now()).lastInsertRowid;
          D.audit(u.username, 'team_create', 'parties', party.code, { username, name, perms }); D.bump();
          return send(res, 200, { id: Number(id), username, password: pw, pending: true }), true;      // كلمة المرور المؤقتة تظهر مرة واحدة فقط
        }
        const t = D.db.prepare('SELECT * FROM users WHERE id=? AND role=? AND party=?').get(+p[2], ROLE, party.code); if (!t || rawPerms(t).member !== true) throw nf('الحساب غير موجود'); const cur = rawPerms(t); const out = { ok: true }; const log = {};
        if ('name' in b && String(b.name).trim().length >= 3) { D.db.prepare('UPDATE users SET name=? WHERE id=?').run(String(b.name).trim().slice(0, 80), t.id); log.name = true; }
        if ('perms' in b) { const np = teamPerms(b.perms, cur); D.db.prepare('UPDATE users SET perms=? WHERE id=?').run(JSON.stringify(np), t.id); log.perms = np; }
        if ('active' in b) { if (b.active && cur.pending) throw bad('الحساب لسه مستني موافقة الشركة'); if (b.active && cur.rejected) throw bad('الشركة رفضت الحساب ده. تواصل مع الشركة.'); D.db.prepare('UPDATE users SET active=? WHERE id=?').run(b.active ? 1 : 0, t.id); if (!b.active) D.db.prepare('DELETE FROM sessions WHERE user_id=?').run(t.id); log.active = !!b.active; }
        if (b.reset) { const pw = tempPassword(); const hh = D.hashPw(pw); D.db.prepare('UPDATE users SET salt=?, hash=?, must_change=1 WHERE id=?').run(hh.salt, hh.hash, t.id); D.db.prepare('DELETE FROM sessions WHERE user_id=?').run(t.id); out.password = pw; out.username = t.username; log.reset = true; }
        D.audit(u.username, 'team_update', 'parties', party.code, Object.assign({ username: t.username }, log)); D.bump();
        return send(res, 200, out), true;
      }
      if (p[1] === 'requests' && !p[2] && kind === 'client') {       // طلب نقل جديد من العميل
        if (!x.perms.request) throw forbid('حسابك مالوش صلاحية طلب نقل. كلّم الشخص المفوَّض في مؤسستك.');
        if (!String(b.from_place || '').trim() || !String(b.to_place || '').trim()) throw bad('اكتب مكان التحميل ومكان التسليم');
        if (waiting('offers', r => r.client === party.code) >= 20) throw bad('عندك طلبات كتير لسه بتتراجع. استنى الرد عليها أولاً.');
        const { out } = ctx.prepare('offers', Object.assign(pick(['from_place', 'to_place', 'cargo', 'tons', 'trucks_needed', 'notes']), { client: party.code, status: 'جديد' }), { role: 'sales', username: u.username, name: u.name }, null, { source: 'تطبيق' });
        const code = D.tx(() => D.insert('offers', out, u.username)); const NT = require('./notify');
        NT.safe(() => NT.notify(NT.staff(M.MANAGERS), { title: 'طلب نقل جديد من عميل', body: `${party.name}: ${out.from_place} ← ${out.to_place}. محتاج مراجعتك وموافقتك.`, url: '/staff/#/approvals', tag: code }));
        return send(res, 200, { code }), true;
      }
      if (p[1] === 'requests' && p[2] && p[3] === 'offers' && p[4] && kind === 'client') return send(res, 200, require('./quotes').clientDecide(ctx, x, p[2], p[4], b)), true;   // العميل يقبل أو يرفض عرض مورد على طلبه
      if (p[1] === 'shipments' && p[2] && p[3] === 'truck' && kind === 'client') {   // العميل يوافق على السيارة والسائق المرشحين لرحلته أو يرفضهم بسبب
        if (!x.perms.approve_truck) throw forbid('حسابك مالوش صلاحية الموافقة على السيارات. كلّم الشخص المفوَّض في مؤسستك.');
        const o = mineOps(c, party.code, kind).find(r => r.code === p[2]); if (!o) throw nf('الرحلة غير موجودة'); if (!o.client_ok) throw bad('الرحلة دي مش محتاجة موافقتك على السيارة');
        if (o.status !== 'جاري التنفيذ') throw bad('الرحلة بدأت بالفعل'); if (o.client_ok === 'موافق') throw bad('وافقت على السيارة دي بالفعل');
        const ok = b.ok === true; const note = String(b.note || '').trim().slice(0, 300); if (!ok && !note) throw bad('اكتب سبب الرفض عشان نرشّح سيارة مناسبة');
        D.tx(() => { D.update('operations', o.code, { client_ok: ok ? 'موافق' : 'مرفوض', client_ok_at: D.now(), client_ok_note: ok ? null : note }, u.username); D.audit(u.username, ok ? 'client_truck_ok' : 'client_truck_reject', 'operations', o.code, { truck: o.truck, driver: o.driver, note: note || undefined }); });
        return send(res, 200, { ok: true }), true;
      }
      if (p[1] === 'quotes' && p[2] && kind === 'supplier') return send(res, 200, require('./quotes').portalReply(ctx, x, p[2], b)), true;   // المورد يرد على طلب عرض سعر
      if (['trucks', 'drivers'].includes(p[1]) && kind === 'supplier' && !x.perms.fleet) throw forbid('حسابك مالوش صلاحية إضافة شاحنات أو سائقين. كلّم الشخص المفوَّض في مؤسستك.');
      if (p[1] === 'trucks' && kind === 'supplier') {       // المورد يضيف شاحنة
        if (waiting('trucks', r => r.supplier === party.code) >= 50) throw bad('عندك شاحنات كتير لسه بتتراجع. استنى اعتمادها أولاً.');
        const actor = { role: 'data', username: u.username, name: u.name }; const tp = String(b.trailer_plate || '').trim();
        const { out } = ctx.prepare('trucks', Object.assign(pick(['head_plate', 'type', 'brand', 'model', 'year', 'tons', 'head_exp', 'insurance_exp', 'notes']), { supplier: party.code }), actor, null, { source: 'تطبيق' });
        // لوحة المقطورة: لو المقطورة متسجلة للمورد ده تتربط، وإلا تتسجل مقطورة جديدة بانتظار الموافقة
        let tl = null; if (tp) { const ID = require('./identity'); const k = ID.plateKey(tp); const ex = c.R.trailers.find(r => ID.plateKey(r.plate) === k); if (ex && ex.supplier !== party.code) throw bad(`المقطورة ${tp} مسجّلة لمورد تاني`); if (ex) tl = { code: ex.code };
          else tl = ctx.prepare('trailers', { plate: tp, supplier: party.code, license_exp: b.trailer_exp || null }, actor, null, { source: 'تطبيق' }).out; }
        return send(res, 200, { code: D.tx(() => { let tcode = tl && tl.code; if (tl && !tl.code) tcode = D.insert('trailers', tl, u.username); if (tcode) out.trailer = tcode; return D.insert('trucks', out, u.username); }) }), true;
      }
      if (p[1] === 'drivers' && kind === 'supplier') {      // المورد يضيف سائق
        if (waiting('drivers', r => r.supplier === party.code) >= 50) throw bad('عندك سائقين كتير لسه بيتراجعوا. استنى اعتمادهم أولاً.');
        const { out } = ctx.prepare('drivers', pick(['name', 'national_id', 'phone', 'license_no', 'license_class', 'license_exp']), { role: 'data', username: u.username, name: u.name }, null, { source: 'تطبيق' }); out.supplier = party.code;   // مين سجّله (للعرض في تطبيقه فقط). السائق نفسه مش تابع لمورد
        return send(res, 200, { code: D.tx(() => D.insert('drivers', out, u.username)) }), true;
      }
      throw nf();
    }
    if (method !== 'GET') throw nf();
    if (p[1] === 'home') { const h = home(u); if (!h) throw nf('الطرف المرتبط بالحساب غير موجود'); return send(res, 200, h), true; }
    if (p[1] === 'shipment' && p[2]) { const s = oneShipment(u, p[2]); if (!s) throw nf('الرحلة غير موجودة'); return send(res, 200, s), true; }
    if (p[1] === 'team') { const x = context(u); if (!x) throw nf(); if (!x.perms.owner) throw forbid('إدارة موظفي المؤسسة للشخص المفوَّض فقط');
      const keys = permKeysFor(x.kind).filter(k => k !== 'owner' && (!['accounts', 'driver_phone', 'map'].includes(k) || x.perms[k]));
      const rows = D.db.prepare('SELECT * FROM users WHERE role=? AND party=? ORDER BY id').all(ROLE, x.p.code).filter(r => rawPerms(r).member === true);
      return send(res, 200, { members: rows.map(r => Object.assign(accRow(r), { rejected: rawPerms(r).rejected === true })), labels: Object.fromEntries(keys.map(k => [k, PERM_LABELS[k]])), max: MAX_TEAM }), true; }
    if (p[1] === 'statement') { const s = statement(u, url ? url.searchParams.get('cur') : null); if (!s) throw forbid('الحسابات غير مفعّلة لهذا الحساب'); return send(res, 200, s), true; }
    throw nf();
  }

  if (p[0] === 'portal-accounts') {
    if (!M.MANAGERS.includes(u.role)) throw forbid('إدارة حسابات الأطراف لمدير النظام والمدير التنفيذي');
    if (method === 'GET') { const code = url.searchParams.get('party');
      const rows = code ? D.db.prepare('SELECT * FROM users WHERE role=? AND party=? ORDER BY id').all(ROLE, code) : D.db.prepare('SELECT * FROM users WHERE role=? ORDER BY id').all(ROLE);
      const pa = code ? D.getRow('parties', code) : null; const keys = pa ? permKeysFor(kindOf(pa)) : Object.keys(PERM_LABELS);
      return send(res, 200, { accounts: rows.map(r => Object.assign(accRow(r), { party: r.party })), perm_labels: Object.fromEntries(keys.map(k => [k, PERM_LABELS[k]])) }), true; }
    const b = await readBody(req);
    // صلاحيات يحددها موظف الشركة: تحافظ على علامات الحساب (موظف مؤسسة / بانتظار الموافقة)
    const cleanPerms = (x, cur) => { const c0 = cur || {}; const o = { accounts: !!(x && x.accounts), driver_phone: !(x && x.driver_phone === false), map: !(x && x.map === false) };
      for (const k of ['request', 'approve_truck', 'fleet']) o[k] = c0.member ? !!(x && x[k]) : !(x && x[k] === false);
      o.owner = c0.member ? false : !(x && x.owner === false); for (const k of ['member', 'pending', 'rejected', 'by']) if (c0[k] !== undefined) o[k] = c0[k]; return JSON.stringify(o); };
    if (method === 'POST' && !p[1]) {
      const party = D.getRow('parties', String(b.party || '')); if (!party) throw bad('الطرف غير موجود'); if (party.status === 'غير نشط') throw bad('الطرف غير نشط'); if (!AP.isApproved(party)) throw bad('الطرف لسه مستني موافقة الإدارة');
      const username = newUsername(party);
      const pw = tempPassword(); const h = D.hashPw(pw); const name = String(b.name || party.contact || party.name).trim().slice(0, 80);
      const id = D.db.prepare('INSERT INTO users(username,name,role,salt,hash,party,perms,must_change,active,created_at) VALUES(?,?,?,?,?,?,?,1,1,?)').run(username, name, ROLE, h.salt, h.hash, party.code, cleanPerms(b.perms), D.now()).lastInsertRowid;
      D.audit(u.username, 'portal_account_create', 'parties', party.code, { username, perms: JSON.parse(cleanPerms(b.perms)) });
      return send(res, 200, { id: Number(id), username, password: pw }), true;      // كلمة المرور المؤقتة تظهر مرة واحدة فقط
    }
    if (method === 'PUT' && p[1]) {
      const t = D.db.prepare('SELECT * FROM users WHERE id=? AND role=?').get(+p[1], ROLE); if (!t) throw nf('الحساب غير موجود'); const out = { ok: true }; const log = {};
      if ('name' in b && String(b.name).trim()) { D.db.prepare('UPDATE users SET name=? WHERE id=?').run(String(b.name).trim().slice(0, 80), t.id); log.name = true; }
      if ('perms' in b) { const np = cleanPerms(b.perms, rawPerms(t)); D.db.prepare('UPDATE users SET perms=? WHERE id=?').run(np, t.id); log.perms = JSON.parse(np); }
      // موافقة الشركة على حساب موظف أضافه المفوَّض (أو رفضه بسبب)
      if ('approve' in b) { const cur = rawPerms(D.db.prepare('SELECT * FROM users WHERE id=?').get(t.id)); if (!cur.pending) throw bad('الحساب مش مستني موافقة');
        if (b.approve) { delete cur.pending; delete cur.rejected; D.db.prepare('UPDATE users SET perms=?, active=1 WHERE id=?').run(JSON.stringify(cur), t.id); log.approved = true; }
        else { const note = String(b.note || '').trim().slice(0, 300); if (!note) throw bad('اكتب سبب الرفض'); delete cur.pending; cur.rejected = true; cur.reject_note = note; D.db.prepare('UPDATE users SET perms=?, active=0 WHERE id=?').run(JSON.stringify(cur), t.id); log.rejected = note; }
        D.bump(); }
      if ('active' in b && !('approve' in b)) { if (b.active && rawPerms(D.db.prepare('SELECT * FROM users WHERE id=?').get(t.id)).pending) throw bad('الحساب مستني الموافقة. استخدم زر (اعتماد الحساب).'); D.db.prepare('UPDATE users SET active=? WHERE id=?').run(b.active ? 1 : 0, t.id); if (!b.active) D.db.prepare('DELETE FROM sessions WHERE user_id=?').run(t.id); log.active = !!b.active; }
      if (b.reset) { const pw = tempPassword(); const h = D.hashPw(pw); D.db.prepare('UPDATE users SET salt=?, hash=?, must_change=1 WHERE id=?').run(h.salt, h.hash, t.id); D.db.prepare('DELETE FROM sessions WHERE user_id=?').run(t.id); out.password = pw; out.username = t.username; log.reset = true; }
      D.audit(u.username, 'portal_account_update', 'parties', t.party, Object.assign({ username: t.username }, log));
      return send(res, 200, out), true;
    }
    throw nf();
  }
  return false;
}
module.exports = { route, ROLE, home, oneShipment, statement, permsOf, kindOf, tempPassword, PERM_LABELS, loginBlockReason, teamPending };
