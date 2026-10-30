'use strict';
// شؤون الموظفين: الراتب والمؤثرات (خصم / سلفة / مكافأة / عمولة) وترحيل آخر الشهر، والحضور والانصراف باللوكيشن، والإجازات (طلب وموافقة).
//   كل مستخدم للنظام ليه سجل موظف (بيتعمل تلقائياً مع المستخدم). المستخدم = حساب الدخول والصلاحيات، والموظف = الشخص نفسه (الراتب والحضور والإجازات).
//   الراتب والمؤثرات: المالية (مدير النظام والتنفيذي والحسابات) + الموظف نفسه يشوف كشف مرتبه. تعديل الراتب الأساسي: الإدارة العليا ومدير الحسابات.
//   العمولة التلقائية: على النقلات اللي اتسلّمت في الشهر والموظف عليها سيلز (موظف السيلز على العميل) أو أوبريشن، حسب طريقة العمولة في ملفه.
//   الترحيل: صورة ثابتة من حساب الشهر (لا تتغير لو اتغيرت البيانات بعدها) والمؤثرات بتتقفل عليها. الإلغاء لمدير النظام بس.
//   مسؤول شؤون الموظفين (علامة على المستخدم من صفحة المستخدمين): الحضور والانصراف (واعتماد الانصراف المبكر) والإجازات وملفات كل الموظفين، من غير الرواتب والمرتبات.
//   الإجازات: الموظف يطلب، والموافقة للإدارة العليا أو مدير قسمه أو مسؤول شؤون الموظفين. الإجازة بدون مرتب بتتخصم من الشهر بأجر اليوم (الراتب ÷ 30).
const M = require('./meta'); const D = require('./db'); const K = require('./compute'); const SC = require('./scope'); const NT = require('./notify');
const db = D.db; const { round2 } = K;

db.exec(`CREATE TABLE IF NOT EXISTS hr_pay (emp TEXT PRIMARY KEY, salary REAL, comm_basis TEXT, comm_pct REAL, comm_fixed REAL, leave_days REAL, hire_date TEXT, updated_at TEXT, updated_by TEXT);
  CREATE TABLE IF NOT EXISTS hr_adjust (id INTEGER PRIMARY KEY AUTOINCREMENT, emp TEXT NOT NULL, month TEXT NOT NULL, date TEXT, kind TEXT NOT NULL, amount REAL NOT NULL, note TEXT, payroll INTEGER, created_at TEXT, created_by TEXT);
  CREATE INDEX IF NOT EXISTS hr_adjust_em ON hr_adjust(emp, month);
  CREATE TABLE IF NOT EXISTS hr_attendance (id INTEGER PRIMARY KEY AUTOINCREMENT, emp TEXT NOT NULL, username TEXT, day TEXT NOT NULL, in_at TEXT NOT NULL, in_lat REAL, in_lng REAL, in_acc REAL, out_at TEXT, out_lat REAL, out_lng REAL, out_acc REAL, note TEXT);
  CREATE INDEX IF NOT EXISTS hr_att_em ON hr_attendance(emp, day);
  CREATE TABLE IF NOT EXISTS hr_leaves (id INTEGER PRIMARY KEY AUTOINCREMENT, emp TEXT NOT NULL, kind TEXT NOT NULL, from_date TEXT NOT NULL, to_date TEXT NOT NULL, days REAL NOT NULL, reason TEXT, status TEXT NOT NULL, requested_by TEXT, created_at TEXT, decided_by TEXT, decided_at TEXT, decision_note TEXT);
  CREATE INDEX IF NOT EXISTS hr_leaves_em ON hr_leaves(emp);
  CREATE TABLE IF NOT EXISTS hr_payroll (id INTEGER PRIMARY KEY AUTOINCREMENT, emp TEXT NOT NULL, month TEXT NOT NULL, salary REAL, commission REAL, bonus REAL, deductions REAL, advances REAL, unpaid_days REAL, unpaid_amt REAL, net REAL, detail TEXT, status TEXT NOT NULL, posted_by TEXT, posted_at TEXT, void_by TEXT, void_at TEXT, void_note TEXT);
  CREATE INDEX IF NOT EXISTS hr_payroll_em ON hr_payroll(emp, month);`);

