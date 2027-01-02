'use strict';
const APPR = require('./approval');   // APPROVAL-DEFAULT-1227: الاسم AP محجوز في الملف ده
// وكيل ديزل: شريك محلي بيستقطب سائقين وملاك سيارات للتسجيل على ديزل ويتابع تشغيلهم، وله عمولة.
//   مصادر ربح الوكيل (من دراسة نموذج الوكيل): عمولة تسجيل ثابتة لكل سائق أو مالك يتسجّل ويتفعّل (يشتغل أول نقلة)،
//   ونسبة من قيمة النقلات التي تنفذها السيارات والسائقون المسجلون عن طريقه. (عمولة إدارة سيارات الغير بين الوكيل والمالك مباشرة، لا من ديزل)
//   /api/agent/home               للوكيل نفسه (role = agent): أرقامه وسائقينه وموردينه ونقلاتهم وعمولته ومدفوعاته
//   /api/agents ...               للإدارة: قائمة الوكلاء، التفاصيل، تعديل النسب والحالة، ربط سائق/مورد بوكيل، وتسجيل المدفوع للوكيل
const M = require('./meta'); const D = require('./db'); const K = require('./compute'); const EX = require('./extras');
const AP = { isApproved: (r) => require('./approve').isApproved(r) };   // متأخر: approve يحمّل onboard الذي يحمّل هذا الملف

const ROLE = 'agent';
const ST = { on: 'نشط', off: 'موقوف' };
const TRACKS = ['استقطاب سائقين وملاك فقط', 'استقطاب ومتابعة تشغيل', 'إدارة أسطول (سيارات الغير)'];
const SUP_TYPES = ['مورد', 'مالك فرد', 'ورثة', 'قاصر', 'جهة'];
const DEF = { reg_fee: 500, trip_pct: 2 };
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const defaults = () => { const S = D.getSettings(); const f = +S.agent_reg_fee, t = +S.agent_trip_pct; return { reg_fee: Number.isFinite(f) && f >= 0 ? f : DEF.reg_fee, trip_pct: Number.isFinite(t) && t >= 0 ? t : DEF.trip_pct }; };
const money = (v, bad, l) => { const n = +v; if (!Number.isFinite(n) || n < 0 || n > 1e7) throw bad(l + ': رقم غير صحيح'); return r2(n); };
const pctOk = (v, bad) => { const n = +v; if (!Number.isFinite(n) || n < 0 || n > 50) throw bad('نسبة النقلات: من ٠ إلى ٥٠٪'); return r2(n); };

const byCode = (code) => D.db.prepare('SELECT * FROM agents WHERE code=?').get(String(code || ''));
const activeAgent = (code) => { const a = byCode(code); return a && a.status === ST.on ? a : null; };
// الوكيل الخاص بالحساب: بالدور (role=agent) أو بالهوية (طرف له سجل وكيل) — نفس المصدر، لا ربط يدوي
function agentOfUser(u) {
  try {
    if (u.role === ROLE) { const x = byCode(u.party); if (x) return x; }
    const pc = String(u.party || '');
    // AGENT-APP-LOCKED (١ يناير ٢٠٢٧): كان بيرجع null لما الحساب مالوش party — قبل ما يوصل للاستعلام
    // اللي فيه `user_id=?`. فحساب وكيل مربوط بسجل الوكيل عن طريق user_id كان بياخد ٤٠٣ على /api/agent/home
    // («حسابك مربوط بطرف مورد/مالك») وهو وكيل. الاستعلام بيتنفذ دلوقتي حتى لو party فاضي.
    const row = D.db.prepare('SELECT * FROM agents WHERE own_party=? OR code=? OR user_id=? ORDER BY (status=? ) DESC, id LIMIT 1').get(pc, pc, u.id, ST.on);
    return row || null;
  } catch (e) { return null; }
}
// AGENT-CODE-COLLISION (٢٩ ديسمبر ٢٠٢٦): الكود كان بيتولّد من «أكبر رقم + ١» — أي كود غير رقمي أو فجوة
// كانت بتخلي الكود الجديد يصطدم بـ UNIQUE(agents.code) والاعتماد يرجع «القيمة مكررة». بقى بيدوّر على أول كود فاضي.
function nextCode() {
  // AGENT-CODE-ISTEST (٢٩ ديسمبر ٢٠٢٦): الترقيم كان بيقرأ agents من الطبقة المفلترة (is_test=0)، فصف فحص مخفي بكود AG-005
  // كان بيخلي الترقيم يختار AG-005 تاني، والـUNIQUE على code يرفض اعتماد تسجيل الوكيل. القراءة بقت من الجدول الخام شامل صفوف الاختبار.
  const taken = new Set(D.withTest(() => D.db.prepare('SELECT code FROM agents').all()).map((r) => String(r.code || '').toUpperCase()));
  let n = 1;
  for (const c of taken) { const m = /^AG-(\d+)$/.exec(c); if (m) n = Math.max(n, parseInt(m[1], 10) + 1); }
  let code = 'AG-' + String(n).padStart(3, '0');
  while (taken.has(code.toUpperCase())) { n++; code = 'AG-' + String(n).padStart(3, '0'); }
  return code;
}

