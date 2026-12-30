'use strict';
// ============================================================================
// hrv1.js — مسارات الموارد البشرية لتطبيق الموظفين (بند ٥٣٣ · ٥٣٤ · ٥٣٥ · ٥٣٦)
// العقد اللي وكيل شاشة الطلب بنى عليه (diziel-apps main@0769ff3):
//   GET   /api/hr/reports?from&to                (533)
//   GET   /api/hr/leaves?from&to
//   GET   /api/hr/attendance/mine?from&to        (535)
//   POST  /api/hr/attendance                     (535)
//   GET   /api/hr/employee-tasks?employee=       (536)
//   PUT   /api/hr/employee-tasks/<id>            (536)
//   GET   /api/hr/employees                      (534)
//   PATCH /api/hr/employees/<code>               (534)
// حقول snake_case · تواريخ ISO (YYYY-MM-DD) · أوقات ISO محلي من السيرفر.
// أكواد: 200 · 400 · 403 · 404 · 409 · 500. مفيش DELETE خالص — التعطيل هو البديل.
// ============================================================================
const D = require('./db');

D.db.exec(`CREATE TABLE IF NOT EXISTS hr_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, assignee TEXT, status TEXT NOT NULL DEFAULT 'مفتوحة',
  priority TEXT NOT NULL DEFAULT 'متوسطة', due_at TEXT, created_at TEXT, updated_at TEXT, created_by TEXT)`);

const STATUSES = ['مفتوحة', 'قيد التنفيذ', 'بانتظار الاعتماد', 'مكتملة', 'ملغاة'];
const PRIORITIES = ['عاجلة', 'عالية', 'متوسطة', 'منخفضة'];
const READ_ROLES = ['admin', 'executive', 'hr_officer'];
const ADMIN_ROLES = ['admin', 'executive'];

const isReader = (u) => !!u && (READ_ROLES.includes(String(u.role || '')) || !!u.hr_officer);
const isAdmin = (u) => !!u && ADMIN_ROLES.includes(String(u.role || ''));
const empOf = (u) => String((u && u.employee) || '').trim();