const ADJ = ['خصم', 'سلفة', 'مكافأة', 'عمولة'];                       // المؤثرات: الخصم والسلفة بينقصوا، والمكافأة والعمولة اليدوية بيزوّدوا
const COMM = ['بدون عمولة', 'نسبة من ربح النقلات', 'نسبة من قيمة المبيعات', 'مبلغ ثابت لكل نقلة'];
const LEAVE_KINDS = ['سنوية', 'عارضة', 'مرضية', 'بدون مرتب'];
const L_WAIT = 'قيد المراجعة', L_OK = 'موافق عليها', L_NO = 'مرفوضة', L_CANCEL = 'ملغاة';
const P_OK = 'مرحّل', P_VOID = 'ملغي';
// المرتب المرحّل بيتسجل مصروف معتمد (مرتبات وأجور) فيدخل دفتر اليومية وقائمة الدخل ودفتر الخزينة. المبلغ = تكلفة الشهر (الصافي + السلف اللي اتصرفت خلاله)، وإلغاء الترحيل بيلغي المصروف
const EXP_CAT = 'مرتبات وأجور';
if (!db.prepare('PRAGMA table_info(hr_payroll)').all().some(c => c.name === 'expense')) db.exec('ALTER TABLE hr_payroll ADD COLUMN expense TEXT');
const DONE_OPS = ['تم التسليم', 'مقفلة مالياً'];                        // العمولة على المبيعات اللي تمت فعلاً
// وظيفة الموظف ↔ دور المستخدم
const ROLE_EMP = { admin: 'إدارة', executive: 'مدير تنفيذي', sales: 'سيلز', sales_mgr: 'سيلز', operations: 'أوبريشن', ops_mgr: 'أوبريشن', accountant: 'محاسب', acc_mgr: 'محاسب', data: 'مسؤول بيانات', fleet_mgr: 'مسؤول بيانات' };
const EMP_DEPT = { 'سيلز': 'sales', 'أوبريشن': 'operations', 'محاسب': 'accountant', 'مسؤول بيانات': 'data' };

const isMonth = (m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(m || ''));
const isDate = (d) => /^\d{4}-\d\d-\d\d$/.test(String(d || '')) && !Number.isNaN(new Date(d + 'T00:00:00Z').getTime());
const curMonth = () => K.todayISO().slice(0, 7);
const monthEnd = (m) => { const [y, mo] = m.split('-').map(Number); return `${m}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, '0')}`; };
const dayN = (d) => Math.round(new Date(d + 'T00:00:00Z').getTime() / 864e5);
const MIN_SHIFT_H = 8;   // أقل عدد ساعات قبل ما الموظف يسجّل انصراف بنفسه (الأقل من كده محتاج اعتماد مدير)
const span = (a, b) => dayN(b) - dayN(a) + 1;
const overlap = (a1, a2, b1, b2) => { const s = a1 > b1 ? a1 : b1, e = a2 < b2 ? a2 : b2; return s <= e ? span(s, e) : 0; };
const num = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(+v) ? +v : NaN;

// ---------- الصلاحيات ----------
const top = (u) => SC.top(u);
const fin = (u) => M.FINANCE.includes(u.role);
const paySet = (u) => top(u) || SC.moneyBoss(u);
const empRow = (code) => code ? D.getRow('employees', code) : null;
const leadOf = (u, e) => !!u.lead && !!e && EMP_DEPT[e.role] === u.role;      // مدير القسم: موظفين قسمه
const hrOff = (u) => !!u.hr_officer;                                          // مسؤول شؤون الموظفين: كل الموظفين (من غير الرواتب)
const manages = (u, e) => top(u) || hrOff(u) || leadOf(u, e);
const canView = (u, e) => !!e && (manages(u, e) || fin(u) || u.employee === e.code);
const canPayView = (u, e) => !!e && (fin(u) || u.employee === e.code);
function caps(u) {
  if (!u || !M.ALL.includes(u.role)) return null;
  return { self: !!u.employee, pay: fin(u), pay_set: paySet(u), void: u.role === 'admin', team: top(u) || hrOff(u) || !!u.lead || fin(u), approve: top(u) || hrOff(u) || !!u.lead, officer: hrOff(u), adj: ADJ, comm: COMM, leave_kinds: LEAVE_KINDS };
}

// ---------- كل مستخدم ليه موظف ----------
// بيعمل سجل موظف للمستخدم لو مش مربوط، ويرجّع كوده
function ensureEmployee(user, by) {
  if (!user || !M.ROLES[user.role]) return null; if (user.employee && empRow(user.employee)) return user.employee;
  const code = D.insert('employees', { name: user.name || user.username, role: ROLE_EMP[user.role] || 'إدارة', phone: user.phone || null, status: user.active === 0 ? 'غير نشط' : 'نشط', notes: `اتعمل تلقائياً مع المستخدم ${user.username}` }, by || 'system');
  db.prepare('UPDATE users SET employee=? WHERE id=?').run(code, user.id); return code;
}
// المستخدمين الموجودين من قبل: كل واحد مش مربوط بموظف بياخد موظف (مرة واحدة)
function backfill() {
  const f = db.prepare("SELECT 1 FROM settings WHERE k='hr_emp_backfill_done'").get(); if (f) return 0; let n = 0;
  for (const u of db.prepare("SELECT * FROM users WHERE role NOT IN ('portal','driver','applicant') ORDER BY id").all()) if (!u.employee || !empRow(u.employee)) { if (ensureEmployee(u, 'system')) n++; }
  db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('hr_emp_backfill_done','1')").run(); return n;
}