// إنشاء الوكيل من طلب تسجيل معتمد (بيتنادى من onboard.convert جوه نفس المعاملة)
function createFromSignup(s, user, b, admin, bad) {
  const d = defaults();
  // AGENT-REUSE (٢٩ ديسمبر ٢٠٢٦ — عطل اعتماد تسجيل الوكيل): لو فيه سجل وكيل بالفعل لنفس الحساب أو نفس الرقم،
  // الاعتماد بيكمّل عليه بدل ما ينشئ سجل تاني. قبل كده كان ممكن يطلع وكيلين لنفس الشخص أو يصطدم بالكود.
  const _ph = String(s.phone || '').trim();
  const _ex = D.db.prepare('SELECT * FROM agents WHERE user_id=? OR (phone IS NOT NULL AND phone=?) ORDER BY id LIMIT 1').get(user.id, _ph || null);
  if (_ex) {
    const _patch = { name: s.name || _ex.name, phone: _ph || _ex.phone || null, area: s.address || _ex.area || null };
    if (TRACKS.includes(s.contact) && !_ex.track) _patch.track = s.contact;
    if (b && b.reg_fee !== undefined && b.reg_fee !== '') _patch.reg_fee = money(b.reg_fee, bad, 'عمولة التسجيل');
    if (b && b.trip_pct !== undefined && b.trip_pct !== '') _patch.trip_pct = pctOk(b.trip_pct, bad);
    // agents ماعندهاش updated_at/updated_by — التحديث بأعمدة الجدول الحقيقية بس
    const _cols = Object.keys(_patch).filter((k) => _patch[k] !== undefined);
    if (_cols.length) D.db.prepare('UPDATE agents SET ' + _cols.map((k) => k + '=?').join(',') + ' WHERE code=?').run(..._cols.map((k) => _patch[k]), _ex.code);
    D.db.prepare('UPDATE users SET role=?, party=?, perms=NULL WHERE id=?').run(ROLE, _ex.code, user.id);
    try { require('./persons').onAccountCreated({ username: user.username, entity: 'agents', entity_code: _ex.code, role: 'وكيل' }); } catch (e) { }
    D.audit(admin.username, 'agent_reuse', 'agents', _ex.code, { signup: s.id, name: s.name });
    return _ex.code;
  }
  const code = nextCode();
  const fee = b.reg_fee !== undefined && b.reg_fee !== '' ? money(b.reg_fee, bad, 'عمولة التسجيل') : d.reg_fee; const pct = b.trip_pct !== undefined && b.trip_pct !== '' ? pctOk(b.trip_pct, bad) : d.trip_pct;
  const _nid = require('./persons').normNid((b && b.national_id) || s.national_id);
  D.db.prepare('INSERT INTO agents(code,user_id,name,phone,area,track,status,reg_fee,trip_pct,join_date,notes,created_at,created_by,national_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(code, user.id, s.name, s.phone || null, s.address || null, TRACKS.includes(s.contact) ? s.contact : null, ST.on, fee, pct, K.todayISO(), s.note || null, D.now(), admin.username, _nid || null);
  if (_nid) { try { require('./persons').linkAfterInsert('agents', code, { name: s.name, phone: s.phone, national_id: _nid, kind: 'فرد' }); } catch (e) { } }
  D.db.prepare('UPDATE users SET role=?, party=?, perms=NULL WHERE id=?').run(ROLE, code, user.id);
  try { require('./persons').onAccountCreated({ username: user.username, entity: 'agents', entity_code: code, role: 'وكيل' }); } catch (e) { }
  D.audit(admin.username, 'create', 'agents', code, { name: s.name, reg_fee: fee, trip_pct: pct }); return code;
}

// ---------- الأرقام: مين سجّله الوكيل، نقلاتهم، والعمولة المستحقة ----------
// بند 459 (دليل ملف:سطر — تصحيح وكيل غرفة العمليات ١٧ ديسمبر 2026): عمولة الوكيل ممنوعة فعليًا قبل إثبات التسليم.
// الدليل: agent.js:46 (هنا) — الشرط `+o._pod > 0` جزء لا يتجزأ من done(o)، و_pod نفسه (compute.js:302) عدّاد حقيقي
// لصور إثبات التسليم المرفوعة (pods.get(o.code) || 0) — مش علم افتراضي true. و agent.js:52 (stats()) بيستخدم
// done(o) بالظبط فلتر على كل نقلات الوكيل قبل حساب trips/commission — فمفيش نقلة من غير إثبات تسليم بتدخل
// حساب العمولة أصلاً. الناقص (زي ما الشيت بيقول) مش كود، لقطة شاشة أو تتبّع تحقق على نظام حي بس.
// قرار main ٢٢ ديسمبر ٢٠٢٦: كشوف العمولات بتتفلتر بالحالة المحاسبية (اتسلّمت/اتقفلت) + إثبات التسليم،
// مش بالموافقة الإدارية. الموافقة الإدارية مش حدث محاسبي، والنقلة اللي اتسلّمت فلوسها اتحركت.
// (قبل كده: AP.isApproved في الشرط ده كان بيصفّر عمولات كل النقلات المزروعة غير المعتمدة.)
const done = (o) => K.FIN_OP.has(o.status) && String(o.status || '') !== 'ملغاة' && (+o._pod > 0);   // نقلة اتسلّمت ومعتمدة وعليها إثبات تسليم مرفوع (p54h37: العمولة بإثبات التسليم فقط)
function stats(c, a) {
  // 2026-12-15: العلاقة من جداول الربط (كود بكود) — لا من العمود النصي
  const _Lk = require('./links'); const _dset = _Lk.agentDriverSet(a.code), _pset = _Lk.agentPartySet(a.code);
  const drivers = c.R.drivers.filter(x => _dset.has(String(x.code))), parties = c.R.parties.filter(x => _pset.has(String(x.code)) && SUP_TYPES.includes(x.type));
  const dset = new Set(drivers.map(x => x.code)), pset = new Set(parties.map(x => x.code)); const pct = +a.trip_pct || 0, fee = +a.reg_fee || 0;
  // WP-01 (قرار محمد 2026-12-20): طلبات الوكيل نفسه — عمولته عليها من حساب العربية وبتستحق له
  const _offM = new Map(((c && c.R && c.R.offers) || []).map((f) => [String(f.code), f]));
  const _acOf = (o) => require('./agentcomm').ofOperation(o, _offM.get(String(o.offer || '')));
  const ownOps = c.R.operations.filter(o => !K.TEST_FLAG(o) && done(o) && (() => { const ac = _acOf(o); return !!(ac && ac.agent === a.code); })());
  const ownSet = new Set(ownOps.map(o => String(o.code)));
  const ops = c.R.operations.filter(o => !K.TEST_FLAG(o) && done(o) && !ownSet.has(String(o.code)) && (dset.has(o.driver) || pset.has(o.supplier))).sort((x, y) => (y.delivery_date || y.start_date || '').localeCompare(x.delivery_date || x.start_date || '') || y.id - x.id);
  const ownTrips = ownOps.map(o => { const ac = _acOf(o) || {}; return { code: o.code, date: o.delivery_date || o.start_date || '', from_place: o.from_place || '', to_place: o.to_place || '', plate: o.plate || '', value: ac.base == null ? null : ac.base, commission: ac.amount == null ? null : ac.amount, pct: ac.pct || 0, note: 'طلب الوكيل نفسه — العمولة من حساب العربية' }; })
    .sort((x, y) => String(y.date || '').localeCompare(String(x.date || '')));
  const trips = ops.map(o => { const egp = o.s_cur === M.BASE_CUR && o.supplier_price != null; const value = egp ? r2(o.supplier_price) : null;
    return { code: o.code, date: o.delivery_date || o.start_date || '', from_place: o.from_place || '', to_place: o.to_place || '', plate: o.plate || '', driver: o.driver, driver_name: o.driver_name || '', supplier: o.supplier, supplier_name: o.supplier_name || '', by: dset.has(o.driver) ? 'driver' : 'supplier', value, commission: value == null ? null : r2(value * pct / 100), note: egp ? '' : o.supplier_price == null ? 'لا يزال بدون سعر' : 'بعملة غير الجنيه' }; });
  const worked = new Set(); for (const o of ops) { if (dset.has(o.driver)) worked.add('d|' + o.driver); if (pset.has(o.supplier)) worked.add('p|' + o.supplier); }
  const count = (k, code) => ops.filter(o => (k === 'd' ? o.driver : o.supplier) === code).length;
  const recruits = drivers.map(x => ({ kind: 'سائق', entity: 'drivers', code: x.code, name: x.name, approval: APPR.of(x), trips: count('d', x.code), active: worked.has('d|' + x.code), since: x.join_date || '' }))
    .concat(parties.map(x => ({ kind: x.type === 'مالك فرد' ? 'مالك سيارات' : 'مورد', entity: 'parties', code: x.code, name: x.name, approval: APPR.of(x), trips: count('p', x.code), active: worked.has('p|' + x.code), since: x.reg_date || '' })));
  const activated = recruits.filter(x => x.active).length;
  const payouts = D.db.prepare('SELECT id,amount,date,note,by_name,at FROM agent_payouts WHERE agent=? ORDER BY date DESC, id DESC').all(a.code);
  const regEarned = r2(activated * fee), tripEarned = r2(trips.reduce((t, x) => t + (x.commission || 0), 0)), ownEarned = r2(ownTrips.reduce((t, x) => t + (x.commission || 0), 0)), earned = r2(regEarned + tripEarned + ownEarned), paid = r2(payouts.reduce((t, x) => t + (+x.amount || 0), 0));
  const month = c.today.slice(0, 7);
  return { recruits, trips, own: ownTrips, payouts,
    sum: { recruits: recruits.length, drivers: drivers.length, suppliers: parties.length, activated, trips: trips.length, value: r2(trips.reduce((t, x) => t + (x.value || 0), 0)), reg_earned: regEarned, trip_earned: tripEarned, own_trips: ownTrips.length, own_earned: ownEarned, earned, paid, balance: r2(earned - paid),
      month_trips: trips.filter(x => x.date.startsWith(month)).length, month_commission: r2(trips.filter(x => x.date.startsWith(month)).reduce((t, x) => t + (x.commission || 0), 0)) } };
}
const pendingSignups = (code) => D.db.prepare('SELECT id,kind,name,status,created_at FROM signups WHERE 1=1' + D.noTest('signups') + ' AND agent=? ORDER BY id DESC LIMIT 100').all(code).map(s => ({ id: s.id, kind: s.kind === 'driver' ? 'سائق' : 'مورد / مالك', name: s.name, status: s.status, created_at: s.created_at }));
const agentView = (a) => ({ code: a.code, name: a.name, phone: a.phone || '', area: a.area || '', track: a.track || '', status: a.status, reg_fee: +a.reg_fee || 0, trip_pct: +a.trip_pct || 0, join_date: a.join_date || '', notes: a.notes || '', license_no: a.license_no || '', license_issue: a.license_issue || '', license_exp: a.license_exp || '' });
// بند 461 (2026-12-17): /api/agents للأدمن والتنفيذي بس — كانت مفتوحة لأي مدير أو حساب مالي أو data
const canSee = (u) => u.role === 'admin' || u.role === 'executive';
const moneySee = (u) => u.role === 'admin' || u.role === 'executive';   // p54h38: الأرصدة والعمولات والموبايل للأدمن والتنفيذي بس
const agentLite = (a) => ({ code: a.code, name: a.name, track: a.track || '', status: a.status });   // أي دور تاني: الكود والاسم والحالة بس
const canPay = (u) => EX.isMgr(u) || M.FINANCE.includes(u.role);

async function route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf }) {
  // ---- الوكيل نفسه ----
  if (p[0] === 'agent') {
    const a = agentOfUser(u); if (!a) {
      // AGENT-APP-LOCKED (١ يناير ٢٠٢٧): الرسالة كانت بتقول «حسابك مربوط بطرف مورد/مالك» لكل حساب —
      // حتى لو نوعه وكيل ومش مربوط بسجل. الرسالة بقت بتوصف الحالة الحقيقية وتقول المطلوب بالظبط.
      let _kind = ''; try { const _pa = D.getRow('parties', String(u.party || '')); _kind = _pa ? String(require('./portal').kindOf(_pa) || '') : ''; } catch (e) { _kind = ''; }
      const _isAgentKind = ['agent', 'وكيل'].includes(_kind) || String(u.role || '') === ROLE;
      throw forbid(_isAgentKind
        ? 'حسابك نوعه وكيل بس **مش مربوط بسجل وكيل** في النظام — كلّم الدعم يربطوا سجل الوكيل بحسابك (كود الحساب: ' + String(u.username || '') + ').'
        : 'هذه الصفحة لحسابات الوكلاء فقط — حسابك مربوط بطرف مورد/مالك. لو أنت وكيل فعلاً كلّم الدعم يربطوا سجل الوكيل بحسابك.'); }

    // 2026-12-15 (عطل حقيقي): كان الشرط u.role === 'agent' فقط — فأي وكيل حسابُه طرف «مورد» كان يأخذ 403 على كل مسارات الوكيل.
    if (p[1] === 'home' && method === 'GET') {
      const c = K.computeAll(); const x = stats(c, a);
      const invites = D.db.prepare('SELECT di.*, d.name AS driver_name FROM driver_invites di LEFT JOIN drivers d ON d.code=di.driver WHERE di.agent=? ORDER BY di.id DESC LIMIT 30').all(a.code);
      return send(res, 200, { agent: agentView(a), company: c.S.company_name, whatsapp: c.S.emergency_whatsapp || '', sos_phone: c.S.sos_phone || '', sum: x.sum, recruits: x.recruits, trips: x.trips.slice(0, 200), payouts: x.payouts.map(y => ({ amount: y.amount, date: y.date, note: y.note || '' })), signups: pendingSignups(a.code), invites }), true;
    }
    if (p[1] === 'search' && method === 'GET') {   // بحث على السيرفر في سائقين وملاك وعربيات وطلبات الوكيل — بنفس مطبّع البحث الموحّد
      const L = require('./list'); const LK = require('./links'); const q = String((url.searchParams && url.searchParams.get('q')) || '').trim().slice(0, 60);   // 2026-12-21: managedTrucksOf في links مش list
      const out = { q, drivers: [], parties: [], trucks: [], signups: [] };
      if (L.dzFlat(q).length >= 2) {
        const f = L.dzFlatLike(q);
        out.drivers = D.db.prepare(`SELECT code, name FROM drivers WHERE 1=1${D.noTest('drivers')} AND agent=? AND (${L.SQ('code')} LIKE ? OR ${L.SQ('name')} LIKE ? OR ${L.SQ('phone')} LIKE ?) ORDER BY code LIMIT 50`).all(a.code, f, f, f);
        out.parties = D.db.prepare(`SELECT code, name, type FROM parties WHERE 1=1${D.noTest('parties')} AND agent=? AND (${L.SQ('code')} LIKE ? OR ${L.SQ('name')} LIKE ? OR ${L.SQ('phone')} LIKE ?) ORDER BY code LIMIT 50`).all(a.code, f, f, f);
        // 2026-12-15 (قرار محمد): بحث مركبات الوكيل على اتحاد الجدولين، لا truck_agents وحده
        out.trucks = LK.managedTrucksOf(a.code).map((tk) => { const t = D.getRow('trucks', tk) || {}; return { truck: tk, status: 'active', head_plate: t.head_plate || '', type: t.type || '' }; })
          .filter((r) => [r.truck, r.head_plate, r.type].some((x) => L.dzFlatLike(x).indexOf(f) !== -1)).slice(0, 50);
        out.signups = D.db.prepare(`SELECT id, kind, name, status FROM signups WHERE 1=1${D.noTest('signups')} AND agent=? AND (${L.SQ('name')} LIKE ? OR ${L.SQ('phone')} LIKE ?) ORDER BY id DESC LIMIT 50`).all(a.code, f, f);
      }
      return send(res, 200, out), true;
    }
    if (p[1] === 'company-docs' && method === 'GET') {
      return send(res, 200, { docs: D.db.prepare('SELECT id,title,number,extra,expiry,state,sort FROM company_docs ORDER BY sort, id').all() });
    }
    if (p[1] === 'drivers' && p[2] === 'invite' && method === 'POST') {
      const b = await readBody(req); const q = String(b.target || b.driver || b.phone || '').trim(); if (!q) throw bad('اكتب كود السائق أو رقم موبايله');
      const c = K.computeAll(); const OB = require('./onboard'); const ph = OB.phoneNorm(q);
      const d = c.R.drivers.find(dr => dr.code.toUpperCase() === q.toUpperCase() || (ph && OB.phoneNorm(dr.phone) === ph));
      if (!d) throw nf('السائق غير مسجّل. السائق يسجّل نفسه أولاً ثم أرسل له دعوة ربط.');
      if (!AP.isApproved(d) || d.status === 'غير نشط') throw bad('حساب السائق غير نشط أو بانتظار اعتماد الإدارة');
      if (D.db.prepare("SELECT 1 FROM driver_invites WHERE agent=? AND driver=? AND status='بانتظار الرد'").get(a.code, d.code)) throw bad('توجد دعوة ربط مفتوحة لهذا السائق بالفعل');
      const note = String(b.note || '').trim().slice(0, 200) || null;
      const id = Number(D.db.prepare("INSERT INTO driver_invites(agent,driver,status,note,created_at,created_by) VALUES(?,?,'بانتظار الرد',?,?,?)").run(a.code, d.code, note, D.now(), u.username).lastInsertRowid);
      D.audit(u.username, 'driver_invite', 'drivers', d.code, { agent: a.code, id });
      const du = D.db.prepare("SELECT id FROM users WHERE role='driver' AND active=1 AND party=?").all(d.code).map(r => r.id);
      if (du.length) require('./notify').safe(() => require('./notify').notify(du, { title: 'دعوة ربط من وكيل', body: `${a.name} بعت لك دعوة ربط مع وكالته.`, url: '/driver/', tag: 'dinv-' + id , type: 'trip'}));
      return send(res, 200, { ok: true, id, driver: { code: d.code, name: d.name } }), true;
    }
    // ---- قسم «سائقين»: قائمة سائقين الوكيل، إضافة، إيقاف/تشغيل، ومستنداتهم ----
    if (p[1] === 'drivers' && !p[2] && method === 'GET') {
      const rows = D.db.prepare(`SELECT d.code, d.name, d.license_no, d.license_exp, d.status, d.approval, d.agent,
        (SELECT COUNT(*) FROM attachments a WHERE a.entity='drivers' AND a.ref_code=d.code) AS docs
        FROM drivers d WHERE 1=1${D.noTest('drivers', 'd')} AND d.agent=? ORDER BY d.id DESC LIMIT 200`).all(a.code);
      return send(res, 200, { drivers: rows }), true;
    }
    if (p[1] === 'drivers' && !p[2] && method === 'POST') {
      const b = await readBody(req);
      const name = String(b.name || '').trim().slice(0, 80), phone = String(b.phone || '').replace(/[^\d+]/g, '');
      if (name.length < 3) throw bad('اكتب اسم السائق');
      if (!/^0?1\d{9}$/.test(phone)) throw bad('رقم الهاتف يجب أن يكون ١١ رقمًا ويبدأ بـ 01');
      const ph = phone.startsWith('0') ? phone : '0' + phone;
      const c = K.computeAll();
      if (c.R.drivers.some(x => String(x.phone || '').replace(/\D/g, '').slice(-10) === ph.slice(-10))) throw bad('يوجد سائق مسجّل بنفس رقم الموبايل');
      const nd = { name, phone: ph, license_no: String(b.license_no || '').trim().slice(0, 40) || null, license_exp: /^\d{4}-\d{2}-\d{2}$/.test(b.license_exp || '') ? b.license_exp : null,
        national_id: String(b.national_id || '').trim().slice(0, 20) || null, status: 'نشط', approval: 'بانتظار الموافقة', source: 'وكيل', agent: a.code, join_date: K.todayISO() };
      let code = null;
      D.tx(() => { code = D.insert('drivers', nd, u.username); D.audit(u.username, 'agent_driver_create', 'drivers', code, { agent: a.code }); });
      return send(res, 200, { ok: true, code }), true;
    }
    if (p[1] === 'drivers' && p[2] && p[3] === 'status' && method === 'POST') {
      const code = String(p[2]); const b = await readBody(req);
      const d = D.db.prepare('SELECT code, name, status, agent FROM drivers WHERE 1=1' + D.noTest('drivers') + ' AND code=?').get(code);
      if (!d) throw nf('السائق غير موجود'); if (d.agent !== a.code) throw forbid('هذا السائق ليس على وكالتك');
      const on = !!b.active; const st = on ? 'نشط' : 'غير نشط';
      if (d.status === st) return send(res, 200, { ok: true, status: st }), true;
      // UI-158 (قرار محمد ٢٥ ديسمبر): إيقاف سواق من غير سبب ممنوع — ولو عليه رحلة جارية لازم سبب مكتوب صريح،
      //   والقرار بيتسجل في الأوديت بالسبب وبرحلاته المفتوحة.
      const why = String((b && b.reason) || '').trim().slice(0, 300);
      let openTrips = 0;
      try { const K = require('./compute'); const c0 = K.computeAll(); openTrips = c0.R.operations.filter((o) => o.driver === code && ['جاري التنفيذ', 'تم التحميل', 'في الطريق'].includes(o.status)).length; } catch (e) { openTrips = 0; }
      if (!on) {
        if (why.length < 5) throw bad('إيقاف السواق لازم سبب مكتوب (٥ حروف على الأقل)');
        if (openTrips > 0 && !(b && b.confirm_open === true)) throw bad('السواق عليه ' + openTrips + ' رحلة جارية — أكّد الإيقاف صريح (confirm_open) واكتب السبب، والتشغيل هيتنبه.');
      }
      D.tx(() => { D.db.prepare('UPDATE drivers SET status=?, updated_at=?, updated_by=? WHERE code=?').run(st, D.now(), u.username, code);
        D.audit(u.username, on ? 'agent_driver_activate' : 'agent_driver_suspend', 'drivers', code, { agent: a.code, status: st, reason: why || null, open_trips: openTrips }); });
      if (!on && openTrips > 0) { try { require('./notify').notify(require('./notify').staffExact(['admin', 'executive', 'ops']), { title: 'إيقاف سواق عليه رحلة جارية', body: `${d.name || code} اتوقف وفيه ${openTrips} رحلة مفتوحة — السبب: ${why}`, tag: 'drv-stop-' + code, type: 'trip' }); } catch (e) { } }
      return send(res, 200, { ok: true, status: st }), true;
    }
    if (p[1] === 'drivers' && p[2] && p[3] === 'docs') {
      const code = String(p[2]);
      const d = D.db.prepare('SELECT code, agent FROM drivers WHERE 1=1' + D.noTest('drivers') + ' AND code=?').get(code);
      if (!d || d.agent !== a.code) throw nf('السائق ليس على وكالتك');
      if (method === 'GET') {
        const rows = D.db.prepare("SELECT id, kind, name, size, note, created_at FROM attachments WHERE entity='drivers' AND ref_code=? ORDER BY id DESC LIMIT 100").all(code);
        return send(res, 200, { docs: rows }), true;
      }
      if (method === 'POST') {
        const b = await readBody(req, 9e6);
        const f = EX.storeUpload(b.name, b.data, bad, ['.jpg', '.jpeg', '.png', '.webp', '.pdf']);
        const kind = String(b.kind || 'مستند سائق').slice(0, 40);
        const id = Number(D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)')
          .run('drivers', code, kind, f.name, f.mime, f.size, f.stored, String(b.note || '').slice(0, 200) || null, D.now(), u.username).lastInsertRowid);
        D.audit(u.username, 'agent_driver_doc', 'drivers', code, { id, kind });
        return send(res, 200, { ok: true, id }), true;
      }
    }
    if (p[1] === 'docs') {
      const c = K.computeAll(); const docsMod = require('./docs');
      const _Lk2 = require('./links'); const _dset2 = _Lk2.agentDriverSet(a.code), _pset2 = _Lk2.agentPartySet(a.code);
      const drivers = c.R.drivers.filter(x => _dset2.has(String(x.code))), parties = c.R.parties.filter(x => _pset2.has(String(x.code)) && SUP_TYPES.includes(x.type));
      const dset = new Set(drivers.map(x => x.code)), pset = new Set(parties.map(x => x.code));
      const myOps = c.R.operations.filter(o => (!K.TEST_FLAG(o) || require('./db').isTestVal(a.is_test)) && o.status !== 'ملغاة' && (dset.has(o.driver) || pset.has(o.supplier))).map(o => o.code);
      if (method === 'GET' && !p[2]) {
        if (!myOps.length) return send(res, 200, { docs: [] }), true;
        const rows = D.db.prepare(`SELECT id, entity, ref_code, kind, name, size, note, created_at FROM attachments WHERE entity='operations' AND ref_code IN (${myOps.map(() => '?').join(',')}) ORDER BY id DESC LIMIT 200`).all(...myOps).filter(x => docsMod.SHIPMENT_KINDS.includes(x.kind));
        return send(res, 200, { docs: rows.map((r) => { const _l = require('./notifytext').tripLabelByCode(r.ref_code); return { id: r.id, group: 'رحلة ' + _l.ar, group_code: r.ref_code || null, group_label: { ar: 'رحلة ' + _l.ar, en: 'Trip ' + _l.en }, kind: r.kind, name: r.name, note: r.note || '', at: r.created_at, size: r.size || null }; }) }), true;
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
  if (!canSee(u)) throw forbid('صفحة الوكلاء لمدير النظام والتنفيذي فقط');   // بند 461: الرسالة كانت لسه بتقول «والحسابات» بعد ما اتشالت من canSee
  if (p[1] === 'settings') {
    if (method === 'GET') return send(res, 200, Object.assign(defaults(), { tracks: TRACKS })), true;
    if (method === 'PUT') { if (!EX.isMgr(u)) throw forbid(); const b = await readBody(req); const fee = money(b.reg_fee, bad, 'عمولة التسجيل'), pct = pctOk(b.trip_pct, bad);
      D.setSetting('agent_reg_fee', fee); D.setSetting('agent_trip_pct', pct); D.audit(u.username, 'update', 'settings', 'agents', { reg_fee: fee, trip_pct: pct }); return send(res, 200, { ok: true }), true; }
    throw nf();
  }
  if (method === 'GET' && !p[1]) {
    const c = K.computeAll(); const rows = D.db.prepare('SELECT * FROM agents ORDER BY id DESC').all();
    const pend = new Map(D.db.prepare("SELECT agent, COUNT(*) n FROM signups WHERE 1=1" + D.noTest('signups') + " AND agent IS NOT NULL AND status='بانتظار المراجعة' GROUP BY agent").all().map(r => [r.agent, r.n]));
    if (!moneySee(u)) return send(res, 200, rows.map(agentLite)), true;
    return send(res, 200, rows.map(a => Object.assign(agentView(a), stats(c, a).sum, { pending_signups: pend.get(a.code) || 0 }))), true;
  }
  const a = byCode(p[1]); if (!a) throw nf('الوكيل غير موجود');
  if (method === 'GET' && !p[2]) {
    // قرار محمد (2026-12-08 01:02): الشركة ترى كل مركبة تابعة لأي وكيل وحالتها — عرض للقراءة فقط، لا تغيير من هنا
    // 2026-12-15 (قرار محمد): كارت الوكيل يعرض كل مركباته — اتحاد الجدولين، لا truck_agents وحده
    const trucksOf = () => {
      const LK = require('./links');   // 2026-12-21: managedTrucksOf في links.js — كان مستخدم من غير تعريف → 500 على صفحة الوكيل
      const out = []; const seen = new Set();
      for (const r of D.db.prepare("SELECT ta.truck, ta.party, ta.status, ta.created_at, ta.decided_at, t.head_plate, t.type, t.status AS truck_status, t.approval, p.name AS party_name FROM truck_agents ta LEFT JOIN trucks t ON t.code=ta.truck LEFT JOIN parties p ON p.code=ta.party WHERE ta.agent=? ORDER BY ta.id DESC").all(a.code)) { seen.add(String(r.truck)); out.push(r); }
      for (const tk of LK.managedTrucksOf(a.code)) { if (seen.has(String(tk))) continue; seen.add(String(tk)); const t = D.getRow('trucks', tk) || {}; const own = (require('./linking').ownersOfTruck(tk) || [])[0] || ''; const pr = own ? (D.getRow('parties', own) || {}) : {}; out.push({ truck: tk, party: own || null, status: 'active', created_at: null, decided_at: null, head_plate: t.head_plate || '', type: t.type || '', truck_status: t.status || '', approval: t.approval || '', party_name: pr.name || '' }); }
      return out;
    };
    if (!moneySee(u)) return send(res, 200, { agent: agentLite(a), can_edit: false, can_pay: false, trucks: trucksOf() }), true;
    const c = K.computeAll(); const x = stats(c, a); const usr = D.db.prepare('SELECT username,active,last_login FROM users WHERE id=?').get(a.user_id) || {};
    return send(res, 200, Object.assign(agentView(a), { username: usr.username || '', last_login: usr.last_login || null, sum: x.sum, recruits: x.recruits, trips: x.trips, payouts: x.payouts, signups: pendingSignups(a.code), trucks: trucksOf(), can_pay: canPay(u), can_edit: EX.isMgr(u) })), true;
  }
  if (method === 'PUT' && !p[2]) {
    if (!EX.isMgr(u)) throw forbid('تعديل بيانات الوكيل للإدارة'); const b = await readBody(req); const set = {};
    if ('reg_fee' in b) set.reg_fee = money(b.reg_fee, bad, 'عمولة التسجيل'); if ('trip_pct' in b) set.trip_pct = pctOk(b.trip_pct, bad);
    if ('license_no' in b) set.license_no = clip(b.license_no, 60) || null;
    for (const lk of ['license_issue', 'license_exp']) if (lk in b) { const lv = clip(b[lk], 10); if (lv && !/^\d{4}-\d{2}-\d{2}$/.test(lv)) throw bad('تاريخ الرخصة يجب أن يكون بالشكل YYYY-MM-DD'); set[lk] = lv || null; }
    if ('area' in b) set.area = clip(b.area, 120) || null; if ('notes' in b) set.notes = clip(b.notes, 500) || null; if ('track' in b) { if (b.track && !TRACKS.includes(b.track)) throw bad('مجال الوكالة غير صحيح'); set.track = b.track || null; }
    if ('status' in b) { if (!Object.values(ST).includes(b.status)) throw bad('الحالة غير صحيحة'); set.status = b.status; }
    const keys = Object.keys(set); if (!keys.length) return send(res, 200, { ok: true }), true;
    D.tx(() => { D.db.prepare(`UPDATE agents SET ${keys.map(k => `"${k}"=?`).join(',')} WHERE id=?`).run(...keys.map(k => set[k]), a.id);
      if (set.status && set.status !== a.status) { D.db.prepare('UPDATE users SET active=? WHERE id=?').run(set.status === ST.on ? 1 : 0, a.user_id); if (set.status === ST.off) require('./authtok').endSessions(a.user_id); }
      D.audit(u.username, 'update', 'agents', a.code, set); });
    return send(res, 200, { ok: true }), true;
  }
  if (p[2] === 'link') {   // ربط سائق أو مورد/مالك بالوكيل (أو فك الربط)
    if (!EX.isMgr(u) && u.role !== 'data') throw forbid('ربط السائقين والموردين بالوكلاء للإدارة والموردين والأسطول'); const b = await readBody(req);
    const ent = b.entity === 'drivers' ? 'drivers' : b.entity === 'parties' ? 'parties' : null; if (!ent) throw bad('اختر سائق أو مورد'); const row = D.getRow(ent, String(b.code || '')); if (!row) throw nf('السجل غير موجود');
    if (ent === 'parties' && !SUP_TYPES.includes(row.type)) throw bad('الوكيل بيتربط بالموردين وملاك السيارات فقط');
    if (method === 'POST') { if (row.agent && row.agent !== a.code) throw require('./msgs').err('AGENT_TRUCK_LINKED_OTHER', { code: row.code, agent: row.agent }, bad); D.db.prepare(`UPDATE "${ent}" SET agent=? WHERE code=?`).run(a.code, row.code); }
    let reason = null;
    if (method === 'DELETE') {   // الفصل لازم سبب مكتوب + يتسجل مين عمله وامتى (زي إيقاف التحقق بخطوتين)
      if (row.agent !== a.code) throw bad('السجل غير مرتبط بهذا الوكيل');
      reason = clip(b.reason || '', 300).trim();
      if (reason.length < 4) throw bad('اكتب سبب فك الربط — يُسجَّل في سجل التدقيق باسمك ووقت الفك');
      D.db.prepare(`UPDATE "${ent}" SET agent=NULL WHERE code=?`).run(row.code);
    }
    else throw nf();
    D.bump(); D.audit(u.username, method === 'POST' ? 'agent_link' : 'agent_unlink', ent, row.code, { agent: a.code, reason, by: u.username, by_name: u.name || u.username, at: D.now() }); return send(res, 200, { ok: true, reason }), true;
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

module.exports = { ROLE, ST, TRACKS, route, createFromSignup, activeAgent, byCode, agentOfUser, stats, defaults };