// 2026-12-23 (عيب ساعة الحائط في الشفتات): «النهاردة» هنا كانت يوم **السيرفر** (UTC على هوستنجر)،
// وباقي النظام بيستخدم يوم القاهرة (dzday.js). الفرق بيظهر من ١٢ بالليل لـ٢ الفجر بتوقيت القاهرة:
// شفت اتفتح بعد نص الليل القاهرة بيتسجل على يوم UTC اللي فات، فمقارنة «فيه شفت مفتوح النهاردة»
// بتفشل وبوابة 409 مابتشتغلش — والشفت بيتسجل يوم غلط في نفس الوقت.
// المصدر الواحد بقى dzday: يوم القاهرة + ساعة حائط القاهرة (نفس اللي بيتحسب بيه late_min من hr_shifts).
const DZ = require('./dzday');
let _tzFmt = null;
try { _tzFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit' }); } catch (e) { _tzFmt = null; }
function _cairoHM(x) {
  if (_tzFmt) { try { return _tzFmt.format(x); } catch (e) { /* fallthrough */ } }
  const t = new Date(x.getTime() + 2 * 3600e3); const p = (n) => String(n).padStart(2, '0'); return `${p(t.getUTCHours())}:${p(t.getUTCMinutes())}:${p(t.getUTCSeconds())}`;
}
function isoDay(d) { const x = d ? (d instanceof Date ? d : new Date(d)) : new Date(); return DZ.today(x); }
function isoLocal(d) { const x = d ? (d instanceof Date ? d : new Date(d)) : new Date(); return `${DZ.today(x)}T${_cairoHM(x)}`; }
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function range(q, bad) {
  const g = (k) => String((q && typeof q.get === 'function' ? q.get(k) : (q || {})[k]) || '').trim();
  const from = g('from'), to = g('to');
  if (!DAY_RE.test(from) || !DAY_RE.test(to)) throw bad('from وto مطلوبين بصيغة YYYY-MM-DD');
  if (from > to) throw bad('from بعد to — راجع الفترة');
  return { from, to };
}

// السكيما الحقيقية: employees(code, name, name_ar, name_en, role, phone, status, dept, manager_code, national_id, is_placeholder)
// والربط بالحساب في الاتجاه التاني: users.employee = كود الموظف · users.hr_officer · users.active
function empRows() {
  try { return D.db.prepare('SELECT id, code, name, name_ar, name_en, role, phone, status, dept, manager_code, scope FROM employees').all(); } catch (e) { return []; }
}
function usersByEmp() {
  try { return new Map(D.db.prepare("SELECT id, username, employee, hr_officer, active FROM users WHERE COALESCE(employee,'')<>''").all().map((r) => [String(r.employee), r])); } catch (e) { return new Map(); }
}
function empName(code) { const e = empRows().find((x) => String(x.code) === String(code)); return e ? (e.name_ar || e.name || e.name_en || String(code)) : String(code || ''); }
const activeOf = (e, u) => (u ? !!u.active : !/^(inactive|معطل|موقوف)$/i.test(String(e.status || '')));

// ---------- ١) تقارير الموارد البشرية (533) ----------
function report(from, to) {
  const rows = D.db.prepare('SELECT * FROM hr_attendance WHERE day>=? AND day<=?').all(from, to);
  const shifts = new Map(D.db.prepare('SELECT id,name,start_t,end_t,grace FROM hr_shifts').all().map((s) => [s.id, s]));
  const assign = new Map(D.db.prepare('SELECT emp,shift_id FROM hr_assign').all().map((a) => [String(a.emp), a.shift_id]));
  const byEmp = new Map();
  const today = isoDay();
  for (const r of rows) {
    const k = String(r.emp); if (!byEmp.has(k)) byEmp.set(k, { days: new Set(), late: new Set(), early: new Set(), forgot: new Set(), minutes: 0 });
    const a = byEmp.get(k);
    a.days.add(r.day);
    const sh = shifts.get(assign.get(k));
    if (r.in_at) {
      const t = String(r.in_at);
      const mins = (+t.slice(11, 13)) * 60 + (+t.slice(14, 16));
      if (sh) {
        const st = (+String(sh.start_t).slice(0, 2)) * 60 + (+String(sh.start_t).slice(3, 5));
        if (mins > st + (+sh.grace || 0)) a.late.add(r.day);
      }
    }
    if (r.out_at) {
      const t = String(r.out_at), mins = (+t.slice(11, 13)) * 60 + (+t.slice(14, 16));
      if (sh) { const en = (+String(sh.end_t).slice(0, 2)) * 60 + (+String(sh.end_t).slice(3, 5)); if (mins < en) a.early.add(r.day); }
      const s = Date.parse(r.in_at), e = Date.parse(r.out_at);
      if (!isNaN(s) && !isNaN(e) && e > s) a.minutes += Math.round((e - s) / 60000);
    } else if (r.day < today) a.forgot.add(r.day);
  }
  const attendance = empRows().map((e) => {
    const a = byEmp.get(String(e.code)) || { days: new Set(), late: new Set(), early: new Set(), forgot: new Set(), minutes: 0 };
    return { employee: e.code, name: e.name_ar || e.name || e.name_en || '', role: e.role || '', present_days: a.days.size, late_days: a.late.size, early_leave_days: a.early.size, forgot_checkout_days: a.forgot.size, total_hours: Math.round((a.minutes / 60) * 10) / 10 };
  });
  const leaves = leaveList(from, to);
  const pay = (() => { try { return D.db.prepare("SELECT SUM(net) s, COUNT(*) c FROM hr_payroll WHERE COALESCE(void_at,'')='' AND month>=? AND month<=?").get(from.slice(0, 7), to.slice(0, 7)); } catch (e) { return { s: 0, c: 0 }; } })();
  return { attendance, leaves, payroll: { total: Math.round(+((pay && pay.s) || 0)), count: +((pay && pay.c) || 0), currency: 'EGP' } };
}

// ---------- ٢) الإجازات ----------
function leaveList(from, to, emp) {
  let rows = [];
  try { rows = D.db.prepare("SELECT * FROM hr_leaves WHERE from_date<=? AND to_date>=? ORDER BY from_date DESC").all(to, from); } catch (e) { rows = []; }
  if (emp) rows = rows.filter((r) => String(r.emp) === String(emp));
  const bal = (() => { try { return new Map(D.db.prepare('SELECT emp,leave_days FROM hr_pay').all().map((p) => [String(p.emp), +p.leave_days || 0])); } catch (e) { return new Map(); } })();
  const taken = new Map();
  try { for (const r of D.db.prepare("SELECT emp,SUM(days) d FROM hr_leaves WHERE status='معتمدة' GROUP BY emp").all()) taken.set(String(r.emp), +r.d || 0); } catch (e) {}
  return rows.filter((r) => r.status !== 'مرفوضة').map((r) => ({
    employee: r.emp, name: empName(r.emp), kind: r.kind || '', taken_days: Math.round((taken.get(String(r.emp)) || 0) * 10) / 10,
    balance_days: Math.max(0, Math.round(((bal.get(String(r.emp)) || 0) - (taken.get(String(r.emp)) || 0)) * 10) / 10)
  }));
}

// ---------- ٣) الشفتات ----------
function myAttendance(from, to, emp) {
  const rows = D.db.prepare('SELECT * FROM hr_attendance WHERE day>=? AND day<=? AND emp=? ORDER BY day DESC').all(from, to, String(emp));
  const shifts = new Map(D.db.prepare('SELECT id,name,start_t,end_t,grace FROM hr_shifts').all().map((s) => [s.id, s]));
  const assign = D.db.prepare('SELECT shift_id,site_ids FROM hr_assign WHERE emp=?').get(String(emp)) || {};
  const sh = shifts.get(assign.shift_id);
  const site = (() => { try { const ids = JSON.parse(assign.site_ids || '[]'); const s = D.db.prepare('SELECT name FROM hr_sites WHERE id=?').get(ids[0]); return s ? s.name : ''; } catch (e) { return ''; } })();
  return rows.map((r) => {
    // الأعمدة المخزنة على الصف هي المصدر الأول (late_min · early_min · site_name · shift_name)، والحساب احتياطي بس
    let late = r.late_min != null ? +r.late_min : 0, early = r.early_min != null ? +r.early_min : 0;
    if (r.late_min == null && sh && r.in_at) { const st = (+String(sh.start_t).slice(0, 2)) * 60 + (+String(sh.start_t).slice(3, 5)); const m = (+String(r.in_at).slice(11, 13)) * 60 + (+String(r.in_at).slice(14, 16)); late = Math.max(0, m - st - (+sh.grace || 0)); }
    if (r.early_min == null && sh && r.out_at) { const en = (+String(sh.end_t).slice(0, 2)) * 60 + (+String(sh.end_t).slice(3, 5)); const m = (+String(r.out_at).slice(11, 13)) * 60 + (+String(r.out_at).slice(14, 16)); early = Math.max(0, en - m); }
    return { day: r.day, shift: r.shift_name || (sh ? sh.name : ''), in: r.in_at || null, out: r.out_at || null, late_min: late, early_min: early, open: !!(r.in_at && !r.out_at), forgot_checkout: !!(r.in_at && !r.out_at && r.day < isoDay()), place: r.site_name || site, distance_m: r.in_dist == null ? null : +r.in_dist, note: r.note || '' };
  });
}

function punch(emp, body, bad) {
  const action = String(body.action || '').trim();
  if (!['in', 'out'].includes(action)) throw bad('action لازم تكون in أو out');
  const day = isoDay(), now = isoLocal();
  const open = D.db.prepare("SELECT * FROM hr_attendance WHERE emp=? AND out_at IS NULL ORDER BY id DESC LIMIT 1").get(String(emp));
  if (action === 'in') {
    if (open && open.day === day) { const e = new Error('فيه شفت مفتوح بالفعل النهاردة'); e.status = 409; throw e; }
    D.db.prepare('INSERT INTO hr_attendance(emp,username,day,in_at,in_lat,in_lng,note) VALUES(?,?,?,?,?,?,?)').run(String(emp), null, day, now, body.lat == null ? null : +body.lat, body.lon == null ? null : +body.lon, String(body.place || '').slice(0, 120));
    return D.db.prepare('SELECT * FROM hr_attendance WHERE emp=? ORDER BY id DESC LIMIT 1').get(String(emp));
  }
  if (!open) { const e = new Error('مفيش شفت مفتوح تعمل عليه خروج'); e.status = 409; throw e; }
  D.db.prepare('UPDATE hr_attendance SET out_at=?, out_lat=?, out_lng=? WHERE id=?').run(now, body.lat == null ? null : +body.lat, body.lon == null ? null : +body.lon, open.id);
  return D.db.prepare('SELECT * FROM hr_attendance WHERE id=?').get(open.id);
}

// ---------- ٤) مهام الموظف ----------
function tasks(emp) {
  const rows = emp ? D.db.prepare('SELECT * FROM hr_tasks WHERE assignee=? ORDER BY id DESC').all(String(emp)) : D.db.prepare('SELECT * FROM hr_tasks ORDER BY id DESC LIMIT 500').all();
  return rows.map((r) => ({ id: String(r.id), title: r.title, assignee: r.assignee || '', assignee_name: r.assignee ? empName(r.assignee) : '', status: r.status, priority: r.priority, due_at: r.due_at || null }));
}

function setTask(u, id, body, bad) {
  const row = D.db.prepare('SELECT * FROM hr_tasks WHERE id=?').get(+id);
  if (!row) { const e = new Error('المهمة غير موجودة'); e.status = 404; throw e; }
  const status = String(body.status || '').trim();
  if (!STATUSES.includes(status)) throw bad('حالة غير مقبولة: ' + (status || '(فاضي)'));
  const mine = String(row.assignee || '') === empOf(u);
  if (!mine && !isReader(u)) { const e = new Error('مش مهمتك'); e.status = 403; throw e; }
  // مكتملة/ملغاة/بانتظار الاعتماد للمدير — الموظف بيحرّك مهامه هو بس
  if (['مكتملة', 'ملغاة'].includes(status) && !isReader(u) && !mine) { const e = new Error('الاعتماد للمدير'); e.status = 403; throw e; }
  if (row.status === 'مكتملة' && status !== 'مكتملة') { const e = new Error('مهمة مكتملة مينفعش ترجع لورا'); e.status = 409; throw e; }
  D.db.prepare('UPDATE hr_tasks SET status=?, updated_at=? WHERE id=?').run(status, new Date().toISOString(), +id);
  return { ok: true };
}

// ---------- ٥) إدارة الموظفين ----------
function empList() {
  const um = usersByEmp();
  return empRows().map((e) => {
    const u = um.get(String(e.code));
    return { employee: e.code, scope: e.scope || '', manager: e.manager_code || '', name: e.name_ar || e.name || e.name_en || '', role: e.role || '', active: activeOf(e, u), account: u ? (u.username || '') : '', hr_officer: u ? !!u.hr_officer : false };
  });
}

// UJ-ORG-6 (٣٠ ديسمبر ٢٠٢٦): مين يعيّن ويعزل — الأدمن/التنفيذي دايمًا، ومدير القسم **جوّه قسمه بس**.
function deptManagerOf(u) {
  if (!u || !u.username) return [];
  try { return D.db.prepare('SELECT d.dept, d.manager_code FROM dept_manager d JOIN employees e ON e.code = d.manager_code WHERE e.name = ? OR e.code = ?').all(u.username, u.employee || '').map((r) => String(r.dept)); } catch (e) { return []; }
}
function canManageEmployee(u, code) {
  if (isAdmin(u)) return 'admin';
  const mgrDepts = deptManagerOf(u);
  if (!mgrDepts.length) return null;
  const emp = D.db.prepare('SELECT dept FROM employees WHERE code=?').get(String(code)) || {};
  const d = String(emp.dept || '');
  if (d && mgrDepts.indexOf(d) >= 0) return 'dept_manager';
  // القسم ممكن يتخزن بالكود أو بالاسم — بنطابق الاتنين
  if (d) { const row = D.db.prepare('SELECT key, label FROM dept WHERE key=? OR label=?').get(d, d); if (row && mgrDepts.indexOf(String(row.key)) >= 0) return 'dept_manager'; }
  return null;
}

function patchEmp(u, code, body, bad, forbid) {
  const emp = D.db.prepare('SELECT id, code, name, status, scope FROM employees WHERE code=?').get(String(code));
  if (!emp) { const e = new Error('الموظف مش موجود'); e.status = 404; throw e; }
  const linked = D.db.prepare('SELECT id, username, employee, hr_officer, active FROM users WHERE employee=?').get(String(code));
  const done = [];
  // UJ-ORG-5.2 (٣٠ ديسمبر ٢٠٢٦): الحارس قبل أي كتابة — التفعيل من غير نطاق بيترفض **قبل** ما الحالة تتغيّر.
  // (الحقل موجود في employees.scope من الأول؛ اللي كان ناقص هو الإلزام.)
  if ('active' in body && body.active) {
    const _sc0 = String((D.db.prepare('SELECT scope FROM employees WHERE code=?').get(String(code)) || {}).scope || '').trim();
    if (!_sc0) throw bad('مينفعش تفعّل موظف من غير نطاق — حدّد النطاق الأول (scope) وبعدين فعّله');
  }
  if ('active' in body) {
    const _basis = canManageEmployee(u, code);
    if (!_basis) throw forbid('التعيين والعزل للأدمن أو التنفيذي أو مدير القسم التابع له الموظف');
    if (linked) { D.db.prepare('UPDATE users SET active=? WHERE id=?').run(body.active ? 1 : 0, linked.id); done.push('users.active');
      // 2026-12-21 (تدقيق — بند ٤٧٩): التعطيل من شاشة الموظفين ماكانش بيلغي الجلسات ولا توكنات التحديث.
      // الفحص على active بيقفل الجلسة وقتها، بس لو الحساب رجع نشط الجلسة القديمة كانت بترجع تعمل.
      if (!body.active) { try { require('./sessionkill').killAll(D, linked.id, 'hr_deactivate'); done.push('sessions.killed'); } catch (e) { } }
    }
    else { D.db.prepare('UPDATE employees SET status=? WHERE code=?').run(body.active ? 'active' : 'inactive', String(code)); done.push('employees.status'); }
  }
  // UJ-ORG-5.2 (٣٠ ديسمبر ٢٠٢٦): حقل النطاق إجباري على كل موظف — مفيش موظف شغال من غير نطاق.
  // النطاق نص حر (مش قايمة ثابتة): الحقل موجود في employees.scope من الأول، اللي كان ناقص هو الإلزام.
  if ('scope' in body) {
    if (!isAdmin(u) && !isReader(u)) throw forbid('تحديد نطاق الموظف للإدارة والـHR بس');
    const sc = String(body.scope == null ? '' : body.scope).trim();
    if (sc.length > 60) throw bad('نطاق الموظف أطول من ٦٠ حرف — اختصره');
    D.db.prepare('UPDATE employees SET scope=? WHERE code=?').run(sc || null, String(code));
    emp.scope = sc || null; done.push('employees.scope=' + (sc || '(فاضي)'));
  }
  // UJ-ORG-4: درجة الموظف
  if ('grade' in body) {
    if (!isAdmin(u) && !isReader(u)) throw forbid('تحديد درجة الموظف للإدارة والـHR بس');
    const g = String(body.grade || '').trim();
    if (!g) { D.db.prepare('UPDATE employees SET grade_code=NULL WHERE code=?').run(String(code)); done.push('employees.grade_code=NULL'); }
    else {
      const row = D.db.prepare('SELECT code, active FROM job_grades WHERE code=?').get(g);
      if (!row) throw bad('الدرجة مش موجودة: ' + g);
      if (!row.active) throw bad('الدرجة متوقفة: ' + g);
      D.db.prepare('UPDATE employees SET grade_code=? WHERE code=?').run(g, String(code)); done.push('employees.grade_code=' + g);
    }
  }
  // UJ-ORG-3 (٣٠ ديسمبر ٢٠٢٦): تسلسل الإبلاغ — المدير لازم يكون موجود، ومش نفسه، ومفيش دايرة مقفولة.
  // employees.manager_code موجود في السكيما من الأول؛ اللي كان ناقص هو التحقق.
  if ('manager' in body || 'manager_code' in body) {
    if (!isAdmin(u) && !isReader(u)) throw forbid('تحديد مدير الموظف للإدارة والـHR بس');
    const mg = String((('manager' in body) ? body.manager : body.manager_code) || '').trim();
    if (!mg) { D.db.prepare('UPDATE employees SET manager_code=NULL WHERE code=?').run(String(code)); done.push('employees.manager_code=NULL'); }
    else {
      if (mg === String(code)) throw bad('الموظف مينفعش يكون مدير نفسه');
      const mrow = D.db.prepare('SELECT code FROM employees WHERE code=?').get(mg);
      if (!mrow) throw bad('المدير مش موجود: ' + mg);
      // لف على السلسلة من المدير لفوق — لو رجع للموظف نفسه يبقى دايرة مقفولة
      let cur = mg; const seen = new Set();
      while (cur && !seen.has(cur)) {
        if (cur === String(code)) throw bad('تسلسل إبلاغ مقفول: ' + mg + ' بيتبع ' + code + ' في الآخر');
        seen.add(cur);
        const up = D.db.prepare('SELECT manager_code FROM employees WHERE code=?').get(cur);
        cur = up && up.manager_code ? String(up.manager_code) : null;
      }
      D.db.prepare('UPDATE employees SET manager_code=? WHERE code=?').run(mg, String(code)); done.push('employees.manager_code=' + mg);
    }
  }
  if ('hr_officer' in body) {
    if (!isAdmin(u)) throw forbid('تعيين مسؤول الموارد البشرية للأدمن أو التنفيذي بس');
    if (!linked) throw bad('الموظف مش مربوط بحساب — اربطه الأول (account) قبل ما تعيّنه مسؤول موارد بشرية');
    D.db.prepare('UPDATE users SET hr_officer=? WHERE id=?').run(body.hr_officer ? 1 : 0, linked.id); done.push('users.hr_officer');
  }
  if ('account' in body) {
    const acc = String(body.account || '').trim();
    if (!acc) {
      if (linked) { D.db.prepare('UPDATE users SET employee=NULL WHERE id=?').run(linked.id); done.push('users.employee=NULL'); }
    } else {
      const other = D.db.prepare('SELECT id, username, employee FROM users WHERE username=?').get(acc);
      if (!other) throw bad('الحساب مش موجود: ' + acc);
      const otherEmp = String(other.employee || '').trim();
      if (otherEmp && otherEmp !== String(code)) { const e = new Error('الحساب مرتبط بموظف تاني (' + otherEmp + ')'); e.status = 409; throw e; }
      if (linked && linked.id !== other.id) D.db.prepare('UPDATE users SET employee=NULL WHERE id=?').run(linked.id);   // فك الربط القديم لنفس الموظف
      D.db.prepare('UPDATE users SET employee=? WHERE id=?').run(String(code), other.id); done.push('users.employee=' + acc);
    }
  }
  if (!done.length) throw bad('مفيش حقل للتعديل (active · hr_officer · account)');
  try { D.audit(u.username, 'hr_employee_patch', 'employees', String(code), { fields: Object.keys(body), applied: done, basis: ('active' in body ? canManageEmployee(u, code) : (isAdmin(u) ? 'admin' : 'hr')) }); } catch (e) {}
  return { ok: true, applied: done };
}

// ---------- UJ-ORG-1 + UJ-ORG-2 (٣٠ ديسمبر ٢٠٢٦): الأقسام ومدير كل قسم ----------
// dept موجود في السكيما من الأول (key/label/parent/active)، ومدير القسم في dept_manager.
// القاعدة: المدير موظف موجود ونشط، ومينفعش قسم يدير نفسه مرتين ولا موظف يدير قسمين بنفس الاسم.
function deptRows() {
  const ds = D.db.prepare('SELECT key, label, parent, active, note FROM dept ORDER BY key').all();
  const mgr = new Map(D.db.prepare('SELECT dept, manager_code FROM dept_manager').all().map((r) => [String(r.dept), String(r.manager_code)]));
  const cnt = new Map(D.db.prepare("SELECT COALESCE(dept,'') d, COUNT(*) c FROM employees GROUP BY d").all().map((r) => [String(r.d), r.c]));
  return ds.map((d) => ({ key: d.key, label: d.label, parent: d.parent || '', active: d.active ? true : false, manager: mgr.get(String(d.key)) || '', employees: cnt.get(String(d.key)) || 0, note: d.note || '' }));
}

function setDept(u, body, bad, forbid) {
  if (!isAdmin(u)) throw forbid('إدارة الأقسام لمدير النظام أو التنفيذي بس');
  const key = String((body && body.key) || '').trim();
  const label = String((body && body.label) || '').trim();
  if (!key) throw bad('كود القسم مطلوب');
  if (!/^[A-Za-z0-9_-]{2,40}$/.test(key)) throw bad('كود القسم: حروف إنجليزية وأرقام و- و_ بس (٢ إلى ٤٠)');
  if (!label) throw bad('اسم القسم مطلوب');
  const parent = String((body && body.parent) || '').trim();
  if (parent) {
    if (parent === key) throw bad('القسم مينفعش يكون أب نفسه');
    const p = D.db.prepare('SELECT key FROM dept WHERE key=?').get(parent);
    if (!p) throw bad('القسم الأب مش موجود: ' + parent);
    let cur = parent; const seen = new Set();
    while (cur && !seen.has(cur)) { if (cur === key) throw bad('تسلسل أقسام مقفول: ' + parent + ' بيرجع لـ' + key); seen.add(cur); const up = D.db.prepare('SELECT parent FROM dept WHERE key=?').get(cur); cur = up && up.parent ? String(up.parent) : null; }
  }
  const active = body && 'active' in body ? (body.active ? 1 : 0) : 1;
  D.db.prepare('INSERT INTO dept (key,label,parent,active,created_at,note) VALUES (?,?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET label=excluded.label, parent=excluded.parent, active=excluded.active, note=excluded.note')
    .run(key, label, parent || null, active, new Date().toISOString(), String((body && body.note) || '').slice(0, 300));
  // مدير القسم (اختياري في نفس النداء)
  if (body && 'manager' in body) {
    const mc = String(body.manager || '').trim();
    if (!mc) D.db.prepare('DELETE FROM dept_manager WHERE dept=?').run(key);
    else {
      const e = D.db.prepare('SELECT code, name, status, dept FROM employees WHERE code=?').get(mc);
      if (!e) throw bad('مدير القسم لازم يكون موظف موجود: ' + mc);
      if (String(e.status || '') === 'inactive') throw bad('مدير القسم لازم يكون موظف نشط: ' + mc);
      const ed = String(e.dept || '').trim();
      if (ed && ed !== key && ed !== label) throw bad('الموظف ' + mc + ' تابع لقسم تاني (' + ed + ') — مينفعش يدير ' + label);
      D.db.prepare('INSERT INTO dept_manager (dept,manager_code,set_by,set_at) VALUES (?,?,?,?) ON CONFLICT(dept) DO UPDATE SET manager_code=excluded.manager_code, set_by=excluded.set_by, set_at=excluded.set_at').run(key, mc, u.username, new Date().toISOString());
    }
  }
  try { D.audit(u.username, 'hr_dept_set', 'dept', key, { label, parent: parent || null, manager: (body && body.manager) || null }); } catch (e) { }
  return { ok: true, dept: deptRows().find((d) => d.key === key) };
}

// ---------- UJ-ORG-13 (٣٠ ديسمبر ٢٠٢٦): مصفوفة مين يشوف إيه ----------
// مصدر الحقيقة الوحيد هو perms.js (ROLE_SCREENS + dept_staff) — الدالة دي بتجمّعها للعرض بس،
// مابتعرّفش صلاحية جديدة. أي دور جديد في perms.js بيظهر هنا لوحده.
function accessMatrix() {
  const P = require('./perms');
  const roles = Object.keys(P.ROLE_SCREENS || {}).map((r) => ({
    role: r,
    title: P.ROLE_SCREENS[r].title || r,
    screens: (P.ROLE_SCREENS[r].screens || []).slice(),
    limits: P.roleLimits(r) || {},
  }));
  let depts = [];
  try { depts = (P.depts() || []).map((d) => ({ key: d.key, label: d.label, parent: d.parent || '', active: !!d.active })); } catch (e) { depts = []; }
  let staff = [];
  try { staff = D.db.prepare('SELECT dept, username, level, p_add, p_edit, p_del, p_dec FROM dept_staff ORDER BY dept, username').all(); } catch (e) { staff = []; }
  const byDept = {};
  for (const s of staff) { (byDept[s.dept] = byDept[s.dept] || []).push({ username: s.username, level: s.level, can_add: !!s.p_add, can_edit: !!s.p_edit, can_delete: !!s.p_del, can_decide: !!s.p_dec }); }
  for (const d of depts) d.staff = byDept[d.key] || [];
  // UJ-ORG-15 (٣٠ ديسمبر ٢٠٢٦): مصفوفة واحدة للداخلي والخارجي — صلاحيات موظف العميل بتيجي من
  // clientemployees.PERMS (المصدر الوحيد)، ومراحل السواق من K.STAGES لو متاحة. مفيش تعريف تاني هنا.
  let external = { client_employee: [], driver_stages: [] };
  try { external.client_employee = (require('./clientemployees').PERMS || []).map((p) => ({ key: p.k, title: p.ar })); } catch (e) { }
  try { const K = require('./compute'); const st = (K && (K.STAGES || (K.T && K.T.STAGES))) || []; external.driver_stages = Array.isArray(st) ? st.slice() : Object.keys(st || {}); } catch (e) { }
  return { ok: true, roles, depts, external, screens: Array.from(new Set(roles.reduce((a, r) => a.concat(r.screens), []))).sort() };
}

// ---------- UJ-ORG-4 (٣٠ ديسمبر ٢٠٢٦): الدرجات الوظيفية ----------
// العمود بيتضاف لو مش موجود (قواعد قديمة اتعملت قبل الدرجات) — نفس نمط بقية الموديولات.
try { D.db.exec('ALTER TABLE employees ADD COLUMN grade_code TEXT'); } catch (e) { }
// سجل مستقل (code/title/rank/active) + ربط بالموظف في employees.grade_code. الرقم الوظيفي (rank)
// فريد — درجتين بنفس الترتيب معناها ترتيب إبلاغ غامض.
function gradeRows() {
  const gs = D.db.prepare('SELECT code, title, rank, active, note FROM job_grades ORDER BY rank').all();
  const cnt = new Map(D.db.prepare("SELECT COALESCE(grade_code,'') g, COUNT(*) c FROM employees GROUP BY g").all().map((r) => [String(r.g), r.c]));
  return gs.map((g) => ({ code: g.code, title: g.title, rank: g.rank, active: !!g.active, note: g.note || '', employees: cnt.get(String(g.code)) || 0 }));
}

function setGrade(u, body, bad, forbid) {
  if (!isAdmin(u)) throw forbid('إدارة الدرجات الوظيفية لمدير النظام أو التنفيذي بس');
  const code = String((body && body.code) || '').trim();
  const title = String((body && body.title) || '').trim();
  const rank = parseInt(String((body && body.rank) == null ? '' : body.rank), 10);
  if (!code || !/^[A-Za-z0-9_-]{1,30}$/.test(code)) throw bad('كود الدرجة: حروف إنجليزية وأرقام و- و_ بس (١ إلى ٣٠)');
  if (!title) throw bad('اسم الدرجة مطلوب');
  if (!isFinite(rank) || rank < 1 || rank > 99) throw bad('الرقم الوظيفي لازم يكون رقم من ١ إلى ٩٩');
  const clash = D.db.prepare('SELECT code FROM job_grades WHERE rank=? AND code<>?').get(rank, code);
  if (clash) throw bad('فيه درجة تانية بنفس الرقم الوظيفي (' + rank + '): ' + clash.code);
  const active = body && 'active' in body ? (body.active ? 1 : 0) : 1;
  D.db.prepare('INSERT INTO job_grades (code,title,rank,active,note,created_at,created_by) VALUES (?,?,?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET title=excluded.title, rank=excluded.rank, active=excluded.active, note=excluded.note')
    .run(code, title, rank, active, String((body && body.note) || '').slice(0, 300), new Date().toISOString(), u.username);
  try { D.audit(u.username, 'hr_grade_set', 'job_grades', code, { title, rank, active }); } catch (e) { }
  return { ok: true, grade: gradeRows().find((g) => g.code === code) };
}

// ---------- الراوتر ----------
async function route(ctx) {
  const { req, res, url, method, u, send, bad, forbid, readBody } = ctx;
  const path = String(url.pathname || '');
  if (!path.startsWith('/api/hr/')) return false;
  const p = path.slice('/api/hr/'.length).split('/').filter(Boolean);
  const q = url.searchParams;

  if (p[0] === 'reports' && method === 'GET') {
    if (!isReader(u)) throw forbid('تقارير الموارد البشرية للإدارة والـHR بس');
    const { from, to } = range(q, bad);
    return send(res, 200, report(from, to)), true;
  }
  if (p[0] === 'leaves' && method === 'GET') {
    const { from, to } = range(q, bad);
    const asked = String(q.get('employee') || '').trim();
    if (asked && !isReader(u) && asked !== empOf(u)) throw forbid('إجازات غيرك للإدارة والـHR بس');
    const emp = isReader(u) ? (asked || null) : empOf(u);
    return send(res, 200, leaveList(from, to, emp)), true;
  }
  if (p[0] === 'attendance' && p[1] === 'mine' && method === 'GET') {
    const { from, to } = range(q, bad);
    const asked = String(q.get('employee') || '').trim();
    const emp = asked && isReader(u) ? asked : empOf(u);
    if (!emp) throw bad('حسابك مش مربوط بموظف — كلّم الـHR');
    return send(res, 200, myAttendance(from, to, emp)), true;
  }
  if (p[0] === 'attendance' && method === 'POST') {
    const emp = empOf(u);
    if (!emp) throw bad('حسابك مش مربوط بموظف — كلّم الـHR');
    const body = await readBody(req);
    return send(res, 200, { ok: true, record: punch(emp, body, bad) }), true;
  }
  if (p[0] === 'employee-tasks' && method === 'GET') {
    const asked = String(q.get('employee') || '').trim();
    if (asked && !isReader(u) && asked !== empOf(u)) throw forbid('مهام غيرك للإدارة بس');
    const emp = asked || (isReader(u) ? null : empOf(u));
    return send(res, 200, tasks(emp)), true;
  }
  if (p[0] === 'employee-tasks' && p[1] && method === 'PUT') {
    const body = await readBody(req);
    return send(res, 200, setTask(u, p[1], body, bad)), true;
  }
  if (p[0] === 'grades' && method === 'GET') {
    if (!isReader(u)) throw forbid('الدرجات الوظيفية للإدارة والـHR بس');
    return send(res, 200, { ok: true, grades: gradeRows() }), true;
  }
  if (p[0] === 'grades' && (method === 'POST' || method === 'PUT')) {
    const body = await readBody(req);
    return send(res, 200, setGrade(u, body, bad, forbid)), true;
  }
  // UJ-ORG-5.1 (٣٠ ديسمبر ٢٠٢٦): نطاق النقلات — القاعدة اللي كل شاشة بتحكم بيها، معروضة لصاحبها
  if (p[0] === 'trip-scope' && method === 'GET') {
    if (!u) throw forbid('سجّل الدخول');
    const SC = require('./scope');
    return send(res, 200, { ok: true, scope: SC.tripScope(u) }), true;
  }
  if (p[0] === 'access-matrix' && method === 'GET') {
    if (!isReader(u)) throw forbid('مصفوفة الصلاحيات للإدارة والـHR بس');
    return send(res, 200, accessMatrix()), true;
  }
  if (p[0] === 'departments' && method === 'GET') {
    if (!isReader(u)) throw forbid('قايمة الأقسام للإدارة والـHR بس');
    return send(res, 200, { ok: true, departments: deptRows() }), true;
  }
  if (p[0] === 'departments' && (method === 'POST' || method === 'PUT')) {
    const body = await readBody(req);
    return send(res, 200, setDept(u, body, bad, forbid)), true;
  }
  if (p[0] === 'employees' && method === 'GET') {
    if (!isReader(u)) throw forbid('قايمة الموظفين للإدارة والـHR بس');
    return send(res, 200, empList()), true;
  }
  if (p[0] === 'employees' && p[1] && (method === 'PATCH' || method === 'POST')) {
    const body = await readBody(req);
    return send(res, 200, patchEmp(u, decodeURIComponent(p[1]), body, bad, forbid)), true;
  }
  return false;
}

module.exports = { route, report, deptRows, setDept, gradeRows, setGrade, accessMatrix, deptManagerOf, canManageEmployee, leaveList, myAttendance, punch, tasks, setTask, empList, patchEmp, STATUSES, PRIORITIES, isoDay, __isoDay: isoDay };   // __isoDay: تصدير للاختبار (hr-shift-cairo-day بينادي عليه)