// ---------- حساب الشهر ----------
const payOf = (emp) => db.prepare('SELECT * FROM hr_pay WHERE emp=?').get(emp) || { emp, salary: 0, comm_basis: COMM[0], comm_pct: 0, comm_fixed: 0, leave_days: 21, hire_date: null };
function commissionOps(emp, month, pay) {
  const basis = pay.comm_basis || COMM[0]; if (basis === COMM[0]) return { total: 0, ops: [] };
  const out = []; let total = 0;
  for (const o of K.computeAll().R.operations) {
    if (!DONE_OPS.includes(o.status)) continue; const d = String(o.delivery_date || o.start_date || ''); if (d.slice(0, 7) !== month) continue;
    const as = [o.sales_emp === emp ? 'سيلز' : null, o.ops_emp === emp ? 'أوبريشن' : null].filter(Boolean); if (!as.length) continue;
    const base = K.curOf(o.c_cur) === K.BASE;                                 // العمولة بالجنيه بس: النقلة بعملة تانية مالهاش ربحية بالجنيه
    let amt = 0, on = null;
    if (basis === COMM[1]) { if (!base || o.margin == null) continue; on = o.margin; amt = o.margin > 0 ? o.margin * (+pay.comm_pct || 0) : 0; }
    else if (basis === COMM[2]) { if (!base || o.client_price == null) continue; on = o.client_price; amt = o.client_price * (+pay.comm_pct || 0); }
    else if (basis === COMM[3]) amt = +pay.comm_fixed || 0;
    amt = round2(amt); total += amt;
    out.push({ code: o.code, date: d, route: [o.from_place, o.to_place].filter(Boolean).join(' ← '), client: o.client_name || '', as: as.join(' + '), on, amount: amt });
  }
  return { total: round2(total), ops: out };
}
function compute(emp, month) {
  const pay = payOf(emp); const salary = +pay.salary || 0; const start = month + '-01', end = monthEnd(month);
  const adj = db.prepare('SELECT * FROM hr_adjust WHERE emp=? AND month=? ORDER BY date, id').all(emp, month);
  const sum = (k) => round2(adj.filter(a => a.kind === k).reduce((s, a) => s + a.amount, 0));
  const cm = commissionOps(emp, month, pay);
  const leaves = db.prepare('SELECT * FROM hr_leaves WHERE emp=? AND status=? AND from_date<=? AND to_date>=? ORDER BY from_date').all(emp, L_OK, end, start);
  const unpaidDays = leaves.filter(l => l.kind === 'بدون مرتب').reduce((s, l) => s + overlap(l.from_date, l.to_date, start, end), 0);
  const leaveDays = leaves.reduce((s, l) => s + overlap(l.from_date, l.to_date, start, end), 0);
  const unpaidAmt = round2(salary / 30 * unpaidDays);
  const att = db.prepare('SELECT day, in_at, out_at FROM hr_attendance WHERE emp=? AND day BETWEEN ? AND ?').all(emp, start, end);
  const present = new Set(att.map(a => a.day)).size; const hours = round2(att.filter(a => a.out_at).reduce((s, a) => s + (new Date(a.out_at) - new Date(a.in_at)) / 36e5, 0));
  const commission = round2(cm.total + sum('عمولة')), bonus = sum('مكافأة'), deductions = sum('خصم'), advances = sum('سلفة');
  const net = round2(salary + commission + bonus - deductions - advances - unpaidAmt);
  return { emp, month, salary, comm_basis: pay.comm_basis || COMM[0], comm_pct: +pay.comm_pct || 0, comm_fixed: +pay.comm_fixed || 0, comm_auto: cm.total, comm_ops: cm.ops, comm_manual: sum('عمولة'), commission, bonus, deductions, advances, unpaid_days: unpaidDays, unpaid_amt: unpaidAmt, leave_days: leaveDays, present_days: present, hours, net, adjustments: adj };
}
const postedOf = (emp, month) => db.prepare('SELECT * FROM hr_payroll WHERE emp=? AND month=? AND status=?').get(emp, month, P_OK);
function post(emp, month, by, payMethod) {
  if (postedOf(emp, month)) throw new Error(`مرتب شهر ${month} للموظف ${emp} مترحّل قبل كده`);
  const c = compute(emp, month); if (!(c.salary > 0) && !c.commission && !c.bonus && !c.deductions && !c.advances) throw new Error(`الموظف ${emp} مالوش راتب أو مؤثرات في الشهر ده. سجّل الراتب الأساسي الأول.`);
  return D.tx(() => {
    const r = db.prepare('INSERT INTO hr_payroll(emp,month,salary,commission,bonus,deductions,advances,unpaid_days,unpaid_amt,net,detail,status,posted_by,posted_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(emp, month, c.salary, c.commission, c.bonus, c.deductions, c.advances, c.unpaid_days, c.unpaid_amt, c.net, JSON.stringify({ comm_basis: c.comm_basis, comm_pct: c.comm_pct, comm_fixed: c.comm_fixed, comm_auto: c.comm_auto, comm_manual: c.comm_manual, comm_ops: c.comm_ops, present_days: c.present_days, hours: c.hours, leave_days: c.leave_days, adjustments: c.adjustments.map(a => ({ id: a.id, date: a.date, kind: a.kind, amount: a.amount, note: a.note })) }), P_OK, by, D.now());
    const id = Number(r.lastInsertRowid); db.prepare('UPDATE hr_adjust SET payroll=? WHERE emp=? AND month=? AND payroll IS NULL').run(id, emp, month);
    const cost = round2(c.net + c.advances); let expense = null;
    if (cost > 0) { const e = empRow(emp) || {}; const today = K.todayISO(), end = monthEnd(month);
      expense = D.insert('expenses', { date: end < today ? end : today, category: EXP_CAT, amount: cost, method: payMethod || null, payee: e.name || emp, details: `مرتب شهر ${month} — ${e.name || emp} (${emp})` + (c.advances ? `: الصافي ${c.net} + سلف اتصرفت خلال الشهر ${c.advances}` : ''), status: 'معتمد', requested_by: by, decided_by: by, decided_at: today, decision_note: 'ترحيل مرتبات تلقائي' }, by);
      db.prepare('UPDATE hr_payroll SET expense=? WHERE id=?').run(expense, id); }
    D.bump(); D.audit(by, 'payroll_post', 'employees', emp, { month, net: c.net, expense }); return Object.assign({ id, expense }, c);
  });
}
const slip = (r) => { let d = {}; try { d = JSON.parse(r.detail || '{}') || {}; } catch {} return Object.assign({}, r, { detail: undefined }, d); };
function leaveBalance(emp, year) {
  const pay = payOf(emp); const used = db.prepare("SELECT from_date, to_date FROM hr_leaves WHERE emp=? AND kind='سنوية' AND status=? AND from_date<=? AND to_date>=?").all(emp, L_OK, year + '-12-31', year + '-01-01').reduce((s, l) => s + overlap(l.from_date, l.to_date, year + '-01-01', year + '-12-31'), 0);
  const total = pay.leave_days == null ? 21 : +pay.leave_days; return { year, total, used, left: total - used };
}
const empName = (code) => { const e = empRow(code); return e ? e.name : code; };
const decorate = (rows) => { const names = new Map(D.allRows('employees').map(e => [e.code, e])); return rows.map(r => Object.assign({ emp_name: (names.get(r.emp) || {}).name || r.emp, emp_role: (names.get(r.emp) || {}).role || '' }, r)); };
// الموظفين اللي المستخدم يتابعهم (فريقه)
function team(u) { const all = D.allRows('employees'); return top(u) || hrOff(u) || fin(u) ? all : u.lead ? all.filter(e => leadOf(u, e)) : all.filter(e => e.code === u.employee); }
// مين يوافق على إجازة الموظف: الإدارة العليا + مدير قسمه + مسؤول شؤون الموظفين
function approvers(e) { const roles = ['admin', 'executive']; const dept = EMP_DEPT[e.role]; if (dept) roles.push(...Object.keys(M.LEAD).filter(k => M.LEAD[k] === dept)); return [...new Set([...NT.staffExact(roles), ...db.prepare("SELECT id FROM users WHERE active=1 AND hr_officer=1 AND role NOT IN ('portal','driver','applicant','agent')").all().map(r => r.id)])]; }
const userOfEmp = (emp) => db.prepare('SELECT id FROM users WHERE employee=? AND active=1').all(emp).map(r => r.id);
function pendingCount(u) { const ids = new Set(team(u).filter(e => manages(u, e) && e.code !== u.employee).map(e => e.code)); return ids.size ? db.prepare('SELECT emp FROM hr_leaves WHERE status=?').all(L_WAIT).filter(r => ids.has(r.emp)).length : 0; }

function geo(b, bad) {
  const lat = num(b.lat), lng = num(b.lng), acc = num(b.acc);
  if (!(lat >= -90 && lat <= 90) || !(lng >= -180 && lng <= 180) || (lat === 0 && lng === 0)) throw bad('لازم نعرف مكانك عشان نسجّل الحضور أو الانصراف. افتح اللوكيشن (الموقع) على الموبايل أو المتصفح واسمح للنظام بيه، وجرّب تاني.');
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, acc: Number.isFinite(acc) && acc >= 0 ? Math.round(acc) : null };
}

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = ctx; if (p[0] !== 'hr') return false;
  if (!M.ALL.includes(u.role)) throw forbid();
  const q = url.searchParams; const me = u.employee && empRow(u.employee) ? u.employee : null;
  const body = method === 'GET' ? {} : await readBody(req);
  const need = (e) => { if (!e) throw nf('الموظف غير موجود'); return e; };

  // ---- الموظف نفسه: الحضور الحالي والإجازات وكشوف المرتب ----
  if (p[1] === 'me' && method === 'GET') {
    if (!me) return send(res, 200, { linked: false }), true;
    const open = db.prepare('SELECT * FROM hr_attendance WHERE emp=? AND out_at IS NULL ORDER BY id DESC LIMIT 1').get(me);
    const today = db.prepare('SELECT * FROM hr_attendance WHERE emp=? AND day=? ORDER BY id').all(me, K.todayISO());
    return send(res, 200, { linked: true, emp: empRow(me), open: open || null, today, leaves: db.prepare('SELECT * FROM hr_leaves WHERE emp=? ORDER BY id DESC LIMIT 30').all(me), balance: leaveBalance(me, K.todayISO().slice(0, 4)), slips: db.prepare('SELECT id,month,net,status,posted_at FROM hr_payroll WHERE emp=? AND status=? ORDER BY month DESC LIMIT 24').all(me, P_OK), recent: db.prepare('SELECT * FROM hr_attendance WHERE emp=? ORDER BY id DESC LIMIT 20').all(me) }), true;
  }
  // ---- تسجيل الدخول والخروج (الحضور والانصراف) باللوكيشن ----
  if ((p[1] === 'checkin' || p[1] === 'checkout') && method === 'POST') {
    if (!me) throw bad('حسابك مش مربوط بموظف. كلّم مدير النظام يربطه من صفحة المستخدمين.');
    const g = geo(body, bad); const open = db.prepare('SELECT * FROM hr_attendance WHERE emp=? AND out_at IS NULL ORDER BY id DESC LIMIT 1').get(me); const now = D.now();
    if (p[1] === 'checkin') {
      if (open) throw bad(`انت مسجّل دخول من ${open.day}. سجّل خروج الأول.`);
      const r = db.prepare('INSERT INTO hr_attendance(emp,username,day,in_at,in_lat,in_lng,in_acc) VALUES(?,?,?,?,?,?,?)').run(me, u.username, K.todayISO(), now, g.lat, g.lng, g.acc);
      D.audit(u.username, 'checkin', 'employees', me, g); return send(res, 200, { ok: true, id: Number(r.lastInsertRowid), at: now }), true;
    }
    if (!open) throw bad('انت مش مسجّل دخول. سجّل دخول الأول.');
    const hrs = (new Date(now) - new Date(open.in_at)) / 36e5;
    if (hrs < MIN_SHIFT_H) throw bad(`لسه مكمّلتش ${MIN_SHIFT_H} ساعات شغل (عدّى ${round2(hrs)} ساعة بس). الانصراف المبكر محتاج اعتماد مدير — كلّم مديرك يسجّل انصرافك من صفحة «الحضور والانصراف».`);
    db.prepare('UPDATE hr_attendance SET out_at=?, out_lat=?, out_lng=?, out_acc=? WHERE id=?').run(now, g.lat, g.lng, g.acc, open.id);
    D.audit(u.username, 'checkout', 'employees', me, g); return send(res, 200, { ok: true, id: open.id, at: now, hours: round2(hrs) }), true;
  }

  // ---- ملف الموظف: البيانات والراتب والمؤثرات والحضور والإجازات وكشوف المرتب ----
  if (p[1] === 'employee' && p[2] && method === 'GET') {
    const e = need(empRow(p[2])); if (!canView(u, e)) throw forbid(); const month = isMonth(q.get('month')) ? q.get('month') : curMonth(); const payOk = canPayView(u, e);
    const users = db.prepare("SELECT id,username,role,active FROM users WHERE employee=? AND role NOT IN ('portal','driver','applicant')").all(e.code).map(x => Object.assign(x, { role_name: M.ROLES[x.role] || x.role }));
    const out = { emp: e, users, month, can: { pay: payOk, pay_set: paySet(u), adj: fin(u), post: fin(u), void: u.role === 'admin', approve: manages(u, e) && e.code !== u.employee, att: manages(u, e) || u.employee === e.code || fin(u) },
      attendance: db.prepare('SELECT * FROM hr_attendance WHERE emp=? ORDER BY id DESC LIMIT 60').all(e.code), leaves: db.prepare('SELECT * FROM hr_leaves WHERE emp=? ORDER BY id DESC LIMIT 50').all(e.code), balance: leaveBalance(e.code, month.slice(0, 4)) };
    if (payOk) { out.pay = payOf(e.code); out.calc = compute(e.code, month); out.posted = postedOf(e.code, month) ? slip(postedOf(e.code, month)) : null; out.payrolls = db.prepare('SELECT * FROM hr_payroll WHERE emp=? ORDER BY month DESC, id DESC LIMIT 36').all(e.code).map(slip); }
    return send(res, 200, out), true;
  }
  // ---- الراتب الأساسي وطريقة العمولة ----
  if (p[1] === 'pay' && p[2] && method === 'PUT') {
    if (!paySet(u)) throw forbid('تعديل الراتب للإدارة ومدير الحسابات'); const e = need(empRow(p[2])); const cur = payOf(e.code); const v = Object.assign({}, cur);
    if ('salary' in body) { const x = num(body.salary); if (!(x >= 0)) throw bad('الراتب الأساسي: اكتب رقم (صفر أو أكتر)'); v.salary = x; }
    if ('comm_basis' in body) { if (!COMM.includes(body.comm_basis)) throw bad('طريقة العمولة غير صحيحة'); v.comm_basis = body.comm_basis; }
    if ('comm_pct' in body) { const x = num(body.comm_pct || 0); if (!(x >= 0 && x <= 1)) throw bad('نسبة العمولة بين 0 و 100%'); v.comm_pct = x; }
    if ('comm_fixed' in body) { const x = num(body.comm_fixed || 0); if (!(x >= 0)) throw bad('مبلغ العمولة الثابت: اكتب رقم'); v.comm_fixed = x; }
    if ('leave_days' in body) { const x = num(body.leave_days); if (!(x >= 0 && x <= 60)) throw bad('رصيد الإجازات السنوية من 0 إلى 60 يوم'); v.leave_days = x; }
    if ('hire_date' in body) { if (body.hire_date && !isDate(body.hire_date)) throw bad('تاريخ التعيين غير صحيح'); v.hire_date = body.hire_date || null; }
    db.prepare('INSERT INTO hr_pay(emp,salary,comm_basis,comm_pct,comm_fixed,leave_days,hire_date,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(emp) DO UPDATE SET salary=excluded.salary, comm_basis=excluded.comm_basis, comm_pct=excluded.comm_pct, comm_fixed=excluded.comm_fixed, leave_days=excluded.leave_days, hire_date=excluded.hire_date, updated_at=excluded.updated_at, updated_by=excluded.updated_by')
      .run(e.code, v.salary || 0, v.comm_basis || COMM[0], v.comm_pct || 0, v.comm_fixed || 0, v.leave_days == null ? 21 : v.leave_days, v.hire_date || null, D.now(), u.username);
    D.bump(); D.audit(u.username, 'pay_update', 'employees', e.code, body); return send(res, 200, { ok: true }), true;
  }
  // ---- المؤثرات: خصم / سلفة / مكافأة / عمولة ----
  if (p[1] === 'adjust') {
    if (!fin(u)) throw forbid('المؤثرات للمالية فقط');
    if (method === 'POST' && !p[2]) {
      const e = need(empRow(body.emp)); if (!ADJ.includes(body.kind)) throw bad('نوع المؤثر غير صحيح'); const amt = num(body.amount); if (!(amt > 0)) throw bad('المبلغ لازم يكون أكبر من صفر');
      const date = body.date || K.todayISO(); if (!isDate(date)) throw bad('التاريخ غير صحيح'); const month = isMonth(body.month) ? body.month : date.slice(0, 7);
      if (postedOf(e.code, month)) throw bad(`مرتب شهر ${month} اترحّل خلاص. سجّل المؤثر على الشهر اللي بعده، أو اطلب من مدير النظام يلغي الترحيل.`);
      const r = db.prepare('INSERT INTO hr_adjust(emp,month,date,kind,amount,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?)').run(e.code, month, date, body.kind, round2(amt), String(body.note || '').slice(0, 300) || null, D.now(), u.username);
      D.bump(); D.audit(u.username, 'adjust_add', 'employees', e.code, { month, kind: body.kind, amount: amt }); return send(res, 200, { ok: true, id: Number(r.lastInsertRowid) }), true;
    }
    if (method === 'DELETE' && p[2]) {
      const a = db.prepare('SELECT * FROM hr_adjust WHERE id=?').get(+p[2]); if (!a) throw nf(); if (a.payroll) throw bad('المؤثر ده دخل في مرتب مترحّل، ومينفعش يتمسح.');
      db.prepare('DELETE FROM hr_adjust WHERE id=?').run(a.id); D.bump(); D.audit(u.username, 'adjust_delete', 'employees', a.emp, a); return send(res, 200, { ok: true }), true;
    }
    throw nf();
  }
  // ---- المرتبات: حساب الشهر لكل الموظفين، والترحيل (لموظف أو للكل)، والإلغاء ----
  if (p[1] === 'payroll') {
    if (!fin(u)) throw forbid('المرتبات للمالية فقط');
    if (method === 'GET' && !p[2]) {
      const month = isMonth(q.get('month')) ? q.get('month') : curMonth();
      const rows = D.allRows('employees').filter(e => e.status !== 'غير نشط' || postedOf(e.code, month)).map(e => { const ps = postedOf(e.code, month); const c = ps ? slip(ps) : compute(e.code, month); return { emp: e.code, name: e.name, role: e.role, posted: !!ps, id: ps ? ps.id : null, salary: c.salary, commission: c.commission, bonus: c.bonus, deductions: c.deductions, advances: c.advances, unpaid_amt: c.unpaid_amt, net: c.net, present_days: c.present_days }; });
      return send(res, 200, { month, rows }), true;
    }
    if (method === 'POST' && !p[2]) {
      const month = body.month; if (!isMonth(month)) throw bad('اختار الشهر'); if (month > curMonth()) throw bad('مينفعش تترحّل شهر لسه مجاش');
      if (body.all) { const done = [], skipped = [];
        for (const e of D.allRows('employees').filter(x => x.status !== 'غير نشط')) { if (postedOf(e.code, month)) continue; try { done.push(post(e.code, month, u.username, body.method).id); } catch (x) { skipped.push({ emp: e.code, name: e.name, why: x.message }); } }
        return send(res, 200, { ok: true, posted: done.length, skipped }), true; }
      const e = need(empRow(body.emp)); try { const r = post(e.code, month, u.username, body.method); return send(res, 200, { ok: true, id: r.id, net: r.net, expense: r.expense }), true; } catch (x) { throw bad(x.message); }
    }
    if (method === 'POST' && p[2] && p[3] === 'void') {
      if (u.role !== 'admin') throw forbid('إلغاء الترحيل لمدير النظام فقط'); const r = db.prepare('SELECT * FROM hr_payroll WHERE id=?').get(+p[2]); if (!r) throw nf(); if (r.status !== P_OK) throw bad('الترحيل ده ملغي خلاص');
      const note = String(body.note || '').trim(); if (!note) throw bad('لازم تكتب سبب الإلغاء');
      D.tx(() => { db.prepare('UPDATE hr_payroll SET status=?, void_by=?, void_at=?, void_note=? WHERE id=?').run(P_VOID, u.username, D.now(), note.slice(0, 300), r.id); db.prepare('UPDATE hr_adjust SET payroll=NULL WHERE payroll=?').run(r.id); if (r.expense) db.prepare("UPDATE expenses SET status='ملغى', decided_by=?, decided_at=?, decision_note=? WHERE code=?").run(u.username, K.todayISO(), 'إلغاء ترحيل المرتب: ' + note.slice(0, 200), r.expense); });
      D.bump(); D.audit(u.username, 'payroll_void', 'employees', r.emp, { month: r.month, note }); return send(res, 200, { ok: true }), true;
    }
    throw nf();
  }
  // ---- سجل الحضور والانصراف (للفريق) ----
  if (p[1] === 'attendance' && method === 'GET') {
    const mine = new Set(team(u).filter(e => manages(u, e) || fin(u) || e.code === u.employee).map(e => e.code)); const emp = q.get('emp');
    const from = isDate(q.get('from')) ? q.get('from') : K.todayISO().slice(0, 8) + '01', to = isDate(q.get('to')) ? q.get('to') : K.todayISO();
    let rows = db.prepare('SELECT * FROM hr_attendance WHERE day BETWEEN ? AND ? ORDER BY day DESC, in_at DESC LIMIT 2000').all(from, to).filter(r => mine.has(r.emp) && (!emp || r.emp === emp));
    return send(res, 200, { from, to, rows: decorate(rows), open: decorate(db.prepare('SELECT * FROM hr_attendance WHERE out_at IS NULL ORDER BY in_at DESC').all().filter(r => mine.has(r.emp))) }), true;
  }
  // ---- اعتماد انصراف مبكر: المدير (أو المالية) يقفل حضور موظف قبل إكمال 8 ساعات ----
  if (p[1] === 'attendance' && p[2] && p[3] === 'checkout' && method === 'POST') {
    const rec = db.prepare('SELECT * FROM hr_attendance WHERE id=?').get(+p[2]); if (!rec) throw nf();
    const e = need(empRow(rec.emp)); if (!(manages(u, e) || fin(u))) throw forbid('اعتماد الانصراف المبكر لمدير القسم أو المالية أو مسؤول شؤون الموظفين');
    if (e.code === u.employee) throw bad('مينفعش تعتمد انصرافك لنفسك — لازم مدير تاني.');
    if (rec.out_at) throw bad('الموظف ده مسجّل انصراف خلاص.');
    const now = D.now(); const hrs = round2((new Date(now) - new Date(rec.in_at)) / 36e5);
    const note = ('اعتماد انصراف مبكر بواسطة ' + u.username + (String(body.note || '').trim() ? ' — ' + String(body.note).trim().slice(0, 200) : '')).slice(0, 300);
    db.prepare('UPDATE hr_attendance SET out_at=?, note=? WHERE id=?').run(now, note, rec.id);
    D.audit(u.username, 'checkout_approve', 'employees', rec.emp, { id: rec.id, hours: hrs }); return send(res, 200, { ok: true, id: rec.id, at: now, hours: hrs }), true;
  }
  // ---- الإجازات: طلب وموافقة ----
  if (p[1] === 'leaves') {
    if (method === 'GET' && !p[2]) {
      const ids = new Set(team(u).map(e => e.code)); if (me) ids.add(me); const st = q.get('status');
      const rows = db.prepare('SELECT * FROM hr_leaves ORDER BY CASE status WHEN ? THEN 0 ELSE 1 END, id DESC LIMIT 500').all(L_WAIT).filter(r => ids.has(r.emp) && (!st || r.status === st));
      const em = new Map(D.allRows('employees').map(e => [e.code, e]));
      return send(res, 200, { rows: decorate(rows).map(r => Object.assign(r, { can_decide: r.status === L_WAIT && r.emp !== u.employee && manages(u, em.get(r.emp)), can_cancel: r.status === L_WAIT && (r.emp === me || r.requested_by === u.username) })), statuses: [L_WAIT, L_OK, L_NO, L_CANCEL] }), true;
    }
    if (method === 'POST' && !p[2]) {
      const target = body.emp && body.emp !== me ? empRow(body.emp) : (me ? empRow(me) : null); if (!target) throw bad('حسابك مش مربوط بموظف.');
      if (target.code !== me && !manages(u, target)) throw forbid('تقدر تطلب إجازة لنفسك بس');
      if (!LEAVE_KINDS.includes(body.kind)) throw bad('اختار نوع الإجازة'); if (!isDate(body.from_date) || !isDate(body.to_date)) throw bad('اكتب تاريخ البداية والنهاية'); if (body.to_date < body.from_date) throw bad('تاريخ النهاية قبل البداية');
      const days = span(body.from_date, body.to_date); if (days > 90) throw bad('الإجازة أطول من 90 يوم');
      const clash = db.prepare('SELECT 1 FROM hr_leaves WHERE emp=? AND status IN (?,?) AND from_date<=? AND to_date>=?').get(target.code, L_WAIT, L_OK, body.to_date, body.from_date); if (clash) throw bad('فيه إجازة تانية متسجلة في نفس الأيام');
      if (body.kind === 'سنوية') { const b = leaveBalance(target.code, body.from_date.slice(0, 4)); if (days > b.left) throw bad(`رصيد الإجازات السنوية ${b.left} يوم بس، والطلب ${days} يوم`); }
      const r = db.prepare('INSERT INTO hr_leaves(emp,kind,from_date,to_date,days,reason,status,requested_by,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run(target.code, body.kind, body.from_date, body.to_date, days, String(body.reason || '').slice(0, 300) || null, L_WAIT, u.username, D.now());
      D.bump(); D.audit(u.username, 'leave_request', 'employees', target.code, { kind: body.kind, from: body.from_date, to: body.to_date });
      NT.safe(() => NT.notify(approvers(target).filter(id => id !== u.id), { title: 'طلب إجازة', body: `${target.name} طالب إجازة ${body.kind} ${days} يوم من ${body.from_date} لـ ${body.to_date}. وافق أو ارفض.`, url: '/staff/#/leaves', tag: 'leave-' + r.lastInsertRowid }));
      return send(res, 200, { ok: true, id: Number(r.lastInsertRowid), days }), true;
    }
    if (method === 'POST' && p[2] && ['approve', 'reject', 'cancel'].includes(p[3])) {
      const l = db.prepare('SELECT * FROM hr_leaves WHERE id=?').get(+p[2]); if (!l) throw nf(); if (l.status !== L_WAIT) throw bad('الطلب ده اتقرر خلاص'); const e = empRow(l.emp); const note = String(body.note || '').trim();
      if (p[3] === 'cancel') { if (l.emp !== me && l.requested_by !== u.username) throw forbid(); db.prepare('UPDATE hr_leaves SET status=?, decided_by=?, decided_at=? WHERE id=?').run(L_CANCEL, u.username, D.now(), l.id); D.bump(); return send(res, 200, { ok: true }), true; }
      if (!manages(u, e) || l.emp === u.employee) throw forbid('الموافقة للإدارة أو مدير القسم أو مسؤول شؤون الموظفين');
      if (p[3] === 'reject' && !note) throw bad('لازم تكتب سبب الرفض');
      if (p[3] === 'approve' && l.kind === 'سنوية') { const b = leaveBalance(l.emp, l.from_date.slice(0, 4)); if (l.days > b.left) throw bad(`رصيد الموظف ${b.left} يوم بس`); }
      db.prepare('UPDATE hr_leaves SET status=?, decided_by=?, decided_at=?, decision_note=? WHERE id=?').run(p[3] === 'approve' ? L_OK : L_NO, u.username, D.now(), note.slice(0, 300) || null, l.id);
      D.bump(); D.audit(u.username, 'leave_' + p[3], 'employees', l.emp, { id: l.id, note });
      NT.safe(() => NT.notify(userOfEmp(l.emp), { title: p[3] === 'approve' ? 'تمت الموافقة على إجازتك' : 'اترفض طلب إجازتك', body: `إجازة ${l.kind} من ${l.from_date} لـ ${l.to_date}${note ? ' — ' + note : ''}`, url: '/staff/#/myhr', tag: 'leave-' + l.id }));
      return send(res, 200, { ok: true }), true;
    }
    throw nf();
  }
  throw nf();
}

module.exports = { route, caps, ensureEmployee, backfill, compute, pendingCount, ROLE_EMP, ADJ, COMM, LEAVE_KINDS };
